from datetime import timedelta
from decimal import Decimal, ROUND_DOWN, ROUND_HALF_UP

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.inventory.models import InventoryStockAdjustment
from apps.inventory.services import record_stock_movement
from apps.orders.models import Order, OrderItem
from apps.products.models import ProductVariant
from apps.wallets.models import WalletTransaction
from apps.wallets.services import credit_wallet

from .models import Refund, ReturnRequest

RETURN_WINDOW = timedelta(days=7)

ACTIVE_RETURN_STATUSES = (
    ReturnRequest.Status.REQUESTED,
    ReturnRequest.Status.APPROVED,
    ReturnRequest.Status.RECEIVED,
    ReturnRequest.Status.REFUNDED,
)

DUPLICATE_OPEN_RETURN_STATUSES = (
    ReturnRequest.Status.REQUESTED,
    ReturnRequest.Status.APPROVED,
    ReturnRequest.Status.RECEIVED,
)


def get_locked_order_item_for_return(*, order_item_id: int) -> OrderItem:
    """
    Lock the parent Order first and then the OrderItem in consistent order
    to prevent concurrent return over-claiming.
    """
    try:
        base_item = OrderItem.objects.only("id", "order_id").get(id=order_item_id)
    except OrderItem.DoesNotExist as exc:
        raise ValidationError("Order item not found.") from exc

    Order.objects.select_for_update().get(id=base_item.order_id)
    return (
        OrderItem.objects
        .select_for_update()
        .select_related("order")
        .get(id=base_item.id)
    )


def get_remaining_returnable_quantity(*, order_item: OrderItem) -> int:
    used_quantity = (
        ReturnRequest.objects
        .filter(
            order_item=order_item,
            status__in=ACTIVE_RETURN_STATUSES,
        )
        .aggregate(total=Coalesce(Sum("quantity"), 0))["total"]
    )
    return max(order_item.quantity - used_quantity, 0)


def validate_return_eligibility(
    *,
    user,
    order_item: OrderItem,
    quantity: int,
    now=None,
) -> int:
    if user is None or not getattr(user, "pk", None):
        raise ValidationError("A valid authenticated customer is required.")

    if order_item is None or not getattr(order_item, "pk", None):
        raise ValidationError("A valid order item is required.")

    order = order_item.order

    if order.user_id != user.id:
        raise ValidationError("You do not have permission to return this order item.")

    if order.order_status != Order.OrderStatus.DELIVERED:
        raise ValidationError("Only delivered orders are eligible for return.")

    if order.delivered_at is None:
        raise ValidationError("Order delivery timestamp is missing.")

    current_time = now if now is not None else timezone.now()
    deadline = order.delivered_at + RETURN_WINDOW
    if current_time > deadline:
        raise ValidationError("The 7-day return window for this order has expired.")

    if order.payment_method == Order.PaymentMethod.COD:
        if order.payment_status != Order.PaymentStatus.PAID:
            raise ValidationError(
                "COD orders can only be returned after payment is marked as paid."
            )
    elif order.payment_status != Order.PaymentStatus.PAID:
        raise ValidationError("Only paid orders are eligible for return.")

    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 1:
        raise ValidationError("Return quantity must be at least 1.")

    if ReturnRequest.objects.filter(
        order_item=order_item,
        status__in=DUPLICATE_OPEN_RETURN_STATUSES,
    ).exists():
        raise ValidationError(
            "An active return request already exists for this order item."
        )

    remaining_quantity = get_remaining_returnable_quantity(order_item=order_item)
    if quantity > remaining_quantity:
        raise ValidationError(
            f"Requested return quantity ({quantity}) exceeds remaining returnable quantity ({remaining_quantity})."
        )

    return remaining_quantity


