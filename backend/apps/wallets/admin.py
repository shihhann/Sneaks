from django.contrib import admin

from .models import Wallet, WalletTransaction


@admin.register(Wallet)
class WalletAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "balance", "updated_at")
    search_fields = ("user__username", "user__email")
    readonly_fields = ("balance", "created_at", "updated_at")

    def get_readonly_fields(self, request, obj=None):
        if obj is not None:
            return ("id", "user", "balance", "created_at", "updated_at")
        return self.readonly_fields


@admin.register(WalletTransaction)
class WalletTransactionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "wallet",
        "transaction_type",
        "amount",
        "balance_after",
        "reference_type",
        "reference_id",
        "created_at",
    )
    list_filter = ("transaction_type", "reference_type", "created_at")
    search_fields = ("idempotency_key", "reference_id", "wallet__user__email")
    readonly_fields = (
        "id",
        "wallet",
        "transaction_type",
        "amount",
        "balance_after",
        "reference_type",
        "reference_id",
        "idempotency_key",
        "description",
        "created_by",
        "created_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
