
from decimal import Decimal, ROUND_HALF_UP
from uuid import uuid4

import razorpay

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from apps.orders.models import Order
from apps.orders.services import cancel_order
from apps.coupons.models import CouponUsage

from .models import Payment, PaymentTransaction
from .utils import get_razorpay_client


MAX_PAYMENT_ATTEMPTS = 3


def _amount_to_paise(amount):
    return int(
        (Decimal(amount) * Decimal("100")).quantize(
            Decimal("1"),
            rounding=ROUND_HALF_UP,
        )
    )


def _get_payment(razorpay_order_id):
    try:
        return Payment.objects.get(
            provider_order_id=razorpay_order_id,
            provider=Payment.Provider.RAZORPAY,
        )
    except Payment.DoesNotExist:
        raise ValidationError("Payment attempt not found.")


def _validate_gateway_payment(
    gateway_payment,
    *,
    razorpay_order_id,
    payment,
):
    if gateway_payment.get("order_id") != razorpay_order_id:
        raise ValidationError("Payment order ID mismatch.")

    if gateway_payment.get("amount") != _amount_to_paise(
        payment.amount
    ):
        raise ValidationError("Payment amount mismatch.")

    if gateway_payment.get("currency") != payment.currency:
        raise ValidationError("Payment currency mismatch.")


def _redeem_reserved_coupon(order):
    coupon_usage = (
        CouponUsage.objects
        .select_for_update()
        .filter(
            order=order,
            status=CouponUsage.UsageStatus.RESERVED,
        )
        .first()
    )

    if not coupon_usage:
        return

    coupon = (
        coupon_usage.coupon.__class__.objects
        .select_for_update()
        .get(id=coupon_usage.coupon_id)
    )

    if (
        coupon.usage_limit is not None
        and coupon.usage_count >= coupon.usage_limit
    ):
        raise ValidationError(
            "This coupon usage limit has been reached."
        )

    coupon_usage.status = CouponUsage.UsageStatus.REDEEMED
    coupon_usage.redeemed_at = timezone.now()
    coupon_usage.save(
        update_fields=["status", "redeemed_at"]
    )

    coupon.usage_count += 1
    coupon.save(
        update_fields=["usage_count", "updated_at"]
    )


