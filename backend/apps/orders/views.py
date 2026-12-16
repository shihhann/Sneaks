from datetime import datetime, time

from rest_framework import generics, permissions, status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.pagination import PageNumberPagination
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.permissions import BasePermission

from apps.accounts.permissions import IsCustomerRole


from .models import Order
from .invoice_pdf import generate_order_invoice_pdf
from .serializers import (
    OrderSerializer,
    PlaceOrderSerializer,
    CancelOrderSerializer,
    AdminOrderSerializer,
    AdminOrderStatusUpdateSerializer,
)
from .services import place_order, cancel_order, admin_update_order_status, mark_cod_order_as_paid
from .dashboard_service import get_admin_dashboard_data


# Order Place view
class PlaceOrderView(generics.GenericAPIView):
    serializer_class = PlaceOrderSerializer
    permission_classes = [permissions.IsAuthenticated, IsCustomerRole]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            order = place_order(
                user=request.user,
                address_id=serializer.validated_data["address_id"],
                coupon_code=serializer.validated_data.get("coupon_code"),
                payment_method=serializer.validated_data["payment_method"],
                use_wallet=serializer.validated_data.get("use_wallet", False),
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(
                detail=exc.messages
            )
        
        order = (
            Order.objects
            .prefetch_related("items")
            .get(pk=order.pk)
        )

        response_serializer = OrderSerializer(
            order,
            context={"request": request},
        )

        return Response(
            response_serializer.data,
            status=status.HTTP_201_CREATED,
        )


class OrderPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


#customer order list
class CustomerOrderListView(generics.ListAPIView):
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated, IsCustomerRole]
    pagination_class = OrderPagination

    def get_queryset(self):
        queryset = (
            Order.objects
            .filter(user=self.request.user)
            .prefetch_related("items")
        )

        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(order_number__icontains=search)
                | Q(items__product_name__icontains=search)
            ).distinct()

        order_status = self.request.query_params.get("order_status", "").strip()
        if order_status:
            if order_status not in Order.OrderStatus.values:
                raise DRFValidationError({"order_status": "Invalid order status filter."})
            queryset = queryset.filter(order_status=order_status)

        return queryset.order_by("-created_at", "-id")

#customer order details view
class CustomerOrderDetailView(generics.RetrieveAPIView):
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated, IsCustomerRole]

    def get_queryset(self):
        return (
            Order.objects
            .filter(user=self.request.user)
            .prefetch_related("items")
        )

