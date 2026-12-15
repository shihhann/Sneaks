
import uuid
from decimal import Decimal, InvalidOperation

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Prefetch
from django.utils import timezone
from datetime import timedelta

from apps.carts.models import Cart, CartItem
from apps.customers.models import Address
from apps.inventory.services import record_stock_movement
from apps.products.models import Product, ProductVariant, ProductImage
from apps.coupons.models import Coupon, CouponUsage
from apps.coupons.services import validate_coupon
from apps.payments.models import Payment, PaymentTransaction
from apps.wallets.models import WalletTransaction
from apps.wallets.services import credit_wallet, debit_wallet, get_wallet_balance
from .models import Order, OrderItem


@transaction.atomic
def place_order(
    *,
    user,
    address_id,
    payment_method=Order.PaymentMethod.COD,
    coupon_code = None,
    use_wallet=False,
    shipping_fee=Decimal("0.00"),
    tax_amount=Decimal("0.00"),
):

    if payment_method not in Order.PaymentMethod.values:
        raise ValidationError("Invalid payment method.")

    try:
        shipping_fee = Decimal(str(shipping_fee))
        tax_amount = Decimal(str(tax_amount))
    except (TypeError, ValueError, InvalidOperation):
        raise ValidationError(
            "Shipping fee and tax must be valid decimal values."
        )

    if not shipping_fee.is_finite() or not tax_amount.is_finite():
        raise ValidationError(
            "Shipping fee and tax must be finite values."
        )

    if shipping_fee < 0 or tax_amount < 0:
        raise ValidationError(
            "Shipping fee and tax cannot be negative."
        )

    try:
        cart = Cart.objects.select_for_update().get(user=user)
    except Cart.DoesNotExist:
        raise ValidationError("Cart not found.")


    try:
        address = Address.objects.select_for_update().get(
            id=address_id,
            user=user,
        )
    except Address.DoesNotExist:
        raise ValidationError("Invalid shipping address.")

    cart_items = list(
        CartItem.objects
        .select_for_update()
        .filter(cart=cart)
        .select_related("product_variant__product")
        .order_by("product_variant_id")
    )

    if not cart_items:
        raise ValidationError("Your cart is empty.")

    # Lock product variants to prevent overselling
    variant_ids = [
        item.product_variant_id for item in cart_items
    ]

    locked_variants = {
        variant.id: variant
        for variant in ProductVariant.objects
        .select_for_update()
        .filter(id__in=variant_ids)
        .select_related("product")
        .prefetch_related(
            Prefetch(
                "product__images",
                queryset=ProductImage.objects.filter(is_primary=True),
                to_attr="primary_images",
            )
        )
        .order_by("id")
    }

    product_ids = list({v.product_id for v in locked_variants.values()})
    product_catalog_states = {
        row["id"]: row
        for row in Product.objects.filter(id__in=product_ids).values(
            "id",
            "brand__is_active",
            "category__is_active",
            "category__is_deleted",
        )
    }

    subtotal = Decimal("0.00")
    validated_items = []

    for cart_item in cart_items:
        variant = locked_variants.get(
            cart_item.product_variant_id
        )

        if variant is None:
            raise ValidationError(
                "A product variant in your cart is unavailable."
            )

        product = variant.product

        if not product.is_active or product.is_deleted:
            raise ValidationError(
                f"{product.name} is currently unavailable."
            )

        catalog_state = product_catalog_states.get(product.id)
        if (
            catalog_state is None
            or not catalog_state["brand__is_active"]
            or not catalog_state["category__is_active"]
            or catalog_state["category__is_deleted"]
        ):
            raise ValidationError(
                f"{product.name} is currently unavailable."
            )

        if not variant.is_active:
            raise ValidationError(
                f"{product.name} ({variant.size}) is unavailable."
            )

        if cart_item.quantity > variant.stock_quantity:
            raise ValidationError(
                f"Insufficient stock for {product.name} "
                f"({variant.size}, {variant.color})."
            )

        unit_price = product.price
        line_total = unit_price * cart_item.quantity
        subtotal += line_total


        primary_images = product.primary_images

        primary_image = (
            primary_images[0]
            if primary_images
            else None
        )

        image_name = (
            primary_image.image.name
            if primary_image and primary_image.image
            else ""
        )

        validated_items.append({
            "cart_item": cart_item,
            "variant": variant,
            "product": product,
            "unit_price": unit_price,
            "line_total": line_total,
            "image": image_name,
        })

    
    coupon = None
    discount_amount = Decimal("0.00")

    if coupon_code:
        coupon = (
            Coupon.objects
            .select_for_update()
            .filter(
                code__iexact=coupon_code.strip(),
                is_deleted=False,
            )
            .first()
        )

        if coupon is None:
            raise ValidationError("Invalid coupon code.")

        coupon_result = validate_coupon(
            code=coupon_code,
            user=user,
            subtotal=subtotal,
            coupon_instance=coupon,
        )

        discount_amount = coupon_result["discount_amount"]

    total_amount = (
        subtotal
        - discount_amount
        + shipping_fee
        + tax_amount
    )

    if payment_method == Order.PaymentMethod.WALLET:
        wallet_balance = get_wallet_balance(user=user)
        if wallet_balance < total_amount:
            raise ValidationError("Insufficient wallet balance.")
        wallet_amount_used = total_amount
        payable_amount = Decimal("0.00")
        effective_payment_method = Order.PaymentMethod.WALLET
    elif use_wallet:
        wallet_balance = get_wallet_balance(user=user)
        wallet_amount_used = min(wallet_balance, total_amount)
        payable_amount = total_amount - wallet_amount_used
        effective_payment_method = payment_method
    else:
        wallet_amount_used = Decimal("0.00")
        payable_amount = total_amount
        effective_payment_method = payment_method

    if payable_amount == Decimal("0.00"):
        if wallet_amount_used > Decimal("0.00"):
            effective_payment_method = Order.PaymentMethod.WALLET
        payment_status = Order.PaymentStatus.PAID
        order_status = Order.OrderStatus.CONFIRMED
        payment_expires_at = None
    else:
        payment_status = Order.PaymentStatus.PENDING
        order_status = Order.OrderStatus.PENDING
        payment_expires_at = (
            timezone.now() + timedelta(minutes=15)
            if effective_payment_method == Order.PaymentMethod.RAZORPAY
            else None
        )

    order_number = f"SNK-{uuid.uuid4().hex.upper()}"

    order = Order.objects.create(
        user=user,
        order_number=order_number,
        order_status=order_status,
        payment_method=effective_payment_method,
        payment_status=payment_status,
        payment_expires_at=payment_expires_at,
        subtotal=subtotal,
        discount_amount=discount_amount,
        shipping_fee=shipping_fee,
        tax_amount=tax_amount,
        total_amount=total_amount,
        wallet_amount_used=wallet_amount_used,
        payable_amount=payable_amount,
        shipping_full_name=address.full_name,
        shipping_phone=address.phone_number,
        shipping_address_line_1=address.address_line_1,
        shipping_address_line_2=address.address_line_2,
        shipping_landmark=address.landmark,
        shipping_city=address.city,
        shipping_state=address.state,
        shipping_postal_code=address.postal_code,
        shipping_country=address.country,
        placed_at=timezone.now(),
    )

    if wallet_amount_used > Decimal("0.00"):
        debit_wallet(
            user=order.user,
            amount=wallet_amount_used,
            reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
            reference_id=str(order.id),
            idempotency_key=f"order_payment:{order.id}",
            description=f"Wallet payment for order {order.order_number}",
        )

    if coupon:
        if (
            effective_payment_method in (
                Order.PaymentMethod.COD,
                Order.PaymentMethod.WALLET,
            )
            or payable_amount == Decimal("0.00")
        ):

            CouponUsage.objects.create(
                coupon=coupon,
                user=user,
                order=order,
                discount_amount=discount_amount,
                status=CouponUsage.UsageStatus.REDEEMED,
                redeemed_at=timezone.now(),
            )

            coupon.usage_count += 1
            coupon.save(
                update_fields=["usage_count", "updated_at"]
            )

        else:
  
            CouponUsage.objects.create(
                coupon=coupon,
                user=user,
                order=order,
                discount_amount=discount_amount,
                status=CouponUsage.UsageStatus.RESERVED,
            )


    order_items = []

    for item in validated_items:
        variant = item["variant"]
        product = item["product"]
        cart_item = item["cart_item"]

        stock_before = variant.stock_quantity
        stock_after = stock_before - cart_item.quantity

        variant.stock_quantity = stock_after
        variant.save(update_fields=[
            "stock_quantity",
            "updated_at",
        ])

        record_stock_movement(
            variant=variant,
            order=order,
            adjustment_type="decrease",
            source="order_placed",
            quantity=cart_item.quantity,
            stock_before=stock_before,
            stock_after=stock_after,
            reason=f"Stock deducted for order {order.order_number}",
        )

        order_items.append(
            OrderItem(
                order=order,
                product=product,
                product_variant=variant,
                product_name=product.name,
                product_sku=variant.sku,
                size=variant.size,
                color=variant.color,
                product_image=item["image"],
                quantity=cart_item.quantity,
                unit_price=item["unit_price"],
                line_total=item["line_total"],
            )
        )

    OrderItem.objects.bulk_create(order_items)

    CartItem.objects.filter(cart=cart).delete()

    return order


