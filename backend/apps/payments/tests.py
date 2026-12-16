from datetime import timedelta
from decimal import Decimal
import threading
from unittest.mock import MagicMock, patch

from django.core.exceptions import ValidationError
from django.db import connections
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from apps.accounts.models import User
from apps.carts.models import Cart, CartItem
from apps.categories.models import Category
from apps.customers.models import Address
from apps.orders.models import Order
from apps.orders.services import cancel_order, place_order
from apps.payments.models import Payment, PaymentTransaction
from apps.payments.services import (
    MAX_PAYMENT_ATTEMPTS,
    create_razorpay_payment,
    mark_razorpay_payment_failed,
    verify_razorpay_payment,
)
from apps.products.models import Brand, Product, ProductVariant
from apps.wallets.models import WalletTransaction
from apps.wallets.services import credit_wallet, get_wallet_balance


class RazorpayWalletPaymentTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="rzpwallet",
            email="rzpwallet@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Adidas", slug="adidas")
        self.category = Category.objects.create(name="Sneakers", slug="sneakers")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Ultraboost",
            slug="ultraboost",
            gender=Product.Gender.MEN,
            price=Decimal("3000.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="ADI-UB-9",
            size="9",
            color="Black",
            stock_quantity=10,
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name="RZP User",
            phone_number="9876543210",
            address_line_1="MG Road",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)

    def test_partial_wallet_razorpay_charges_and_verifies_payable_amount(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("1200.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="RZP-TOPUP-1",
            idempotency_key="rzp-topup-1",
            description="Wallet topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )
        self.assertEqual(order.total_amount, Decimal("3000.00"))
        self.assertEqual(order.wallet_amount_used, Decimal("1200.00"))
        self.assertEqual(order.payable_amount, Decimal("1800.00"))

        mock_client = MagicMock()
        mock_client.order.create.return_value = {"id": "order_rzp_partial_1"}
        mock_client.payment.fetch.return_value = {
            "id": "pay_rzp_partial_1",
            "order_id": "order_rzp_partial_1",
            "amount": 180000,
            "currency": "INR",
            "status": "captured",
        }

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            payment, _ = create_razorpay_payment(order_id=order.id)
            self.assertEqual(payment.amount, Decimal("1800.00"))
            mock_client.order.create.assert_called_once_with(
                data={
                    "amount": 180000,
                    "currency": "INR",
                    "receipt": f"{order.order_number}-A1",
                }
            )

            tx = verify_razorpay_payment(
                razorpay_order_id="order_rzp_partial_1",
                razorpay_payment_id="pay_rzp_partial_1",
                razorpay_signature="sig_ok",
            )
            # Duplicate verification returns same captured transaction
            tx_dup = verify_razorpay_payment(
                razorpay_order_id="order_rzp_partial_1",
                razorpay_payment_id="pay_rzp_partial_1",
                razorpay_signature="sig_ok",
            )
            self.assertEqual(tx.id, tx_dup.id)

        order.refresh_from_db()
        self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
        self.assertEqual(order.order_status, Order.OrderStatus.CONFIRMED)

    def test_verify_rejects_gateway_amount_mismatch_against_payable_amount(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="RZP-TOPUP-2",
            idempotency_key="rzp-topup-2",
            description="Wallet topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )

        mock_client = MagicMock()
        mock_client.order.create.return_value = {"id": "order_rzp_mismatch"}
        mock_client.payment.fetch.return_value = {
            "id": "pay_rzp_mismatch",
            "order_id": "order_rzp_mismatch",
            "amount": 300000,  # total_amount instead of payable_amount (200000)
            "currency": "INR",
            "status": "captured",
        }

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            create_razorpay_payment(order_id=order.id)
            with self.assertRaises(ValidationError):
                verify_razorpay_payment(
                    razorpay_order_id="order_rzp_mismatch",
                    razorpay_payment_id="pay_rzp_mismatch",
                    razorpay_signature="sig_ok",
                )

    def test_full_wallet_and_zero_payable_cannot_create_razorpay_payment(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("5000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="RZP-TOPUP-3",
            idempotency_key="rzp-topup-3",
            description="Wallet topup",
        )
        wallet_order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.WALLET,
        )
        with self.assertRaises(ValidationError):
            create_razorpay_payment(order_id=wallet_order.id)

        # Even if an order row had RAZORPAY method with payable_amount=0.00, reject it
        zero_payable_order = Order.objects.create(
            user=self.user,
            order_number="SNK-ZERO-PAYABLE",
            order_status=Order.OrderStatus.PENDING,
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PENDING,
            payment_expires_at=wallet_order.created_at + __import__("datetime").timedelta(minutes=15),
            subtotal=Decimal("1000.00"),
            total_amount=Decimal("1000.00"),
            wallet_amount_used=Decimal("1000.00"),
            payable_amount=Decimal("0.00"),
            shipping_full_name="Test",
            shipping_phone="9876543210",
            shipping_address_line_1="Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
        )
        with self.assertRaises(ValidationError):
            create_razorpay_payment(order_id=zero_payable_order.id)

    def test_razorpay_retry_and_attempt_limit_preserved_with_partial_wallet(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("500.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="RZP-TOPUP-4",
            idempotency_key="rzp-topup-4",
            description="Wallet topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )

        mock_client = MagicMock()
        mock_client.order.payments.return_value = {"items": [{"status": "failed"}]}
        mock_client.order.create.side_effect = [
            {"id": "order_retry_1"},
            {"id": "order_retry_2"},
            {"id": "order_retry_3"},
        ]

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            for idx in range(1, MAX_PAYMENT_ATTEMPTS + 1):
                payment, _ = create_razorpay_payment(order_id=order.id)
                self.assertEqual(payment.attempt_number, idx)
                self.assertEqual(payment.amount, Decimal("2500.00"))
                mock_client.payment.fetch.return_value = {
                    "id": f"pay_fail_{idx}",
                    "order_id": f"order_retry_{idx}",
                    "amount": 250000,
                    "currency": "INR",
                    "status": "failed",
                    "error_description": "Bank declined",
                }
                mark_razorpay_payment_failed(
                    razorpay_order_id=f"order_retry_{idx}",
                    razorpay_payment_id=f"pay_fail_{idx}",
                )

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(Payment.objects.filter(order=order).count(), MAX_PAYMENT_ATTEMPTS)
        self.assertEqual(PaymentTransaction.objects.filter(payment__order=order).count(), MAX_PAYMENT_ATTEMPTS)

        # Wallet debit was reversed on 3rd failure cancellation
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("500.00"))
        self.assertEqual(
            WalletTransaction.objects.filter(idempotency_key=f"order_reversal:{order.id}").count(),
            1,
        )

    def test_first_and_second_failures_preserve_wallet_debit_and_third_reverses_once(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="RZP-FAIL-SEQ",
            idempotency_key="rzp-fail-seq-topup",
            description="Topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))

        mock_client = MagicMock()
        mock_client.order.payments.return_value = {"items": [{"status": "failed"}]}
        mock_client.order.create.side_effect = [
            {"id": "order_seq_1"},
            {"id": "order_seq_2"},
            {"id": "order_seq_3"},
        ]

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            for idx in (1, 2):
                create_razorpay_payment(order_id=order.id)
                mock_client.payment.fetch.return_value = {
                    "id": f"pay_seq_{idx}",
                    "order_id": f"order_seq_{idx}",
                    "amount": 200000,
                    "currency": "INR",
                    "status": "failed",
                }
                mark_razorpay_payment_failed(
                    razorpay_order_id=f"order_seq_{idx}",
                    razorpay_payment_id=f"pay_seq_{idx}",
                )
                order.refresh_from_db()
                self.assertEqual(order.order_status, Order.OrderStatus.PENDING)
                self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))

            create_razorpay_payment(order_id=order.id)
            mock_client.payment.fetch.return_value = {
                "id": "pay_seq_3",
                "order_id": "order_seq_3",
                "amount": 200000,
                "currency": "INR",
                "status": "failed",
            }
            mark_razorpay_payment_failed(
                razorpay_order_id="order_seq_3",
                razorpay_payment_id="pay_seq_3",
            )

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))
        self.assertEqual(
            WalletTransaction.objects.filter(idempotency_key=f"order_reversal:{order.id}").count(),
            1,
        )

    def test_expiry_failure_callback_cancels_and_reverses_wallet_once(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("800.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="RZP-EXP-1",
            idempotency_key="rzp-exp-topup",
            description="Topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )

        mock_client = MagicMock()
        mock_client.order.payments.return_value = {"items": [{"status": "failed"}]}
        mock_client.order.create.return_value = {"id": "order_exp_1"}
        mock_client.payment.fetch.return_value = {
            "id": "pay_exp_1",
            "order_id": "order_exp_1",
            "amount": 220000,
            "currency": "INR",
            "status": "failed",
        }

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            create_razorpay_payment(order_id=order.id)
            Order.objects.filter(id=order.id).update(
                payment_expires_at=timezone.now() - timedelta(minutes=1)
            )
            mark_razorpay_payment_failed(
                razorpay_order_id="order_exp_1",
                razorpay_payment_id="pay_exp_1",
            )
            # Repeated callback must not reverse twice
            mark_razorpay_payment_failed(
                razorpay_order_id="order_exp_1",
                razorpay_payment_id="pay_exp_1",
            )

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("800.00"))
        self.assertEqual(
            WalletTransaction.objects.filter(idempotency_key=f"order_reversal:{order.id}").count(),
            1,
        )


class RazorpayVerificationCancellationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="rzp_conc",
            email="rzp_conc@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Asics", slug="asics")
        self.category = Category.objects.create(name="Running", slug="running")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Kayano",
            slug="kayano",
            gender=Product.Gender.MEN,
            price=Decimal("3000.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="ASC-KAY-9",
            size="9",
            color="Blue",
            stock_quantity=4,
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name="Conc RZP",
            phone_number="9876543210",
            address_line_1="Street 3",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)

    def test_concurrent_verify_and_cancel_maintain_order_payment_and_wallet_consistency(self):
        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="CONC-RZP",
            idempotency_key="conc-rzp-topup",
            description="Topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )

        mock_client = MagicMock()
        mock_client.order.payments.return_value = {"items": []}
        mock_client.order.create.return_value = {"id": "order_conc_1"}
        mock_client.payment.fetch.return_value = {
            "id": "pay_conc_1",
            "order_id": "order_conc_1",
            "amount": 200000,
            "currency": "INR",
            "status": "captured",
        }

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            create_razorpay_payment(order_id=order.id)

            cancel_errors = []
            verify_errors = []
            barrier = threading.Barrier(2)

            def verify_worker():
                connections.close_all()
                try:
                    barrier.wait(timeout=5)
                    verify_razorpay_payment(
                        razorpay_order_id="order_conc_1",
                        razorpay_payment_id="pay_conc_1",
                        razorpay_signature="sig_ok",
                    )
                except Exception as exc:
                    verify_errors.append(exc)
                finally:
                    connections.close_all()

            def cancel_worker():
                connections.close_all()
                try:
                    barrier.wait(timeout=5)
                    cancel_order(user=self.user, order_id=order.id)
                except ValidationError as exc:
                    cancel_errors.append(exc)
                finally:
                    connections.close_all()

            t1 = threading.Thread(target=verify_worker)
            t2 = threading.Thread(target=cancel_worker)
            t1.start()
            t2.start()
            t1.join(timeout=10)
            t2.join(timeout=10)

        self.assertEqual(verify_errors, [])
        order.refresh_from_db()
        tx = PaymentTransaction.objects.get(provider_payment_id="pay_conc_1")

        if order.order_status == Order.OrderStatus.CONFIRMED:
            # Verify won the lock and order remained confirmed
            self.assertEqual(len(cancel_errors), 1)
            self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
            self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))
            self.assertEqual(tx.refund_status, PaymentTransaction.RefundStatus.NOT_REQUIRED)
        elif order.payment_status == Order.PaymentStatus.REFUNDED:
            # Verify won the lock first, then cancel_worker cancelled and refunded both wallet + Razorpay portions
            self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
            self.assertEqual(cancel_errors, [])
            self.assertEqual(get_wallet_balance(user=self.user), Decimal("3000.00"))
            self.assertEqual(tx.refund_status, PaymentTransaction.RefundStatus.PROCESSED)
        else:
            # Cancellation won the lock first: order stays CANCELLED, wallet reversed once, capture flagged for review
            self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
            self.assertEqual(cancel_errors, [])
            self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))
            self.assertEqual(tx.refund_status, PaymentTransaction.RefundStatus.REVIEW_REQUIRED)