def _allocate_order_discounts(*, order: Order, items: list[OrderItem]) -> dict[int, Decimal]:
    """
    Allocate order-level coupon discount proportionally across OrderItems using
    largest-remainder distribution in paise so total allocated discount equals
    order.discount_amount exactly.
    """
    if order.discount_amount == Decimal("0.00"):
        return {item.id: Decimal("0.00") for item in items}

    total_discount_paise = int((order.discount_amount * Decimal("100")).to_integral_exact())
    allocations_paise = {}
    remainders = []

    for item in items:
        raw_paise = (order.discount_amount * Decimal("100") * item.line_total) / order.subtotal
        floor_paise = int(raw_paise.to_integral_value(rounding=ROUND_DOWN))
        item_max_paise = int((item.line_total * Decimal("100")).to_integral_exact())
        floor_paise = min(floor_paise, item_max_paise)
        allocations_paise[item.id] = floor_paise
        remainders.append((raw_paise - Decimal(floor_paise), item.id, item_max_paise))

    remaining_paise = total_discount_paise - sum(allocations_paise.values())
    remainders.sort(key=lambda entry: (-entry[0], entry[1]))

    for _, item_id, item_max_paise in remainders:
        if remaining_paise <= 0:
            break
        if allocations_paise[item_id] < item_max_paise:
            allocations_paise[item_id] += 1
            remaining_paise -= 1

    if remaining_paise != 0:
        raise ValidationError("Unable to allocate order discount consistently.")

    return {
        item_id: (Decimal(paise) / Decimal("100")).quantize(Decimal("0.01"))
        for item_id, paise in allocations_paise.items()
    }


def calculate_return_refund_amount(*, order_item: OrderItem, quantity: int) -> Decimal:
    """
    Calculate the deterministic, rounding-safe wallet refund amount for returning
    `quantity` units of `order_item`. Shipping charges are excluded and order-level
    coupon discounts are allocated proportionally across OrderItems.
    """
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 1:
        raise ValidationError("Return quantity must be at least 1.")

    order = order_item.order
    if (
        order.subtotal <= Decimal("0.00")
        or order.discount_amount < Decimal("0.00")
        or order.discount_amount > order.subtotal
    ):
        raise ValidationError("Order monetary totals are invalid for refund calculation.")

    items = list(order.items.order_by("id"))
    if not items:
        raise ValidationError("Order has no items for refund calculation.")

    items_subtotal = Decimal("0.00")
    for item in items:
        if (
            item.quantity < 1
            or item.unit_price < Decimal("0.00")
            or item.line_total < Decimal("0.00")
        ):
            raise ValidationError("Order item monetary values are invalid.")
        expected_line_total = (item.unit_price * item.quantity).quantize(
            Decimal("0.01"),
            rounding=ROUND_HALF_UP,
        )
        if item.line_total != expected_line_total:
            raise ValidationError("Order item line total is inconsistent with unit price and quantity.")
        items_subtotal += item.line_total

    if items_subtotal != order.subtotal:
        raise ValidationError("Order subtotal is inconsistent with order items.")

    allocated_discounts = _allocate_order_discounts(order=order, items=items)
    if order_item.id not in allocated_discounts:
        raise ValidationError("Order item does not belong to the specified order.")

    item_net_eligible = order_item.line_total - allocated_discounts[order_item.id]

    item_return_agg = ReturnRequest.objects.filter(
        order_item=order_item,
        status__in=ACTIVE_RETURN_STATUSES,
    ).aggregate(
        used_qty=Coalesce(Sum("quantity"), 0),
        used_refund=Coalesce(Sum("refund_amount"), Decimal("0.00")),
    )
    used_qty = item_return_agg["used_qty"]
    already_refunded_item = item_return_agg["used_refund"]
    remaining_qty = order_item.quantity - used_qty

    if quantity > remaining_qty:
        raise ValidationError(
            f"Requested return quantity ({quantity}) exceeds remaining returnable quantity ({remaining_qty})."
        )

    remaining_item_net = item_net_eligible - already_refunded_item
    if remaining_item_net < Decimal("0.00"):
        raise ValidationError("Existing return refunds exceed eligible item amount.")

    if quantity == remaining_qty:
        refund_amount = remaining_item_net
    else:
        raw_refund = (item_net_eligible * Decimal(quantity)) / Decimal(order_item.quantity)
        refund_amount = min(
            raw_refund.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
            remaining_item_net,
        )

    order_eligible_net = order.subtotal - order.discount_amount
    already_refunded_order = ReturnRequest.objects.filter(
        order=order,
        status__in=ACTIVE_RETURN_STATUSES,
    ).aggregate(
        total=Coalesce(Sum("refund_amount"), Decimal("0.00"))
    )["total"]

    if already_refunded_order + refund_amount > order_eligible_net:
        raise ValidationError("Cumulative refund exceeds eligible order product total.")

    return refund_amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def create_return_request(
    *,
    user,
    order_item_id: int,
    quantity: int,
    reason_category: str,
    reason: str,
) -> ReturnRequest:
    if user is None or not getattr(user, "pk", None):
        raise ValidationError("A valid authenticated customer is required.")

    if isinstance(order_item_id, bool) or not isinstance(order_item_id, int) or order_item_id < 1:
        raise ValidationError("A valid order item ID is required.")

    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 1:
        raise ValidationError("Return quantity must be at least 1.")

    if reason_category not in ReturnRequest.ReasonCategory.values:
        raise ValidationError("Invalid return reason category.")

    if not isinstance(reason, str) or not reason.strip():
        raise ValidationError("Return reason is required.")
    clean_reason = reason.strip()

    with transaction.atomic():
        order_item = get_locked_order_item_for_return(order_item_id=order_item_id)
        validate_return_eligibility(
            user=user,
            order_item=order_item,
            quantity=quantity,
        )
        refund_amount = calculate_return_refund_amount(
            order_item=order_item,
            quantity=quantity,
        )

        return ReturnRequest.objects.create(
            order=order_item.order,
            order_item=order_item,
            product_variant=order_item.product_variant,
            user=user,
            quantity=quantity,
            reason_category=reason_category,
            reason=clean_reason,
            status=ReturnRequest.Status.REQUESTED,
            inspection_status=ReturnRequest.InspectionStatus.PENDING,
            refund_amount=refund_amount,
        )