def create_razorpay_payment(*, order_id):
    """
    Reuse an existing active Razorpay order after checkout dismissal.
    Create a new attempt only when the previous attempt is confirmed failed.
    """

    with transaction.atomic():
        try:
            order = (
                Order.objects
                .select_for_update()
                .get(id=order_id)
            )
        except Order.DoesNotExist:
            raise ValidationError("Order not found.")

        if order.payment_method != Order.PaymentMethod.RAZORPAY:
            raise ValidationError(
                "This order does not use Razorpay."
            )

        if order.payment_status == Order.PaymentStatus.PAID:
            raise ValidationError("This order is already paid.")

        if order.order_status == Order.OrderStatus.CANCELLED:
            raise ValidationError("This order has been cancelled.")

        if (
            not order.payment_expires_at
            or timezone.now() >= order.payment_expires_at
        ):
            raise ValidationError("Payment deadline has expired.")

        latest_payment = (
            Payment.objects
            .select_for_update()
            .filter(order=order)
            .order_by("-attempt_number")
            .first()
        )

        # Reuse the existing Razorpay order if checkout was dismissed
        # or the customer needs to reopen the same checkout.
        if latest_payment:
            if latest_payment.status == Payment.PaymentStatus.CREATED:
                if latest_payment.provider_order_id.startswith("pending_"):
                    raise ValidationError(
                        "Payment setup is still in progress. Please try again shortly."
                    )

                return latest_payment, {
                    "id": latest_payment.provider_order_id,
                }

            if latest_payment.status != Payment.PaymentStatus.FAILED:
                raise ValidationError(
                    "The previous payment attempt is not yet completed."
                )

        attempts = Payment.objects.filter(order=order).count()

        if attempts >= MAX_PAYMENT_ATTEMPTS:
            raise ValidationError(
                "Maximum payment attempts reached."
            )

        attempt_number = attempts + 1
        if order.payable_amount <= Decimal("0.00"):
            raise ValidationError("No payable amount remaining for Razorpay.")

        amount_in_paise = _amount_to_paise(order.payable_amount)

        if amount_in_paise <= 0:
            raise ValidationError("Invalid payment amount.")

        temporary_order_id = f"pending_{uuid4().hex}"

        payment = Payment.objects.create(
            order=order,
            attempt_number=attempt_number,
            provider=Payment.Provider.RAZORPAY,
            provider_order_id=temporary_order_id,
            amount=order.payable_amount,
            currency="INR",
            status=Payment.PaymentStatus.CREATED,
        )

        payment_id = payment.id
        order_number = order.order_number

    # Create Razorpay order outside the database transaction.
    try:
        client = get_razorpay_client()

        razorpay_order = client.order.create(
            data={
                "amount": amount_in_paise,
                "currency": "INR",
                "receipt": f"{order_number}-A{attempt_number}",
            }
        )

        actual_razorpay_order_id = razorpay_order.get("id")

        if not actual_razorpay_order_id:
            raise ValueError("Razorpay returned an invalid order ID.")

    except Exception:
        with transaction.atomic():
            failed_payment = (
                Payment.objects
                .select_for_update()
                .get(id=payment_id)
            )

            failed_payment.status = Payment.PaymentStatus.FAILED
            failed_payment.failure_reason = (
                "Unable to create Razorpay order."
            )
            failed_payment.save(
                update_fields=[
                    "status",
                    "failure_reason",
                    "updated_at",
                ]
            )

        raise ValidationError(
            "Unable to create payment with Razorpay. Please try again."
        )

    invalid_reason = None

    with transaction.atomic():
        order = (
            Order.objects
            .select_for_update()
            .get(id=order_id)
        )

        payment = (
            Payment.objects
            .select_for_update()
            .get(id=payment_id)
        )

        payment.provider_order_id = actual_razorpay_order_id

        if order.payment_status == Order.PaymentStatus.PAID:
            invalid_reason = "This order has already been paid."

        elif order.order_status == Order.OrderStatus.CANCELLED:
            invalid_reason = "This order has been cancelled."

        elif (
            not order.payment_expires_at
            or timezone.now() >= order.payment_expires_at
        ):
            invalid_reason = "Payment deadline has expired."

        if invalid_reason:
            payment.status = Payment.PaymentStatus.FAILED
            payment.failure_reason = invalid_reason

        payment.save(
            update_fields=[
                "provider_order_id",
                "status",
                "failure_reason",
                "updated_at",
            ]
        )

    if invalid_reason:
        raise ValidationError(invalid_reason)

    return payment, razorpay_order


