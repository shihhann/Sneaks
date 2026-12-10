
from django.db import models
from django.core.validators import MinValueValidator


class Payment(models.Model):

    class Provider(models.TextChoices):
        RAZORPAY = "razorpay", "Razorpay"

    class PaymentStatus(models.TextChoices):
        CREATED = "created", "Created"
        CAPTURED = "captured", "Captured"
        FAILED = "failed", "Failed"
        REFUNDED = "refunded", "Refunded"

    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.PROTECT,
        related_name="payments",
    )

    attempt_number = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1)],
    )

    provider = models.CharField(
        max_length=20,
        choices=Provider.choices,
        default=Provider.RAZORPAY,
    )

    provider_order_id = models.CharField(
        max_length=100,
        unique=True,
    )

    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0)],
    )

    currency = models.CharField(
        max_length=3,
        default="INR",
    )

    status = models.CharField(
        max_length=20,
        choices=PaymentStatus.choices,
        default=PaymentStatus.CREATED,
    )

    failure_reason = models.TextField(blank=True)

    paid_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "payments"
        ordering = ["-created_at"]

        constraints = [
            models.UniqueConstraint(
                fields=["order", "attempt_number"],
                name="unique_order_payment_attempt",
            ),
            models.CheckConstraint(
                condition=models.Q(attempt_number__gte=1),
                name="payment_attempt_number_positive",
            ),
            models.CheckConstraint(
                condition=models.Q(amount__gte=0),
                name="payment_amount_non_negative",
            ),
        ]

        indexes = [
            models.Index(fields=["status"]),
            models.Index(fields=["created_at"]),
        ]

    def __str__(self):
        return (
            f"{self.order.order_number} - "
            f"Attempt {self.attempt_number}"
        )


class PaymentTransaction(models.Model):

    class TransactionStatus(models.TextChoices):
        CREATED = "created", "Created"
        AUTHORIZED = "authorized", "Authorized"
        CAPTURED = "captured", "Captured"
        FAILED = "failed", "Failed"
        REFUNDED = "refunded", "Refunded"

    class RefundStatus(models.TextChoices):
        NOT_REQUIRED = "not_required", "Not Required"
        REVIEW_REQUIRED = "review_required", "Review Required"
        INITIATED = "initiated", "Initiated"
        PROCESSED = "processed", "Processed"
        FAILED = "failed", "Failed"

    payment = models.ForeignKey(
        Payment,
        on_delete=models.PROTECT,
        related_name="transactions",
    )

    provider_payment_id = models.CharField(
        max_length=100,
        unique=True,
    )

    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0)],
    )

    currency = models.CharField(
        max_length=3,
        default="INR",
    )

    status = models.CharField(
        max_length=20,
        choices=TransactionStatus.choices,
    )

    failure_reason = models.TextField(blank=True)

    captured_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    refund_status = models.CharField(
        max_length=20,
        choices=RefundStatus.choices,
        default=RefundStatus.NOT_REQUIRED,
    )

    razorpay_refund_id = models.CharField(
        max_length=100,
        unique=True,
        null=True,
        blank=True,
        default=None,
    )

    refund_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
    )

    refund_reason = models.TextField(blank=True)

    refund_initiated_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    refunded_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "payment_transactions"
        ordering = ["-created_at"]

        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gte=0),
                name="payment_transaction_amount_non_negative",
            ),
        ]

        indexes = [
            models.Index(fields=["status"]),
            models.Index(fields=["refund_status"]),
            models.Index(fields=["created_at"]),
        ]

    def __str__(self):
        return (
            f"{self.payment.provider_order_id} - "
            f"{self.provider_payment_id}"
        )
