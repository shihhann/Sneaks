
from django.db import IntegrityError
from django.db.models.functions import Lower
from rest_framework import serializers

from .models import Coupon, CouponUsage


class CouponSerializer(serializers.ModelSerializer):

    class Meta:
        model = Coupon
        fields = [
            "id",
            "code",
            "discount_type",
            "discount_value",
            "minimum_order_amount",
            "maximum_discount_amount",
            "start_at",
            "expires_at",
            "usage_limit",
            "usage_count",
            "is_active",
            "is_deleted",
            "deleted_at",
            "created_by",
            "created_at",
            "updated_at",
        ]

        read_only_fields = [
            "id",
            "usage_count",
            "is_deleted",
            "deleted_at",
            "created_by",
            "created_at",
            "updated_at",
        ]

    def validate_usage_limit(self, value):
        if value is not None and value < 1:
            raise serializers.ValidationError(
                "Usage limit must be at least 1."
            )
        return value

    def validate_code(self, value):
        code = value.strip().upper()

        if not code:
            raise serializers.ValidationError(
                "Coupon code cannot be empty."
            )

        existing = Coupon.objects.annotate(
            normalized_code=Lower("code")
        ).filter(
            normalized_code=code.lower()
        )

        if self.instance:
            existing = existing.exclude(pk=self.instance.pk)

        if existing.exists():
            raise serializers.ValidationError(
                "This coupon code already exists."
            )

        return code

    def validate(self, attrs):
        discount_type = attrs.get(
            "discount_type",
            getattr(self.instance, "discount_type", None),
        )

        discount_value = attrs.get(
            "discount_value",
            getattr(self.instance, "discount_value", None),
        )

        start_at = attrs.get(
            "start_at",
            getattr(self.instance, "start_at", None),
        )

        expires_at = attrs.get(
            "expires_at",
            getattr(self.instance, "expires_at", None),
        )

        maximum_discount = attrs.get(
            "maximum_discount_amount",
            getattr(self.instance, "maximum_discount_amount", None),
        )

        if discount_type == Coupon.DiscountType.PERCENTAGE:
            if discount_value is not None and discount_value > 100:
                raise serializers.ValidationError({
                    "discount_value": "Percentage cannot exceed 100."
                })

        if (
            discount_type == Coupon.DiscountType.FIXED
            and maximum_discount is not None
        ):
            if "maximum_discount_amount" not in attrs and self.instance is not None:
                attrs["maximum_discount_amount"] = None
            else:
                raise serializers.ValidationError({
                    "maximum_discount_amount":
                        "Maximum discount is only applicable to percentage coupons."
                })

        if start_at and expires_at and expires_at <= start_at:
            raise serializers.ValidationError({
                "expires_at": "Expiry must be after the start date."
            })

        return attrs

    def create(self, validated_data):
        try:
            return super().create(validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"code": "This coupon code already exists."}
            ) from exc

    def update(self, instance, validated_data):
        try:
            return super().update(instance, validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"code": "This coupon code already exists."}
            ) from exc


class CouponUsageSerializer(serializers.ModelSerializer):

    coupon_code = serializers.CharField(
        source="coupon.code",
        read_only=True,
    )

    customer_email = serializers.EmailField(
        source="user.email",
        read_only=True,
    )

    order_number = serializers.CharField(
        source="order.order_number",
        read_only=True,
    )

    class Meta:
        model = CouponUsage
        fields = [
            "id",
            "coupon",
            "coupon_code",
            "user",
            "customer_email",
            "order",
            "order_number",
            "discount_amount",
            "status",
            "redeemed_at",
            "created_at",
            "updated_at",
        ]

        read_only_fields = fields