def verify_razorpay_payment(
    *,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
):
    """
    Verify Razorpay signature and record the gateway transaction.
    """

    payment = _get_payment(razorpay_order_id)
    client = get_razorpay_client()

    try:
        client.utility.verify_payment_signature({
            "razorpay_order_id": razorpay_order_id,
            "razorpay_payment_id": razorpay_payment_id,
            "razorpay_signature": razorpay_signature,
        })
    except razorpay.errors.SignatureVerificationError:
        raise ValidationError("Invalid payment signature.")

    try:
        gateway_payment = client.payment.fetch(
            razorpay_payment_id
        )
    except Exception:
        raise ValidationError(
            "Unable to verify payment with Razorpay."
        )

    _validate_gateway_payment(
        gateway_payment,
        razorpay_order_id=razorpay_order_id,
        payment=payment,
    )

    gateway_status = gateway_payment.get("status")

    if gateway_status not in ["captured", "authorized"]:
        raise ValidationError(
            "Payment has not been captured yet."
        )

    authorization_pending = gateway_status == "authorized"

    with transaction.atomic():
        order = (
            Order.objects
            .select_for_update()
            .get(id=payment.order_id)
        )

        payment = (
            Payment.objects
            .select_for_update()
            .get(id=payment.id)
        )

        if payment.provider_order_id != razorpay_order_id:
            raise ValidationError("Payment order ID mismatch.")

        if payment.amount != order.payable_amount:
            raise ValidationError(
                "Payment amount does not match order payable amount."
            )

        transaction_status = (
            PaymentTransaction.TransactionStatus.AUTHORIZED
            if authorization_pending
            else PaymentTransaction.TransactionStatus.CAPTURED
        )

        payment_transaction, created = (
            PaymentTransaction.objects
            .select_for_update()
            .get_or_create(
                provider_payment_id=razorpay_payment_id,
                defaults={
                    "payment": payment,
                    "amount": payment.amount,
                    "currency": payment.currency,
                    "status": transaction_status,
                    "captured_at": (
                        None if authorization_pending else timezone.now()
                    ),
                },
            )
        )

        if payment_transaction.payment_id != payment.id:
            raise ValidationError(
                "This Razorpay payment ID is linked to another payment."
            )

        if (
            not created
            and payment_transaction.status
            == PaymentTransaction.TransactionStatus.CAPTURED
        ):
            return payment_transaction

        if authorization_pending:
            payment_transaction.status = (
                PaymentTransaction.TransactionStatus.AUTHORIZED
            )
            payment_transaction.save(
                update_fields=["status", "updated_at"]
            )

        else:
            payment_transaction.status = (
                PaymentTransaction.TransactionStatus.CAPTURED
            )
            payment_transaction.captured_at = timezone.now()
            payment_transaction.failure_reason = ""

            payment_transaction.save(
                update_fields=[
                    "status",
                    "captured_at",
                    "failure_reason",
                    "updated_at",
                ]
            )

            payment.status = Payment.PaymentStatus.CAPTURED
            payment.paid_at = payment_transaction.captured_at
            payment.failure_reason = ""

            payment.save(
                update_fields=[
                    "status",
                    "paid_at",
                    "failure_reason",
                    "updated_at",
                ]
            )

            another_capture_exists = (
                PaymentTransaction.objects
                .filter(
                    payment__order=order,
                    status=PaymentTransaction.TransactionStatus.CAPTURED,
                )
                .exclude(id=payment_transaction.id)
                .exists()
            )

            order_already_paid = order.payment_status in [
                Order.PaymentStatus.PAID,
                Order.PaymentStatus.REFUNDED,
            ]

            order_cancelled = (
                order.order_status == Order.OrderStatus.CANCELLED
            )

            if (
                order_cancelled
                or order_already_paid
                or another_capture_exists
            ):
                payment_transaction.refund_status = (
                    PaymentTransaction.RefundStatus.REVIEW_REQUIRED
                )
                payment_transaction.refund_reason = (
                    "Payment was captured, but the order was already "
                    "cancelled or another payment had already succeeded. "
                    "Admin refund review is required."
                )
                payment_transaction.save(
                    update_fields=[
                        "refund_status",
                        "refund_reason",
                        "updated_at",
                    ]
                )

                if order.payment_status not in [
                    Order.PaymentStatus.PAID,
                    Order.PaymentStatus.REFUNDED,
                ]:
                    order.payment_status = Order.PaymentStatus.PAID
                    order.save(
                        update_fields=[
                            "payment_status",
                            "updated_at",
                        ]
                    )

            else:
                order.payment_status = Order.PaymentStatus.PAID
                order.order_status = Order.OrderStatus.CONFIRMED
                order.save(
                    update_fields=[
                        "payment_status",
                        "order_status",
                        "updated_at",
                    ]
                )

                _redeem_reserved_coupon(order)

    if authorization_pending:
        raise ValidationError(
            "Payment is authorized but not captured yet."
        )

    return payment_transaction


