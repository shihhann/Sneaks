from django.urls import path

from .views import (
    AdminReturnApproveView,
    AdminReturnDetailView,
    AdminReturnInspectView,
    AdminReturnListView,
    AdminReturnReceiveView,
    AdminReturnRefundView,
    AdminReturnRejectView,
)

app_name = "admin_returns"

urlpatterns = [
    path("", AdminReturnListView.as_view(), name="admin-return-list"),
    path("<int:pk>/", AdminReturnDetailView.as_view(), name="admin-return-detail"),
    path("<int:pk>/approve/", AdminReturnApproveView.as_view(), name="admin-return-approve"),
    path("<int:pk>/reject/", AdminReturnRejectView.as_view(), name="admin-return-reject"),
    path("<int:pk>/receive/", AdminReturnReceiveView.as_view(), name="admin-return-receive"),
    path("<int:pk>/inspect/", AdminReturnInspectView.as_view(), name="admin-return-inspect"),
    path("<int:pk>/refund/", AdminReturnRefundView.as_view(), name="admin-return-refund"),
]
