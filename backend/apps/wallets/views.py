from decimal import Decimal

from rest_framework import generics, permissions
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsCustomerRole

from .models import Wallet, WalletTransaction
from .serializers import WalletSummarySerializer, WalletTransactionSerializer


class WalletTransactionPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class CustomerWalletSummaryView(APIView):
    permission_classes = [permissions.IsAuthenticated, IsCustomerRole]

    def get(self, request):
        wallet = Wallet.objects.filter(user=request.user).first()
        payload = {
            "balance": wallet.balance if wallet is not None else Decimal("0.00"),
            "updated_at": wallet.updated_at if wallet is not None else None,
        }
        serializer = WalletSummarySerializer(payload)
        return Response(serializer.data)


class CustomerWalletTransactionListView(generics.ListAPIView):
    serializer_class = WalletTransactionSerializer
    permission_classes = [permissions.IsAuthenticated, IsCustomerRole]
    pagination_class = WalletTransactionPagination

    def get_queryset(self):
        return (
            WalletTransaction.objects
            .filter(wallet__user=self.request.user)
            .order_by("-created_at", "-id")
        )
