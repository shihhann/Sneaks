
from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework import status

from apps.accounts.permissions import IsCustomerRole
from apps.orders.models import Order

from .models import Payment
from .services import (
    create_razorpay_payment,
    verify_razorpay_payment,
    mark_razorpay_payment_failed,
    MAX_PAYMENT_ATTEMPTS,
)


def _parse_strict_positive_int(raw_value):
    if isinstance(raw_value, (bool, float, dict, list)):
        return None
    if isinstance(raw_value, int):
        return raw_value if raw_value > 0 else None
    if isinstance(raw_value, str):
        text = raw_value.strip()
        if not text.isdigit():
            return None
        parsed = int(text)
        return parsed if parsed > 0 else None
    return None


def _parse_non_empty_string(raw_value):
    if not isinstance(raw_value, str):
        return None
    stripped = raw_value.strip()
    return stripped if stripped else None


class CreateRazorpayPaymentView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]

    def post(self, request):
        raw_order_id = request.data.get("order_id")

        if raw_order_id is None or (isinstance(raw_order_id, str) and not raw_order_id.strip()):
            return Response(
                {"detail": "order_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        order_id = _parse_strict_positive_int(raw_order_id)
        if order_id is None:
            return Response(
                {"detail": "Invalid order_id."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Ensure the order belongs to the logged-in customer.
        order = get_object_or_404(
            Order,
            id=order_id,
            user=request.user,
        )

        try:
            payment, razorpay_order = create_razorpay_payment(
                order_id=order.id,
            )

        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "payment_id": payment.id,
                "razorpay_order_id": razorpay_order["id"],
                "razorpay_key_id": settings.RAZORPAY_KEY_ID,
                "amount": int(payment.amount * 100),
                "currency": payment.currency,
                "order_id": order.id,
                "attempt_number": payment.attempt_number,
                "attempts_remaining": max(
                    0,
                    MAX_PAYMENT_ATTEMPTS - payment.attempt_number,
                ),
            },
            status=status.HTTP_201_CREATED,
        )


class VerifyRazorpayPaymentView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]

    def post(self, request):
        razorpay_order_id = _parse_non_empty_string(
            request.data.get("razorpay_order_id")
        )
        razorpay_payment_id = _parse_non_empty_string(
            request.data.get("razorpay_payment_id")
        )
        razorpay_signature = _parse_non_empty_string(
            request.data.get("razorpay_signature")
        )

        if not all([
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
        ]):
            return Response(
                {
                    "detail": (
                        "All payment verification fields are required and must be valid strings."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Ensure this payment belongs to the logged-in customer.
        get_object_or_404(
            Payment,
            provider_order_id=razorpay_order_id,
            order__user=request.user,
        )

        try:
            payment_transaction = verify_razorpay_payment(
                razorpay_order_id=razorpay_order_id,
                razorpay_payment_id=razorpay_payment_id,
                razorpay_signature=razorpay_signature,
            )

        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # PaymentTransaction belongs to a parent Payment.
        payment = Payment.objects.get(
            id=payment_transaction.payment_id
        )

        order = Order.objects.get(
            id=payment.order_id
        )

        refund_review_required = (
            payment_transaction.refund_status
            == payment_transaction.RefundStatus.REVIEW_REQUIRED
        )

        if refund_review_required:
            message = (
                "Payment captured successfully. "
                "Manual refund review is required."
            )
        else:
            message = "Payment verified successfully."

        return Response(
            {
                "message": message,
                "payment_id": payment.id,
                "transaction_id": payment_transaction.id,
                "razorpay_payment_id": (
                    payment_transaction.provider_payment_id
                ),
                "payment_status": payment.status,
                "transaction_status": payment_transaction.status,
                "order_id": order.id,
                "order_payment_status": order.payment_status,
                "order_status": order.order_status,
                "refund_status": payment_transaction.refund_status,
                "refund_review_required": refund_review_required,
            },
            status=status.HTTP_200_OK,
        )


class RazorpayPaymentFailureView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]

    def post(self, request):
        razorpay_order_id = _parse_non_empty_string(
            request.data.get("razorpay_order_id")
        )
        razorpay_payment_id = _parse_non_empty_string(
            request.data.get("razorpay_payment_id")
        )

        if not razorpay_order_id or not razorpay_payment_id:
            return Response(
                {
                    "detail": (
                        "Both Razorpay IDs are required and must be valid strings."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Ensure payment belongs to the logged-in customer.
        get_object_or_404(
            Payment,
            provider_order_id=razorpay_order_id,
            order__user=request.user,
        )

        try:
            payment_transaction = mark_razorpay_payment_failed(
                razorpay_order_id=razorpay_order_id,
                razorpay_payment_id=razorpay_payment_id,
            )

        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Get the parent Payment.
        payment = Payment.objects.get(
            id=payment_transaction.payment_id
        )

        # Get the latest order state.
        order = Order.objects.get(
            id=payment.order_id
        )

        attempts_used = Payment.objects.filter(
            order=order
        ).count()

        deadline_valid = (
            order.payment_expires_at is not None
            and timezone.now() < order.payment_expires_at
        )

        retry_allowed = (
            order.payment_status == Order.PaymentStatus.PENDING
            and order.order_status != Order.OrderStatus.CANCELLED
            and attempts_used < MAX_PAYMENT_ATTEMPTS
            and deadline_valid
        )

        return Response(
            {
                "message": "Payment failure verified.",
                "payment_id": payment.id,
                "transaction_id": payment_transaction.id,
                "razorpay_payment_id": (
                    payment_transaction.provider_payment_id
                ),
                "payment_status": payment.status,
                "transaction_status": payment_transaction.status,
                "order_id": order.id,
                "order_status": order.order_status,
                "order_payment_status": order.payment_status,
                "attempts_used": attempts_used,
                "attempts_remaining": max(
                    0,
                    MAX_PAYMENT_ATTEMPTS - attempts_used,
                ),
                "retry_allowed": retry_allowed,
            },
            status=status.HTTP_200_OK,
        )