#Cancel order view
class CancelOrderView(generics.GenericAPIView):
    serializer_class = CancelOrderSerializer
    permission_classes = [permissions.IsAuthenticated, IsCustomerRole]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            order = cancel_order(
                user=request.user,
                order_id=self.kwargs["pk"],
                cancellation_reason=serializer.validated_data.get(
                    "cancellation_reason", ""
                ),
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        order = (
            Order.objects
            .prefetch_related("items")
            .get(pk=order.pk)
        )
        return Response(
            OrderSerializer(
                order,
                context={"request": request},
            ).data,
            status=status.HTTP_200_OK,
        )


# Admin permission
class IsAdminRole(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and getattr(request.user, "role", None) == "admin"
        )


# Admin order list
class AdminOrderListView(generics.ListAPIView):
    serializer_class = AdminOrderSerializer
    permission_classes = [
        permissions.IsAuthenticated,
        IsAdminRole,
    ]
    pagination_class = OrderPagination

    SORT_MAPPING = {
        "newest": ("-created_at", "-id"),
        "-created_at": ("-created_at", "-id"),
        "oldest": ("created_at", "id"),
        "created_at": ("created_at", "id"),
        "total_desc": ("-total_amount", "-id"),
        "-total_amount": ("-total_amount", "-id"),
        "total_asc": ("total_amount", "id"),
        "total_amount": ("total_amount", "id"),
    }

    def get_queryset(self):
        queryset = (
            Order.objects
            .select_related("user")
            .prefetch_related("items")
        )

        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(
                Q(order_number__icontains=search)
                | Q(user__email__icontains=search)
                | Q(user__username__icontains=search)
                | Q(shipping_full_name__icontains=search)
                | Q(shipping_phone__icontains=search)
            )

        order_status = (
            self.request.query_params.get("order_status", "").strip()
            or self.request.query_params.get("status", "").strip()
        )
        if order_status:
            if order_status not in Order.OrderStatus.values:
                raise DRFValidationError({"order_status": "Invalid order status filter."})
            queryset = queryset.filter(order_status=order_status)

        payment_status = self.request.query_params.get("payment_status", "").strip()
        if payment_status:
            if payment_status not in Order.PaymentStatus.values:
                raise DRFValidationError({"payment_status": "Invalid payment status filter."})
            queryset = queryset.filter(payment_status=payment_status)

        payment_method = self.request.query_params.get("payment_method", "").strip()
        if payment_method:
            if payment_method not in Order.PaymentMethod.values:
                raise DRFValidationError({"payment_method": "Invalid payment method filter."})
            queryset = queryset.filter(payment_method=payment_method)

        start_date_str = self.request.query_params.get("start_date", "").strip()
        end_date_str = self.request.query_params.get("end_date", "").strip()
        start_date = None
        end_date = None

        if start_date_str:
            start_date = parse_date(start_date_str)
            if start_date is None:
                raise DRFValidationError({"start_date": "Invalid start_date format. Use YYYY-MM-DD."})

        if end_date_str:
            end_date = parse_date(end_date_str)
            if end_date is None:
                raise DRFValidationError({"end_date": "Invalid end_date format. Use YYYY-MM-DD."})

        if start_date and end_date and start_date > end_date:
            raise DRFValidationError({"end_date": "end_date must be on or after start_date."})

        if start_date:
            start_dt = timezone.make_aware(datetime.combine(start_date, time.min))
            queryset = queryset.filter(created_at__gte=start_dt)

        if end_date:
            end_dt = timezone.make_aware(datetime.combine(end_date, time.max))
            queryset = queryset.filter(created_at__lte=end_dt)

        sort_key = self.request.query_params.get("sort", "newest").strip() or "newest"
        order_by_fields = self.SORT_MAPPING.get(sort_key)
        if order_by_fields is None:
            raise DRFValidationError({"sort": "Invalid sort option."})

        return queryset.order_by(*order_by_fields)


class CustomerOrderInvoiceView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsCustomerRole]

    def get(self, request, pk):
        order = get_object_or_404(
            Order.objects.prefetch_related("items"),
            pk=pk,
            user=request.user,
        )
        pdf_bytes = generate_order_invoice_pdf(order)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="invoice-{order.order_number}.pdf"'
        return response


class AdminOrderInvoiceView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsAdminRole]

    def get(self, request, pk):
        order = get_object_or_404(
            Order.objects.prefetch_related("items"),
            pk=pk,
        )
        pdf_bytes = generate_order_invoice_pdf(order)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="invoice-{order.order_number}.pdf"'
        return response


# Admin order details
class AdminOrderDetailView(generics.RetrieveAPIView):
    serializer_class = AdminOrderSerializer
    permission_classes = [
        permissions.IsAuthenticated,
        IsAdminRole,
    ]

    def get_queryset(self):
        return (
            Order.objects
            .select_related("user")
            .prefetch_related("items")
        )


# Admin order status update
class AdminOrderStatusUpdateView(APIView):
    permission_classes = [IsAdminRole]

    def patch(self, request, pk):
        serializer = AdminOrderStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            order = admin_update_order_status(
                order_id=pk,
                new_status=serializer.validated_data["order_status"],
                actor=request.user,
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(exc.messages)

        response_serializer = AdminOrderSerializer(
            order,
            context={"request": request},
        )

        return Response(response_serializer.data, status=status.HTTP_200_OK)

# Admin COD payment update
class AdminMarkCODOrderPaidView(APIView):
    permission_classes = [
        permissions.IsAuthenticated,
        IsAdminRole,
    ]

    def post(self, request, pk):
        try:
            order = mark_cod_order_as_paid(order_id=pk)
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        response_serializer = AdminOrderSerializer(
            order,
            context={"request": request},
        )

        return Response(
            response_serializer.data,
            status=status.HTTP_200_OK,
        )


class AdminDashboardView(APIView):
    permission_classes = [
        permissions.IsAuthenticated,
        IsAdminRole,
    ]

    def get(self, request):
        range_key = request.query_params.get("range", "30d")
        start_date = request.query_params.get("start_date")
        end_date = request.query_params.get("end_date")

        try:
            dashboard_data = get_admin_dashboard_data(
                range_key=range_key,
                start_date=start_date,
                end_date=end_date,
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        recent_orders = AdminOrderSerializer(
            dashboard_data.pop("recent_orders_qs"),
            many=True,
            context={"request": request},
        ).data

        dashboard_data["snapshot"]["recent_orders"] = recent_orders

        return Response(dashboard_data, status=status.HTTP_200_OK)
