from datetime import datetime, time

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import generics, permissions, status
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsCustomerRole
from apps.orders.views import IsAdminRole

from .models import ReturnRequest
from .serializers import (
    AdminReturnInspectSerializer,
    AdminReturnRejectSerializer,
    AdminReturnRequestSerializer,
    CustomerReturnCreateSerializer,
    CustomerReturnRequestSerializer,
)
from .services import (
    approve_return_request,
    cancel_return_request,
    create_return_request,
    inspect_return_request,
    mark_return_received,
    process_return_refund,
    reject_return_request,
)


class ReturnPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class CustomerReturnListCreateView(generics.GenericAPIView):
    permission_classes = [permissions.IsAuthenticated, IsCustomerRole]
    pagination_class = ReturnPagination

    def get_serializer_class(self):
        if self.request.method == "POST":
            return CustomerReturnCreateSerializer
        return CustomerReturnRequestSerializer

    def get_queryset(self):
        queryset = (
            ReturnRequest.objects
            .filter(user=self.request.user)
            .select_related("order", "order_item")
        )
        order_id = self.request.query_params.get("order")
        if order_id is not None and str(order_id).strip() != "":
            text = str(order_id).strip()
            if not text.isdigit() or int(text) <= 0:
                raise DRFValidationError({"order": "Enter a valid order ID."})
            queryset = queryset.filter(order_id=int(text))
        return queryset.order_by("-created_at", "-id")

    def get(self, request, *args, **kwargs):
        queryset = self.get_queryset()
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = CustomerReturnRequestSerializer(page, many=True)
            return self.get_paginated_response(serializer.data)

        serializer = CustomerReturnRequestSerializer(queryset, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        serializer = CustomerReturnCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            return_request = create_return_request(
                user=request.user,
                order_item_id=serializer.validated_data["order_item_id"],
                quantity=serializer.validated_data["quantity"],
                reason_category=serializer.validated_data["reason_category"],
                reason=serializer.validated_data["reason"],
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        return_request = (
            ReturnRequest.objects
            .select_related("order", "order_item")
            .get(pk=return_request.pk)
        )
        return Response(
            CustomerReturnRequestSerializer(return_request).data,
            status=status.HTTP_201_CREATED,
        )


class CustomerReturnDetailView(generics.RetrieveAPIView):
    serializer_class = CustomerReturnRequestSerializer
    permission_classes = [permissions.IsAuthenticated, IsCustomerRole]

    def get_queryset(self):
        return (
            ReturnRequest.objects
            .filter(user=self.request.user)
            .select_related("order", "order_item")
        )


class CustomerReturnCancelView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsCustomerRole]

    def post(self, request, pk):
        get_object_or_404(ReturnRequest, pk=pk, user=request.user)

        try:
            return_request = cancel_return_request(
                user=request.user,
                return_request_id=pk,
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        return_request = (
            ReturnRequest.objects
            .select_related("order", "order_item")
            .get(pk=return_request.pk)
        )
        return Response(
            CustomerReturnRequestSerializer(return_request).data,
            status=status.HTTP_200_OK,
        )


def _admin_return_base_queryset():
    return ReturnRequest.objects.select_related(
        "order",
        "order_item",
        "product_variant",
        "user",
        "reviewed_by",
        "refund",
        "refund__processed_by",
    )


class AdminReturnListView(generics.ListAPIView):
    serializer_class = AdminReturnRequestSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminRole]
    pagination_class = ReturnPagination

    def get_queryset(self):
        queryset = _admin_return_base_queryset().order_by("-created_at", "-id")
        params = self.request.query_params

        search = params.get("search", "").strip()
        if search:
            search_filter = (
                Q(order__order_number__icontains=search)
                | Q(user__username__icontains=search)
                | Q(user__email__icontains=search)
                | Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(order_item__product_name__icontains=search)
                | Q(order_item__product_sku__icontains=search)
            )
            if search.isdigit():
                numeric_id = int(search)
                search_filter |= Q(id=numeric_id) | Q(order_id=numeric_id)
            queryset = queryset.filter(search_filter)

        return_status = params.get("status", "").strip()
        if return_status:
            if return_status not in ReturnRequest.Status.values:
                raise DRFValidationError({"status": "Invalid return status."})
            queryset = queryset.filter(status=return_status)

        inspection_status = params.get("inspection_status", "").strip()
        if inspection_status:
            if inspection_status not in ReturnRequest.InspectionStatus.values:
                raise DRFValidationError(
                    {"inspection_status": "Invalid inspection status."}
                )
            queryset = queryset.filter(inspection_status=inspection_status)

        reason_category = params.get("reason_category", "").strip()
        if reason_category:
            if reason_category not in ReturnRequest.ReasonCategory.values:
                raise DRFValidationError(
                    {"reason_category": "Invalid reason category."}
                )
            queryset = queryset.filter(reason_category=reason_category)

        start_date_str = params.get("start_date", "").strip()
        end_date_str = params.get("end_date", "").strip()
        start_date = None
        end_date = None

        if start_date_str:
            start_date = parse_date(start_date_str)
            if start_date is None:
                raise DRFValidationError(
                    {"start_date": "Invalid start_date. Use YYYY-MM-DD format."}
                )

        if end_date_str:
            end_date = parse_date(end_date_str)
            if end_date is None:
                raise DRFValidationError(
                    {"end_date": "Invalid end_date. Use YYYY-MM-DD format."}
                )

        if start_date and end_date and start_date > end_date:
            raise DRFValidationError(
                {"date_range": "start_date cannot be after end_date."}
            )

        tz = timezone.get_current_timezone()
        if start_date:
            start_dt = timezone.make_aware(datetime.combine(start_date, time.min), tz)
            queryset = queryset.filter(created_at__gte=start_dt)
        if end_date:
            end_dt = timezone.make_aware(datetime.combine(end_date, time.max), tz)
            queryset = queryset.filter(created_at__lte=end_dt)

        return queryset


class AdminReturnDetailView(generics.RetrieveAPIView):
    serializer_class = AdminReturnRequestSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminRole]

    def get_queryset(self):
        return _admin_return_base_queryset()


