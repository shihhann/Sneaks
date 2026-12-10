
from django.db import transaction
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404

from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsCustomerRole
from apps.products.models import Product
from .models import Wishlist, WishlistItem
from .serializers import WishlistSerializer


def get_customer_wishlist(user, create=False):
    if create:
        wishlist, _ = Wishlist.objects.get_or_create(user=user)
        return wishlist

    return Wishlist.objects.filter(user=user).first()


def get_wishlist_queryset():
    return Wishlist.objects.prefetch_related(
        Prefetch(
            "items",
            queryset=WishlistItem.objects.select_related(
                "product",
                "product__brand",
                "product__category",
            ).prefetch_related(
                "product__images",
            ).order_by("-created_at"),
        )
    )


def serialize_wishlist(wishlist, request):
    serializer = WishlistSerializer(
        wishlist,
        context={"request": request},
    )
    return serializer.data


def empty_wishlist_response():
    return {
        "id": None,
        "items": [],
        "created_at": None,
        "updated_at": None,
    }


def validate_product_availability(product):
    if (
        not product.is_active
        or product.is_deleted
        or not product.brand.is_active
        or not product.category.is_active
        or product.category.is_deleted
    ):
        raise ValidationError({
            "product_id": "This product is currently unavailable."
        })


class WishlistView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]

    def get(self, request):
        wishlist = get_customer_wishlist(request.user)

        if not wishlist:
            return Response(empty_wishlist_response())

        wishlist = get_object_or_404(
            get_wishlist_queryset(),
            id=wishlist.id,
            user=request.user,
        )

        return Response(
            serialize_wishlist(wishlist, request)
        )


class WishlistItemListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]

    def post(self, request):
        product_id = request.data.get("product_id")

        if product_id is None:
            raise ValidationError({
                "product_id": "This field is required."
            })

        try:
            product_id = int(product_id)
        except (TypeError, ValueError):
            raise ValidationError({
                "product_id": "Enter a valid product ID."
            })

        if product_id <= 0:
            raise ValidationError({
                "product_id": "Enter a valid product ID."
            })

        with transaction.atomic():
            wishlist, _ = Wishlist.objects.get_or_create(
                user=request.user
            )

            wishlist = Wishlist.objects.select_for_update().get(
                id=wishlist.id,
                user=request.user,
            )

            product = get_object_or_404(
                Product.objects.select_for_update().select_related(
                    "brand",
                    "category",
                ),
                id=product_id,
            )

            validate_product_availability(product)

            wishlist_item, created = WishlistItem.objects.get_or_create(
                wishlist=wishlist,
                product=product,
            )

        wishlist = get_object_or_404(
            get_wishlist_queryset(),
            id=wishlist.id,
            user=request.user,
        )

        response_status = (
            status.HTTP_201_CREATED
            if created
            else status.HTTP_200_OK
        )

        return Response(
            serialize_wishlist(wishlist, request),
            status=response_status,
        )


class WishlistItemDetailView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]

    def delete(self, request, item_id):
        with transaction.atomic():
            wishlist = get_object_or_404(
                Wishlist.objects.select_for_update(),
                user=request.user,
            )

            wishlist_item = get_object_or_404(
                WishlistItem.objects.select_for_update(),
                id=item_id,
                wishlist=wishlist,
            )

            wishlist_item.delete()

        wishlist = get_object_or_404(
            get_wishlist_queryset(),
            id=wishlist.id,
            user=request.user,
        )

        return Response(
            serialize_wishlist(wishlist, request),
            status=status.HTTP_200_OK,
        )