def mark_razorpay_payment_failed(
    *,
    razorpay_order_id,
    razorpay_payment_id,
):
    """
    Record a gateway-confirmed failed transaction.
    Cancel the order after retries are exhausted or its deadline expires.
    """

    payment = _get_payment(razorpay_order_id)
    client = get_razorpay_client()

    try:
        gateway_payment = client.payment.fetch(
            razorpay_payment_id
        )
    except Exception:
        raise ValidationError(
            "Unable to fetch payment status from Razorpay."
        )

    _validate_gateway_payment(
        gateway_payment,
        razorpay_order_id=razorpay_order_id,
        payment=payment,
    )

    if gateway_payment.get("status") != "failed":
        raise ValidationError(
            "Razorpay has not confirmed this payment as failed."
        )

    failure_reason = (
        gateway_payment.get("error_description")
        or gateway_payment.get("error_reason")
        or "Payment failed."
    )

    order_id = payment.order_id
    should_cancel_order = False

    with transaction.atomic():
        order = (
            Order.objects
            .select_for_update()
            .get(id=order_id)
        )

        payment = (
            Payment.objects
            .select_for_update()
            .get(id=payment.id)
        )

        if payment.provider_order_id != razorpay_order_id:
            raise ValidationError("Payment order ID mismatch.")

        payment_transaction, created = (
            PaymentTransaction.objects
            .select_for_update()
            .get_or_create(
                provider_payment_id=razorpay_payment_id,
                defaults={
                    "payment": payment,
                    "amount": payment.amount,
                    "currency": payment.currency,
                    "status": PaymentTransaction.TransactionStatus.FAILED,
                    "failure_reason": failure_reason,
                },
            )
        )

        if payment_transaction.payment_id != payment.id:
            raise ValidationError(
                "This Razorpay payment ID is linked to another payment."
            )

        if (
            payment_transaction.status
            == PaymentTransaction.TransactionStatus.CAPTURED
        ):
            raise ValidationError(
                "A captured transaction cannot be marked as failed."
            )

        # Update existing CREATED/AUTHORIZED transaction to FAILED.
        if (
            created
            or payment_transaction.status
            != PaymentTransaction.TransactionStatus.FAILED
        ):
            payment_transaction.status = (
                PaymentTransaction.TransactionStatus.FAILED
            )
            payment_transaction.failure_reason = failure_reason
            payment_transaction.save(
                update_fields=[
                    "status",
                    "failure_reason",
                    "updated_at",
                ]
            )

        captured_exists = (
            PaymentTransaction.objects
            .filter(
                payment=payment,
                status=PaymentTransaction.TransactionStatus.CAPTURED,
            )
            .exists()
        )

        if not captured_exists:
            payment.status = Payment.PaymentStatus.FAILED
            payment.failure_reason = failure_reason
            payment.save(
                update_fields=[
                    "status",
                    "failure_reason",
                    "updated_at",
                ]
            )

        attempts = Payment.objects.filter(order=order).count()

        deadline_expired = (
            not order.payment_expires_at
            or timezone.now() >= order.payment_expires_at
        )

        should_cancel_order = (
            attempts >= MAX_PAYMENT_ATTEMPTS
            or deadline_expired
        )

    # Cancellation happens after the payment transaction commits.
    if should_cancel_order:
        current_order = Order.objects.get(id=order_id)

        if (
            current_order.payment_status not in [
                Order.PaymentStatus.PAID,
                Order.PaymentStatus.REFUNDED,
            ]
            and current_order.order_status != Order.OrderStatus.CANCELLED
        ):
            try:
                cancel_order(
                    user=current_order.user,
                    order_id=current_order.id,
                    cancellation_reason=(
                        "Razorpay payment failed: retry limit reached "
                        "or payment deadline expired."
                    ),
                )

            except ValidationError:
                current_order.refresh_from_db()

                if (
                    current_order.payment_status not in [
                        Order.PaymentStatus.PAID,
                        Order.PaymentStatus.REFUNDED,
                    ]
                    and current_order.order_status
                    != Order.OrderStatus.CANCELLED
                ):
                    raise

    return payment_transaction


def ensure_razorpay_order_cancellable(order):
    """
    Verify with Razorpay that no active, authorized, captured, or refunded
    payment exists on any real provider order ID before allowing cancellation.
    Fails closed on unknown statuses or gateway errors.
    """
    if order.payment_method != Order.PaymentMethod.RAZORPAY:
        return

    provider_order_ids = list(
        Payment.objects
        .filter(order=order, provider=Payment.Provider.RAZORPAY)
        .exclude(provider_order_id__startswith="pending_")
        .values_list("provider_order_id", flat=True)
    )

    if not provider_order_ids:
        return

    client = get_razorpay_client()

    for provider_order_id in provider_order_ids:
        try:
            gateway_response = client.order.payments(provider_order_id)
        except Exception as exc:
            raise ValidationError(
                "Unable to verify Razorpay payment status. Please try again."
            ) from exc

        if not isinstance(gateway_response, dict) or not isinstance(
            gateway_response.get("items"), list
        ):
            raise ValidationError(
                "Unable to verify Razorpay payment status. Please try again."
            )

        for gateway_payment in gateway_response["items"]:
            if not isinstance(gateway_payment, dict):
                raise ValidationError(
                    "Unable to verify Razorpay payment status. Please try again."
                )

            gateway_status = gateway_payment.get("status")

            if gateway_status == "failed":
                continue

            if gateway_status in {"created", "authorized", "captured"}:
                raise ValidationError(
                    "A Razorpay payment attempt is already in progress or completed for this order."
                )

            if gateway_status == "refunded":
                raise ValidationError(
                    "This order has a refunded Razorpay payment and requires manual reconciliation."
                )

            raise ValidationError(
                "Unable to verify Razorpay payment status. Please try again."
            )
