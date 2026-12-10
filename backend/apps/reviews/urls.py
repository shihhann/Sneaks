from django.urls import path

from .views import (
    AdminReviewDetailView,
    AdminReviewListView,
    AdminReviewSummaryView,
    CustomerReviewDetailView,
    ProductReviewListCreateView,
)

urlpatterns = [
    path(
        "products/<int:product_id>/reviews/",
        ProductReviewListCreateView.as_view(),
        name="product-review-list-create",
    ),
    path(
        "reviews/<int:review_id>/",
        CustomerReviewDetailView.as_view(),
        name="customer-review-detail",
    ),
    path(
        "admin/reviews/",
        AdminReviewListView.as_view(),
        name="admin-review-list",
    ),
    path(
        "admin/reviews/summary/",
        AdminReviewSummaryView.as_view(),
        name="admin-review-summary",
    ),
    path(
        "admin/reviews/<int:review_id>/",
        AdminReviewDetailView.as_view(),
        name="admin-review-detail",
    ),
]
