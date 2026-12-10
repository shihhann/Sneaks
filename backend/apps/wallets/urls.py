from django.urls import path

from .views import CustomerWalletSummaryView, CustomerWalletTransactionListView

app_name = "wallets"

urlpatterns = [
    path("", CustomerWalletSummaryView.as_view(), name="wallet-summary"),
    path(
        "transactions/",
        CustomerWalletTransactionListView.as_view(),
        name="wallet-transaction-list",
    ),
]
