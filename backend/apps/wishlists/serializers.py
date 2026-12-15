
from rest_framework import serializers

from apps.products.serializers import PublicProductCardSerializer

from .models import Wishlist, WishlistItem


class WishlistProductCardSerializer(PublicProductCardSerializer):
    primary_image = serializers.SerializerMethodField()

    def get_primary_image(self, product):
        variant = self.context.get("wishlist_variant")

        if not variant:
            return super().get_primary_image(product)

        images = list(product.images.all())

        # Prefer images assigned directly to the selected variant.
        variant_images = [
            image
            for image in images
            if image.product_variant_id == variant.id
        ]

        # Otherwise, use images assigned to the selected colour.
        color_images = [
            image
            for image in images
            if image.color
            and image.color.strip().casefold()
            == variant.color.strip().casefold()
        ]

        matching_images = variant_images or color_images

        primary_image = next(
            (
                image
                for image in matching_images
                if image.is_primary
            ),
            None,
        )

        if not primary_image and matching_images:
            primary_image = matching_images[0]

        # Fall back to the product's default primary image.
        if not primary_image:
            return super().get_primary_image(product)

        if not primary_image.image:
            return None

        request = self.context.get("request")
        image_url = primary_image.image.url

        if request:
            return request.build_absolute_uri(image_url)

        return image_url


class WishlistItemSerializer(serializers.ModelSerializer):
    product_variant = serializers.SerializerMethodField()

    class Meta:
        model = WishlistItem
        fields = [
            "id",
            "product_variant",
            "created_at",
        ]
        read_only_fields = fields

    def get_product_variant(self, wishlist_item):
        variant = wishlist_item.product_variant

        product_data = WishlistProductCardSerializer(
            variant.product,
            context={
                **self.context,
                "wishlist_variant": variant,
            },
        ).data

        return {
            "id": variant.id,
            "size": variant.size,
            "color": variant.color,
            "color_code": variant.color_code,
            "product": product_data,
        }


class WishlistSerializer(serializers.ModelSerializer):
    items = WishlistItemSerializer(many=True, read_only=True)

    class Meta:
        model = Wishlist
        fields = [
            "id",
            "items",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields
