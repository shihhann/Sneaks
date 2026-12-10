from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsAdminRole, IsCustomerRole
from apps.products.models import Product

from .models import ProductReview
from .serializers import (
    AdminReviewModerationSerializer,
    AdminReviewSerializer,
    CustomerReviewCreateSerializer,
    CustomerReviewUpdateSerializer,
    PublicReviewSerializer,
)
from .services import create_product_review, get_product_review_summary


class ReviewPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class ProductReviewListCreateView(APIView):

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), IsCustomerRole()]
        return [AllowAny()]

    def _get_product(self, product_id):
        return get_object_or_404(
            Product,
            id=product_id,
            is_deleted=False,
            is_active=True,
            brand__is_active=True,
            category__is_active=True,
            category__is_deleted=False,
        )

    def get(self, request, product_id):
        product = self._get_product(product_id)

        approved_reviews = (
            ProductReview.objects.select_related("user")
            .filter(
                product=product,
                status=ProductReview.Status.APPROVED,
            )
            .order_by("-created_at", "-id")
        )

        paginator = ReviewPagination()
        page = paginator.paginate_queryset(approved_reviews, request, view=self)
        serializer = PublicReviewSerializer(page, many=True)

        summary = get_product_review_summary(product=product, user=request.user)
        my_review_data = (
            PublicReviewSerializer(summary["my_review"]).data
            if summary["my_review"] is not None
            else None
        )

        response = paginator.get_paginated_response(serializer.data)
        response.data["average_rating"] = summary["average_rating"]
        response.data["review_count"] = summary["review_count"]
        response.data["can_review"] = summary["can_review"]
        response.data["my_review"] = my_review_data
        return response

    def post(self, request, product_id):
        product = self._get_product(product_id)

        serializer = CustomerReviewCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            review = create_product_review(
                user=request.user,
                product=product,
                rating=serializer.validated_data["rating"],
                title=serializer.validated_data.get("title", ""),
                comment=serializer.validated_data["comment"],
                order_item_id=serializer.validated_data.get("order_item"),
            )
        except DjangoValidationError as exc:
            raise DRFValidationError(detail=exc.messages)

        return Response(
            PublicReviewSerializer(review).data,
            status=status.HTTP_201_CREATED,
        )


class CustomerReviewDetailView(APIView):
    permission_classes = [IsAuthenticated, IsCustomerRole]

    def patch(self, request, review_id):
        review = get_object_or_404(
            ProductReview.objects.select_related("user"),
            id=review_id,
        )

        if review.user_id != request.user.id:
            return Response(
                {"detail": "You do not have permission to modify this review."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = CustomerReviewUpdateSerializer(
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)

        update_fields = ["status", "updated_at"]
        if "rating" in serializer.validated_data:
            review.rating = serializer.validated_data["rating"]
            update_fields.append("rating")
        if "title" in serializer.validated_data:
            review.title = serializer.validated_data["title"].strip()
            update_fields.append("title")
        if "comment" in serializer.validated_data:
            review.comment = serializer.validated_data["comment"]
            update_fields.append("comment")

        review.status = ProductReview.Status.PENDING
        review.save(update_fields=update_fields)

        return Response(
            PublicReviewSerializer(review).data,
            status=status.HTTP_200_OK,
        )

    def delete(self, request, review_id):
        review = get_object_or_404(ProductReview, id=review_id)

        if review.user_id != request.user.id:
            return Response(
                {"detail": "You do not have permission to delete this review."},
                status=status.HTTP_403_FORBIDDEN,
            )

        review.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminReviewListView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request):
        reviews = (
            ProductReview.objects.select_related("user", "product")
            .order_by("-created_at", "-id")
        )

        search = request.query_params.get("search", "").strip()
        if search:
            reviews = reviews.filter(
                Q(product__name__icontains=search)
                | Q(user__username__icontains=search)
                | Q(user__email__icontains=search)
                | Q(title__icontains=search)
                | Q(comment__icontains=search)
            )

        review_status = request.query_params.get("status", "").strip().lower()
        if review_status:
            if review_status not in ProductReview.Status.values:
                raise DRFValidationError(
                    {"status": "Invalid status. Choose pending, approved, hidden, or rejected."}
                )
            reviews = reviews.filter(status=review_status)

        rating = request.query_params.get("rating", "").strip()
        if rating:
            try:
                rating_int = int(rating)
            except ValueError:
                raise DRFValidationError({"rating": "Rating must be an integer between 1 and 5."})
            if rating_int < 1 or rating_int > 5:
                raise DRFValidationError({"rating": "Rating must be between 1 and 5."})
            reviews = reviews.filter(rating=rating_int)

        product_id = request.query_params.get("product", "").strip()
        if product_id:
            try:
                product_int = int(product_id)
            except ValueError:
                raise DRFValidationError({"product": "Product filter must be a valid ID."})
            reviews = reviews.filter(product_id=product_int)

        paginator = ReviewPagination()
        page = paginator.paginate_queryset(reviews, request, view=self)
        serializer = AdminReviewSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)


class AdminReviewDetailView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def patch(self, request, review_id):
        review = get_object_or_404(
            ProductReview.objects.select_related("user", "product"),
            id=review_id,
        )

        serializer = AdminReviewModerationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        review.status = serializer.validated_data["status"]
        review.save(update_fields=["status", "updated_at"])

        return Response(
            AdminReviewSerializer(review).data,
            status=status.HTTP_200_OK,
        )

    def delete(self, request, review_id):
        review = get_object_or_404(ProductReview, id=review_id)
        review.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminReviewSummaryView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request):
        summary = ProductReview.objects.aggregate(
            total_reviews=Count("id"),
            pending_reviews=Count(
                "id",
                filter=Q(status=ProductReview.Status.PENDING),
            ),
            approved_reviews=Count(
                "id",
                filter=Q(status=ProductReview.Status.APPROVED),
            ),
            hidden_reviews=Count(
                "id",
                filter=Q(status=ProductReview.Status.HIDDEN),
            ),
            rejected_reviews=Count(
                "id",
                filter=Q(status=ProductReview.Status.REJECTED),
            ),
        )
        return Response(summary, status=status.HTTP_200_OK)