class AdminReturnApproveView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsAdminRole]

    def post(self, request, pk):
        get_object_or_404(ReturnRequest, pk=pk)

        try:
            return_request = approve_return_request(
                admin_user=request.user,
                return_request_id=pk,
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        return_request = _admin_return_base_queryset().get(pk=return_request.pk)
        return Response(
            AdminReturnRequestSerializer(return_request).data,
            status=status.HTTP_200_OK,
        )


class AdminReturnRejectView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsAdminRole]

    def post(self, request, pk):
        get_object_or_404(ReturnRequest, pk=pk)
        serializer = AdminReturnRejectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            return_request = reject_return_request(
                admin_user=request.user,
                return_request_id=pk,
                rejection_reason=serializer.validated_data["rejection_reason"],
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        return_request = _admin_return_base_queryset().get(pk=return_request.pk)
        return Response(
            AdminReturnRequestSerializer(return_request).data,
            status=status.HTTP_200_OK,
        )


class AdminReturnReceiveView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsAdminRole]

    def post(self, request, pk):
        get_object_or_404(ReturnRequest, pk=pk)

        try:
            return_request = mark_return_received(return_request_id=pk)
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        return_request = _admin_return_base_queryset().get(pk=return_request.pk)
        return Response(
            AdminReturnRequestSerializer(return_request).data,
            status=status.HTTP_200_OK,
        )


class AdminReturnInspectView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsAdminRole]

    def post(self, request, pk):
        get_object_or_404(ReturnRequest, pk=pk)
        serializer = AdminReturnInspectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            return_request = inspect_return_request(
                admin_user=request.user,
                return_request_id=pk,
                inspection_status=serializer.validated_data["inspection_status"],
                inspection_notes=serializer.validated_data["inspection_notes"],
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        return_request = _admin_return_base_queryset().get(pk=return_request.pk)
        return Response(
            AdminReturnRequestSerializer(return_request).data,
            status=status.HTTP_200_OK,
        )


class AdminReturnRefundView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsAdminRole]

    def post(self, request, pk):
        get_object_or_404(ReturnRequest, pk=pk)

        try:
            return_request = process_return_refund(
                admin_user=request.user,
                return_request_id=pk,
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        return_request = _admin_return_base_queryset().get(pk=return_request.pk)
        return Response(
            AdminReturnRequestSerializer(return_request).data,
            status=status.HTTP_200_OK,
        )
