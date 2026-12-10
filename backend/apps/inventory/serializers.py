
from rest_framework import serializers

from apps.products.models import ProductVariant
from .models import InventoryStockAdjustment

class InventoryStockAdjustmentCreateSerializer(serializers.ModelSerializer):

    product_variant = serializers.PrimaryKeyRelatedField(
        queryset=ProductVariant.objects.all()
    )

    class Meta:
        model = InventoryStockAdjustment
        fields = [
            "product_variant",
            "adjustment_type",
            "quantity",
            "reason",
            "idempotency_key",
        ]

    def validate_quantity(self, value):
        if value < 1:
            raise serializers.ValidationError(
                "Adjustment quantity must be at least 1."
            )
        return value

    def validate_reason(self, value):
        value = value.strip()

        if not value:
            raise serializers.ValidationError(
                "Adjustment reason is required."
            )

        return value


class InventoryStockAdjustmentSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(
        source="product_variant.product.name",
        read_only=True,
    )
    sku = serializers.CharField(
        source="product_variant.sku",
        read_only=True,
    )
    adjusted_by_email = serializers.CharField(
        source="adjusted_by.email",
        read_only=True,
        allow_null=True,
    )

    class Meta:
        model = InventoryStockAdjustment
        fields = [
            "id",
            "product_variant",
            "product_name",
            "sku",
            "order",
            "adjustment_type",
            "source",
            "quantity",
            "stock_before",
            "stock_after",
            "reason",
            "idempotency_key",
            "adjusted_by_email",
            "created_at",
        ]
        read_only_fields = fields
