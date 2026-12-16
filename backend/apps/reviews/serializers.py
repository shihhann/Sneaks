from rest_framework import serializers

from .models import ProductReview


def _get_display_name(user):
    full_name = f"{user.first_name} {user.last_name}".strip()
    return full_name or user.username


class PublicReviewSerializer(serializers.ModelSerializer):
    user_name = serializers.SerializerMethodField()
    is_verified_purchase = serializers.SerializerMethodField()

    class Meta:
        model = ProductReview
        fields = [
            "id",
            "product",
            "user_name",
            "rating",
            "title",
            "comment",
            "status",
            "is_verified_purchase",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_user_name(self, obj):
        return _get_display_name(obj.user)

    def get_is_verified_purchase(self, obj):
        return obj.order_item_id is not None


class CustomerReviewCreateSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    title = serializers.CharField(
        max_length=150,
        required=False,
        allow_blank=True,
        default="",
    )
    comment = serializers.CharField(trim_whitespace=True, max_length=2000)
    order_item = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
    )

    def validate_comment(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Review comment cannot be blank.")
        return cleaned


class CustomerReviewUpdateSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5, required=False)
    title = serializers.CharField(
        max_length=150,
        required=False,
        allow_blank=True,
    )
    comment = serializers.CharField(trim_whitespace=True, max_length=2000, required=False)

    def validate_comment(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Review comment cannot be blank.")
        return cleaned

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError(
                "Provide at least one field (rating, title, or comment) to update."
            )
        return attrs


class AdminReviewSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_slug = serializers.CharField(source="product.slug", read_only=True)
    customer_name = serializers.SerializerMethodField()
    customer_username = serializers.CharField(source="user.username", read_only=True)
    customer_email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = ProductReview
        fields = [
            "id",
            "product",
            "product_name",
            "product_slug",
            "user",
            "customer_name",
            "customer_username",
            "customer_email",
            "order_item",
            "rating",
            "title",
            "comment",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_customer_name(self, obj):
        return _get_display_name(obj.user)


class AdminReviewModerationSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ProductReview.Status.choices)
