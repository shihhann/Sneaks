
from django.urls import path

from .views import (
    AdminCouponListCreateView,
    AdminCouponDetailView,
    AdminCouponUsageHistoryView,
    CustomerCouponValidateView,
)

urlpatterns = [
    path("admin/coupons/", AdminCouponListCreateView.as_view(), name="admin-coupon-list-create"),
    path("admin/coupons/<int:coupon_id>/", AdminCouponDetailView.as_view(), name="admin-coupon-detail"),
    path("admin/coupons/usages/", AdminCouponUsageHistoryView.as_view(), name="admin-coupon-usages"),
    path("coupons/validate/", CustomerCouponValidateView.as_view(), name="customer-coupon-validate",),
]