def _validate_cancellation_payment_state(order):
    from apps.payments.services import ensure_razorpay_order_cancellable

    def _is_paid_razorpay_cancellable():
        return (
            order.payment_method == Order.PaymentMethod.RAZORPAY
            and order.payment_status == Order.PaymentStatus.PAID
            and PaymentTransaction.objects.filter(
                payment__order=order,
                status=PaymentTransaction.TransactionStatus.CAPTURED,
            ).exists()
        )

    def _check_local_state():
        is_zero_amount_coupon_order = (
            order.payable_amount == Decimal("0.00")
            and order.wallet_amount_used == Decimal("0.00")
        )
        if _is_paid_razorpay_cancellable():
            return

        if (
            order.payment_status == Order.PaymentStatus.PAID
            and order.payment_method != Order.PaymentMethod.WALLET
            and not is_zero_amount_coupon_order
        ):
            raise ValidationError(
                "Paid orders require refund processing before cancellation."
            )

        if (
            order.payment_method == Order.PaymentMethod.RAZORPAY
            and PaymentTransaction.objects.filter(
                payment__order=order,
                status=PaymentTransaction.TransactionStatus.CAPTURED,
            ).exists()
        ):
            raise ValidationError(
                "Paid orders require refund processing before cancellation."
            )

    _check_local_state()
    if not _is_paid_razorpay_cancellable():
        ensure_razorpay_order_cancellable(order)
        order.refresh_from_db(fields=["payment_status", "order_status"])
        _check_local_state()