class RazorpayGatewayCancellationGuardTests(TestCase):
    def setUp(self):
        from apps.coupons.models import Coupon

        self.user = User.objects.create_user(
            username="gwguard",
            email="gwguard@example.com",
            password="TestPassword123!",
        )
        self.admin = User.objects.create_user(
            username="gwadmin",
            email="gwadmin@example.com",
            password="AdminPassword123!",
            role="admin",
        )
        self.brand = Brand.objects.create(name="NewBalance", slug="new-balance")
        self.category = Category.objects.create(name="Lifestyle", slug="lifestyle")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="574",
            slug="nb-574",
            gender=Product.Gender.MEN,
            price=Decimal("4000.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="NB-574-9",
            size="9",
            color="Navy",
            stock_quantity=5,
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name="GW Guard",
            phone_number="9876543210",
            address_line_1="Street 9",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.coupon = Coupon.objects.create(
            code="GW10",
            discount_type=Coupon.DiscountType.PERCENTAGE,
            discount_value=Decimal("10.00"),
            minimum_order_amount=Decimal("500.00"),
            usage_limit=10,
            start_at=timezone.now() - timedelta(days=1),
            expires_at=timezone.now() + timedelta(days=7),
            is_active=True,
            created_by=self.admin,
        )
        self.cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)

    def _place_partial_wallet_razorpay_order(self, with_coupon=True):
        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="GW-TOPUP",
            idempotency_key=f"gw-topup-{Order.objects.count()}",
            description="Topup",
        )
        return place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            coupon_code="GW10" if with_coupon else None,
            use_wallet=True,
        )

    def test_blocking_gateway_statuses_reject_customer_and_admin_cancellation(self):
        from apps.coupons.models import CouponUsage
        from apps.orders.services import admin_update_order_status

        order = self._place_partial_wallet_razorpay_order(with_coupon=True)
        Payment.objects.create(
            order=order,
            attempt_number=1,
            provider=Payment.Provider.RAZORPAY,
            provider_order_id="order_gw_block",
            amount=order.payable_amount,
            status=Payment.PaymentStatus.CREATED,
        )

        blocking_payloads = [
            {"items": [{"status": "created"}]},
            {"items": [{"status": "authorized"}]},
            {"items": [{"status": "captured"}]},
            {"items": [{"status": "refunded"}]},
            {"items": [{"status": "failed"}, {"status": "captured"}]},
            {"items": [{"status": "unknown_status"}]},
            {"items": [{}]},
            {"unexpected": "shape"},
        ]

        mock_client = MagicMock()
        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            for payload in blocking_payloads:
                mock_client.order.payments.return_value = payload
                with self.assertRaises(ValidationError):
                    cancel_order(user=self.user, order_id=order.id)
                with self.assertRaises(ValidationError):
                    admin_update_order_status(
                        order_id=order.id,
                        new_status=Order.OrderStatus.CANCELLED,
                    )

            # Gateway timeout / API error also fails closed
            mock_client.order.payments.side_effect = RuntimeError("Gateway timeout")
            with self.assertRaises(ValidationError):
                cancel_order(user=self.user, order_id=order.id)
            with self.assertRaises(ValidationError):
                admin_update_order_status(
                    order_id=order.id,
                    new_status=Order.OrderStatus.CANCELLED,
                )

        # Wallet balance, stock, and coupon state remain completely unchanged
        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.PENDING)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 4)
        usage = CouponUsage.objects.get(order=order, coupon=self.coupon)
        self.assertEqual(usage.status, CouponUsage.UsageStatus.RESERVED)

    def test_multiple_payment_records_all_inspected(self):
        order = self._place_partial_wallet_razorpay_order(with_coupon=False)
        Payment.objects.create(
            order=order,
            attempt_number=1,
            provider=Payment.Provider.RAZORPAY,
            provider_order_id="order_multi_1",
            amount=order.payable_amount,
            status=Payment.PaymentStatus.FAILED,
        )
        Payment.objects.create(
            order=order,
            attempt_number=2,
            provider=Payment.Provider.RAZORPAY,
            provider_order_id="order_multi_2",
            amount=order.payable_amount,
            status=Payment.PaymentStatus.CREATED,
        )

        mock_client = MagicMock()
        mock_client.order.payments.side_effect = lambda oid: (
            {"items": [{"status": "authorized"}]}
            if oid == "order_multi_1"
            else {"items": [{"status": "failed"}]}
        )

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            with self.assertRaises(ValidationError):
                cancel_order(user=self.user, order_id=order.id)

        self.assertEqual(mock_client.order.payments.call_count, 2)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))

    def test_failed_only_and_empty_gateway_lists_allow_cancellation_and_reverse_once(self):
        # 1. Failed-only items allow cancellation
        order1 = self._place_partial_wallet_razorpay_order(with_coupon=False)
        Payment.objects.create(
            order=order1,
            attempt_number=1,
            provider=Payment.Provider.RAZORPAY,
            provider_order_id="order_failed_only",
            amount=order1.payable_amount,
            status=Payment.PaymentStatus.FAILED,
        )
        mock_client = MagicMock()
        mock_client.order.payments.return_value = {"items": [{"status": "failed"}]}
        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            cancel_order(user=self.user, order_id=order1.id)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))
        self.assertEqual(
            WalletTransaction.objects.filter(idempotency_key=f"order_reversal:{order1.id}").count(),
            1,
        )

        # 2. Empty items list allows cancellation
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)
        order2 = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )
        Payment.objects.create(
            order=order2,
            attempt_number=1,
            provider=Payment.Provider.RAZORPAY,
            provider_order_id="order_empty_list",
            amount=order2.payable_amount,
            status=Payment.PaymentStatus.CREATED,
        )
        mock_client.order.payments.return_value = {"items": []}
        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            cancel_order(user=self.user, order_id=order2.id)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))

    def test_pending_placeholder_and_non_razorpay_skip_gateway_calls_and_block_post_cancel_initiation(self):
        # 1. Pending placeholder skips gateway client call
        order_pending = self._place_partial_wallet_razorpay_order(with_coupon=False)
        Payment.objects.create(
            order=order_pending,
            attempt_number=1,
            provider=Payment.Provider.RAZORPAY,
            provider_order_id="pending_temp_123",
            amount=order_pending.payable_amount,
            status=Payment.PaymentStatus.CREATED,
        )
        with patch("apps.payments.services.get_razorpay_client") as mock_factory:
            cancel_order(user=self.user, order_id=order_pending.id)
            mock_factory.assert_not_called()

        # New payment initiation cannot proceed after Order cancellation
        with self.assertRaises(ValidationError):
            create_razorpay_payment(order_id=order_pending.id)

        # 2. Non-Razorpay (WALLET / COD) skips gateway client call
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)
        cod_order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.COD,
            use_wallet=True,
        )
        with patch("apps.payments.services.get_razorpay_client") as mock_factory:
            cancel_order(user=self.user, order_id=cod_order.id)
            mock_factory.assert_not_called()



