from decimal import Decimal, InvalidOperation

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction

from .models import Wallet, WalletTransaction

MAX_WALLET_AMOUNT = Decimal("99999999.99")
MIN_TRANSACTION_AMOUNT = Decimal("0.01")


def _validate_user(user) -> None:
    if user is None or not getattr(user, "pk", None):
        raise ValidationError("A valid persisted user is required.")


def _validate_amount(amount) -> Decimal:
    if isinstance(amount, bool) or amount is None:
        raise ValidationError("Amount must be a valid decimal value.")

    try:
        parsed = Decimal(str(amount))
    except (TypeError, ValueError, InvalidOperation):
        raise ValidationError("Amount must be a valid decimal value.")

    if not parsed.is_finite():
        raise ValidationError("Amount must be a finite decimal value.")

    exponent = parsed.normalize().as_tuple().exponent
    if isinstance(exponent, int) and exponent < -2:
        raise ValidationError("Amount cannot have more than two decimal places.")

    parsed = parsed.quantize(Decimal("0.01"))

    if parsed < MIN_TRANSACTION_AMOUNT:
        raise ValidationError("Amount must be greater than zero.")

    if parsed > MAX_WALLET_AMOUNT:
        raise ValidationError("Amount exceeds maximum allowed precision.")

    return parsed


def _validate_transaction_metadata(
    *,
    reference_type: str,
    reference_id: str,
    idempotency_key: str,
    description: str,
) -> tuple[str, str, str]:
    if reference_type not in WalletTransaction.ReferenceType.values:
        raise ValidationError("Invalid wallet transaction reference type.")

    if reference_id is None or not str(reference_id).strip():
        raise ValidationError("Reference ID is required.")
    clean_reference_id = str(reference_id).strip()
    if len(clean_reference_id) > 100:
        raise ValidationError("Reference ID exceeds maximum length of 100 characters.")

    if not isinstance(idempotency_key, str) or not idempotency_key.strip():
        raise ValidationError("Idempotency key is required.")
    clean_idempotency_key = idempotency_key.strip()
    if len(clean_idempotency_key) > 120:
        raise ValidationError("Idempotency key exceeds maximum length of 120 characters.")

    if not isinstance(description, str) or not description.strip():
        raise ValidationError("Description is required.")

    return clean_reference_id, clean_idempotency_key, description.strip()


def get_or_create_wallet(*, user) -> Wallet:
    _validate_user(user)

    existing = Wallet.objects.filter(user=user).first()
    if existing is not None:
        return existing

    try:
        with transaction.atomic():
            return Wallet.objects.create(user=user)
    except IntegrityError:
        return Wallet.objects.get(user=user)


def get_wallet_balance(*, user) -> Decimal:
    _validate_user(user)

    balance = (
        Wallet.objects
        .filter(user=user)
        .values_list("balance", flat=True)
        .first()
    )
    if balance is None:
        return Decimal("0.00")
    return balance


def _apply_wallet_transaction(
    *,
    user,
    transaction_type: str,
    amount,
    reference_type: str,
    reference_id: str,
    idempotency_key: str,
    description: str,
    created_by=None,
) -> WalletTransaction:
    _validate_user(user)
    parsed_amount = _validate_amount(amount)
    clean_reference_id, clean_idempotency_key, clean_description = (
        _validate_transaction_metadata(
            reference_type=reference_type,
            reference_id=reference_id,
            idempotency_key=idempotency_key,
            description=description,
        )
    )

    wallet = get_or_create_wallet(user=user)

    with transaction.atomic():
        locked_wallet = Wallet.objects.select_for_update().get(pk=wallet.pk)

        existing_tx = (
            WalletTransaction.objects
            .filter(idempotency_key=clean_idempotency_key)
            .first()
        )
        if existing_tx is not None:
            if (
                existing_tx.wallet_id == locked_wallet.id
                and existing_tx.transaction_type == transaction_type
                and existing_tx.amount == parsed_amount
                and existing_tx.reference_type == reference_type
                and existing_tx.reference_id == clean_reference_id
            ):
                return existing_tx

            raise ValidationError(
                "Idempotency key already used with different transaction details."
            )

        if transaction_type == WalletTransaction.TransactionType.DEBIT:
            if locked_wallet.balance < parsed_amount:
                raise ValidationError("Insufficient wallet balance.")
            new_balance = locked_wallet.balance - parsed_amount
        elif transaction_type == WalletTransaction.TransactionType.CREDIT:
            new_balance = locked_wallet.balance + parsed_amount
            if new_balance > MAX_WALLET_AMOUNT:
                raise ValidationError(
                    "Wallet balance exceeds maximum allowed precision."
                )
        else:
            raise ValidationError("Invalid wallet transaction type.")

        locked_wallet.balance = new_balance
        locked_wallet.save(update_fields=["balance", "updated_at"])

        try:
            with transaction.atomic():
                return WalletTransaction.objects.create(
                    wallet=locked_wallet,
                    transaction_type=transaction_type,
                    amount=parsed_amount,
                    balance_after=new_balance,
                    reference_type=reference_type,
                    reference_id=clean_reference_id,
                    idempotency_key=clean_idempotency_key,
                    description=clean_description,
                    created_by=created_by,
                )
        except IntegrityError as exc:
            raise ValidationError(
                "Could not record wallet transaction due to an integrity conflict."
            ) from exc


def credit_wallet(
    *,
    user,
    amount,
    reference_type: str,
    reference_id: str,
    idempotency_key: str,
    description: str,
    created_by=None,
) -> WalletTransaction:
    return _apply_wallet_transaction(
        user=user,
        transaction_type=WalletTransaction.TransactionType.CREDIT,
        amount=amount,
        reference_type=reference_type,
        reference_id=reference_id,
        idempotency_key=idempotency_key,
        description=description,
        created_by=created_by,
    )


def debit_wallet(
    *,
    user,
    amount,
    reference_type: str,
    reference_id: str,
    idempotency_key: str,
    description: str,
    created_by=None,
) -> WalletTransaction:
    return _apply_wallet_transaction(
        user=user,
        transaction_type=WalletTransaction.TransactionType.DEBIT,
        amount=amount,
        reference_type=reference_type,
        reference_id=reference_id,
        idempotency_key=idempotency_key,
        description=description,
        created_by=created_by,
    )
