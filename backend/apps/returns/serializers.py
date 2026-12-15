from rest_framework import serializers

from .models import Refund, ReturnRequest


class CustomerReturnCreateSerializer(serializers.Serializer):
    order_item_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1)
    reason_category = serializers.ChoiceField(
        choices=ReturnRequest.ReasonCategory.choices,
    )
    reason = serializers.CharField(
        allow_blank=False,
        trim_whitespace=True,
        max_length=2000,
    )

    def validate_reason(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Return reason cannot be blank.")
        return cleaned


class CustomerReturnRequestSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(
        source="order.order_number",
        read_only=True,
    )
    product_name = serializers.CharField(
        source="order_item.product_name",
        read_only=True,
    )
    product_sku = serializers.CharField(
        source="order_item.product_sku",
        read_only=True,
    )
    size = serializers.CharField(
        source="order_item.size",
        read_only=True,
    )
    color = serializers.CharField(
        source="order_item.color",
        read_only=True,
    )
    rejection_reason = serializers.SerializerMethodField()

    class Meta:
        model = ReturnRequest
        fields = [
            "id",
            "order",
            "order_number",
            "order_item",
            "product_variant",
            "product_name",
            "product_sku",
            "size",
            "color",
            "quantity",
            "reason_category",
            "reason",
            "status",
            "inspection_status",
            "rejection_reason",
            "refund_amount",
            "received_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_rejection_reason(self, obj):
        if obj.status == ReturnRequest.Status.REJECTED:
            return obj.inspection_notes
        return ""


class AdminReturnRejectSerializer(serializers.Serializer):
    rejection_reason = serializers.CharField(
        allow_blank=False,
        trim_whitespace=True,
        max_length=2000,
    )

    def validate_rejection_reason(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Rejection reason cannot be blank.")
        return cleaned


class AdminReturnInspectSerializer(serializers.Serializer):
    inspection_status = serializers.ChoiceField(
        choices=[
            (ReturnRequest.InspectionStatus.RESTOCKABLE, "Restockable"),
            (ReturnRequest.InspectionStatus.NON_RESTOCKABLE, "Non-Restockable"),
        ]
    )
    inspection_notes = serializers.CharField(
        allow_blank=False,
        trim_whitespace=True,
        max_length=2000,
    )

    def validate_inspection_notes(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Inspection notes cannot be blank.")
        return cleaned


class AdminRefundSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Refund
        fields = [
            "id",
            "amount",
            "method",
            "status",
            "wallet_transaction",
            "processed_by",
            "processed_at",
            "created_at",
        ]
        read_only_fields = fields


class AdminReturnRequestSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source="order.order_number", read_only=True)
    order_status = serializers.CharField(source="order.order_status", read_only=True)
    payment_method = serializers.CharField(source="order.payment_method", read_only=True)
    payment_status = serializers.CharField(source="order.payment_status", read_only=True)

    customer_name = serializers.SerializerMethodField()
    customer_username = serializers.CharField(source="user.username", read_only=True)
    customer_email = serializers.EmailField(source="user.email", read_only=True)

    product_id = serializers.IntegerField(source="order_item.product_id", read_only=True)
    product_name = serializers.CharField(source="order_item.product_name", read_only=True)
    product_sku = serializers.CharField(source="order_item.product_sku", read_only=True)
    size = serializers.CharField(source="order_item.size", read_only=True)
    color = serializers.CharField(source="order_item.color", read_only=True)
    ordered_quantity = serializers.IntegerField(source="order_item.quantity", read_only=True)
    unit_price = serializers.DecimalField(
        source="order_item.unit_price",
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )

    reviewed_by_username = serializers.CharField(
        source="reviewed_by.username",
        read_only=True,
        allow_null=True,
    )
    rejection_reason = serializers.SerializerMethodField()
    refund = AdminRefundSummarySerializer(read_only=True, allow_null=True)

    class Meta:
        model = ReturnRequest
        fields = [
            "id",
            "order",
            "order_number",
            "order_status",
            "payment_method",
            "payment_status",
            "order_item",
            "product_variant",
            "product_id",
            "product_name",
            "product_sku",
            "size",
            "color",
            "ordered_quantity",
            "unit_price",
            "user",
            "customer_name",
            "customer_username",
            "customer_email",
            "quantity",
            "reason_category",
            "reason",
            "status",
            "inspection_status",
            "inspection_notes",
            "rejection_reason",
            "stock_restored",
            "refund_amount",
            "refund",
            "reviewed_by",
            "reviewed_by_username",
            "reviewed_at",
            "received_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_customer_name(self, obj):
        full_name = f"{obj.user.first_name} {obj.user.last_name}".strip()
        return full_name or obj.user.username

    def get_rejection_reason(self, obj):
        if obj.status == ReturnRequest.Status.REJECTED:
            return obj.inspection_notes
        return ""
