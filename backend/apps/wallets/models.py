from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q


class Wallet(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="wallet",
    )

    balance = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(0)],
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "wallets"
        constraints = [
            models.CheckConstraint(
                condition=Q(balance__gte=0),
                name="wallet_balance_non_negative",
            ),
        ]

    def __str__(self):
        return f"Wallet({self.user_id}) - {self.balance}"


class WalletTransactionQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise ValidationError(
            "WalletTransaction records are append-only and cannot be updated."
        )

    def bulk_update(self, objs, fields, batch_size=None):
        raise ValidationError(
            "WalletTransaction records are append-only and cannot be updated."
        )

    def delete(self):
        raise ValidationError(
            "WalletTransaction records are append-only and cannot be deleted."
        )


class WalletTransactionManager(models.Manager.from_queryset(WalletTransactionQuerySet)):
    pass


class WalletTransaction(models.Model):

    class TransactionType(models.TextChoices):
        CREDIT = "credit", "Credit"
        DEBIT = "debit", "Debit"

    class ReferenceType(models.TextChoices):
        ORDER_PAYMENT = "order_payment", "Order Payment"
        ORDER_REVERSAL = "order_reversal", "Order Reversal"
        RETURN_REFUND = "return_refund", "Return Refund"
        ADMIN_ADJUSTMENT = "admin_adjustment", "Admin Adjustment"

    wallet = models.ForeignKey(
        Wallet,
        on_delete=models.PROTECT,
        related_name="transactions",
    )

    transaction_type = models.CharField(
        max_length=10,
        choices=TransactionType.choices,
    )

    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )

    balance_after = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0)],
    )

    reference_type = models.CharField(
        max_length=30,
        choices=ReferenceType.choices,
    )

    reference_id = models.CharField(max_length=100)
    idempotency_key = models.CharField(max_length=120, unique=True)
    description = models.TextField()

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="wallet_transactions_created",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    objects = WalletTransactionManager()

    class Meta:
        db_table = "wallet_transactions"
        ordering = ["-created_at"]

        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=0),
                name="wallet_transaction_amount_positive",
            ),
            models.CheckConstraint(
                condition=Q(balance_after__gte=0),
                name="wallet_transaction_balance_after_non_negative",
            ),
        ]

        indexes = [
            models.Index(fields=["wallet", "created_at"]),
            models.Index(fields=["reference_type", "reference_id"]),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding or kwargs.get("force_update"):
            raise ValidationError(
                "WalletTransaction records are append-only and cannot be updated."
            )
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError(
            "WalletTransaction records are append-only and cannot be deleted."
        )

    def __str__(self):
        return f"{self.transaction_type.upper()} {self.amount} ({self.idempotency_key})"
