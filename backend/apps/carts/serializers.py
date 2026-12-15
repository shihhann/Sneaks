
from decimal import Decimal

from rest_framework import serializers

from apps.products.models import ProductVariant
from .models import Cart, CartItem

MAX_CART_ITEM_QUANTITY = 10


class AddToCartSerializer(serializers.Serializer):
    variant_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(
        min_value=1,
        max_value=MAX_CART_ITEM_QUANTITY,
        default=1,
    )

    def validate(self, attrs):
        variant_id = attrs["variant_id"]
        quantity = attrs["quantity"]

        variant = (
            ProductVariant.objects
            .select_related(
                "product",
                "product__brand",
                "product__category",
            )
            .filter(id=variant_id)
            .first()
        )

        if not variant:
            raise serializers.ValidationError({
                "variant_id": "Selected product variant does not exist."
            })

        product = variant.product

        if (
            not variant.is_active
            or not product.is_active
            or product.is_deleted
            or not product.brand.is_active
            or not product.category.is_active
            or product.category.is_deleted
        ):
            raise serializers.ValidationError({
                "variant_id": "This product is currently unavailable."
            })

        available_stock = variant.stock_quantity

        if available_stock <= 0:
            raise serializers.ValidationError({
                "quantity": "This product is currently out of stock."
            })

        user = self.context["request"].user

        existing_item = CartItem.objects.filter(
            cart__user=user,
            product_variant=variant,
        ).first()

        existing_quantity = (
            existing_item.quantity if existing_item else 0
        )

        if existing_quantity + quantity > MAX_CART_ITEM_QUANTITY:
            raise serializers.ValidationError({
                "quantity": (
                    f"You can add at most {MAX_CART_ITEM_QUANTITY} units of a single "
                    f"item (you already have {existing_quantity} in your cart)."
                )
            })

        if existing_quantity + quantity > available_stock:
            raise serializers.ValidationError({
                "quantity": (
                    f"Only {available_stock} unit(s) are available. "
                    f"You already have {existing_quantity} in your cart."
                )
            })

        attrs["variant"] = variant
        return attrs


class UpdateCartItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = CartItem
        fields = ["quantity"]

    def validate_quantity(self, value):
        if value < 1:
            raise serializers.ValidationError(
                "Quantity must be at least 1."
            )

        if value > MAX_CART_ITEM_QUANTITY:
            raise serializers.ValidationError(
                f"Maximum allowed quantity per item is {MAX_CART_ITEM_QUANTITY}."
            )

        variant = self.instance.product_variant

        available_stock = variant.stock_quantity

        # Allow reducing an existing quantity even if stock
        # has fallen below the quantity already in the cart.
        if (
            value > self.instance.quantity
            and value > available_stock
        ):
            raise serializers.ValidationError(
                f"Only {available_stock} unit(s) are currently available."
            )

        return value


class CartItemSerializer(serializers.ModelSerializer):
    product = serializers.SerializerMethodField()
    variant = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    unit_price = serializers.SerializerMethodField()
    line_total = serializers.SerializerMethodField()
    available_stock = serializers.SerializerMethodField()
    is_available = serializers.SerializerMethodField()
    availability_message = serializers.SerializerMethodField()

    class Meta:
        model = CartItem
        fields = [
            "id",
            "product",
            "variant",
            "image",
            "quantity",
            "unit_price",
            "line_total",
            "available_stock",
            "is_available",
            "availability_message",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_product(self, item):
        product = item.product_variant.product

        return {
            "id": product.id,
            "name": product.name,
            "slug": product.slug,
            "brand_name": product.brand.name,
        }

    def get_variant(self, item):
        variant = item.product_variant

        return {
            "id": variant.id,
            "size": variant.size,
            "color": variant.color,
            "color_code": variant.color_code,
        }

    def get_image(self, item):
        product = item.product_variant.product
        selected_color = item.product_variant.color
        images = product.images.all()

        image = next(
            (
                image
                for image in images
                if image.color
                and image.color.casefold() == selected_color.casefold()
            ),
            None,
        )

        if not image:
            image = next(
                (image for image in images if image.is_primary),
                None,
            )

        if not image or not image.image:
            return None

        request = self.context.get("request")
        image_url = image.image.url

        if request:
            return request.build_absolute_uri(image_url)

        return image_url

    def get_unit_price(self, item):
        return item.product_variant.product.price

    def get_line_total(self, item):
        return (
            item.product_variant.product.price * item.quantity
        )

    def get_available_stock(self, item):
        variant = item.product_variant
        return variant.stock_quantity

    def _is_item_available(self, item):
        variant = item.product_variant
        product = variant.product

        return (
            variant.is_active
            and product.is_active
            and not product.is_deleted
            and product.brand.is_active
            and product.category.is_active
            and not product.category.is_deleted
            and self.get_available_stock(item) >= item.quantity
        )

    def get_is_available(self, item):
        return self._is_item_available(item)

    def get_availability_message(self, item):
        if self._is_item_available(item):
            return None

        variant = item.product_variant
        product = variant.product

        if product.is_deleted or not product.is_active:
            return "This product is currently unavailable."

        if (
            not product.brand.is_active
            or not product.category.is_active
            or product.category.is_deleted
        ):
            return "This product is currently unavailable."

        if not variant.is_active:
            return "This product variant is currently unavailable."

        available_stock = self.get_available_stock(item)

        if available_stock <= 0:
            return "This product is out of stock."

        return (
            f"Only {available_stock} unit(s) are currently available. "
            "Please update the quantity."
        )


class CartSerializer(serializers.ModelSerializer):
    items = CartItemSerializer(many=True, read_only=True)
    summary = serializers.SerializerMethodField()

    class Meta:
        model = Cart
        fields = [
            "id",
            "items",
            "summary",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_summary(self, cart):
        items = list(cart.items.all())
        item_serializer = CartItemSerializer(context=self.context)
        total_items = sum(item.quantity for item in items)
        available_items = [item for item in items if item_serializer._is_item_available(item)]
        unavailable_items = len(items) - len(available_items)
        subtotal = sum(
            (
                item.product_variant.product.price * item.quantity
                for item in available_items
            ),
            Decimal("0.00"),
        )

        return {
            "total_items": total_items,
            "subtotal": subtotal,
            "unavailable_items": unavailable_items,
        }
