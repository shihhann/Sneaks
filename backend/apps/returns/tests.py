from datetime import timedelta
from decimal import Decimal
import threading

from django.core.exceptions import ValidationError
from django.db import IntegrityError, connections, transaction
from django.db.models.deletion import ProtectedError
from django.test import TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.categories.models import Category
from apps.orders.models import Order, OrderItem
from apps.products.models import Brand, Product, ProductVariant
from apps.wallets.models import Wallet, WalletTransaction

from .models import Refund, ReturnRequest


class ReturnAndRefundModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="retuser",
            email="retuser@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Nike", slug="nike", is_active=True)
        self.category = Category.objects.create(name="Sneakers", slug="sneakers", is_active=True)
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Air Max",
            slug="air-max",
            gender="men",
            price=Decimal("4000.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="AM-9-BLK",
            size="9",
            color="Black",
            stock_quantity=5,
            is_active=True,
        )
        self.order = Order.objects.create(
            user=self.user,
            order_number="SNK-RET-0001",
            order_status=Order.OrderStatus.DELIVERED,
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            subtotal=Decimal("8000.00"),
            discount_amount=Decimal("0.00"),
            shipping_fee=Decimal("0.00"),
            tax_amount=Decimal("0.00"),
            total_amount=Decimal("8000.00"),
            payable_amount=Decimal("8000.00"),
            shipping_full_name="Test User",
            shipping_phone="9876543210",
            shipping_address_line_1="123 Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        self.order_item = OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            quantity=2,
            unit_price=Decimal("4000.00"),
            line_total=Decimal("8000.00"),
        )

    def test_valid_return_request_creation_and_protections(self):
        rr = ReturnRequest.objects.create(
            order=self.order,
            order_item=self.order_item,
            product_variant=self.variant,
            user=self.user,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Too tight around toe box.",
            refund_amount=Decimal("4000.00"),
        )

        self.assertEqual(rr.status, ReturnRequest.Status.REQUESTED)
        self.assertEqual(rr.inspection_status, ReturnRequest.InspectionStatus.PENDING)
        self.assertFalse(rr.stock_restored)
        self.assertEqual(rr.order_id, self.order.id)
        self.assertEqual(rr.order_item_id, self.order_item.id)
        self.assertEqual(rr.user_id, self.user.id)

        # PROTECT prevents deleting referenced records
        with self.assertRaises(ProtectedError):
            self.order.delete()
        with self.assertRaises(ProtectedError):
            self.order_item.delete()
        with self.assertRaises(ProtectedError):
            self.variant.delete()
        with self.assertRaises(ProtectedError):
            self.user.delete()

    def test_return_request_constraints_reject_zero_quantity_and_negative_refund(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ReturnRequest.objects.create(
                    order=self.order,
                    order_item=self.order_item,
                    user=self.user,
                    quantity=0,
                    reason_category=ReturnRequest.ReasonCategory.OTHER,
                    reason="Invalid qty",
                )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ReturnRequest.objects.create(
                    order=self.order,
                    order_item=self.order_item,
                    user=self.user,
                    quantity=1,
                    reason_category=ReturnRequest.ReasonCategory.OTHER,
                    reason="Negative refund",
                    refund_amount=Decimal("-10.00"),
                )

    def test_refund_creation_constraints_and_uniqueness(self):
        rr1 = ReturnRequest.objects.create(
            order=self.order,
            order_item=self.order_item,
            product_variant=self.variant,
            user=self.user,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.DAMAGED_DEFECTIVE,
            reason="Sole defect",
            refund_amount=Decimal("4000.00"),
        )
        rr2 = ReturnRequest.objects.create(
            order=self.order,
            order_item=self.order_item,
            product_variant=self.variant,
            user=self.user,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.WRONG_ITEM,
            reason="Wrong color",
            refund_amount=Decimal("4000.00"),
        )

        # Pending refund without wallet_transaction is allowed
        refund1 = Refund.objects.create(
            order=self.order,
            return_request=rr1,
            amount=Decimal("4000.00"),
            method=Refund.Method.WALLET,
            status=Refund.Status.PENDING,
        )
        self.assertIsNone(refund1.wallet_transaction)

        # Duplicate Refund for one ReturnRequest rejected
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Refund.objects.create(
                    order=self.order,
                    return_request=rr1,
                    amount=Decimal("4000.00"),
                )

        # Zero and negative refund amounts rejected
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Refund.objects.create(
                    order=self.order,
                    return_request=rr2,
                    amount=Decimal("0.00"),
                )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Refund.objects.create(
                    order=self.order,
                    return_request=rr2,
                    amount=Decimal("-50.00"),
                )

        # Duplicate WalletTransaction association rejected
        wallet = Wallet.objects.create(user=self.user, balance=Decimal("4000.00"))
        tx = WalletTransaction.objects.create(
            wallet=wallet,
            transaction_type=WalletTransaction.TransactionType.CREDIT,
            amount=Decimal("4000.00"),
            balance_after=Decimal("4000.00"),
            reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
            reference_id=str(rr1.id),
            idempotency_key=f"return_refund:{rr1.id}",
            description="Refund credit",
        )
        refund1.wallet_transaction = tx
        refund1.status = Refund.Status.COMPLETED
        refund1.save(update_fields=["wallet_transaction", "status"])

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Refund.objects.create(
                    order=self.order,
                    return_request=rr2,
                    amount=Decimal("4000.00"),
                    wallet_transaction=tx,
                )


class ReturnEligibilityAndRefundCalculationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="eliguser",
            email="eliguser@example.com",
            password="TestPassword123!",
        )
        self.other_user = User.objects.create_user(
            username="otherelig",
            email="otherelig@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Puma", slug="puma-ret")
        self.category = Category.objects.create(name="Sneakers", slug="sneakers-ret")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="RS-X",
            slug="rs-x-ret",
            gender="men",
            price=Decimal("100.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="RSX-9-BLK",
            size="9",
            color="Black",
            stock_quantity=10,
            is_active=True,
        )
        self.delivered_at = timezone.now() - timedelta(days=2)

    def _create_order(
        self,
        *,
        user=None,
        order_status=Order.OrderStatus.DELIVERED,
        payment_method=Order.PaymentMethod.RAZORPAY,
        payment_status=Order.PaymentStatus.PAID,
        delivered_at="default",
        subtotal=Decimal("300.00"),
        discount_amount=Decimal("0.00"),
        shipping_fee=Decimal("0.00"),
        items_spec=None,
    ):
        target_user = user or self.user
        resolved_delivered_at = self.delivered_at if delivered_at == "default" else delivered_at
        total_amount = subtotal - discount_amount + shipping_fee
        order = Order.objects.create(
            user=target_user,
            order_number=f"SNK-ELIG-{Order.objects.count() + 1}",
            order_status=order_status,
            payment_method=payment_method,
            payment_status=payment_status,
            delivered_at=resolved_delivered_at,
            subtotal=subtotal,
            discount_amount=discount_amount,
            shipping_fee=shipping_fee,
            tax_amount=Decimal("0.00"),
            total_amount=total_amount,
            payable_amount=total_amount,
            shipping_full_name="Test User",
            shipping_phone="9876543210",
            shipping_address_line_1="123 Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        created_items = []
        specs = items_spec or [(3, Decimal("100.00"))]
        for qty, unit_price in specs:
            created_items.append(
                OrderItem.objects.create(
                    order=order,
                    product=self.product,
                    product_variant=self.variant,
                    product_name=self.product.name,
                    product_sku=self.variant.sku,
                    size=self.variant.size,
                    color=self.variant.color,
                    quantity=qty,
                    unit_price=unit_price,
                    line_total=(unit_price * qty).quantize(Decimal("0.01")),
                )
            )
        return order, created_items

    def test_eligibility_delivery_window_ownership_and_payment_rules(self):
        from .services import validate_return_eligibility

        order, [item] = self._create_order()

        # Within 7-day window
        remaining = validate_return_eligibility(
            user=self.user,
            order_item=item,
            quantity=2,
            now=self.delivered_at + timedelta(days=3),
        )
        self.assertEqual(remaining, 3)

        # Exactly at 7-day deadline is allowed
        validate_return_eligibility(
            user=self.user,
            order_item=item,
            quantity=1,
            now=self.delivered_at + timedelta(days=7),
        )

        # 1 second after deadline is rejected
        with self.assertRaises(ValidationError):
            validate_return_eligibility(
                user=self.user,
                order_item=item,
                quantity=1,
                now=self.delivered_at + timedelta(days=7, seconds=1),
            )

        # Non-owner rejected
        with self.assertRaises(ValidationError):
            validate_return_eligibility(user=self.other_user, order_item=item, quantity=1)

        # Not delivered rejected
        pending_order, [pending_item] = self._create_order(order_status=Order.OrderStatus.SHIPPED)
        with self.assertRaises(ValidationError):
            validate_return_eligibility(user=self.user, order_item=pending_item, quantity=1)

        # Missing delivered_at rejected
        no_ts_order, [no_ts_item] = self._create_order(delivered_at=None)
        with self.assertRaises(ValidationError):
            validate_return_eligibility(user=self.user, order_item=no_ts_item, quantity=1)

        # COD unpaid rejected; COD paid allowed
        cod_unpaid, [cod_unpaid_item] = self._create_order(
            payment_method=Order.PaymentMethod.COD,
            payment_status=Order.PaymentStatus.PENDING,
        )
        with self.assertRaises(ValidationError):
            validate_return_eligibility(user=self.user, order_item=cod_unpaid_item, quantity=1)

        cod_paid, [cod_paid_item] = self._create_order(
            payment_method=Order.PaymentMethod.COD,
            payment_status=Order.PaymentStatus.PAID,
        )
        self.assertEqual(
            validate_return_eligibility(user=self.user, order_item=cod_paid_item, quantity=3),
            3,
        )

    def test_quantity_tracking_duplicate_open_guard_and_rejected_cancelled_ignored(self):
        from .services import get_remaining_returnable_quantity, validate_return_eligibility

        order, [item] = self._create_order(items_spec=[(4, Decimal("100.00"))])

        # Rejected and cancelled requests do not reduce remaining quantity or block new requests
        ReturnRequest.objects.create(
            order=order,
            order_item=item,
            user=self.user,
            quantity=2,
            reason_category=ReturnRequest.ReasonCategory.OTHER,
            reason="Rejected",
            status=ReturnRequest.Status.REJECTED,
        )
        ReturnRequest.objects.create(
            order=order,
            order_item=item,
            user=self.user,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.OTHER,
            reason="Cancelled",
            status=ReturnRequest.Status.CANCELLED,
        )
        self.assertEqual(get_remaining_returnable_quantity(order_item=item), 4)

        # Completed (REFUNDED) partial return reduces remaining quantity and allows next partial return
        ReturnRequest.objects.create(
            order=order,
            order_item=item,
            user=self.user,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Partial 1",
            status=ReturnRequest.Status.REFUNDED,
            refund_amount=Decimal("100.00"),
        )
        self.assertEqual(get_remaining_returnable_quantity(order_item=item), 3)

        # Exceeding remaining quantity rejected
        with self.assertRaises(ValidationError):
            validate_return_eligibility(user=self.user, order_item=item, quantity=4)

        # Full remaining quantity (3) allowed
        self.assertEqual(
            validate_return_eligibility(user=self.user, order_item=item, quantity=3),
            3,
        )

        # Active open requests (requested, approved, received) block duplicate active requests
        for open_status in (
            ReturnRequest.Status.REQUESTED,
            ReturnRequest.Status.APPROVED,
            ReturnRequest.Status.RECEIVED,
        ):
            rr = ReturnRequest.objects.create(
                order=order,
                order_item=item,
                user=self.user,
                quantity=1,
                reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
                reason="Open",
                status=open_status,
            )
            with self.assertRaises(ValidationError):
                validate_return_eligibility(user=self.user, order_item=item, quantity=1)
            rr.status = ReturnRequest.Status.CANCELLED
            rr.save(update_fields=["status"])

    def test_refund_calculation_proportional_coupon_shipping_excluded_and_rounding(self):
        from .services import calculate_return_refund_amount

        # 1. No coupon, shipping excluded
        order_plain, [item_plain] = self._create_order(
            subtotal=Decimal("300.00"),
            discount_amount=Decimal("0.00"),
            shipping_fee=Decimal("50.00"),
            items_spec=[(3, Decimal("100.00"))],
        )
        self.assertEqual(
            calculate_return_refund_amount(order_item=item_plain, quantity=3),
            Decimal("300.00"),
        )
        self.assertEqual(
            calculate_return_refund_amount(order_item=item_plain, quantity=1),
            Decimal("100.00"),
        )

        # 2. Proportional coupon allocation & largest-remainder rounding across 2 items
        # Item A = 100.00, Item B = 200.00, subtotal = 300.00, discount = 10.00
        # A discount = 3.33 -> net 96.67; B discount = 6.67 -> net 193.33 (sum = 290.00)
        order_disc, [item_a, item_b] = self._create_order(
            subtotal=Decimal("300.00"),
            discount_amount=Decimal("10.00"),
            shipping_fee=Decimal("40.00"),
            items_spec=[(1, Decimal("100.00")), (2, Decimal("100.00"))],
        )
        refund_a = calculate_return_refund_amount(order_item=item_a, quantity=1)
        refund_b = calculate_return_refund_amount(order_item=item_b, quantity=2)
        self.assertEqual(refund_a, Decimal("96.67"))
        self.assertEqual(refund_b, Decimal("193.33"))
        self.assertEqual(refund_a + refund_b, Decimal("290.00"))

        # 3. Multiple partial returns on qty=3 with net=100.00 (remainder handled on final unit)
        order_rem, [item_rem] = self._create_order(
            subtotal=Decimal("120.00"),
            discount_amount=Decimal("20.00"),
            items_spec=[(3, Decimal("40.00"))],
        )
        r1 = calculate_return_refund_amount(order_item=item_rem, quantity=1)
        self.assertEqual(r1, Decimal("33.33"))
        ReturnRequest.objects.create(
            order=order_rem,
            order_item=item_rem,
            user=self.user,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Unit 1",
            status=ReturnRequest.Status.REFUNDED,
            refund_amount=r1,
        )
        r2 = calculate_return_refund_amount(order_item=item_rem, quantity=1)
        self.assertEqual(r2, Decimal("33.33"))
        ReturnRequest.objects.create(
            order=order_rem,
            order_item=item_rem,
            user=self.user,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Unit 2",
            status=ReturnRequest.Status.REFUNDED,
            refund_amount=r2,
        )
        r3 = calculate_return_refund_amount(order_item=item_rem, quantity=1)
        self.assertEqual(r3, Decimal("33.34"))
        self.assertEqual(r1 + r2 + r3, Decimal("100.00"))

    def test_refund_calculation_rejects_inconsistent_totals_and_cumulative_over_refund(self):
        from .services import calculate_return_refund_amount

        # Inconsistent subtotal
        order_bad, [item_bad] = self._create_order(
            subtotal=Decimal("500.00"),
            items_spec=[(2, Decimal("100.00"))],
        )
        with self.assertRaises(ValidationError):
            calculate_return_refund_amount(order_item=item_bad, quantity=1)

        # Inconsistent line_total
        order_bad2, [item_bad2] = self._create_order(
            subtotal=Decimal("200.00"),
            items_spec=[(2, Decimal("100.00"))],
        )
        OrderItem.objects.filter(id=item_bad2.id).update(line_total=Decimal("150.00"))
        item_bad2.refresh_from_db()
        with self.assertRaises(ValidationError):
            calculate_return_refund_amount(order_item=item_bad2, quantity=1)

        # Existing refunds exceeding eligible net amount rejected
        order_cap, [item_cap] = self._create_order(
            subtotal=Decimal("200.00"),
            discount_amount=Decimal("20.00"),
            items_spec=[(2, Decimal("100.00"))],
        )
        ReturnRequest.objects.create(
            order=order_cap,
            order_item=item_cap,
            user=self.user,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.OTHER,
            reason="Excessive",
            status=ReturnRequest.Status.REFUNDED,
            refund_amount=Decimal("185.00"),
        )
        with self.assertRaises(ValidationError):
            calculate_return_refund_amount(order_item=item_cap, quantity=1)


class CustomerReturnAPITests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="retapiuser",
            email="retapiuser@example.com",
            password="TestPassword123!",
        )
        self.other_user = User.objects.create_user(
            username="otherretapi",
            email="otherretapi@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Nike", slug="nike-ret-api")
        self.category = Category.objects.create(name="Sneakers", slug="sneakers-ret-api")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Dunk Low",
            slug="dunk-low-ret-api",
            gender="men",
            price=Decimal("1000.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="DL-9-WHT",
            size="9",
            color="White",
            stock_quantity=10,
            is_active=True,
        )
        self.delivered_at = timezone.now() - timedelta(days=2)

    def _create_delivered_order(
        self,
        *,
        user=None,
        qty=3,
        discount_amount=Decimal("0.00"),
        shipping_fee=Decimal("50.00"),
        order_status=Order.OrderStatus.DELIVERED,
        payment_method=Order.PaymentMethod.RAZORPAY,
        payment_status=Order.PaymentStatus.PAID,
        delivered_at="default",
    ):
        target_user = user or self.user
        subtotal = Decimal("1000.00") * qty
        total_amount = subtotal - discount_amount + shipping_fee
        ts = self.delivered_at if delivered_at == "default" else delivered_at
        order = Order.objects.create(
            user=target_user,
            order_number=f"SNK-API-RET-{Order.objects.count() + 1}",
            order_status=order_status,
            payment_method=payment_method,
            payment_status=payment_status,
            delivered_at=ts,
            subtotal=subtotal,
            discount_amount=discount_amount,
            shipping_fee=shipping_fee,
            tax_amount=Decimal("0.00"),
            total_amount=total_amount,
            payable_amount=total_amount,
            shipping_full_name="API User",
            shipping_phone="9876543210",
            shipping_address_line_1="Street 1",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        item = OrderItem.objects.create(
            order=order,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            quantity=qty,
            unit_price=Decimal("1000.00"),
            line_total=subtotal,
        )
        return order, item

    def test_unauthenticated_requests_rejected(self):
        self.assertEqual(self.client.get("/api/returns/").status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.post("/api/returns/", {}).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get("/api/returns/1/").status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.post("/api/returns/1/cancel/").status_code, status.HTTP_401_UNAUTHORIZED)

    def test_create_full_and_partial_returns_and_server_refund_calculation(self):
        order, item = self._create_delivered_order(qty=3, discount_amount=Decimal("300.00"))
        self.client.force_authenticate(user=self.user)

        # Partial return (qty=1 -> net = (3000 - 300) / 3 = 900.00)
        # Client-injected refund_amount / order / user must be ignored
        res1 = self.client.post(
            "/api/returns/",
            {
                "order_item_id": item.id,
                "quantity": 1,
                "reason_category": ReturnRequest.ReasonCategory.SIZE_FIT,
                "reason": "Too snug",
                "refund_amount": "99999.00",
                "user": self.other_user.id,
            },
            format="json",
        )
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res1.data["status"], ReturnRequest.Status.REQUESTED)
        self.assertEqual(res1.data["inspection_status"], ReturnRequest.InspectionStatus.PENDING)
        self.assertEqual(res1.data["refund_amount"], "900.00")
        self.assertNotIn("inspection_notes", res1.data)
        self.assertNotIn("reviewed_by", res1.data)

        # Duplicate active request while first is still REQUESTED is rejected
        dup_res = self.client.post(
            "/api/returns/",
            {
                "order_item_id": item.id,
                "quantity": 1,
                "reason_category": ReturnRequest.ReasonCategory.SIZE_FIT,
                "reason": "Duplicate",
            },
            format="json",
        )
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Mark first return REFUNDED; now remaining qty is 2 -> full remaining return succeeds
        ReturnRequest.objects.filter(id=res1.data["id"]).update(status=ReturnRequest.Status.REFUNDED)

        # Requesting 3 (> remaining 2) is rejected
        over_res = self.client.post(
            "/api/returns/",
            {
                "order_item_id": item.id,
                "quantity": 3,
                "reason_category": ReturnRequest.ReasonCategory.OTHER,
                "reason": "Too many",
            },
            format="json",
        )
        self.assertEqual(over_res.status_code, status.HTTP_400_BAD_REQUEST)

        res2 = self.client.post(
            "/api/returns/",
            {
                "order_item_id": item.id,
                "quantity": 2,
                "reason_category": ReturnRequest.ReasonCategory.WRONG_ITEM,
                "reason": "Remaining two",
            },
            format="json",
        )
        self.assertEqual(res2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res2.data["refund_amount"], "1800.00")

    def test_create_return_validation_and_eligibility_rejections(self):
        _, other_item = self._create_delivered_order(user=self.other_user)
        _, unpaid_cod_item = self._create_delivered_order(
            payment_method=Order.PaymentMethod.COD,
            payment_status=Order.PaymentStatus.PENDING,
        )
        _, expired_item = self._create_delivered_order(
            delivered_at=timezone.now() - timedelta(days=8),
        )
        _, shipped_item = self._create_delivered_order(order_status=Order.OrderStatus.SHIPPED)
        _, valid_item = self._create_delivered_order()

        self.client.force_authenticate(user=self.user)

        bad_payloads = [
            {"order_item_id": other_item.id, "quantity": 1, "reason_category": "size_fit", "reason": "Other"},
            {"order_item_id": unpaid_cod_item.id, "quantity": 1, "reason_category": "size_fit", "reason": "COD"},
            {"order_item_id": expired_item.id, "quantity": 1, "reason_category": "size_fit", "reason": "Expired"},
            {"order_item_id": shipped_item.id, "quantity": 1, "reason_category": "size_fit", "reason": "Shipped"},
            {"order_item_id": valid_item.id, "quantity": 0, "reason_category": "size_fit", "reason": "Zero qty"},
            {"order_item_id": valid_item.id, "quantity": 1, "reason_category": "invalid_cat", "reason": "Bad cat"},
            {"order_item_id": valid_item.id, "quantity": 1, "reason_category": "size_fit", "reason": "   "},
        ]
        for payload in bad_payloads:
            res = self.client.post("/api/returns/", payload, format="json")
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, msg=f"Failed for {payload}")

    def test_list_detail_isolation_and_cancellation_rules(self):
        _, my_item = self._create_delivered_order(user=self.user, qty=2)
        _, other_item = self._create_delivered_order(user=self.other_user, qty=1)

        self.client.force_authenticate(user=self.other_user)
        other_res = self.client.post(
            "/api/returns/",
            {
                "order_item_id": other_item.id,
                "quantity": 1,
                "reason_category": "size_fit",
                "reason": "Other user return",
            },
            format="json",
        )
        other_id = other_res.data["id"]

        self.client.force_authenticate(user=self.user)
        my_res = self.client.post(
            "/api/returns/",
            {
                "order_item_id": my_item.id,
                "quantity": 1,
                "reason_category": "size_fit",
                "reason": "My return",
            },
            format="json",
        )
        my_id = my_res.data["id"]

        # List shows only own returns
        list_res = self.client.get("/api/returns/")
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data["count"], 1)
        self.assertEqual(list_res.data["results"][0]["id"], my_id)

        # Detail isolation
        self.assertEqual(self.client.get(f"/api/returns/{my_id}/").status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(f"/api/returns/{other_id}/").status_code, status.HTTP_404_NOT_FOUND)

        # Cannot cancel another user's return
        self.assertEqual(
            self.client.post(f"/api/returns/{other_id}/cancel/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Cannot cancel non-requested statuses
        for non_cancellable in (
            ReturnRequest.Status.APPROVED,
            ReturnRequest.Status.REJECTED,
            ReturnRequest.Status.RECEIVED,
            ReturnRequest.Status.REFUNDED,
        ):
            ReturnRequest.objects.filter(id=my_id).update(status=non_cancellable)
            self.assertEqual(
                self.client.post(f"/api/returns/{my_id}/cancel/").status_code,
                status.HTTP_400_BAD_REQUEST,
            )

        # Restore to REQUESTED and cancel successfully without touching stock or wallet
        ReturnRequest.objects.filter(id=my_id).update(status=ReturnRequest.Status.REQUESTED)
        cancel_res = self.client.post(f"/api/returns/{my_id}/cancel/")
        self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_res.data["status"], ReturnRequest.Status.CANCELLED)

        # Cannot cancel already cancelled
        self.assertEqual(
            self.client.post(f"/api/returns/{my_id}/cancel/").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Stock and wallet untouched
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)
        self.assertFalse(Wallet.objects.filter(user=self.user).exists())


class CustomerReturnConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="concret",
            email="concret@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Adidas", slug="adidas-conc-ret")
        self.category = Category.objects.create(name="Sneakers", slug="sneakers-conc-ret")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Gazelle",
            slug="gazelle-conc-ret",
            gender="men",
            price=Decimal("1000.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="GAZ-9-BLU",
            size="9",
            color="Blue",
            stock_quantity=5,
            is_active=True,
        )
        self.order = Order.objects.create(
            user=self.user,
            order_number="SNK-CONC-RET-1",
            order_status=Order.OrderStatus.DELIVERED,
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            delivered_at=timezone.now() - timedelta(days=1),
            subtotal=Decimal("3000.00"),
            total_amount=Decimal("3000.00"),
            payable_amount=Decimal("3000.00"),
            shipping_full_name="Conc User",
            shipping_phone="9876543210",
            shipping_address_line_1="Street 1",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        self.order_item = OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            quantity=3,
            unit_price=Decimal("1000.00"),
            line_total=Decimal("3000.00"),
        )

    def test_concurrent_return_requests_on_same_item_prevent_duplicate_and_over_claim(self):
        from .services import create_return_request

        created_ids = []
        errors = []
        barrier = threading.Barrier(2)

        def worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                rr = create_return_request(
                    user=self.user,
                    order_item_id=self.order_item.id,
                    quantity=2,
                    reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
                    reason="Concurrent return",
                )
                created_ids.append(rr.id)
            except ValidationError as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        t1 = threading.Thread(target=worker)
        t2 = threading.Thread(target=worker)
        t1.start()
        t2.start()
        t1.join(timeout=10)
        t2.join(timeout=10)

        self.assertEqual(len(created_ids), 1)
        self.assertEqual(len(errors), 1)
        self.assertEqual(
            ReturnRequest.objects.filter(order_item=self.order_item).count(),
            1,
        )


