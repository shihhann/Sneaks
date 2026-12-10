
from django.db.models import Q
from django.utils import timezone
from decimal import Decimal

from rest_framework import status
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from rest_framework.exceptions import ValidationError

from apps.accounts.permissions import IsAdminRole, IsCustomerRole
from .models import Coupon, CouponUsage
from .serializers import CouponSerializer, CouponUsageSerializer
from .services import validate_coupon
from apps.carts.models import Cart, CartItem


class CouponPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class AdminCouponListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    pagination_class = CouponPagination

    def get(self, request):
        coupons = Coupon.objects.filter(
            is_deleted=False
        ).select_related(
            "created_by"
        ).order_by("-created_at")

        search = request.query_params.get("search", "").strip()

        if search:
            coupons = coupons.filter(
                Q(code__icontains=search)
            )

        is_active = request.query_params.get("is_active")

        if is_active is not None:
            if is_active.lower() not in ["true", "false"]:
                raise ValidationError({
                    "is_active": "Choose true or false."
                })

            coupons = coupons.filter(
                is_active=is_active.lower() == "true"
            )

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(
            coupons, request, view=self
        )

        serializer = CouponSerializer(page, many=True)

        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        serializer = CouponSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        coupon = serializer.save(created_by=request.user)

        return Response(
            CouponSerializer(coupon).data,
            status=status.HTTP_201_CREATED,
        )


class AdminCouponDetailView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def get_object(self, coupon_id):
        try:
            return Coupon.objects.get(
                id=coupon_id,
                is_deleted=False,
            )
        except Coupon.DoesNotExist:
            return None

    def patch(self, request, coupon_id):
        coupon = self.get_object(coupon_id)

        if coupon is None:
            return Response(
                {"detail": "Coupon not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = CouponSerializer(
            coupon,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        coupon = serializer.save()
        return Response(CouponSerializer(coupon).data)

    def delete(self, request, coupon_id):
        coupon = self.get_object(coupon_id)

        if coupon is None:
            return Response(
                {"detail": "Coupon not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        coupon.is_active = False
        coupon.is_deleted = True
        coupon.deleted_at = timezone.now()

        coupon.save(
            update_fields=[
                "is_active",
                "is_deleted",
                "deleted_at",
                "updated_at",
            ]
        )

        return Response(
            {"detail": "Coupon archived successfully."},
            status=status.HTTP_200_OK,
        )


class AdminCouponUsageHistoryView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    pagination_class = CouponPagination

    def get(self, request):
        usages = CouponUsage.objects.select_related(
            "coupon",
            "user",
            "order",
        ).order_by("-created_at")

        search = request.query_params.get("search", "").strip()

        if search:
            usages = usages.filter(
                Q(coupon__code__icontains=search)
                | Q(user__email__icontains=search)
                | Q(order__order_number__icontains=search)
            )

        usage_status = request.query_params.get("status", "").strip()

        if usage_status:
            valid_statuses = [
                choice[0]
                for choice in CouponUsage.UsageStatus.choices
            ]

            if usage_status not in valid_statuses:
                raise ValidationError({
                    "status": "Invalid coupon usage status."
                })

            usages = usages.filter(status=usage_status)

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(
            usages, request, view=self
        )

        serializer = CouponUsageSerializer(page, many=True)

        return paginator.get_paginated_response(serializer.data)


class CustomerCouponValidateView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]
    throttle_scope = "coupon_validate"

    def post(self, request):
        code = request.data.get("code")

        if not isinstance(code, str) or not code.strip():
            raise ValidationError({
                "code": "Please enter a valid coupon code."
            })

        # Get the authenticated customer's cart
        cart = Cart.objects.filter(
            user=request.user
        ).first()

        if not cart:
            raise ValidationError({
                "cart": "Your cart is empty."
            })

        cart_items = (
            CartItem.objects
            .filter(cart=cart)
            .select_related(
                "product_variant__product",
                "product_variant__product__brand",
                "product_variant__product__category",
            )
        )

        subtotal = Decimal("0.00")
        items = list(cart_items)

        if not items:
            raise ValidationError({
                "cart": "Your cart is empty."
            })

        # Validate cart items and calculate subtotal on the server
        for item in items:
            variant = item.product_variant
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
                    "cart": f"{product.name} is currently unavailable."
                })

            if item.quantity > variant.stock_quantity:
                raise ValidationError({
                    "cart": f"Insufficient stock for {product.name}."
                })

            subtotal += product.price * item.quantity

        # Validate coupon and calculate discount
        result = validate_coupon(
            code=code,
            user=request.user,
            subtotal=subtotal,
        )

        return Response({
            "valid": True,
            "coupon_code": result["coupon"].code,
            "discount_type": result["coupon"].discount_type,
            "subtotal": result["subtotal"],
            "discount_amount": result["discount_amount"],
            "total_after_discount": result["total_after_discount"],
        }, status=status.HTTP_200_OK)
