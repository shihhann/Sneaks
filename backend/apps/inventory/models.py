import uuid

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models

from apps.products.models import ProductVariant


class InventoryStockAdjustment(models.Model):

    class AdjustmentType(models.TextChoices):
        INCREASE = "increase", "Increase"
        DECREASE = "decrease", "Decrease"

    class Source(models.TextChoices):
        MANUAL = "manual", "Manual Adjustment"
        ORDER_PLACED = "order_placed", "Order Placed"
        CUSTOMER_CANCELLATION = (
            "customer_cancellation",
            "Customer Cancellation",
        )
        ADMIN_CANCELLATION = (
            "admin_cancellation",
            "Admin Cancellation",
        )
        ADMIN_REACTIVATION = (
            "admin_reactivation",
            "Admin Reactivation",
        )
        RETURN_RESTOCK = (
            "return_restock",
            "Return Restock",
        )

    product_variant = models.ForeignKey(
        ProductVariant,
        on_delete=models.PROTECT,
        related_name="stock_adjustments",
    )

    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="inventory_adjustments",
    )

    adjustment_type = models.CharField(
        max_length=20,
        choices=AdjustmentType.choices,
    )

    source = models.CharField(
        max_length=30,
        choices=Source.choices,
        default=Source.MANUAL,
    )

    quantity = models.PositiveIntegerField(
        validators=[MinValueValidator(1)],
    )

    stock_before = models.PositiveIntegerField()
    stock_after = models.PositiveIntegerField()

    reason = models.CharField(max_length=255)

    idempotency_key = models.UUIDField(unique=True)

    adjusted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="inventory_adjustments",
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "inventory_stock_adjustments"
        ordering = ["-created_at"]

    def __str__(self):
        return (
            f"{self.product_variant.sku} - "
            f"{self.adjustment_type} - {self.quantity}"
        )