def cancel_return_request(*, user, return_request_id: int) -> ReturnRequest:
    if user is None or not getattr(user, "pk", None):
        raise ValidationError("A valid authenticated customer is required.")

    if (
        isinstance(return_request_id, bool)
        or not isinstance(return_request_id, int)
        or return_request_id < 1
    ):
        raise ValidationError("A valid return request ID is required.")

    with transaction.atomic():
        try:
            return_request = ReturnRequest.objects.select_for_update().get(
                id=return_request_id,
                user=user,
            )
        except ReturnRequest.DoesNotExist as exc:
            raise ValidationError("Return request not found.") from exc

        if return_request.status != ReturnRequest.Status.REQUESTED:
            raise ValidationError(
                "Only return requests with 'requested' status can be cancelled."
            )

        return_request.status = ReturnRequest.Status.CANCELLED
        return_request.save(update_fields=["status", "updated_at"])
        return return_request


def approve_return_request(*, admin_user, return_request_id: int) -> ReturnRequest:
    if admin_user is None or not getattr(admin_user, "pk", None):
        raise ValidationError("A valid admin user is required.")

    if (
        isinstance(return_request_id, bool)
        or not isinstance(return_request_id, int)
        or return_request_id < 1
    ):
        raise ValidationError("A valid return request ID is required.")

    with transaction.atomic():
        try:
            return_request = ReturnRequest.objects.select_for_update().get(
                id=return_request_id
            )
        except ReturnRequest.DoesNotExist as exc:
            raise ValidationError("Return request not found.") from exc

        if return_request.status != ReturnRequest.Status.REQUESTED:
            raise ValidationError(
                "Only return requests with 'requested' status can be approved."
            )

        return_request.status = ReturnRequest.Status.APPROVED
        return_request.reviewed_by = admin_user
        return_request.reviewed_at = timezone.now()
        return_request.save(
            update_fields=["status", "reviewed_by", "reviewed_at", "updated_at"]
        )
        return return_request


