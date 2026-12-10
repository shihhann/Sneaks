from django.urls import path

from .views import (
    PlaceOrderView,
    CustomerOrderListView,
    CustomerOrderDetailView,
    CustomerOrderInvoiceView,
    CancelOrderView,
    AdminOrderListView,
    AdminOrderStatusUpdateView,
    AdminOrderDetailView,
    AdminOrderInvoiceView,
    AdminMarkCODOrderPaidView,
)

app_name = "orders"

urlpatterns = [
    path("place/", PlaceOrderView.as_view(), name="place-order",),
    path("", CustomerOrderListView.as_view(), name="order-list",),
    path("<int:pk>/", CustomerOrderDetailView.as_view(), name="order-detail",),
    path("<int:pk>/invoice/", CustomerOrderInvoiceView.as_view(), name="order-invoice",),
    path("<int:pk>/cancel/", CancelOrderView.as_view(), name="order-cancel",),

    path("admin/", AdminOrderListView.as_view(), name="admin-order-list"),
    path("admin/<int:pk>/", AdminOrderDetailView.as_view(), name="admin-order-detail"),
    path("admin/<int:pk>/invoice/", AdminOrderInvoiceView.as_view(), name="admin-order-invoice"),
    path("admin/<int:pk>/status/", AdminOrderStatusUpdateView.as_view(), name="admin-order-status-update",),
    path("admin/<int:pk>/mark-paid/", AdminMarkCODOrderPaidView.as_view(), name="admin-mark-cod-order-paid",),
]