class LateCaptureCancelledOrderAPITests(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient
        from apps.categories.models import Category
        from apps.customers.models import Address
        from apps.products.models import Brand, Product, ProductVariant
        from apps.carts.models import Cart, CartItem

        self.client = APIClient()
        self.user = User.objects.create_user(
            username="latecap1",
            email="latecap1@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.brand = Brand.objects.create(name="LateCapBrand", slug="latecap-brand")
        self.category = Category.objects.create(name="LateCapCat", slug="latecap-cat")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="LateCap Shoe",
            slug="latecap-shoe",
            gender=Product.Gender.UNISEX,
            price=Decimal("2500.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="LATE-CAP-9",
            size="9",
            color="Black",
            stock_quantity=5,
            is_active=True,
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name="Late Cap",
            phone_number="9876543210",
            address_line_1="Street 1",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)
        self.client.force_authenticate(user=self.user)

    def test_verify_api_late_capture_on_cancelled_order_returns_review_required(self):
        from rest_framework import status
        from apps.payments.services import create_razorpay_payment

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
        )
        mock_client = MagicMock()
        mock_client.order.create.return_value = {"id": "order_late_api_1"}
        mock_client.order.payments.return_value = {"items": []}
        mock_client.utility.verify_payment_signature.return_value = None
        mock_client.payment.fetch.return_value = {
            "id": "pay_late_api_1",
            "order_id": "order_late_api_1",
            "amount": 250000,
            "currency": "INR",
            "status": "captured",
        }

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            create_razorpay_payment(order_id=order.id)
            cancel_order(user=self.user, order_id=order.id, cancellation_reason="Cancelled before callback")

            res = self.client.post(
                "/api/payments/verify/",
                {
                    "razorpay_order_id": "order_late_api_1",
                    "razorpay_payment_id": "pay_late_api_1",
                    "razorpay_signature": "sig_valid",
                },
                format="json",
            )

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["order_status"], Order.OrderStatus.CANCELLED)
        self.assertEqual(res.data["order_payment_status"], Order.PaymentStatus.PAID)
        self.assertTrue(res.data["refund_review_required"])