def _execute_order_cancellation(
    *,
    order,
    stock_source,
    stock_reason_prefix,
    cancellation_reason=None,
    actor=None,
):
    order_items = list(
        order.items
        .filter(product_variant__isnull=False)
        .order_by("product_variant_id")
    )

    variant_ids = [
        item.product_variant_id
        for item in order_items
    ]

    locked_variants = {
        variant.id: variant
        for variant in ProductVariant.objects
        .select_for_update()
        .filter(id__in=variant_ids)
        .order_by("id")
    }

    for item in order_items:
        variant = locked_variants.get(item.product_variant_id)

        if variant:
            stock_before = variant.stock_quantity
            stock_after = stock_before + item.quantity

            variant.stock_quantity = stock_after
            variant.save(update_fields=[
                "stock_quantity",
                "updated_at",
            ])

            record_stock_movement(
                variant=variant,
                order=order,
                adjustment_type="increase",
                source=stock_source,
                quantity=item.quantity,
                stock_before=stock_before,
                stock_after=stock_after,
                reason=f"{stock_reason_prefix}: {order.order_number}",
                adjusted_by=actor,
            )

    CouponUsage.objects.filter(
        order=order,
        status=CouponUsage.UsageStatus.RESERVED,
    ).update(
        status=CouponUsage.UsageStatus.RELEASED,
    )

    if order.wallet_amount_used > Decimal("0.00"):
        credit_wallet(
            user=order.user,
            amount=order.wallet_amount_used,
            reference_type=WalletTransaction.ReferenceType.ORDER_REVERSAL,
            reference_id=str(order.id),
            idempotency_key=f"order_reversal:{order.id}",
            description=f"Wallet reversal for cancelled order {order.order_number}",
            created_by=actor,
        )

    razorpay_refunded = False
    if (
        order.payment_method == Order.PaymentMethod.RAZORPAY
        and order.payment_status == Order.PaymentStatus.PAID
        and order.payable_amount > Decimal("0.00")
    ):
        captured_txs = list(
            PaymentTransaction.objects
            .select_for_update()
            .select_related("payment")
            .filter(
                payment__order=order,
                status=PaymentTransaction.TransactionStatus.CAPTURED,
            )
            .order_by("id")
        )
        captured_amount = sum(
            (tx.amount for tx in captured_txs),
            Decimal("0.00"),
        )
        if (
            not captured_txs
            or captured_amount <= Decimal("0.00")
            or captured_amount != order.payable_amount
        ):
            raise ValidationError(
                "Captured Razorpay amount is inconsistent with order payable amount."
            )

        credit_wallet(
            user=order.user,
            amount=captured_amount,
            reference_type=WalletTransaction.ReferenceType.ORDER_REVERSAL,
            reference_id=str(order.id),
            idempotency_key=f"order_razorpay_refund:{order.id}",
            description=f"Wallet refund for cancelled Razorpay order {order.order_number}",
            created_by=actor,
        )

        now = timezone.now()
        refund_note = (
            cancellation_reason.strip()
            if isinstance(cancellation_reason, str) and cancellation_reason.strip()
            else "Order cancelled - refunded to Sneaks Wallet"
        )
        payment_ids = set()
        for tx in captured_txs:
            tx.refund_status = PaymentTransaction.RefundStatus.PROCESSED
            tx.refund_amount = tx.amount
            tx.refund_reason = refund_note
            tx.refunded_at = now
            tx.save(
                update_fields=[
                    "refund_status",
                    "refund_amount",
                    "refund_reason",
                    "refunded_at",
                    "updated_at",
                ]
            )
            payment_ids.add(tx.payment_id)

        Payment.objects.filter(id__in=payment_ids).update(
            status=Payment.PaymentStatus.REFUNDED,
            updated_at=now,
        )
        razorpay_refunded = True

    order.order_status = Order.OrderStatus.CANCELLED
    order.cancelled_at = timezone.now()
    update_fields = [
        "order_status",
        "cancelled_at",
        "updated_at",
    ]

    if cancellation_reason is not None:
        order.cancellation_reason = cancellation_reason
        update_fields.append("cancellation_reason")

    if razorpay_refunded or (
        order.payment_method == Order.PaymentMethod.WALLET
        and order.wallet_amount_used > Decimal("0.00")
    ):
        order.payment_status = Order.PaymentStatus.REFUNDED
        update_fields.append("payment_status")

    order.save(update_fields=update_fields)
    return order


