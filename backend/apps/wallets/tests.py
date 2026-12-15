from decimal import Decimal
import threading
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.db import DatabaseError, IntegrityError, connection, connections, transaction
from django.test import TestCase, TransactionTestCase
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User

from .models import Wallet, WalletTransaction
from .services import (
    credit_wallet,
    debit_wallet,
    get_or_create_wallet,
    get_wallet_balance,
)


class WalletModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="walletuser",
            email="walletuser@example.com",
            password="TestPassword123!",
        )

    def test_wallet_creation_defaults_to_zero_and_allows_zero_balance(self):
        wallet = Wallet.objects.create(user=self.user)
        self.assertEqual(wallet.balance, Decimal("0.00"))

    def test_one_wallet_per_user_enforced(self):
        Wallet.objects.create(user=self.user, balance=Decimal("100.00"))
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Wallet.objects.create(user=self.user, balance=Decimal("50.00"))

    def test_negative_wallet_balance_rejected(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Wallet.objects.create(user=self.user, balance=Decimal("-1.00"))

    def test_wallet_transaction_credit_and_debit_creation(self):
        wallet = Wallet.objects.create(user=self.user, balance=Decimal("500.00"))

        credit_tx = WalletTransaction.objects.create(
            wallet=wallet,
            transaction_type=WalletTransaction.TransactionType.CREDIT,
            amount=Decimal("250.00"),
            balance_after=Decimal("750.00"),
            reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
            reference_id="1",
            idempotency_key="return_refund:1",
            description="Return refund credited",
        )
        debit_tx = WalletTransaction.objects.create(
            wallet=wallet,
            transaction_type=WalletTransaction.TransactionType.DEBIT,
            amount=Decimal("150.00"),
            balance_after=Decimal("600.00"),
            reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
            reference_id="2",
            idempotency_key="order_debit:2",
            description="Order payment",
        )

        self.assertEqual(credit_tx.transaction_type, WalletTransaction.TransactionType.CREDIT)
        self.assertEqual(debit_tx.transaction_type, WalletTransaction.TransactionType.DEBIT)

    def test_wallet_transaction_constraints_reject_zero_negative_and_duplicate_idempotency(self):
        wallet = Wallet.objects.create(user=self.user, balance=Decimal("500.00"))

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                WalletTransaction.objects.create(
                    wallet=wallet,
                    transaction_type=WalletTransaction.TransactionType.CREDIT,
                    amount=Decimal("0.00"),
                    balance_after=Decimal("500.00"),
                    reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
                    reference_id="1",
                    idempotency_key="zero-amt",
                    description="Zero amount",
                )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                WalletTransaction.objects.create(
                    wallet=wallet,
                    transaction_type=WalletTransaction.TransactionType.DEBIT,
                    amount=Decimal("-10.00"),
                    balance_after=Decimal("490.00"),
                    reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
                    reference_id="1",
                    idempotency_key="neg-amt",
                    description="Negative amount",
                )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                WalletTransaction.objects.create(
                    wallet=wallet,
                    transaction_type=WalletTransaction.TransactionType.DEBIT,
                    amount=Decimal("600.00"),
                    balance_after=Decimal("-100.00"),
                    reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
                    reference_id="1",
                    idempotency_key="neg-bal-after",
                    description="Negative balance_after",
                )

        WalletTransaction.objects.create(
            wallet=wallet,
            transaction_type=WalletTransaction.TransactionType.CREDIT,
            amount=Decimal("100.00"),
            balance_after=Decimal("600.00"),
            reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
            reference_id="10",
            idempotency_key="dup-key",
            description="First",
        )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                WalletTransaction.objects.create(
                    wallet=wallet,
                    transaction_type=WalletTransaction.TransactionType.CREDIT,
                    amount=Decimal("100.00"),
                    balance_after=Decimal("700.00"),
                    reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
                    reference_id="10",
                    idempotency_key="dup-key",
                    description="Duplicate",
                )


class WalletTransactionAdminTests(TestCase):
    def setUp(self):
        from django.contrib.admin.sites import AdminSite
        from django.test import RequestFactory

        from .admin import WalletAdmin, WalletTransactionAdmin

        self.site = AdminSite()
        self.tx_admin = WalletTransactionAdmin(WalletTransaction, self.site)
        self.wallet_admin = WalletAdmin(Wallet, self.site)
        self.superuser = User.objects.create_superuser(
            username="walletadmin",
            email="walletadmin@example.com",
            password="AdminPassword123!",
        )
        self.factory = RequestFactory()
        self.request = self.factory.get("/admin/wallets/wallettransaction/")
        self.request.user = self.superuser

        self.wallet = Wallet.objects.create(user=self.superuser, balance=Decimal("100.00"))
        self.tx = WalletTransaction.objects.create(
            wallet=self.wallet,
            transaction_type=WalletTransaction.TransactionType.CREDIT,
            amount=Decimal("100.00"),
            balance_after=Decimal("100.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="1",
            idempotency_key="admin-test-1",
            description="Initial credit",
            created_by=self.superuser,
        )

    def test_wallet_transaction_admin_is_read_only(self):
        self.assertFalse(self.tx_admin.has_add_permission(self.request))
        self.assertFalse(self.tx_admin.has_change_permission(self.request))
        self.assertFalse(self.tx_admin.has_change_permission(self.request, obj=self.tx))
        self.assertFalse(self.tx_admin.has_delete_permission(self.request))
        self.assertFalse(self.tx_admin.has_delete_permission(self.request, obj=self.tx))
        self.assertTrue(self.tx_admin.has_view_permission(self.request, obj=self.tx))

        readonly = set(self.tx_admin.get_readonly_fields(self.request, obj=self.tx))
        self.assertTrue(
            {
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
            }.issubset(readonly)
        )

    def test_wallet_admin_permissions_not_restricted(self):
        self.assertTrue(self.wallet_admin.has_add_permission(self.request))
        self.assertTrue(self.wallet_admin.has_change_permission(self.request, obj=self.wallet))
        self.assertTrue(self.wallet_admin.has_delete_permission(self.request, obj=self.wallet))


class WalletServiceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="serviceuser",
            email="serviceuser@example.com",
            password="TestPassword123!",
        )

    def test_get_or_create_wallet_and_balance_read_without_write(self):
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))
        self.assertFalse(Wallet.objects.filter(user=self.user).exists())

        wallet1 = get_or_create_wallet(user=self.user)
        wallet2 = get_or_create_wallet(user=self.user)
        self.assertEqual(wallet1.id, wallet2.id)
        self.assertEqual(wallet1.balance, Decimal("0.00"))
        self.assertEqual(Wallet.objects.filter(user=self.user).count(), 1)

    def test_credit_wallet_and_idempotency(self):
        tx1 = credit_wallet(
            user=self.user,
            amount=Decimal("250.50"),
            reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
            reference_id="RR-1",
            idempotency_key="credit-rr-1",
            description="Return refund",
        )
        self.assertEqual(tx1.transaction_type, WalletTransaction.TransactionType.CREDIT)
        self.assertEqual(tx1.amount, Decimal("250.50"))
        self.assertEqual(tx1.balance_after, Decimal("250.50"))
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("250.50"))
        self.assertEqual(WalletTransaction.objects.filter(wallet__user=self.user).count(), 1)

        # Matching idempotency retry returns same transaction without double credit
        tx2 = credit_wallet(
            user=self.user,
            amount="250.50",
            reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
            reference_id="RR-1",
            idempotency_key="credit-rr-1",
            description="Return refund retry",
        )
        self.assertEqual(tx1.id, tx2.id)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("250.50"))
        self.assertEqual(WalletTransaction.objects.filter(wallet__user=self.user).count(), 1)

        # Conflicting idempotency request is rejected
        with self.assertRaises(ValidationError):
            credit_wallet(
                user=self.user,
                amount=Decimal("100.00"),
                reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
                reference_id="RR-1",
                idempotency_key="credit-rr-1",
                description="Conflicting amount",
            )

    def test_debit_wallet_insufficient_balance_and_idempotency(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("500.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="ADJ-1",
            idempotency_key="init-credit-1",
            description="Initial balance",
        )

        # Insufficient balance rejected without mutating wallet
        with self.assertRaises(ValidationError):
            debit_wallet(
                user=self.user,
                amount=Decimal("600.00"),
                reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
                reference_id="ORD-1",
                idempotency_key="debit-ord-fail",
                description="Too large",
            )
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("500.00"))
        self.assertEqual(WalletTransaction.objects.filter(wallet__user=self.user).count(), 1)

        # Valid debit
        tx1 = debit_wallet(
            user=self.user,
            amount=Decimal("175.25"),
            reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
            reference_id="ORD-1",
            idempotency_key="debit-ord-1",
            description="Order payment",
        )
        self.assertEqual(tx1.transaction_type, WalletTransaction.TransactionType.DEBIT)
        self.assertEqual(tx1.balance_after, Decimal("324.75"))
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("324.75"))

        # Matching idempotency retry does not debit twice
        tx2 = debit_wallet(
            user=self.user,
            amount=Decimal("175.25"),
            reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
            reference_id="ORD-1",
            idempotency_key="debit-ord-1",
            description="Order payment retry",
        )
        self.assertEqual(tx1.id, tx2.id)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("324.75"))

        # Conflicting idempotency request is rejected
        with self.assertRaises(ValidationError):
            debit_wallet(
                user=self.user,
                amount=Decimal("100.00"),
                reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
                reference_id="ORD-1",
                idempotency_key="debit-ord-1",
                description="Conflicting debit",
            )

    def test_amount_validation_and_decimal_consistency(self):
        invalid_amounts = [
            Decimal("0.00"),
            Decimal("-5.00"),
            "NaN",
            "Infinity",
            "-Infinity",
            float("nan"),
            float("inf"),
            "10.123",
            Decimal("0.001"),
            "100000000.00",  # exceeds max_digits=10, decimal_places=2
            True,
            None,
            "not-a-number",
        ]
        for idx, bad_amount in enumerate(invalid_amounts):
            with self.assertRaises(ValidationError, msg=f"Failed to reject {bad_amount!r}"):
                credit_wallet(
                    user=self.user,
                    amount=bad_amount,
                    reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
                    reference_id="VAL-1",
                    idempotency_key=f"bad-credit-{idx}",
                    description="Invalid amount",
                )

        credit_wallet(
            user=self.user,
            amount="100.10",
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="1",
            idempotency_key="seq-1",
            description="Credit 1",
        )
        credit_wallet(
            user=self.user,
            amount="49.90",
            reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
            reference_id="2",
            idempotency_key="seq-2",
            description="Credit 2",
        )
        debit_wallet(
            user=self.user,
            amount="30.25",
            reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
            reference_id="3",
            idempotency_key="seq-3",
            description="Debit 1",
        )
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("119.75"))

    def test_atomic_rollback_when_ledger_creation_fails(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("200.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="1",
            idempotency_key="rb-init",
            description="Initial",
        )

        with patch.object(
            WalletTransaction.objects,
            "create",
            side_effect=RuntimeError("Simulated DB failure"),
        ):
            with self.assertRaises(RuntimeError):
                debit_wallet(
                    user=self.user,
                    amount=Decimal("50.00"),
                    reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
                    reference_id="2",
                    idempotency_key="rb-fail",
                    description="Should roll back",
                )

        self.assertEqual(get_wallet_balance(user=self.user), Decimal("200.00"))
        self.assertEqual(WalletTransaction.objects.filter(wallet__user=self.user).count(), 1)

    def test_append_only_django_and_postgresql_trigger_protections(self):
        tx = credit_wallet(
            user=self.user,
            amount=Decimal("100.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="1",
            idempotency_key="append-only-1",
            description="Initial ledger row",
        )

        # Django-level: instance save/update rejected
        tx.description = "Tampered"
        with self.assertRaises(ValidationError):
            tx.save()
        with self.assertRaises(ValidationError):
            tx.save(force_update=True)

        # Django-level: instance delete rejected
        with self.assertRaises(ValidationError):
            tx.delete()

        # Django-level: QuerySet update, bulk_update, delete rejected
        with self.assertRaises(ValidationError):
            WalletTransaction.objects.filter(id=tx.id).update(amount=Decimal("999.00"))
        with self.assertRaises(ValidationError):
            WalletTransaction.objects.bulk_update([tx], ["description"])
        with self.assertRaises(ValidationError):
            WalletTransaction.objects.filter(id=tx.id).delete()

        # PostgreSQL trigger-level: raw SQL UPDATE and DELETE rejected
        with self.assertRaises(DatabaseError):
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute(
                        "UPDATE wallet_transactions SET amount = %s WHERE id = %s",
                        [Decimal("999.00"), tx.id],
                    )

        with self.assertRaises(DatabaseError):
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute(
                        "DELETE FROM wallet_transactions WHERE id = %s",
                        [tx.id],
                    )

        tx.refresh_from_db()
        self.assertEqual(tx.amount, Decimal("100.00"))
        self.assertEqual(tx.description, "Initial ledger row")


class WalletConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="concurrentuser",
            email="concurrentuser@example.com",
            password="TestPassword123!",
        )

    def test_concurrent_get_or_create_wallet_creates_single_wallet(self):
        results = []
        errors = []
        barrier = threading.Barrier(4)

        def worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                wallet = get_or_create_wallet(user=self.user)
                results.append(wallet.id)
            except Exception as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        threads = [threading.Thread(target=worker) for _ in range(4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=10)

        self.assertEqual(errors, [])
        self.assertEqual(len(results), 4)
        self.assertEqual(len(set(results)), 1)
        self.assertEqual(Wallet.objects.filter(user=self.user).count(), 1)

    def test_concurrent_competing_debits_prevent_negative_balance(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("100.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="CONC-INIT",
            idempotency_key="conc-init",
            description="Initial balance",
        )

        successes = []
        failures = []
        barrier = threading.Barrier(2)

        def worker(idx):
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                tx = debit_wallet(
                    user=self.user,
                    amount=Decimal("75.00"),
                    reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
                    reference_id=f"ORD-{idx}",
                    idempotency_key=f"conc-debit-{idx}",
                    description=f"Competing debit {idx}",
                )
                successes.append(tx.id)
            except ValidationError as exc:
                failures.append(exc)
            finally:
                connections.close_all()

        threads = [threading.Thread(target=worker, args=(i,)) for i in range(2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=10)

        self.assertEqual(len(successes), 1)
        self.assertEqual(len(failures), 1)

        wallet = Wallet.objects.get(user=self.user)
        self.assertEqual(wallet.balance, Decimal("25.00"))
        latest_tx = WalletTransaction.objects.filter(wallet=wallet).order_by("-created_at", "-id").first()
        self.assertEqual(latest_tx.balance_after, wallet.balance)

    def test_concurrent_duplicate_idempotency_requests_debit_once(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("200.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="DUP-INIT",
            idempotency_key="dup-conc-init",
            description="Initial balance",
        )

        tx_ids = []
        errors = []
        barrier = threading.Barrier(2)

        def worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                tx = debit_wallet(
                    user=self.user,
                    amount=Decimal("80.00"),
                    reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
                    reference_id="ORD-SAME",
                    idempotency_key="conc-same-key",
                    description="Duplicate concurrent debit",
                )
                tx_ids.append(tx.id)
            except Exception as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        threads = [threading.Thread(target=worker) for _ in range(2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=10)

        self.assertEqual(errors, [])
        self.assertEqual(len(tx_ids), 2)
        self.assertEqual(len(set(tx_ids)), 1)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("120.00"))


class WalletAPITests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="apiuser",
            email="apiuser@example.com",
            password="TestPassword123!",
        )
        self.other_user = User.objects.create_user(
            username="otherapiuser",
            email="otherapiuser@example.com",
            password="TestPassword123!",
        )

    def test_unauthenticated_requests_rejected(self):
        res_summary = self.client.get("/api/wallet/")
        res_txs = self.client.get("/api/wallet/transactions/")
        self.assertEqual(res_summary.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(res_txs.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_missing_wallet_returns_zero_without_creating_record(self):
        self.client.force_authenticate(user=self.user)
        res = self.client.get("/api/wallet/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["balance"], "0.00")
        self.assertIsNone(res.data["updated_at"])
        self.assertFalse(Wallet.objects.filter(user=self.user).exists())

        res_tx = self.client.get("/api/wallet/transactions/")
        self.assertEqual(res_tx.status_code, status.HTTP_200_OK)
        self.assertEqual(res_tx.data["count"], 0)
        self.assertEqual(res_tx.data["results"], [])
        self.assertFalse(Wallet.objects.filter(user=self.user).exists())

    def test_authenticated_customer_summary_and_paginated_transactions(self):
        # Other user's transaction must never appear
        credit_wallet(
            user=self.other_user,
            amount=Decimal("999.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="OTHER-1",
            idempotency_key="other-tx-1",
            description="Other user credit",
        )

        for i in range(1, 13):
            credit_wallet(
                user=self.user,
                amount=Decimal("10.00"),
                reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
                reference_id=f"RR-{i}",
                idempotency_key=f"api-tx-{i}",
                description=f"Refund #{i}",
            )

        self.client.force_authenticate(user=self.user)

        summary_res = self.client.get("/api/wallet/")
        self.assertEqual(summary_res.status_code, status.HTTP_200_OK)
        self.assertEqual(summary_res.data["balance"], "120.00")
        self.assertIsNotNone(summary_res.data["updated_at"])

        page1 = self.client.get("/api/wallet/transactions/")
        self.assertEqual(page1.status_code, status.HTTP_200_OK)
        self.assertEqual(page1.data["count"], 12)
        self.assertIsNotNone(page1.data["next"])
        self.assertIsNone(page1.data["previous"])
        self.assertEqual(len(page1.data["results"]), 10)

        # Ordered newest first and no idempotency_key exposed
        first_item = page1.data["results"][0]
        self.assertEqual(first_item["reference_id"], "RR-12")
        self.assertNotIn("idempotency_key", first_item)
        self.assertEqual(
            set(first_item.keys()),
            {
                "id",
                "transaction_type",
                "amount",
                "balance_after",
                "reference_type",
                "reference_id",
                "description",
                "created_at",
            },
        )

        page2 = self.client.get("/api/wallet/transactions/?page=2")
        self.assertEqual(page2.status_code, status.HTTP_200_OK)
        self.assertEqual(len(page2.data["results"]), 2)
        self.assertEqual(page2.data["results"][-1]["reference_id"], "RR-1")

        # GET did not mutate balance or ledger
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("120.00"))
        self.assertEqual(WalletTransaction.objects.filter(wallet__user=self.user).count(), 12)


class WalletAdminProtectionTests(TestCase):
    def test_wallet_admin_makes_balance_readonly_without_blocking_wallet_admin(self):
        from django.contrib.admin.sites import AdminSite
        from django.test import RequestFactory
        from .admin import WalletAdmin
        from .models import Wallet

        admin_user = User.objects.create_superuser(
            username="walletadmin",
            email="walletadmin@example.com",
            password="Password123!",
        )
        wallet = Wallet.objects.create(user=admin_user)
        request = RequestFactory().get("/admin/wallets/wallet/")
        request.user = admin_user
        model_admin = WalletAdmin(Wallet, AdminSite())

        self.assertIn("balance", model_admin.get_readonly_fields(request))
        self.assertIn("balance", model_admin.get_readonly_fields(request, obj=wallet))
        self.assertIn("user", model_admin.get_readonly_fields(request, obj=wallet))