class RazorpayPayloadValidationTests(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient

        self.client = APIClient()
        self.user = User.objects.create_user(
            username="rzppayload",
            email="rzppayload@example.com",
            password="Password123!",
        )
        self.client.force_authenticate(user=self.user)

    def test_create_order_rejects_boolean_zero_negative_float_and_dict_order_ids(self):
        for bad_id in [True, False, 0, -1, 1.5, {"id": 1}, [1], "abc", ""]:
            res = self.client.post(
                "/api/payments/create/",
                {"order_id": bad_id},
                format="json",
            )
            self.assertEqual(res.status_code, 400, msg=f"bad_id={bad_id!r}")

    def test_verify_and_failure_reject_non_string_and_blank_razorpay_fields(self):
        bad_verify_payloads = [
            {},
            {"razorpay_order_id": "", "razorpay_payment_id": "p", "razorpay_signature": "s"},
            {"razorpay_order_id": "   ", "razorpay_payment_id": "p", "razorpay_signature": "s"},
            {"razorpay_order_id": 123, "razorpay_payment_id": "p", "razorpay_signature": "s"},
            {"razorpay_order_id": "o", "razorpay_payment_id": {"id": 1}, "razorpay_signature": "s"},
            {"razorpay_order_id": "o", "razorpay_payment_id": "p", "razorpay_signature": ["s"]},
        ]
        for payload in bad_verify_payloads:
            res = self.client.post("/api/payments/verify/", payload, format="json")
            self.assertEqual(res.status_code, 400, msg=f"verify={payload!r}")

        bad_failure_payloads = [
            {},
            {"razorpay_order_id": "   ", "razorpay_payment_id": "p"},
            {"razorpay_order_id": 123, "razorpay_payment_id": "p"},
            {"razorpay_order_id": "o", "razorpay_payment_id": ["p"]},
        ]
        for payload in bad_failure_payloads:
            res = self.client.post("/api/payments/failure/", payload, format="json")
            self.assertEqual(res.status_code, 400, msg=f"failure={payload!r}")
