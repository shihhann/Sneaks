from rest_framework import serializers

from .models import WalletTransaction


class WalletSummarySerializer(serializers.Serializer):
    balance = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    updated_at = serializers.DateTimeField(read_only=True, allow_null=True)


class WalletTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = WalletTransaction
        fields = [
            "id",
            "transaction_type",
            "amount",
            "balance_after",
            "reference_type",
            "reference_id",
            "description",
            "created_at",
        ]
        read_only_fields = fields