class AdminReturnAPITests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="retadmin",
            email="retadmin@example.com",
            password="AdminPassword123!",
            role="admin",
        )
        self.customer = User.objects.create_user(
            username="retcust",
            email="retcust@example.com",
            password="TestPassword123!",
            first_name="Jane",
            last_name="Doe",
        )
        self.brand = Brand.objects.create(name="Puma", slug="puma-adm-ret")
        self.category = Category.objects.create(name="Sneakers", slug="sneakers-adm-ret")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Suede Classic",
            slug="suede-classic-adm",
            gender="men",
            price=Decimal("2000.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="SC-10-BLK",
            size="10",
            color="Black",
            stock_quantity=8,
            is_active=True,
        )
        self.order = Order.objects.create(
            user=self.customer,
            order_number="SNK-ADM-RET-1",
            order_status=Order.OrderStatus.DELIVERED,
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            delivered_at=timezone.now() - timedelta(days=1),
            subtotal=Decimal("4000.00"),
            total_amount=Decimal("4000.00"),
            payable_amount=Decimal("4000.00"),
            shipping_full_name="Jane Doe",
            shipping_phone="9876543210",
            shipping_address_line_1="123 Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        self.order_item = OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            quantity=2,
            unit_price=Decimal("2000.00"),
            line_total=Decimal("4000.00"),
        )
        self.return_request = ReturnRequest.objects.create(
            order=self.order,
            order_item=self.order_item,
            product_variant=self.variant,
            user=self.customer,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Too tight",
            refund_amount=Decimal("2000.00"),
        )

    def test_authorization_requires_admin_role(self):
        endpoints = [
            ("get", "/api/admin/returns/"),
            ("get", f"/api/admin/returns/{self.return_request.id}/"),
            ("post", f"/api/admin/returns/{self.return_request.id}/approve/"),
            ("post", f"/api/admin/returns/{self.return_request.id}/reject/"),
            ("post", f"/api/admin/returns/{self.return_request.id}/receive/"),
        ]
        for method, url in endpoints:
            res = getattr(self.client, method)(url, {}, format="json")
            self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.customer)
        for method, url in endpoints:
            res = getattr(self.client, method)(url, {}, format="json")
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_list_search_filters_pagination_and_detail(self):
        # Create 11 more return requests across statuses/dates for pagination & filtering
        for i in range(11):
            rr = ReturnRequest.objects.create(
                order=self.order,
                order_item=self.order_item,
                product_variant=self.variant,
                user=self.customer,
                quantity=1,
                reason_category=(
                    ReturnRequest.ReasonCategory.DAMAGED_DEFECTIVE
                    if i % 2 == 0
                    else ReturnRequest.ReasonCategory.WRONG_ITEM
                ),
                reason=f"Return #{i}",
                status=(
                    ReturnRequest.Status.APPROVED
                    if i % 2 == 0
                    else ReturnRequest.Status.REJECTED
                ),
                refund_amount=Decimal("2000.00"),
            )
            if i == 0:
                ReturnRequest.objects.filter(id=rr.id).update(
                    created_at=timezone.now() - timedelta(days=10)
                )

        self.client.force_authenticate(user=self.admin)

        # Pagination
        p1 = self.client.get("/api/admin/returns/")
        self.assertEqual(p1.status_code, status.HTTP_200_OK)
        self.assertEqual(p1.data["count"], 12)
        self.assertEqual(len(p1.data["results"]), 10)
        self.assertIsNotNone(p1.data["next"])

        # Search by return ID, order number, customer, product
        for q in (str(self.return_request.id), "SNK-ADM-RET-1", "retcust", "Suede Classic"):
            res = self.client.get(f"/api/admin/returns/?search={q}")
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertGreaterEqual(res.data["count"], 1)

        # Status & reason filters
        res_req = self.client.get("/api/admin/returns/?status=requested&reason_category=size_fit")
        self.assertEqual(res_req.status_code, status.HTTP_200_OK)
        self.assertEqual(res_req.data["count"], 1)
        self.assertEqual(res_req.data["results"][0]["id"], self.return_request.id)

        # Date range filter excludes the 10-day-old record
        today_str = timezone.localdate().isoformat()
        res_date = self.client.get(f"/api/admin/returns/?start_date={today_str}&end_date={today_str}")
        self.assertEqual(res_date.status_code, status.HTTP_200_OK)
        self.assertEqual(res_date.data["count"], 11)

        # Invalid date range rejected
        res_bad_date = self.client.get("/api/admin/returns/?start_date=2026-12-10&end_date=2026-12-01")
        self.assertEqual(res_bad_date.status_code, status.HTTP_400_BAD_REQUEST)

        # Detail view
        detail = self.client.get(f"/api/admin/returns/{self.return_request.id}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["customer_name"], "Jane Doe")
        self.assertEqual(detail.data["order_number"], "SNK-ADM-RET-1")
        self.assertEqual(detail.data["product_name"], "Suede Classic")
        self.assertEqual(detail.data["refund_amount"], "2000.00")
        self.assertNotIn("password", detail.data)

        # Missing return request
        self.assertEqual(
            self.client.get("/api/admin/returns/999999/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_admin_moderation_transitions_and_no_side_effects(self):
        self.client.force_authenticate(user=self.admin)

        # Cannot receive before approval
        res_early_recv = self.client.post(
            f"/api/admin/returns/{self.return_request.id}/receive/"
        )
        self.assertEqual(res_early_recv.status_code, status.HTTP_400_BAD_REQUEST)

        # Approve
        res_approve = self.client.post(
            f"/api/admin/returns/{self.return_request.id}/approve/"
        )
        self.assertEqual(res_approve.status_code, status.HTTP_200_OK)
        self.assertEqual(res_approve.data["status"], ReturnRequest.Status.APPROVED)
        self.assertEqual(res_approve.data["reviewed_by"], self.admin.id)
        self.assertIsNotNone(res_approve.data["reviewed_at"])

        # Cannot reject or re-approve an approved request
        self.assertEqual(
            self.client.post(
                f"/api/admin/returns/{self.return_request.id}/reject/",
                {"rejection_reason": "Too late"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                f"/api/admin/returns/{self.return_request.id}/approve/"
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Mark received
        res_recv = self.client.post(
            f"/api/admin/returns/{self.return_request.id}/receive/"
        )
        self.assertEqual(res_recv.status_code, status.HTTP_200_OK)
        self.assertEqual(res_recv.data["status"], ReturnRequest.Status.RECEIVED)
        self.assertIsNotNone(res_recv.data["received_at"])

        # Cannot receive again or approve received
        self.assertEqual(
            self.client.post(f"/api/admin/returns/{self.return_request.id}/receive/").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(f"/api/admin/returns/{self.return_request.id}/approve/").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Reject flow on a fresh requested return
        rr2 = ReturnRequest.objects.create(
            order=self.order,
            order_item=self.order_item,
            product_variant=self.variant,
            user=self.customer,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.OTHER,
            reason="Changed mind",
            refund_amount=Decimal("2000.00"),
        )
        # Reject without reason -> 400
        self.assertEqual(
            self.client.post(
                f"/api/admin/returns/{rr2.id}/reject/",
                {"rejection_reason": "   "},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        # Reject with valid reason -> 200
        res_rej = self.client.post(
            f"/api/admin/returns/{rr2.id}/reject/",
            {"rejection_reason": "Tags removed and worn outdoors."},
            format="json",
        )
        self.assertEqual(res_rej.status_code, status.HTTP_200_OK)
        self.assertEqual(res_rej.data["status"], ReturnRequest.Status.REJECTED)
        self.assertEqual(res_rej.data["rejection_reason"], "Tags removed and worn outdoors.")
        self.assertEqual(res_rej.data["inspection_notes"], "Tags removed and worn outdoors.")
        self.assertEqual(res_rej.data["reviewed_by"], self.admin.id)

        # Cannot approve, reject, or receive rejected/cancelled
        for action in ("approve", "receive"):
            self.assertEqual(
                self.client.post(f"/api/admin/returns/{rr2.id}/{action}/").status_code,
                status.HTTP_400_BAD_REQUEST,
            )
        self.assertEqual(
            self.client.post(
                f"/api/admin/returns/{rr2.id}/reject/",
                {"rejection_reason": "Again"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Inventory and Wallet must remain completely untouched
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)
        self.assertFalse(Wallet.objects.filter(user=self.customer).exists())
        self.assertEqual(WalletTransaction.objects.count(), 0)


class AdminReturnModerationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="conc_adm_ret",
            email="conc_adm_ret@example.com",
            password="AdminPassword123!",
            role="admin",
        )
        self.customer = User.objects.create_user(
            username="conc_cust_ret",
            email="conc_cust_ret@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Vans", slug="vans-conc-adm")
        self.category = Category.objects.create(name="Skate", slug="skate-conc-adm")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Old Skool",
            slug="old-skool-conc",
            gender="men",
            price=Decimal("1500.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="OS-9-BLK",
            size="9",
            color="Black",
            stock_quantity=5,
            is_active=True,
        )
        self.order = Order.objects.create(
            user=self.customer,
            order_number="SNK-CONC-ADM-1",
            order_status=Order.OrderStatus.DELIVERED,
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            delivered_at=timezone.now() - timedelta(days=1),
            subtotal=Decimal("1500.00"),
            total_amount=Decimal("1500.00"),
            payable_amount=Decimal("1500.00"),
            shipping_full_name="Conc Cust",
            shipping_phone="9876543210",
            shipping_address_line_1="Street 1",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        self.order_item = OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            quantity=1,
            unit_price=Decimal("1500.00"),
            line_total=Decimal("1500.00"),
        )
        self.return_request = ReturnRequest.objects.create(
            order=self.order,
            order_item=self.order_item,
            product_variant=self.variant,
            user=self.customer,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Too big",
            refund_amount=Decimal("1500.00"),
        )

    def test_concurrent_approve_and_reject_only_allows_one_transition(self):
        from .services import approve_return_request, reject_return_request

        outcomes = []
        errors = []
        barrier = threading.Barrier(2)

        def approve_worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                approve_return_request(
                    admin_user=self.admin,
                    return_request_id=self.return_request.id,
                )
                outcomes.append("approved")
            except ValidationError as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        def reject_worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                reject_return_request(
                    admin_user=self.admin,
                    return_request_id=self.return_request.id,
                    rejection_reason="Concurrent reject",
                )
                outcomes.append("rejected")
            except ValidationError as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        t1 = threading.Thread(target=approve_worker)
        t2 = threading.Thread(target=reject_worker)
        t1.start()
        t2.start()
        t1.join(timeout=10)
        t2.join(timeout=10)

        self.assertEqual(len(outcomes), 1)
        self.assertEqual(len(errors), 1)
        self.return_request.refresh_from_db()
        self.assertEqual(self.return_request.status, outcomes[0])


class AdminReturnInspectionTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="inspadmin",
            email="inspadmin@example.com",
            password="AdminPassword123!",
            role="admin",
        )
        self.customer = User.objects.create_user(
            username="inspcust",
            email="inspcust@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Puma", slug="puma-insp")
        self.category = Category.objects.create(name="Sneakers", slug="sneakers-insp")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Clyde",
            slug="clyde-insp",
            gender="men",
            price=Decimal("2000.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="CLY-9-WHT",
            size="9",
            color="White",
            stock_quantity=5,
            is_active=True,
        )
        self.order = Order.objects.create(
            user=self.customer,
            order_number="SNK-INSP-1",
            order_status=Order.OrderStatus.DELIVERED,
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            delivered_at=timezone.now() - timedelta(days=1),
            subtotal=Decimal("6000.00"),
            total_amount=Decimal("6000.00"),
            payable_amount=Decimal("6000.00"),
            shipping_full_name="Insp Cust",
            shipping_phone="9876543210",
            shipping_address_line_1="123 Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        self.order_item = OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            quantity=3,
            unit_price=Decimal("2000.00"),
            line_total=Decimal("6000.00"),
        )
        self.return_request = ReturnRequest.objects.create(
            order=self.order,
            order_item=self.order_item,
            product_variant=self.variant,
            user=self.customer,
            quantity=2,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Too big",
            status=ReturnRequest.Status.RECEIVED,
            reviewed_by=self.admin,
            reviewed_at=timezone.now() - timedelta(hours=2),
            received_at=timezone.now() - timedelta(hours=1),
            refund_amount=Decimal("4000.00"),
        )

    def test_restockable_inspection_restores_stock_creates_adjustment_and_blocks_duplicate(self):
        from apps.inventory.models import InventoryStockAdjustment

        self.client.force_authenticate(user=self.admin)
        original_reviewed_at = self.return_request.reviewed_at

        res = self.client.post(
            f"/api/admin/returns/{self.return_request.id}/inspect/",
            {
                "inspection_status": ReturnRequest.InspectionStatus.RESTOCKABLE,
                "inspection_notes": "Unworn with original box.",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["inspection_status"], ReturnRequest.InspectionStatus.RESTOCKABLE)
        self.assertEqual(res.data["inspection_notes"], "Unworn with original box.")
        self.assertTrue(res.data["stock_restored"])
        self.assertEqual(res.data["status"], ReturnRequest.Status.RECEIVED)

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 7)

        self.return_request.refresh_from_db()
        self.assertEqual(self.return_request.reviewed_by, self.admin)
        self.assertEqual(self.return_request.reviewed_at, original_reviewed_at)

        adj = InventoryStockAdjustment.objects.get(
            order=self.order,
            source=InventoryStockAdjustment.Source.RETURN_RESTOCK,
        )
        self.assertEqual(adj.product_variant_id, self.variant.id)
        self.assertEqual(adj.adjustment_type, InventoryStockAdjustment.AdjustmentType.INCREASE)
        self.assertEqual(adj.quantity, 2)
        self.assertEqual(adj.stock_before, 5)
        self.assertEqual(adj.stock_after, 7)
        self.assertEqual(adj.adjusted_by_id, self.admin.id)

        # Duplicate inspection rejected without restoring stock twice
        dup_res = self.client.post(
            f"/api/admin/returns/{self.return_request.id}/inspect/",
            {
                "inspection_status": ReturnRequest.InspectionStatus.RESTOCKABLE,
                "inspection_notes": "Second attempt",
            },
            format="json",
        )
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 7)
        self.assertEqual(InventoryStockAdjustment.objects.count(), 1)

    def test_non_restockable_inspection_leaves_stock_unchanged(self):
        from apps.inventory.models import InventoryStockAdjustment

        self.client.force_authenticate(user=self.admin)
        res = self.client.post(
            f"/api/admin/returns/{self.return_request.id}/inspect/",
            {
                "inspection_status": ReturnRequest.InspectionStatus.NON_RESTOCKABLE,
                "inspection_notes": "Sole damaged.",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["inspection_status"], ReturnRequest.InspectionStatus.NON_RESTOCKABLE)
        self.assertFalse(res.data["stock_restored"])

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 5)
        self.assertEqual(InventoryStockAdjustment.objects.count(), 0)

    def test_inspection_authorization_and_status_guards(self):
        # Unauthenticated & customer rejected
        self.assertEqual(
            self.client.post(
                f"/api/admin/returns/{self.return_request.id}/inspect/",
                {"inspection_status": "restockable", "inspection_notes": "Notes"},
                format="json",
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.client.force_authenticate(user=self.customer)
        self.assertEqual(
            self.client.post(
                f"/api/admin/returns/{self.return_request.id}/inspect/",
                {"inspection_status": "restockable", "inspection_notes": "Notes"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Cannot inspect before physical receipt
        self.client.force_authenticate(user=self.admin)
        for bad_status in (
            ReturnRequest.Status.REQUESTED,
            ReturnRequest.Status.APPROVED,
            ReturnRequest.Status.REJECTED,
            ReturnRequest.Status.CANCELLED,
        ):
            ReturnRequest.objects.filter(id=self.return_request.id).update(status=bad_status)
            res = self.client.post(
                f"/api/admin/returns/{self.return_request.id}/inspect/",
                {"inspection_status": "restockable", "inspection_notes": "Notes"},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_missing_variant_and_movement_failure_roll_back_cleanly(self):
        from unittest.mock import patch

        # Missing variant fails safely
        OrderItem.objects.filter(id=self.order_item.id).update(product_variant=None)
        ReturnRequest.objects.filter(id=self.return_request.id).update(product_variant=None)

        self.client.force_authenticate(user=self.admin)
        res_missing = self.client.post(
            f"/api/admin/returns/{self.return_request.id}/inspect/",
            {"inspection_status": "restockable", "inspection_notes": "Missing variant"},
            format="json",
        )
        self.assertEqual(res_missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.return_request.refresh_from_db()
        self.assertEqual(self.return_request.inspection_status, ReturnRequest.InspectionStatus.PENDING)
        self.assertFalse(self.return_request.stock_restored)

        # Restore variant, then simulate movement recording failure -> atomic rollback
        OrderItem.objects.filter(id=self.order_item.id).update(product_variant=self.variant)
        ReturnRequest.objects.filter(id=self.return_request.id).update(product_variant=self.variant)

        with patch("apps.returns.services.record_stock_movement", side_effect=RuntimeError("Audit write failed")):
            with self.assertRaises(RuntimeError):
                from .services import inspect_return_request
                inspect_return_request(
                    admin_user=self.admin,
                    return_request_id=self.return_request.id,
                    inspection_status=ReturnRequest.InspectionStatus.RESTOCKABLE,
                    inspection_notes="Should roll back",
                )

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 5)
        self.return_request.refresh_from_db()
        self.assertEqual(self.return_request.inspection_status, ReturnRequest.InspectionStatus.PENDING)
        self.assertFalse(self.return_request.stock_restored)


class AdminReturnInspectionConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="conc_insp_admin",
            email="conc_insp_admin@example.com",
            password="AdminPassword123!",
            role="admin",
        )
        self.customer = User.objects.create_user(
            username="conc_insp_cust",
            email="conc_insp_cust@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Reebok", slug="reebok-conc-insp")
        self.category = Category.objects.create(name="Sneakers", slug="sneakers-conc-insp")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Club C",
            slug="club-c-conc-insp",
            gender="men",
            price=Decimal("1800.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="CC-9-WHT",
            size="9",
            color="White",
            stock_quantity=5,
            is_active=True,
        )
        self.order = Order.objects.create(
            user=self.customer,
            order_number="SNK-CONC-INSP-1",
            order_status=Order.OrderStatus.DELIVERED,
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            delivered_at=timezone.now() - timedelta(days=1),
            subtotal=Decimal("3600.00"),
            total_amount=Decimal("3600.00"),
            payable_amount=Decimal("3600.00"),
            shipping_full_name="Conc Insp",
            shipping_phone="9876543210",
            shipping_address_line_1="Street 1",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        self.order_item = OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            quantity=2,
            unit_price=Decimal("1800.00"),
            line_total=Decimal("3600.00"),
        )
        self.return_request = ReturnRequest.objects.create(
            order=self.order,
            order_item=self.order_item,
            product_variant=self.variant,
            user=self.customer,
            quantity=2,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Too tight",
            status=ReturnRequest.Status.RECEIVED,
            received_at=timezone.now() - timedelta(hours=1),
            refund_amount=Decimal("3600.00"),
        )

    def test_concurrent_inspection_attempts_restore_stock_only_once(self):
        from apps.inventory.models import InventoryStockAdjustment
        from .services import inspect_return_request

        successes = []
        errors = []
        barrier = threading.Barrier(2)

        def worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                inspect_return_request(
                    admin_user=self.admin,
                    return_request_id=self.return_request.id,
                    inspection_status=ReturnRequest.InspectionStatus.RESTOCKABLE,
                    inspection_notes="Concurrent inspection",
                )
                successes.append(True)
            except ValidationError as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        t1 = threading.Thread(target=worker)
        t2 = threading.Thread(target=worker)
        t1.start()
        t2.start()
        t1.join(timeout=10)
        t2.join(timeout=10)

        self.assertEqual(len(successes), 1)
        self.assertEqual(len(errors), 1)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 7)
        self.assertEqual(
            InventoryStockAdjustment.objects.filter(
                order=self.order,
                source=InventoryStockAdjustment.Source.RETURN_RESTOCK,
            ).count(),
            1,
        )


class AdminReturnRefundTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="refadmin",
            email="refadmin@example.com",
            password="AdminPassword123!",
            role="admin",
        )
        self.customer = User.objects.create_user(
            username="refcust",
            email="refcust@example.com",
            password="TestPassword123!",
        )
        self.other_user = User.objects.create_user(
            username="refother",
            email="refother@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Asics", slug="asics-ref")
        self.category = Category.objects.create(name="Running", slug="running-ref")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Nimbus",
            slug="nimbus-ref",
            gender="men",
            price=Decimal("2500.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="NIM-9-BLK",
            size="9",
            color="Black",
            stock_quantity=10,
            is_active=True,
        )
        self.order = Order.objects.create(
            user=self.customer,
            order_number="SNK-REF-1",
            order_status=Order.OrderStatus.DELIVERED,
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            delivered_at=timezone.now() - timedelta(days=1),
            subtotal=Decimal("5000.00"),
            total_amount=Decimal("5000.00"),
            payable_amount=Decimal("5000.00"),
            shipping_full_name="Ref Cust",
            shipping_phone="9876543210",
            shipping_address_line_1="123 Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        self.order_item = OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            quantity=2,
            unit_price=Decimal("2500.00"),
            line_total=Decimal("5000.00"),
        )

    def _create_return(self, *, status_val=ReturnRequest.Status.RECEIVED, insp_val=ReturnRequest.InspectionStatus.RESTOCKABLE):
        return ReturnRequest.objects.create(
            order=self.order,
            order_item=self.order_item,
            product_variant=self.variant,
            user=self.customer,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Fit issue",
            status=status_val,
            inspection_status=insp_val,
            inspection_notes="Inspected",
            refund_amount=Decimal("2500.00"),
        )

    def test_refund_restockable_and_non_restockable_credits_wallet_and_blocks_duplicate(self):
        from apps.wallets.services import get_wallet_balance

        rr_restock = self._create_return(
            status_val=ReturnRequest.Status.RECEIVED,
            insp_val=ReturnRequest.InspectionStatus.RESTOCKABLE,
        )
        rr_non_restock = self._create_return(
            status_val=ReturnRequest.Status.RECEIVED,
            insp_val=ReturnRequest.InspectionStatus.NON_RESTOCKABLE,
        )

        self.client.force_authenticate(user=self.admin)

        res1 = self.client.post(f"/api/admin/returns/{rr_restock.id}/refund/")
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        self.assertEqual(res1.data["status"], ReturnRequest.Status.REFUNDED)
        self.assertEqual(res1.data["refund"]["status"], Refund.Status.COMPLETED)
        self.assertEqual(res1.data["refund"]["amount"], "2500.00")

        refund1 = Refund.objects.get(return_request=rr_restock)
        self.assertEqual(refund1.processed_by_id, self.admin.id)
        self.assertIsNotNone(refund1.processed_at)
        self.assertEqual(
            refund1.wallet_transaction.idempotency_key,
            f"return_refund:{rr_restock.id}",
        )
        self.assertEqual(get_wallet_balance(user=self.customer), Decimal("2500.00"))

        # Duplicate refund rejected without double credit
        dup_res = self.client.post(f"/api/admin/returns/{rr_restock.id}/refund/")
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(get_wallet_balance(user=self.customer), Decimal("2500.00"))
        self.assertEqual(Refund.objects.filter(return_request=rr_restock).count(), 1)

        # Non-restockable inspected return can also be refunded
        res2 = self.client.post(f"/api/admin/returns/{rr_non_restock.id}/refund/")
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(res2.data["status"], ReturnRequest.Status.REFUNDED)
        self.assertEqual(get_wallet_balance(user=self.customer), Decimal("5000.00"))

    def test_refund_authorization_and_eligibility_guards(self):
        rr_pending_insp = self._create_return(
            status_val=ReturnRequest.Status.RECEIVED,
            insp_val=ReturnRequest.InspectionStatus.PENDING,
        )
        rr_not_received = self._create_return(
            status_val=ReturnRequest.Status.APPROVED,
            insp_val=ReturnRequest.InspectionStatus.PENDING,
        )

        # Unauthenticated & customer rejected
        self.assertEqual(
            self.client.post(f"/api/admin/returns/{rr_pending_insp.id}/refund/").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.client.force_authenticate(user=self.customer)
        self.assertEqual(
            self.client.post(f"/api/admin/returns/{rr_pending_insp.id}/refund/").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.admin)
        self.assertEqual(
            self.client.post(f"/api/admin/returns/{rr_pending_insp.id}/refund/").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(f"/api/admin/returns/{rr_not_received.id}/refund/").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_wallet_credit_failure_and_idempotency_mismatch_roll_back_cleanly(self):
        from unittest.mock import patch
        from apps.wallets.services import credit_wallet, get_wallet_balance
        from .services import process_return_refund

        rr = self._create_return()

        # 1. Wallet credit failure rolls back Refund & ReturnRequest status
        with patch("apps.returns.services.credit_wallet", side_effect=RuntimeError("Wallet down")):
            with self.assertRaises(RuntimeError):
                process_return_refund(admin_user=self.admin, return_request_id=rr.id)

        rr.refresh_from_db()
        self.assertEqual(rr.status, ReturnRequest.Status.RECEIVED)
        self.assertFalse(Refund.objects.filter(return_request=rr).exists())
        self.assertEqual(get_wallet_balance(user=self.customer), Decimal("0.00"))

        # 2. Existing idempotency key with mismatched user/amount fails safely
        credit_wallet(
            user=self.other_user,
            amount=Decimal("100.00"),
            reference_type=WalletTransaction.ReferenceType.RETURN_REFUND,
            reference_id=str(rr.id),
            idempotency_key=f"return_refund:{rr.id}",
            description="Conflicting existing tx",
        )
        with self.assertRaises(ValidationError):
            process_return_refund(admin_user=self.admin, return_request_id=rr.id)

        rr.refresh_from_db()
        self.assertEqual(rr.status, ReturnRequest.Status.RECEIVED)
        self.assertFalse(Refund.objects.filter(return_request=rr).exists())
        self.assertEqual(get_wallet_balance(user=self.customer), Decimal("0.00"))


class AdminReturnRefundConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="conc_ref_admin",
            email="conc_ref_admin@example.com",
            password="AdminPassword123!",
            role="admin",
        )
        self.customer = User.objects.create_user(
            username="conc_ref_cust",
            email="conc_ref_cust@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Puma", slug="puma-conc-ref")
        self.category = Category.objects.create(name="Sneakers", slug="sneakers-conc-ref")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Palermo",
            slug="palermo-conc-ref",
            gender="men",
            price=Decimal("3000.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="PAL-9-GRN",
            size="9",
            color="Green",
            stock_quantity=5,
            is_active=True,
        )
        self.order = Order.objects.create(
            user=self.customer,
            order_number="SNK-CONC-REF-1",
            order_status=Order.OrderStatus.DELIVERED,
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            delivered_at=timezone.now() - timedelta(days=1),
            subtotal=Decimal("3000.00"),
            total_amount=Decimal("3000.00"),
            payable_amount=Decimal("3000.00"),
            shipping_full_name="Conc Ref",
            shipping_phone="9876543210",
            shipping_address_line_1="Street 1",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        self.order_item = OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            quantity=1,
            unit_price=Decimal("3000.00"),
            line_total=Decimal("3000.00"),
        )
        self.return_request = ReturnRequest.objects.create(
            order=self.order,
            order_item=self.order_item,
            product_variant=self.variant,
            user=self.customer,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Too tight",
            status=ReturnRequest.Status.RECEIVED,
            inspection_status=ReturnRequest.InspectionStatus.RESTOCKABLE,
            inspection_notes="Unworn",
            stock_restored=True,
            refund_amount=Decimal("3000.00"),
        )

    def test_concurrent_refund_attempts_credit_wallet_only_once(self):
        from apps.wallets.services import get_wallet_balance
        from .services import process_return_refund

        successes = []
        errors = []
        barrier = threading.Barrier(2)

        def worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                process_return_refund(
                    admin_user=self.admin,
                    return_request_id=self.return_request.id,
                )
                successes.append(True)
            except ValidationError as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        t1 = threading.Thread(target=worker)
        t2 = threading.Thread(target=worker)
        t1.start()
        t2.start()
        t1.join(timeout=10)
        t2.join(timeout=10)

        self.assertEqual(len(successes), 1)
        self.assertEqual(len(errors), 1)
        self.assertEqual(get_wallet_balance(user=self.customer), Decimal("3000.00"))
        self.assertEqual(Refund.objects.filter(return_request=self.return_request).count(), 1)
        self.assertEqual(
            WalletTransaction.objects.filter(
                idempotency_key=f"return_refund:{self.return_request.id}"
            ).count(),
            1,
        )



class ZeroAmountReturnCompletionTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="retzeroadmin",
            email="retzeroadmin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )
        self.customer = User.objects.create_user(
            username="retzerocust",
            email="retzerocust@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.brand = Brand.objects.create(name="ZeroRetBrand", slug="zero-ret-brand")
        self.category = Category.objects.create(name="ZeroRetCat", slug="zero-ret-cat")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Zero Return Shoe",
            slug="zero-return-shoe",
            gender=Product.Gender.UNISEX,
            price=Decimal("2000.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="ZERO-RET-01",
            size="9",
            color="Black",
            stock_quantity=4,
            is_active=True,
        )
        self.order = Order.objects.create(
            user=self.customer,
            order_number="SNK-ZERO-RET-1",
            order_status=Order.OrderStatus.DELIVERED,
            payment_method=Order.PaymentMethod.COD,
            payment_status=Order.PaymentStatus.PAID,
            subtotal=Decimal("2000.00"),
            discount_amount=Decimal("2000.00"),
            shipping_fee=Decimal("100.00"),
            tax_amount=Decimal("0.00"),
            total_amount=Decimal("100.00"),
            shipping_full_name="Zero Cust",
            shipping_phone="9876543210",
            shipping_address_line_1="Street 1",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            delivered_at=timezone.now(),
        )
        self.order_item = OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            unit_price=Decimal("2000.00"),
            quantity=1,
            line_total=Decimal("2000.00"),
        )

    def test_zero_amount_return_lifecycle_completes_without_wallet_or_refund_record(self):
        from apps.wallets.services import get_wallet_balance
        from .services import (
            approve_return_request,
            create_return_request,
            inspect_return_request,
            mark_return_received,
            process_return_refund,
        )

        rr = create_return_request(
            user=self.customer,
            order_item_id=self.order_item.id,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Too tight",
        )
        self.assertEqual(rr.refund_amount, Decimal("0.00"))

        rr = approve_return_request(admin_user=self.admin, return_request_id=rr.id)
        rr = mark_return_received(return_request_id=rr.id)
        rr = inspect_return_request(
            admin_user=self.admin,
            return_request_id=rr.id,
            inspection_status=ReturnRequest.InspectionStatus.RESTOCKABLE,
            inspection_notes="Unworn and clean",
        )
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 5)
        self.assertTrue(rr.stock_restored)

        rr = process_return_refund(admin_user=self.admin, return_request_id=rr.id)
        self.assertEqual(rr.status, ReturnRequest.Status.REFUNDED)
        self.assertEqual(Refund.objects.filter(return_request=rr).count(), 0)
        self.assertEqual(WalletTransaction.objects.filter(wallet__user=self.customer).count(), 0)
        self.assertEqual(get_wallet_balance(user=self.customer), Decimal("0.00"))
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 5)

        # Repeated processing must be rejected cleanly with no duplicate side effects
        with self.assertRaises(ValidationError):
            process_return_refund(admin_user=self.admin, return_request_id=rr.id)
        self.assertEqual(Refund.objects.filter(return_request=rr).count(), 0)
        self.assertEqual(WalletTransaction.objects.filter(wallet__user=self.customer).count(), 0)

    def test_customer_serializer_exposes_rejection_reason_only_when_rejected(self):
        from .serializers import CustomerReturnRequestSerializer
        from .services import (
            approve_return_request,
            create_return_request,
            inspect_return_request,
            mark_return_received,
            reject_return_request,
        )

        rr = create_return_request(
            user=self.customer,
            order_item_id=self.order_item.id,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Too tight",
        )
        self.assertEqual(CustomerReturnRequestSerializer(rr).data["rejection_reason"], "")

        rr_rejected = reject_return_request(
            admin_user=self.admin,
            return_request_id=rr.id,
            rejection_reason="Return window expired for tagless item",
        )
        self.assertEqual(
            CustomerReturnRequestSerializer(rr_rejected).data["rejection_reason"],
            "Return window expired for tagless item",
        )

        rr2 = create_return_request(
            user=self.customer,
            order_item_id=self.order_item.id,
            quantity=1,
            reason_category=ReturnRequest.ReasonCategory.SIZE_FIT,
            reason="Sole issue",
        )
        rr2 = approve_return_request(admin_user=self.admin, return_request_id=rr2.id)
        rr2 = mark_return_received(return_request_id=rr2.id)
        rr2 = inspect_return_request(
            admin_user=self.admin,
            return_request_id=rr2.id,
            inspection_status=ReturnRequest.InspectionStatus.RESTOCKABLE,
            inspection_notes="Internal admin inspection note",
        )
        self.assertEqual(CustomerReturnRequestSerializer(rr2).data["rejection_reason"], "")
