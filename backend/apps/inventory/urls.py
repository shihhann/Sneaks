from django.urls import path
from .views import (
    AdminInventoryListView,
    AdminStockAdjustmentView,
    AdminStockAdjustmentHistoryView,
    AdminInventorySummaryView,
)

urlpatterns = [
    path("admin/", AdminInventoryListView.as_view(), name="admin-inventory-list",),
    path("admin/adjustments/", AdminStockAdjustmentView.as_view(), name="admin-stock-adjustment",),
    path("admin/adjustments/history/", AdminStockAdjustmentHistoryView.as_view(), name="admin-stock-adjustment-history",),
    path("admin/summary/", AdminInventorySummaryView.as_view(), name="admin-inventory-summary",),
]