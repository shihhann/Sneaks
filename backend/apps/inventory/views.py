
from django.db import transaction, IntegrityError
from django.db.models import Q, F, Count

from rest_framework import status
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from rest_framework.exceptions import ValidationError

from apps.accounts.permissions import IsAdminRole
from apps.products.models import ProductVariant

from .models import InventoryStockAdjustment
from .serializers import (
    InventoryStockAdjustmentCreateSerializer,
    InventoryStockAdjustmentSerializer,
)


class InventoryPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class AdminInventoryListView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    pagination_class = InventoryPagination

    def get(self, request):
        variants = ProductVariant.objects.select_related(
            "product",
            "product__brand",
            "product__category",
        ).filter(
            product__is_deleted=False,
        ).order_by(
            "product__name",
            "size",
            "color",
        )

        # Search
        search = request.query_params.get(
            "search", ""
        ).strip()

        if search:
            variants = variants.filter(
                Q(product__name__icontains=search)
                | Q(sku__icontains=search)
                | Q(size__icontains=search)
                | Q(color__icontains=search)
            )

        # Stock status filter
        stock_status = request.query_params.get(
            "stock_status", ""
        ).strip()

        if stock_status == "low":
            variants = variants.filter(
                stock_quantity__gt=0,
                stock_quantity__lte=F("low_stock_threshold"),
            )

        elif stock_status == "out":
            variants = variants.filter(
                stock_quantity=0,
            )

        elif stock_status == "in":
            variants = variants.filter(
                stock_quantity__gt=F("low_stock_threshold"),
            )

        elif stock_status:
            raise ValidationError({
                "stock_status": "Choose low, out, or in."
            })

        paginator = self.pagination_class()

        page = paginator.paginate_queryset(
            variants,
            request,
            view=self,
        )

        data = [
            {
                "variant_id": variant.id,
                "product_id": variant.product_id,
                "product_name": variant.product.name,
                "brand_name": variant.product.brand.name,
                "sku": variant.sku,
                "size": variant.size,
                "color": variant.color,
                "stock_quantity": variant.stock_quantity,
                "low_stock_threshold": variant.low_stock_threshold,
                "is_active": variant.is_active,
                "stock_status": (
                    "out_of_stock"
                    if variant.stock_quantity == 0
                    else "low_stock"
                    if variant.stock_quantity <= variant.low_stock_threshold
                    else "in_stock"
                ),
            }
            for variant in page
        ]

        return paginator.get_paginated_response(data)


class AdminStockAdjustmentView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def post(self, request):
        serializer = InventoryStockAdjustmentCreateSerializer(
            data=request.data
        )
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        idempotency_key = data["idempotency_key"]

        # Check whether this request was already processed.
        existing = InventoryStockAdjustment.objects.filter(
            idempotency_key=idempotency_key
        ).first()

        if existing:
            same_request = (
                existing.product_variant_id == data["product_variant"].id
                and existing.adjustment_type == data["adjustment_type"]
                and existing.quantity == data["quantity"]
                and existing.reason == data["reason"]
            )

            if not same_request:
                return Response(
                    {
                        "detail": (
                            "This idempotency key was already used "
                            "for a different adjustment."
                        )
                    },
                    status=status.HTTP_409_CONFLICT,
                )

            return Response(
                InventoryStockAdjustmentSerializer(existing).data,
                status=status.HTTP_200_OK,
            )

        try:
            with transaction.atomic():
                try:
                    variant = ProductVariant.objects.select_for_update().get(
                        id=data["product_variant"].id,
                        product__is_deleted=False,
                    )
                except ProductVariant.DoesNotExist as exc:
                    raise ValidationError({
                        "product_variant": (
                            "Selected product variant is unavailable "
                            "or has been deleted."
                        )
                    }) from exc
                stock_before = variant.stock_quantity
                quantity = data["quantity"]
                if data["adjustment_type"] == "increase":
                    stock_after = stock_before + quantity

                else:
                    if quantity > stock_before:
                        raise ValidationError({
                            "quantity": (
                                "Adjustment quantity exceeds "
                                "available stock."
                            )
                        })

                    stock_after = stock_before - quantity

                variant.stock_quantity = stock_after
                variant.save(
                    update_fields=[
                        "stock_quantity",
                        "updated_at",
                    ]
                )

                adjustment = InventoryStockAdjustment.objects.create(
                    product_variant=variant,
                    adjustment_type=data["adjustment_type"],
                    quantity=quantity,
                    stock_before=stock_before,
                    stock_after=stock_after,
                    reason=data["reason"],
                    idempotency_key=idempotency_key,
                    adjusted_by=request.user,
                )

        except IntegrityError:
            existing = InventoryStockAdjustment.objects.filter(
                idempotency_key=idempotency_key
            ).first()

            if existing:
                same_request = (
                    existing.product_variant_id == data["product_variant"].id
                    and existing.adjustment_type == data["adjustment_type"]
                    and existing.quantity == data["quantity"]
                    and existing.reason == data["reason"]
                )

                if same_request:
                    return Response(
                        InventoryStockAdjustmentSerializer(existing).data,
                        status=status.HTTP_200_OK,
                    )

                return Response(
                    {
                        "detail": (
                            "This idempotency key was already used "
                            "for a different adjustment."
                        )
                    },
                    status=status.HTTP_409_CONFLICT,
                )

            raise

        return Response(
            InventoryStockAdjustmentSerializer(adjustment).data,
            status=status.HTTP_201_CREATED,
        )

class AdminStockAdjustmentHistoryView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    pagination_class = InventoryPagination

    def get(self, request):
        adjustments = InventoryStockAdjustment.objects.select_related(
            "product_variant",
            "product_variant__product",
            "adjusted_by",
        ).order_by("-created_at")

        search = request.query_params.get("search", "").strip()

        if search:
            adjustments = adjustments.filter(
                Q(product_variant__product__name__icontains=search)
                | Q(product_variant__sku__icontains=search)
                | Q(reason__icontains=search)
                | Q(adjusted_by__email__icontains=search)
            )

        adjustment_type = request.query_params.get(
            "adjustment_type", ""
        ).strip()

        if adjustment_type in ["increase", "decrease"]:
            adjustments = adjustments.filter(
                adjustment_type=adjustment_type
            )
        elif adjustment_type:
            raise ValidationError({
                "adjustment_type": "Choose increase or decrease."
            })

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(
            adjustments, request, view=self
        )

        serializer = InventoryStockAdjustmentSerializer(
            page, many=True
        )

        return paginator.get_paginated_response(serializer.data)


#Inventory summary 
class AdminInventorySummaryView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request):
        summary = ProductVariant.objects.filter(
            product__is_deleted=False
        ).aggregate(
            total_variants=Count("id"),
            in_stock=Count(
                "id",
                filter=Q(
                    stock_quantity__gt=F("low_stock_threshold")
                ),
            ),
            low_stock=Count(
                "id",
                filter=Q(
                    stock_quantity__gt=0,
                    stock_quantity__lte=F("low_stock_threshold"),
                ),
            ),
            out_of_stock=Count(
                "id",
                filter=Q(stock_quantity=0),
            ),
        )

        return Response(summary)