@transaction.atomic
def cancel_order(*, user, order_id, cancellation_reason=""):

    try:
        order = Order.objects.select_for_update().get(
            id=order_id,
            user=user,
        )
    except Order.DoesNotExist:
        raise ValidationError("Order not found.")

    allowed_statuses = [
        Order.OrderStatus.PENDING,
        Order.OrderStatus.CONFIRMED,
    ]

    if order.order_status not in allowed_statuses:
        raise ValidationError(
            "This order cannot be cancelled at its current status."
        )

    _validate_cancellation_payment_state(order)

    return _execute_order_cancellation(
        order=order,
        stock_source="customer_cancellation",
        stock_reason_prefix="Stock restored after customer cancellation",
        cancellation_reason=cancellation_reason,
        actor=user,
    )


@transaction.atomic
def admin_update_order_status(*, order_id, new_status, actor=None):

    try:
        order = Order.objects.select_for_update().get(id=order_id)
    except Order.DoesNotExist:
        raise ValidationError("Order not found.")

    old_status = order.order_status

    # Validate requested status
    valid_statuses = [
        value for value, label in Order.OrderStatus.choices
    ]

    if new_status not in valid_statuses:
        raise ValidationError("Invalid order status.")

    if old_status == new_status:
        raise ValidationError("Order already has this status.")

    progression = [
        Order.OrderStatus.PENDING,
        Order.OrderStatus.CONFIRMED,
        Order.OrderStatus.PROCESSING,
        Order.OrderStatus.SHIPPED,
        Order.OrderStatus.OUT_FOR_DELIVERY,
        Order.OrderStatus.DELIVERED,
    ]

    if old_status in {
        Order.OrderStatus.DELIVERED,
        Order.OrderStatus.CANCELLED,
    }:
        raise ValidationError(
            f"Orders with status '{old_status}' cannot be updated."
        )

    if new_status != Order.OrderStatus.CANCELLED:
        if progression.index(new_status) <= progression.index(old_status):
            raise ValidationError(
                f"Cannot move order status backwards from "
                f"'{old_status}' to '{new_status}'."
            )

    if new_status == Order.OrderStatus.CANCELLED:
        _validate_cancellation_payment_state(order)
        return _execute_order_cancellation(
            order=order,
            stock_source="admin_cancellation",
            stock_reason_prefix="Stock restored after admin cancellation",
            cancellation_reason=None,
            actor=actor,
        )

    order.order_status = new_status

    update_fields = ["order_status", "updated_at"]

    if new_status == Order.OrderStatus.DELIVERED:
        order.delivered_at = timezone.now()
        update_fields.append("delivered_at")

    order.save(update_fields=update_fields)

    return order