def reject_return_request(
    *,
    admin_user,
    return_request_id: int,
    rejection_reason: str,
) -> ReturnRequest:
    if admin_user is None or not getattr(admin_user, "pk", None):
        raise ValidationError("A valid admin user is required.")

    if (
        isinstance(return_request_id, bool)
        or not isinstance(return_request_id, int)
        or return_request_id < 1
    ):
        raise ValidationError("A valid return request ID is required.")

    if not isinstance(rejection_reason, str) or not rejection_reason.strip():
        raise ValidationError("Rejection reason is required.")
    clean_reason = rejection_reason.strip()

    with transaction.atomic():
        try:
            return_request = ReturnRequest.objects.select_for_update().get(
                id=return_request_id
            )
        except ReturnRequest.DoesNotExist as exc:
            raise ValidationError("Return request not found.") from exc

        if return_request.status != ReturnRequest.Status.REQUESTED:
            raise ValidationError(
                "Only return requests with 'requested' status can be rejected."
            )

        return_request.status = ReturnRequest.Status.REJECTED
        return_request.inspection_notes = clean_reason
        return_request.reviewed_by = admin_user
        return_request.reviewed_at = timezone.now()
        return_request.save(
            update_fields=[
                "status",
                "inspection_notes",
                "reviewed_by",
                "reviewed_at",
                "updated_at",
            ]
        )
        return return_request


def mark_return_received(*, return_request_id: int) -> ReturnRequest:
    if (
        isinstance(return_request_id, bool)
        or not isinstance(return_request_id, int)
        or return_request_id < 1
    ):
        raise ValidationError("A valid return request ID is required.")

    with transaction.atomic():
        try:
            return_request = ReturnRequest.objects.select_for_update().get(
                id=return_request_id
            )
        except ReturnRequest.DoesNotExist as exc:
            raise ValidationError("Return request not found.") from exc

        if return_request.status != ReturnRequest.Status.APPROVED:
            raise ValidationError(
                "Only approved return requests can be marked as received."
            )

        return_request.status = ReturnRequest.Status.RECEIVED
        return_request.received_at = timezone.now()
        return_request.save(
            update_fields=["status", "received_at", "updated_at"]
        )
        return return_request


def inspect_return_request(
    *,
    admin_user,
    return_request_id: int,
    inspection_status: str,
    inspection_notes: str,
) -> ReturnRequest:
    if admin_user is None or not getattr(admin_user, "pk", None):
        raise ValidationError("A valid admin user is required.")

    if (
        isinstance(return_request_id, bool)
        or not isinstance(return_request_id, int)
        or return_request_id < 1
    ):
        raise ValidationError("A valid return request ID is required.")

    allowed_inspection_statuses = {
        ReturnRequest.InspectionStatus.RESTOCKABLE,
        ReturnRequest.InspectionStatus.NON_RESTOCKABLE,
    }
    if inspection_status not in allowed_inspection_statuses:
        raise ValidationError(
            "Inspection status must be 'restockable' or 'non_restockable'."
        )

    if not isinstance(inspection_notes, str) or not inspection_notes.strip():
        raise ValidationError("Inspection notes are required.")
    clean_notes = inspection_notes.strip()

    with transaction.atomic():
        try:
            return_request = (
                ReturnRequest.objects
                .select_for_update()
                .select_related("order", "order_item")
                .get(id=return_request_id)
            )
        except ReturnRequest.DoesNotExist as exc:
            raise ValidationError("Return request not found.") from exc

        if return_request.status != ReturnRequest.Status.RECEIVED:
            raise ValidationError(
                "Only received return requests can be inspected."
            )

        if (
            return_request.inspection_status != ReturnRequest.InspectionStatus.PENDING
            or return_request.stock_restored
        ):
            raise ValidationError(
                "This return request has already been inspected."
            )

        if inspection_status == ReturnRequest.InspectionStatus.RESTOCKABLE:
            variant_id = (
                return_request.product_variant_id
                or return_request.order_item.product_variant_id
            )
            if not variant_id:
                raise ValidationError(
                    "Cannot restock return because the product variant no longer exists."
                )

            try:
                variant = ProductVariant.objects.select_for_update().get(id=variant_id)
            except ProductVariant.DoesNotExist as exc:
                raise ValidationError(
                    "Cannot restock return because the product variant no longer exists."
                ) from exc

            stock_before = variant.stock_quantity
            stock_after = stock_before + return_request.quantity
            variant.stock_quantity = stock_after
            variant.save(update_fields=["stock_quantity", "updated_at"])

            record_stock_movement(
                variant=variant,
                order=return_request.order,
                adjustment_type=InventoryStockAdjustment.AdjustmentType.INCREASE,
                source=InventoryStockAdjustment.Source.RETURN_RESTOCK,
                quantity=return_request.quantity,
                stock_before=stock_before,
                stock_after=stock_after,
                reason=(
                    f"Stock restored from return #{return_request.id} "
                    f"(Order {return_request.order.order_number})"
                ),
                adjusted_by=admin_user,
            )
            return_request.stock_restored = True

        return_request.inspection_status = inspection_status
        return_request.inspection_notes = clean_notes
        return_request.save(
            update_fields=[
                "inspection_status",
                "inspection_notes",
                "stock_restored",
                "updated_at",
            ]
        )
        return return_request


