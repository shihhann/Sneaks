from rest_framework import serializers
from django.core.files.storage import default_storage

from .models import Order,OrderItem

class OrderItemSerializer(serializers.ModelSerializer):
    product_image = serializers.SerializerMethodField()
    class Meta:
        model = OrderItem
        fields = [
            "id",
            "product",
            "product_variant",
            "product_name",
            "product_sku",
            "size",
            "color",
            "product_image",
            "quantity",
            "unit_price",
            "line_total",
            "created_at",
        ]
        read_only_fields = fields

    def get_product_image(self, obj):
        if not obj.product_image:
            return ""

        image_url = default_storage.url(obj.product_image)

        request = self.context.get("request")

        if request:
            return request.build_absolute_uri(image_url)

        return image_url


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "order_number",
            "order_status",
            'payment_method',
            "payment_status",
            "subtotal",
            "discount_amount",
            "shipping_fee",
            "tax_amount",
            "total_amount",
            "wallet_amount_used",
            "payable_amount",
            "shipping_full_name",
            "shipping_phone",
            "shipping_address_line_1",
            "shipping_address_line_2",
            "shipping_landmark",
            "shipping_city",
            "shipping_state",
            "shipping_postal_code",
            "shipping_country",
            "notes",
            "cancellation_reason",
            "cancelled_at",
            "placed_at",
            "payment_expires_at",
            "delivered_at",
            "created_at",
            "updated_at",
            "items",
        ]
        read_only_fields = fields



class PlaceOrderSerializer(serializers.Serializer):
    address_id = serializers.IntegerField(min_value=1)

    payment_method = serializers.ChoiceField(
        choices=Order.PaymentMethod.choices,
        default=Order.PaymentMethod.COD,
    )

    coupon_code = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=50,
        trim_whitespace=True,
    )

    use_wallet = serializers.BooleanField(
        default=False,
        required=False,
    )

    def validate_coupon_code(self, value):
        return value.strip().upper()


class CancelOrderSerializer(serializers.Serializer):
    cancellation_reason = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=1000,
    )

    def validate_cancellation_reason(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            return ""
        from apps.accounts.validators import reject_html_and_control_chars
        from django.core.exceptions import ValidationError as DjangoValidationError

        try:
            reject_html_and_control_chars(
                cleaned,
                field_label="Cancellation reason",
                allow_angle_brackets=True,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])
        return cleaned


class AdminOrderSerializer(OrderSerializer):
    customer_email = serializers.EmailField(
        source="user.email",
        read_only=True,
    )
    customer_username = serializers.CharField(
        source="user.username",
        read_only=True,
    )

    class Meta(OrderSerializer.Meta):
        fields = OrderSerializer.Meta.fields + [
            "customer_email",
            "customer_username",
        ]


class AdminOrderStatusUpdateSerializer(serializers.Serializer):
    order_status = serializers.ChoiceField(
        choices=Order.OrderStatus.choices,
    )