@transaction.atomic
def mark_cod_order_as_paid(*, order_id):


    try:
        order = Order.objects.select_for_update().get(id=order_id)
    except Order.DoesNotExist:
        raise ValidationError("Order not found.")


    if order.payment_method != Order.PaymentMethod.COD:
        raise ValidationError(
            "This action is only available for COD orders."
        )

    if order.order_status != Order.OrderStatus.DELIVERED:
        raise ValidationError(
            "Payment can only be marked as paid after delivery."
        )


    if order.payment_status == Order.PaymentStatus.PAID:
        raise ValidationError(
            "This order is already marked as paid."
        )

    
    if order.payment_status != Order.PaymentStatus.PENDING:
        raise ValidationError(
            "Only pending COD payments can be marked as paid."
        )

    order.payment_status = Order.PaymentStatus.PAID

    order.save(update_fields=[
        "payment_status",
        "updated_at",
    ])

    return order


def _get_order_payment_snapshot(order_id):
    return list(
        Payment.objects
        .filter(order_id=order_id)
        .order_by("id")
        .values_list("id", "provider_order_id", "status", "updated_at")
    )


def _expire_single_abandoned_razorpay_order(*, order_id):
    from apps.payments.services import ensure_razorpay_order_cancellable

    now = timezone.now()
    order = Order.objects.filter(id=order_id).first()

    if (
        order is None
        or order.payment_method != Order.PaymentMethod.RAZORPAY
        or order.order_status != Order.OrderStatus.PENDING
        or order.payment_status != Order.PaymentStatus.PENDING
        or order.payment_expires_at is None
        or order.payment_expires_at > now
    ):
        return "skipped"

    payment_snapshot = _get_order_payment_snapshot(order.id)

    try:
        ensure_razorpay_order_cancellable(order)
    except ValidationError:
        return "skipped"

    with transaction.atomic():
        locked_order = (
            Order.objects
            .select_for_update(skip_locked=True)
            .filter(id=order_id)
            .first()
        )
        if locked_order is None:
            return "skipped"

        recheck_now = timezone.now()
        if (
            locked_order.payment_method != Order.PaymentMethod.RAZORPAY
            or locked_order.order_status != Order.OrderStatus.PENDING
            or locked_order.payment_status != Order.PaymentStatus.PENDING
            or locked_order.payment_expires_at is None
            or locked_order.payment_expires_at > recheck_now
        ):
            return "skipped"

        has_active_or_captured_tx = PaymentTransaction.objects.filter(
            payment__order=locked_order,
            status__in=[
                PaymentTransaction.TransactionStatus.AUTHORIZED,
                PaymentTransaction.TransactionStatus.CAPTURED,
            ],
        ).exists()
        if has_active_or_captured_tx:
            return "skipped"

        if _get_order_payment_snapshot(locked_order.id) != payment_snapshot:
            return "skipped"

        _execute_order_cancellation(
            order=locked_order,
            stock_source="customer_cancellation",
            stock_reason_prefix="Stock restored after expired Razorpay checkout",
            cancellation_reason="Razorpay payment deadline expired.",
            actor=None,
        )
        return "cancelled"


def expire_abandoned_razorpay_orders(*, limit=100):
    if isinstance(limit, bool) or not isinstance(limit, int) or limit <= 0:
        raise ValidationError("limit must be a positive integer.")

    cutoff = timezone.now()
    candidate_ids = list(
        Order.objects
        .filter(
            payment_method=Order.PaymentMethod.RAZORPAY,
            order_status=Order.OrderStatus.PENDING,
            payment_status=Order.PaymentStatus.PENDING,
            payment_expires_at__isnull=False,
            payment_expires_at__lte=cutoff,
        )
        .order_by("payment_expires_at", "id")
        .values_list("id", flat=True)[:limit]
    )

    summary = {
        "candidates": len(candidate_ids),
        "cancelled": 0,
        "skipped": 0,
        "failed": 0,
        "errors": [],
    }

    for order_id in candidate_ids:
        try:
            outcome = _expire_single_abandoned_razorpay_order(order_id=order_id)
            if outcome == "cancelled":
                summary["cancelled"] += 1
            else:
                summary["skipped"] += 1
        except Exception as exc:
            summary["failed"] += 1
            summary["errors"].append({
                "order_id": order_id,
                "error": f"{type(exc).__name__}: {exc}",
            })

    return summary