def process_return_refund(*, admin_user, return_request_id: int) -> ReturnRequest:
    if admin_user is None or not getattr(admin_user, "pk", None):
        raise ValidationError("A valid admin user is required.")

    if (
        isinstance(return_request_id, bool)
        or not isinstance(return_request_id, int)
        or return_request_id < 1
    ):
        raise ValidationError("A valid return request ID is required.")

    with transaction.atomic():
        try:
            return_request = (
                ReturnRequest.objects
                .select_for_update()
                .select_related("order", "user")
                .get(id=return_request_id)
            )
        except ReturnRequest.DoesNotExist as exc:
            raise ValidationError("Return request not found.") from exc

        existing_refund = (
            Refund.objects
            .select_for_update()
            .filter(return_request=return_request)
            .first()
        )
        if (
            existing_refund is not None
            and existing_refund.status == Refund.Status.COMPLETED
        ):
            raise ValidationError(
                "Refund has already been completed for this return request."
            )

        if return_request.status != ReturnRequest.Status.RECEIVED:
            raise ValidationError(
                "Only received return requests can be refunded."
            )

        if return_request.inspection_status not in {
            ReturnRequest.InspectionStatus.RESTOCKABLE,
            ReturnRequest.InspectionStatus.NON_RESTOCKABLE,
        }:
            raise ValidationError(
                "Return request must be inspected before processing a refund."
            )

        if return_request.refund_amount < Decimal("0.00"):
            raise ValidationError(
                "Return refund amount cannot be negative."
            )

        if return_request.refund_amount == Decimal("0.00"):
            if existing_refund is not None:
                raise ValidationError(
                    "Existing refund record is invalid for a zero-amount return."
                )

            return_request.status = ReturnRequest.Status.REFUNDED
            return_request.save(update_fields=["status", "updated_at"])
            return return_request

        if existing_refund is not None:
            if existing_refund.amount != return_request.refund_amount:
                raise ValidationError(
                    "Existing refund amount does not match return request refund amount."
                )
            refund = existing_refund
        else:
            refund = Refund.objects.create(
                order=return_request.order,
                return_request=return_request,
                amount=return_request.refund_amount,
                method=Refund.Method.WALLET,
                status=Refund.Status.PENDING,
            )

        wallet_tx = credit_wallet(
            user=return_request.user,
            amount=return_request.refund_amount,
            reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
            reference_id=str(return_request.id),
            idempotency_key=f"return_refund:{return_request.id}",
            description=(
                f"Wallet refund for return #{return_request.id} "
                f"(Order {return_request.order.order_number})"
            ),
            created_by=admin_user,
        )

        if (
            wallet_tx.amount != return_request.refund_amount
            or wallet_tx.wallet.user_id != return_request.user_id
        ):
            raise ValidationError(
                "Wallet transaction does not match return refund details."
            )

        now = timezone.now()
        refund.wallet_transaction = wallet_tx
        refund.status = Refund.Status.COMPLETED
        refund.processed_by = admin_user
        refund.processed_at = now
        refund.save(
            update_fields=[
                "wallet_transaction",
                "status",
                "processed_by",
                "processed_at",
            ]
        )

        return_request.status = ReturnRequest.Status.REFUNDED
        return_request.save(update_fields=["status", "updated_at"])
        return return_request
