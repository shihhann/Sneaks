from decimal import Decimal

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q


class ReturnRequest(models.Model):
   
    class ReasonCategory(models.TextChoices):
        SIZE_FIT = "size_fit", "Size / Fit Issue"
        WRONG_ITEM = "wrong_item", "Wrong Item Received"
        DAMAGED_DEFECTIVE = "damaged_defective", "Damaged / Defective"
        OTHER = "other", "Other"

    class Status(models.TextChoices):
        REQUESTED = "requested", "Requested"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        CANCELLED = "cancelled", "Cancelled"
        RECEIVED = "received", "Received"
        REFUNDED = "refunded", "Refunded"

    class InspectionStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        RESTOCKABLE = "restockable", "Restockable"
        NON_RESTOCKABLE = "non_restockable", "Non-Restockable"

    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.PROTECT,
        related_name="return_requests",
    )

    order_item = models.ForeignKey(
        "orders.OrderItem",
        on_delete=models.PROTECT,
        related_name="return_requests",
    )

    product_variant = models.ForeignKey(
        "products.ProductVariant",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="return_requests",
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="return_requests",
    )

    quantity = models.PositiveIntegerField(
        validators=[MinValueValidator(1)],
    )

    reason_category = models.CharField(
        max_length=30,
        choices=ReasonCategory.choices,
    )

    reason = models.TextField()

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.REQUESTED,
    )

    inspection_status = models.CharField(
        max_length=20,
        choices=InspectionStatus.choices,
        default=InspectionStatus.PENDING,
    )

    inspection_notes = models.TextField(blank=True)
    stock_restored = models.BooleanField(default=False)

    refund_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(0)],
    )

    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_return_requests",
    )

    reviewed_at = models.DateTimeField(null=True, blank=True)
    received_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "return_requests"
        ordering = ["-created_at"]

        constraints = [
            models.CheckConstraint(
                condition=Q(quantity__gte=1),
                name="return_request_quantity_positive",
            ),
            models.CheckConstraint(
                condition=Q(refund_amount__gte=0),
                name="return_request_refund_amount_non_negative",
            ),
        ]

        indexes = [
            models.Index(fields=["order", "status"]),
            models.Index(fields=["order_item", "status"]),
            models.Index(fields=["user", "created_at"]),
            models.Index(fields=["status", "created_at"]),
        ]

    def __str__(self):
        return f"ReturnRequest #{self.id} - Order {self.order_id} ({self.status})"


class Refund(models.Model):

    class Method(models.TextChoices):
        WALLET = "wallet", "Sneaks Wallet"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"

    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.PROTECT,
        related_name="refunds",
    )

    return_request = models.OneToOneField(
        ReturnRequest,
        on_delete=models.PROTECT,
        related_name="refund",
    )

    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )

    method = models.CharField(
        max_length=20,
        choices=Method.choices,
        default=Method.WALLET,
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )

    wallet_transaction = models.OneToOneField(
        "wallets.WalletTransaction",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="refund",
    )

    notes = models.TextField(blank=True)

    processed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="processed_refunds",
    )

    processed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "refunds"
        ordering = ["-created_at"]

        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=0),
                name="refund_amount_positive",
            ),
        ]

    def __str__(self):
        return f"Refund #{self.id} - {self.amount} ({self.status})"
