from django.contrib import admin

from .models import Refund, ReturnRequest


@admin.register(ReturnRequest)
class ReturnRequestAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "order",
        "order_item",
        "user",
        "quantity",
        "status",
        "inspection_status",
        "refund_amount",
        "created_at",
    )
    list_filter = ("status", "inspection_status", "reason_category", "created_at")
    search_fields = ("order__order_number", "user__username", "user__email")


@admin.register(Refund)
class RefundAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "order",
        "return_request",
        "amount",
        "method",
        "status",
        "created_at",
    )
    list_filter = ("status", "method", "created_at")
    search_fields = ("order__order_number",)
