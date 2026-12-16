
from django.db import transaction
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsCustomerRole
from apps.products.models import ProductVariant
from apps.wishlists.models import WishlistItem

from .models import Cart, CartItem
from .serializers import (
    AddToCartSerializer,
    UpdateCartItemSerializer,
    CartItemSerializer,
    CartSerializer,
    MAX_CART_ITEM_QUANTITY,
)

#cart functions 
def get_customer_cart(user, create=False):
    if create:
        cart, _ = Cart.objects.get_or_create(user=user)
        return cart

    return Cart.objects.filter(user=user).first()


def get_cart_queryset():
    return Cart.objects.prefetch_related(
        Prefetch(
            "items",
            queryset=CartItem.objects.select_related(
                "product_variant",
                "product_variant__product",
                "product_variant__product__brand",
                "product_variant__product__category",
            ).prefetch_related(
                "product_variant__product__images",
            ).order_by("-created_at"),
        )
    )


def serialize_cart(cart, request):
    serializer = CartSerializer(
        cart,
        context={"request": request},
    )
    return serializer.data


def empty_cart_response():
    return {
        "id": None,
        "items": [],
        "summary": {
            "total_items": 0,
            "subtotal": "0.00",
            "unavailable_items": 0,
        },
    }


def validate_variant_availability(variant):
    product = variant.product

    if (
        not variant.is_active
        or not product.is_active
        or product.is_deleted
        or not product.brand.is_active
        or not product.category.is_active
        or product.category.is_deleted
    ):
        raise ValidationError({
            "variant_id": "This product is currently unavailable."
        })

    available_stock = variant.stock_quantity

    if available_stock <= 0:
        raise ValidationError({
            "quantity": "This product is currently out of stock."
        })

    return available_stock


# cart view
class CartView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]

    def get(self, request):
        cart = get_customer_cart(request.user)

        if not cart:
            return Response(empty_cart_response())

        cart = get_object_or_404(
            get_cart_queryset(),
            id=cart.id,
            user=request.user,
        )

        return Response(
            serialize_cart(cart, request)
        )

    def delete(self, request):
        with transaction.atomic():
            cart = (
                Cart.objects
                .select_for_update()
                .filter(user=request.user)
                .first()
            )

            if cart:
                CartItem.objects.filter(cart=cart).delete()

        cart = get_customer_cart(request.user)

        if not cart:
            return Response(empty_cart_response())

        cart = get_object_or_404(
            get_cart_queryset(),
            id=cart.id,
            user=request.user,
        )

        return Response(
            serialize_cart(cart, request)
        )


#Add item to cart
class CartItemListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]

    def post(self, request):
        serializer = AddToCartSerializer(
            data=request.data,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)

        variant_id = serializer.validated_data["variant_id"]
        requested_quantity = serializer.validated_data["quantity"]

        with transaction.atomic():
            # Get or create and lock the customer's cart.
            cart = Cart.objects.get_or_create(
                user=request.user,
            )[0]

            cart = Cart.objects.select_for_update().get(
                id=cart.id,
                user=request.user,
            )

            # Lock and re-fetch the variant to validate current stock.
            variant = get_object_or_404(
                ProductVariant.objects.select_for_update().select_related(
                    "product",
                    "product__brand",
                    "product__category",
                ),
                id=variant_id,
            )

            available_stock = validate_variant_availability(
                variant
            )

            # Lock an existing matching cart item, if present.
            cart_item = (
                CartItem.objects
                .select_for_update()
                .filter(
                    cart=cart,
                    product_variant=variant,
                )
                .first()
            )

            existing_quantity = (
                cart_item.quantity if cart_item else 0
            )

            new_quantity = (
                existing_quantity + requested_quantity
            )

            if new_quantity > MAX_CART_ITEM_QUANTITY:
                raise ValidationError({
                    "quantity": (
                        f"You can add at most {MAX_CART_ITEM_QUANTITY} units of a single "
                        f"item (you already have {existing_quantity} in your cart)."
                    )
                })

            if new_quantity > available_stock:
                raise ValidationError({
                    "quantity": (
                        f"Only {available_stock} unit(s) are available. "
                        f"You already have {existing_quantity} "
                        "in your cart."
                    )
                })

            if cart_item:
                cart_item.quantity = new_quantity
                cart_item.save(
                    update_fields=["quantity", "updated_at"]
                )
            else:
                CartItem.objects.create(
                    cart=cart,
                    product_variant=variant,
                    quantity=requested_quantity,
                )

            WishlistItem.objects.filter(
                wishlist__user=request.user,
                product_variant=variant,
            ).delete()

        cart = get_object_or_404(
            get_cart_queryset(),
            id=cart.id,
            user=request.user,
        )

        response_status = (
            status.HTTP_200_OK
            if existing_quantity
            else status.HTTP_201_CREATED
        )

        return Response(
            serialize_cart(cart, request),
            status=response_status,
        )


# update or remove cart items
class CartItemDetailView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]

    def get_cart_item(self, request, item_id):
        return get_object_or_404(
            CartItem.objects.select_related(
                "cart",
                "product_variant",
                "product_variant__product",
                "product_variant__product__brand",
                "product_variant__product__category",
            ),
            id=item_id,
            cart__user=request.user,
        )

    def patch(self, request, item_id):
        # Initial lookup is restricted to the current customer's cart.
        item = self.get_cart_item(request, item_id)

        serializer = UpdateCartItemSerializer(
            item,
            data=request.data,
            partial=True,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)

        requested_quantity = serializer.validated_data["quantity"]

        with transaction.atomic():
            # Lock cart first, then item and variant.
            cart = get_object_or_404(
                Cart.objects.select_for_update(),
                id=item.cart_id,
                user=request.user,
            )

            cart_item = get_object_or_404(
                CartItem.objects.select_for_update().select_related(
                    "product_variant",
                    "product_variant__product",
                    "product_variant__product__brand",
                    "product_variant__product__category",
                ),
                id=item_id,
                cart=cart,
            )

            variant = get_object_or_404(
                ProductVariant.objects.select_for_update().select_related(
                    "product",
                    "product__brand",
                    "product__category",
                ),
                id=cart_item.product_variant_id,
            )

            # Increasing quantity requires a currently available product.
            # Reducing quantity remains allowed for unavailable items.
            if requested_quantity > cart_item.quantity:
                available_stock = validate_variant_availability(
                    variant
                )

                if requested_quantity > available_stock:
                    raise ValidationError({
                        "quantity": (
                            f"Only {available_stock} unit(s) "
                            "are currently available."
                        )
                    })

            cart_item.quantity = requested_quantity
            cart_item.save(
                update_fields=["quantity", "updated_at"]
            )

        cart = get_object_or_404(
            get_cart_queryset(),
            id=cart.id,
            user=request.user,
        )

        return Response(
            serialize_cart(cart, request)
        )

    def delete(self, request, item_id):
        with transaction.atomic():
            item = get_object_or_404(
                CartItem.objects.select_related("cart"),
                id=item_id,
                cart__user=request.user,
            )

            cart = get_object_or_404(
                Cart.objects.select_for_update(),
                id=item.cart_id,
                user=request.user,
            )

            cart_item = get_object_or_404(
                CartItem.objects.select_for_update(),
                id=item_id,
                cart=cart,
            )

            cart_item.delete()

        cart = get_object_or_404(
            get_cart_queryset(),
            id=cart.id,
            user=request.user,
        )

        return Response(
            serialize_cart(cart, request)
        )
