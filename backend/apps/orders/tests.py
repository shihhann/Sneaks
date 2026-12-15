
from datetime import timedelta
from decimal import Decimal
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.test import TestCase, TransactionTestCase
from django.core.exceptions import ValidationError
from django.utils import timezone

from rest_framework.test import APIClient
from rest_framework import status

from apps.accounts.models import User
from apps.categories.models import Category
from apps.coupons.models import Coupon, CouponUsage
from apps.payments.models import Payment, PaymentTransaction
from apps.products.models import Brand, Product, ProductVariant
from apps.reviews.models import ProductReview
from apps.customers.models import Address
from apps.carts.models import Cart, CartItem

from .models import Order
from .services import place_order, cancel_order


class OrderTestBase(TestCase):

    def setUp(self):
        self.user = User.objects.create_user(
            username="testcustomer",
            email="customer@example.com",
            password="TestPassword123!",
        )
        self.other_user = User.objects.create_user(
            username="anothercustomer",
            email="another@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(
            name="Nike",
            slug="nike",
        )
        self.category = Category.objects.create(
            name="Sneakers",
            slug="sneakers",
        )
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Air Max Test",
            slug="air-max-test",
            gender=Product.Gender.MEN,
            price=Decimal("2999.00"),
        )

        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="NIKE-AIR-001",
            size="8",
            color="Black",
            stock_quantity=10,
        )

        self.address = Address.objects.create(
            user=self.user,
            full_name="Test Customer",
            phone_number="9876543210",
            address_line_1="Test Street",
            address_line_2="Near Test Junction",
            landmark="Test Landmark",
            city="Kozhikode",
            state="Kerala",
            postal_code="673001",
            country="India",
        )
        self.cart = Cart.objects.create(
            user=self.user,
        )
        self.cart_item = CartItem.objects.create(
            cart=self.cart,
            product_variant=self.variant,
            quantity=2,
        )

        self.client = APIClient()


# order placement test
class OrderPlacementTests(OrderTestBase):

    def test_successful_order_creation(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(order.user, self.user)
        self.assertEqual(order.subtotal, Decimal("5998.00"))
        self.assertEqual(order.total_amount, Decimal("5998.00"))
        self.assertEqual(order.order_status, Order.OrderStatus.PENDING)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)
        self.assertEqual(order.shipping_full_name, self.address.full_name)
        self.assertEqual(order.items.count(), 1)

    def test_stock_is_deducted(self):
        place_order(
            user=self.user,
            address_id=self.address.id,
        )
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)

    def test_cart_is_cleared_after_order(self):
        place_order(
            user=self.user,
            address_id=self.address.id,
        )

        self.assertEqual(
            CartItem.objects.filter(cart=self.cart).count(),
            0,
        )

    def test_order_item_snapshot_is_saved(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        order_item = order.items.get()

        self.assertEqual(order_item.product_name, self.product.name)
        self.assertEqual(order_item.product_sku, self.variant.sku)
        self.assertEqual(order_item.unit_price, Decimal("2999.00"))
        self.assertEqual(order_item.quantity, 2)
        self.assertEqual(order_item.line_total, Decimal("5998.00"))

    def test_insufficient_stock_does_not_create_order(self):
        self.cart_item.quantity = 11
        self.cart_item.save()
        with self.assertRaises(ValidationError):
            place_order(
                user=self.user,
                address_id=self.address.id,
            )

        self.assertEqual(Order.objects.count(), 0)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)

        self.assertTrue(
            CartItem.objects.filter(cart=self.cart).exists()
        )

    def test_invalid_address_does_not_create_order(self):
        other_address = Address.objects.create(
            user=self.other_user,
            full_name="Another Customer",
            phone_number="9876543211",
            address_line_1="Another Street",
            city="Kozhikode",
            state="Kerala",
            postal_code="673002",
            country="India",
        )

        with self.assertRaises(ValidationError):
            place_order(
                user=self.user,
                address_id=other_address.id,
            )

        self.assertEqual(Order.objects.count(), 0)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)

        self.assertTrue(
            CartItem.objects.filter(cart=self.cart).exists()
        )

    def test_empty_cart_does_not_create_order(self):
        self.cart.items.all().delete()

        with self.assertRaises(ValidationError):
            place_order(
                user=self.user,
                address_id=self.address.id,
            )
        self.assertEqual(Order.objects.count(), 0)

    def test_order_number_has_correct_format(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        self.assertTrue(order.order_number.startswith("SNK-"))
        self.assertEqual(len(order.order_number), 36)

        uuid_part = order.order_number[4:]
        self.assertEqual(len(uuid_part), 32)

        self.assertTrue(
            all(char in "0123456789ABCDEF" for char in uuid_part)
        )


#order Api tests
class OrderAPITests(OrderTestBase):

    def test_unauthenticated_user_cannot_access_orders(self):
        list_response = self.client.get("/api/orders/")
        self.assertEqual(
            list_response.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        place_response = self.client.post(
            "/api/orders/place/",
            {"address_id": self.address.id},
            format="json",
        )
        self.assertEqual(
            place_response.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(Order.objects.count(), 0)

    def test_authenticated_customer_can_place_order(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/orders/place/",
            {"address_id": self.address.id},
            format="json",
        )
        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED,
        )
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(response.data["total_amount"], "5998.00")
        self.assertEqual(len(response.data["items"]), 1)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)
        self.assertEqual(
            CartItem.objects.filter(cart=self.cart).count(),
            0,
        )

    def test_customer_can_view_own_orders(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/orders/")

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(len(response.data["results"]), 1)
        self.assertEqual(
            response.data["results"][0]["order_number"],
            order.order_number,
        )

    def test_customer_can_view_own_order_detail(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        self.client.force_authenticate(user=self.user)

        response = self.client.get(
            f"/api/orders/{order.id}/"
        )
        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            response.data["order_number"],
            order.order_number,
        )

        self.assertEqual(len(response.data["items"]), 1)

        self.assertEqual(
            response.data["items"][0]["product_name"],
            self.product.name,
        )

    def test_customer_cannot_access_another_users_order(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        self.client.force_authenticate(user=self.other_user)

        response = self.client.get(
            f"/api/orders/{order.id}/"
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_order_api_rejects_another_users_address(self):
        other_address = Address.objects.create(
            user=self.other_user,
            full_name="Another Customer",
            phone_number="9876543211",
            address_line_1="Another Street",
            city="Kozhikode",
            state="Kerala",
            postal_code="673002",
            country="India",
        )
        self.client.force_authenticate(user=self.user)

        response = self.client.post(
            "/api/orders/place/",
            {"address_id": other_address.id},
            format="json",
        )
        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(Order.objects.count(), 0)

    def test_order_api_rejects_insufficient_stock(self):
        self.variant.stock_quantity = 1
        self.variant.save()
        self.client.force_authenticate(user=self.user)

        response = self.client.post(
            "/api/orders/place/",
            {"address_id": self.address.id},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(Order.objects.count(), 0)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 1)
        self.assertTrue(
            CartItem.objects.filter(cart=self.cart).exists()
        )

    def test_order_api_rejects_empty_cart(self):
        self.cart.items.all().delete()
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/orders/place/",
            {"address_id": self.address.id},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(Order.objects.count(), 0)

    def test_order_api_rejects_invalid_address_id(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/orders/place/",
            {"address_id": 0},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(Order.objects.count(), 0)

    def test_customer_order_list_returns_empty_list(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/orders/")

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertEqual(response.data["count"], 0)
        self.assertEqual(response.data["results"], [])



#order cancellation test
class OrderCancellationTests(OrderTestBase):

    def test_successful_order_cancellation_restores_stock(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)

        cancelled_order = cancel_order(
            user=self.user,
            order_id=order.id,
            cancellation_reason="Ordered by mistake",
        )

        self.assertEqual(
            cancelled_order.order_status,
            Order.OrderStatus.CANCELLED,
        )

        self.assertEqual(
            cancelled_order.cancellation_reason,
            "Ordered by mistake",
        )

        self.assertIsNotNone(cancelled_order.cancelled_at)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)

    def test_cancelled_order_cannot_be_cancelled_again(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        cancel_order(
            user=self.user,
            order_id=order.id,
        )

        with self.assertRaises(ValidationError):
            cancel_order(
                user=self.user,
                order_id=order.id,
            )

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)

    def test_processing_order_cannot_be_cancelled(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        order.order_status = Order.OrderStatus.PROCESSING
        order.save(update_fields=["order_status"])

        with self.assertRaises(ValidationError):
            cancel_order(
                user=self.user,
                order_id=order.id,
            )

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)

    def test_shipped_order_cannot_be_cancelled(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        order.order_status = Order.OrderStatus.SHIPPED
        order.save(update_fields=["order_status"])

        with self.assertRaises(ValidationError):
            cancel_order(
                user=self.user,
                order_id=order.id,
            )

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)

    def test_paid_order_cannot_be_cancelled(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        order.payment_status = Order.PaymentStatus.PAID
        order.save(update_fields=["payment_status"])

        with self.assertRaises(ValidationError):
            cancel_order(
                user=self.user,
                order_id=order.id,
            )

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)

    def test_customer_cannot_cancel_another_users_order(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        with self.assertRaises(ValidationError):
            cancel_order(
                user=self.other_user,
                order_id=order.id,
            )

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)

    def test_customer_can_cancel_order_through_api(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        self.client.force_authenticate(user=self.user)

        response = self.client.post(
            f"/api/orders/{order.id}/cancel/",
            {"cancellation_reason": "Ordered by mistake"},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            response.data["order_status"],
            Order.OrderStatus.CANCELLED,
        )

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)

class AdminOrderAPITests(OrderTestBase):

    def setUp(self):
        super().setUp()

        self.admin = User.objects.create_user(
            username="testadmin",
            email="admin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )

        self.client.force_authenticate(user=self.admin)

    def test_admin_can_list_all_orders(self):
        place_order(
            user=self.user,
            address_id=self.address.id,
        )

        response = self.client.get("/api/orders/admin/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["results"]), 1)

    def test_admin_can_view_order_detail(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        response = self.client.get(
            f"/api/orders/admin/{order.id}/"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["order_number"], order.order_number)
        self.assertEqual(
            response.data["customer_email"],
            self.user.email,
        )

    def test_admin_can_confirm_pending_order(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        response = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.CONFIRMED},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)

        order.refresh_from_db()
        self.assertEqual(
            order.order_status,
            Order.OrderStatus.CONFIRMED,
        )

    def test_admin_pending_to_processing_succeeds(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        response = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.PROCESSING},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.PROCESSING)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)

    def test_admin_pending_to_shipped_succeeds(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        response = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.SHIPPED},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.SHIPPED)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)

    def test_admin_pending_to_delivered_succeeds_and_sets_delivered_at(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        response = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.DELIVERED},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.DELIVERED)
        self.assertIsNotNone(order.delivered_at)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)

    def test_admin_confirmed_to_delivered_succeeds(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        order.order_status = Order.OrderStatus.CONFIRMED
        order.save(update_fields=["order_status"])

        response = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.DELIVERED},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.DELIVERED)
        self.assertIsNotNone(order.delivered_at)

    def test_admin_processing_to_shipped_and_delivered_succeed(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        order.order_status = Order.OrderStatus.PROCESSING
        order.save(update_fields=["order_status"])

        res_ship = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.SHIPPED},
            format="json",
        )
        self.assertEqual(res_ship.status_code, status.HTTP_200_OK)

        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)
        order2 = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        order2.order_status = Order.OrderStatus.PROCESSING
        order2.save(update_fields=["order_status"])

        res_del = self.client.patch(
            f"/api/orders/admin/{order2.id}/status/",
            {"order_status": Order.OrderStatus.DELIVERED},
            format="json",
        )
        self.assertEqual(res_del.status_code, status.HTTP_200_OK)
        order2.refresh_from_db()
        self.assertEqual(order2.order_status, Order.OrderStatus.DELIVERED)
        self.assertIsNotNone(order2.delivered_at)

    def test_admin_delivery_sets_delivered_at(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        order.order_status = Order.OrderStatus.OUT_FOR_DELIVERY
        order.save(update_fields=["order_status"])

        response = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.DELIVERED},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)

        order.refresh_from_db()
        self.assertEqual(
            order.order_status,
            Order.OrderStatus.DELIVERED,
        )
        self.assertIsNotNone(order.delivered_at)

    def test_admin_shipped_to_out_for_delivery_and_delivered_succeed(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        order.order_status = Order.OrderStatus.SHIPPED
        order.save(update_fields=["order_status"])

        response = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.OUT_FOR_DELIVERY},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(
            order.order_status,
            Order.OrderStatus.OUT_FOR_DELIVERY,
        )

        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)
        order2 = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        order2.order_status = Order.OrderStatus.SHIPPED
        order2.save(update_fields=["order_status"])

        res_del = self.client.patch(
            f"/api/orders/admin/{order2.id}/status/",
            {"order_status": Order.OrderStatus.DELIVERED},
            format="json",
        )
        self.assertEqual(res_del.status_code, status.HTTP_200_OK)
        order2.refresh_from_db()
        self.assertEqual(order2.order_status, Order.OrderStatus.DELIVERED)
        self.assertIsNotNone(order2.delivered_at)

    def test_admin_every_backward_transition_is_rejected(self):
        progression = [
            Order.OrderStatus.PENDING,
            Order.OrderStatus.CONFIRMED,
            Order.OrderStatus.PROCESSING,
            Order.OrderStatus.SHIPPED,
            Order.OrderStatus.OUT_FOR_DELIVERY,
        ]
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )

        for idx, current_status in enumerate(progression):
            if idx == 0:
                continue
            order.order_status = current_status
            order.save(update_fields=["order_status"])

            for earlier_status in progression[:idx]:
                response = self.client.patch(
                    f"/api/orders/admin/{order.id}/status/",
                    {"order_status": earlier_status},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                order.refresh_from_db()
                self.assertEqual(order.order_status, current_status)

    def test_admin_delivered_order_cannot_transition_to_any_other_status(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        order.order_status = Order.OrderStatus.DELIVERED
        order.save(update_fields=["order_status"])

        for target_status, _ in Order.OrderStatus.choices:
            response = self.client.patch(
                f"/api/orders/admin/{order.id}/status/",
                {"order_status": target_status},
                format="json",
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.DELIVERED)

    def test_admin_cancelled_order_cannot_transition_to_any_other_status(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.CANCELLED},
            format="json",
        )

        for target_status, _ in Order.OrderStatus.choices:
            response = self.client.patch(
                f"/api/orders/admin/{order.id}/status/",
                {"order_status": target_status},
                format="json",
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)

    def test_admin_cancellation_works_from_every_eligible_non_terminal_status_and_restores_stock_once(self):
        eligible_statuses = [
            Order.OrderStatus.PENDING,
            Order.OrderStatus.CONFIRMED,
            Order.OrderStatus.PROCESSING,
            Order.OrderStatus.SHIPPED,
            Order.OrderStatus.OUT_FOR_DELIVERY,
        ]
        for idx, start_status in enumerate(eligible_statuses):
            if idx > 0:
                CartItem.objects.create(
                    cart=self.cart,
                    product_variant=self.variant,
                    quantity=2,
                )
            order = place_order(
                user=self.user,
                address_id=self.address.id,
            )
            order.order_status = start_status
            order.save(update_fields=["order_status"])

            self.variant.refresh_from_db()
            self.assertEqual(self.variant.stock_quantity, 8)

            res = self.client.patch(
                f"/api/orders/admin/{order.id}/status/",
                {"order_status": Order.OrderStatus.CANCELLED},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)

            order.refresh_from_db()
            self.variant.refresh_from_db()
            self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
            self.assertIsNotNone(order.cancelled_at)
            self.assertEqual(self.variant.stock_quantity, 10)
            self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)

    def test_admin_paid_order_cancellation_remains_rejected(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        order.payment_status = Order.PaymentStatus.PAID
        order.save(update_fields=["payment_status"])

        response = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.CANCELLED},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.PENDING)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)

    def test_admin_same_status_update_remains_rejected(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        response = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.PENDING},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_forward_transitions_preserve_payment_status_and_stock(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
        )
        for next_status in [
            Order.OrderStatus.CONFIRMED,
            Order.OrderStatus.SHIPPED,
            Order.OrderStatus.DELIVERED,
        ]:
            res = self.client.patch(
                f"/api/orders/admin/{order.id}/status/",
                {"order_status": next_status},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)
        order.refresh_from_db()
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)

    def test_admin_cancellation_releases_reserved_coupon_for_unpaid_razorpay_order(self):
        Coupon.objects.create(
            code="SAVE10",
            discount_type=Coupon.DiscountType.PERCENTAGE,
            discount_value=Decimal("10.00"),
            minimum_order_amount=Decimal("1000.00"),
            maximum_discount_amount=Decimal("2000.00"),
            start_at=timezone.now() - timedelta(days=1),
            expires_at=timezone.now() + timedelta(days=1),
            is_active=True,
            created_by=self.admin,
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            coupon_code="SAVE10",
            payment_method=Order.PaymentMethod.RAZORPAY,
        )
        usage = CouponUsage.objects.get(order=order)
        self.assertEqual(usage.status, CouponUsage.UsageStatus.RESERVED)

        res = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.CANCELLED},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        usage.refresh_from_db()
        self.assertEqual(usage.status, CouponUsage.UsageStatus.RELEASED)

    def test_customer_cannot_access_admin_orders(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.get("/api/orders/admin/")

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_unauthenticated_user_cannot_access_admin_orders(self):
        self.client.force_authenticate(user=None)

        response = self.client.get("/api/orders/admin/")

        self.assertEqual(
            response.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )


class AdminDashboardAPITests(OrderTestBase):

    def setUp(self):
        super().setUp()
        self.admin = User.objects.create_user(
            username="dashadmin",
            email="dashadmin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )
        self.client.force_authenticate(user=self.admin)

    def _create_order(self, *, payment_method=Order.PaymentMethod.COD, payment_status=Order.PaymentStatus.PENDING, order_status=Order.OrderStatus.PENDING, total=Decimal("5000.00"), created_at=None):
        order = Order.objects.create(
            user=self.user,
            order_number=f"SNK-{Order.objects.count() + 1:06d}",
            order_status=order_status,
            payment_method=payment_method,
            payment_status=payment_status,
            subtotal=total,
            discount_amount=Decimal("0.00"),
            shipping_fee=Decimal("0.00"),
            tax_amount=Decimal("0.00"),
            total_amount=total,
            shipping_full_name="Test Customer",
            shipping_phone="9876543210",
            shipping_address_line_1="123 Main Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        if created_at is not None:
            Order.objects.filter(id=order.id).update(created_at=created_at)
            order.refresh_from_db()
        return order

    def test_admin_can_access_dashboard(self):
        response = self.client.get("/api/admin/dashboard/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("filters", response.data)
        self.assertIn("period", response.data)
        self.assertIn("snapshot", response.data)

    def test_customer_cannot_access_dashboard(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/admin/dashboard/")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unauthenticated_user_cannot_access_dashboard(self):
        self.client.force_authenticate(user=None)
        response = self.client.get("/api/admin/dashboard/")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_empty_dashboard_response(self):
        response = self.client.get("/api/admin/dashboard/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["period"]["total_orders"], 0)
        self.assertEqual(response.data["period"]["collected_revenue"], "0.00")
        self.assertEqual(response.data["period"]["delivered_orders"], 0)
        self.assertEqual(response.data["period"]["sales_series"], [])
        self.assertEqual(response.data["snapshot"]["recent_orders"], [])

    def test_cod_pending_excluded_and_cod_paid_and_razorpay_paid_included(self):
        # COD pending -> excluded
        self._create_order(
            payment_method=Order.PaymentMethod.COD,
            payment_status=Order.PaymentStatus.PENDING,
            order_status=Order.OrderStatus.DELIVERED,
            total=Decimal("1000.00"),
        )
        # COD paid -> included
        self._create_order(
            payment_method=Order.PaymentMethod.COD,
            payment_status=Order.PaymentStatus.PAID,
            order_status=Order.OrderStatus.DELIVERED,
            total=Decimal("2500.00"),
        )
        # Razorpay paid -> included
        self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            order_status=Order.OrderStatus.CONFIRMED,
            total=Decimal("3500.00"),
        )
        # Razorpay failed -> excluded
        self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.FAILED,
            order_status=Order.OrderStatus.CANCELLED,
            total=Decimal("4000.00"),
        )

        response = self.client.get("/api/admin/dashboard/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["period"]["total_orders"], 4)
        self.assertEqual(response.data["period"]["delivered_orders"], 2)
        self.assertEqual(response.data["period"]["collected_revenue"], "6000.00")

    def test_refunded_orders_and_cancelled_paid_orders_excluded_from_revenue(self):
        # Fully refunded order -> excluded
        self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.REFUNDED,
            order_status=Order.OrderStatus.CANCELLED,
            total=Decimal("2000.00"),
        )
        # Cancelled-but-paid order (e.g. late capture awaiting manual refund review) -> excluded
        cancelled_paid = self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            order_status=Order.OrderStatus.CANCELLED,
            total=Decimal("1500.00"),
        )
        payment = Payment.objects.create(
            order=cancelled_paid,
            attempt_number=1,
            provider_order_id="order_test_late_1",
            amount=Decimal("1500.00"),
            status=Payment.PaymentStatus.CAPTURED,
        )
        PaymentTransaction.objects.create(
            payment=payment,
            provider_payment_id="pay_test_late_1",
            amount=Decimal("1500.00"),
            status=PaymentTransaction.TransactionStatus.CAPTURED,
            refund_status=PaymentTransaction.RefundStatus.REVIEW_REQUIRED,
        )

        # Valid paid order with partial processed refund -> net revenue
        paid_order = self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            order_status=Order.OrderStatus.DELIVERED,
            total=Decimal("5000.00"),
        )
        paid_payment = Payment.objects.create(
            order=paid_order,
            attempt_number=1,
            provider_order_id="order_test_partial_1",
            amount=Decimal("5000.00"),
            status=Payment.PaymentStatus.CAPTURED,
        )
        PaymentTransaction.objects.create(
            payment=paid_payment,
            provider_payment_id="pay_test_partial_1",
            amount=Decimal("5000.00"),
            status=PaymentTransaction.TransactionStatus.CAPTURED,
            refund_status=PaymentTransaction.RefundStatus.PROCESSED,
            refund_amount=Decimal("1000.00"),
        )

        response = self.client.get("/api/admin/dashboard/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["period"]["collected_revenue"], "4000.00")
        self.assertEqual(
            response.data["snapshot"]["outstanding_manual_refund_reviews"],
            1,
        )

    def test_order_date_range_filtering(self):
        now = timezone.now()
        self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            order_status=Order.OrderStatus.DELIVERED,
            total=Decimal("1200.00"),
            created_at=now - timedelta(days=2),
        )
        self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            order_status=Order.OrderStatus.DELIVERED,
            total=Decimal("3000.00"),
            created_at=now - timedelta(days=20),
        )

        res_7d = self.client.get("/api/admin/dashboard/?range=7d")
        self.assertEqual(res_7d.status_code, status.HTTP_200_OK)
        self.assertEqual(res_7d.data["period"]["total_orders"], 1)
        self.assertEqual(res_7d.data["period"]["collected_revenue"], "1200.00")

        res_30d = self.client.get("/api/admin/dashboard/?range=30d")
        self.assertEqual(res_30d.status_code, status.HTTP_200_OK)
        self.assertEqual(res_30d.data["period"]["total_orders"], 2)
        self.assertEqual(res_30d.data["period"]["collected_revenue"], "4200.00")

        res_invalid = self.client.get("/api/admin/dashboard/?range=invalid")
        self.assertEqual(res_invalid.status_code, status.HTTP_400_BAD_REQUEST)

        res_bad_dates = self.client.get(
            "/api/admin/dashboard/?start_date=2026-12-10&end_date=2026-12-01"
        )
        self.assertEqual(res_bad_dates.status_code, status.HTTP_400_BAD_REQUEST)

    def test_low_stock_variant_filtering(self):
        # self.variant from OrderTestBase has stock=10, low_stock_threshold=5 (excluded)
        low_variant = ProductVariant.objects.create(
            product=self.product,
            sku="AIR-9-BLK",
            size="9",
            color="Black",
            stock_quantity=2,
            low_stock_threshold=5,
            is_active=True,
        )
        inactive_variant = ProductVariant.objects.create(
            product=self.product,
            sku="AIR-10-BLK",
            size="10",
            color="Black",
            stock_quantity=1,
            low_stock_threshold=5,
            is_active=False,
        )
        deleted_product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Deleted Shoe",
            slug="deleted-shoe",
            gender="men",
            price=Decimal("4000.00"),
            is_active=True,
            is_deleted=True,
        )
        ProductVariant.objects.create(
            product=deleted_product,
            sku="DEL-8-BLK",
            size="8",
            color="Black",
            stock_quantity=0,
            low_stock_threshold=5,
            is_active=True,
        )

        response = self.client.get("/api/admin/dashboard/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        low_ids = [
            item["id"]
            for item in response.data["snapshot"]["low_stock_variants"]
        ]
        self.assertEqual(low_ids, [low_variant.id])
        self.assertNotIn(inactive_variant.id, low_ids)

    def test_sales_series_matches_collected_revenue_with_refunds_and_multiple_dates(self):
        now = timezone.now()
        day_1 = (now - timedelta(days=3)).replace(hour=12, minute=0, second=0, microsecond=0)
        day_2 = (now - timedelta(days=1)).replace(hour=14, minute=0, second=0, microsecond=0)

        # Day 1, Order A: Paid order with no refund (3000.00)
        self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            order_status=Order.OrderStatus.DELIVERED,
            total=Decimal("3000.00"),
            created_at=day_1,
        )

        # Day 1, Order B: Paid order with multiple processed refunds (5000.00 - 800.00 - 400.00 = 3800.00)
        multi_refund_order = self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            order_status=Order.OrderStatus.DELIVERED,
            total=Decimal("5000.00"),
            created_at=day_1,
        )
        p_multi = Payment.objects.create(
            order=multi_refund_order,
            attempt_number=1,
            provider_order_id="order_series_multi_1",
            amount=Decimal("5000.00"),
            status=Payment.PaymentStatus.CAPTURED,
        )
        PaymentTransaction.objects.create(
            payment=p_multi,
            provider_payment_id="pay_series_multi_1",
            amount=Decimal("5000.00"),
            status=PaymentTransaction.TransactionStatus.CAPTURED,
            refund_status=PaymentTransaction.RefundStatus.PROCESSED,
            refund_amount=Decimal("800.00"),
            razorpay_refund_id="rfnd_series_multi_1",
        )
        PaymentTransaction.objects.create(
            payment=p_multi,
            provider_payment_id="pay_series_multi_2",
            amount=Decimal("5000.00"),
            status=PaymentTransaction.TransactionStatus.CAPTURED,
            refund_status=PaymentTransaction.RefundStatus.PROCESSED,
            refund_amount=Decimal("400.00"),
            razorpay_refund_id="rfnd_series_multi_2",
        )

        # Day 2, Order C: Paid order with partial processed refund (4000.00 - 1500.00 = 2500.00)
        partial_order = self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            order_status=Order.OrderStatus.CONFIRMED,
            total=Decimal("4000.00"),
            created_at=day_2,
        )
        p_partial = Payment.objects.create(
            order=partial_order,
            attempt_number=1,
            provider_order_id="order_series_partial_1",
            amount=Decimal("4000.00"),
            status=Payment.PaymentStatus.CAPTURED,
        )
        PaymentTransaction.objects.create(
            payment=p_partial,
            provider_payment_id="pay_series_partial_1",
            amount=Decimal("4000.00"),
            status=PaymentTransaction.TransactionStatus.CAPTURED,
            refund_status=PaymentTransaction.RefundStatus.PROCESSED,
            refund_amount=Decimal("1500.00"),
            razorpay_refund_id="rfnd_series_partial_1",
        )

        # Day 2, Order D: Cancelled-but-paid order with review-required refund -> excluded from both
        cancelled_paid = self._create_order(
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            order_status=Order.OrderStatus.CANCELLED,
            total=Decimal("2200.00"),
            created_at=day_2,
        )
        p_cancel = Payment.objects.create(
            order=cancelled_paid,
            attempt_number=1,
            provider_order_id="order_series_cancel_1",
            amount=Decimal("2200.00"),
            status=Payment.PaymentStatus.CAPTURED,
        )
        PaymentTransaction.objects.create(
            payment=p_cancel,
            provider_payment_id="pay_series_cancel_1",
            amount=Decimal("2200.00"),
            status=PaymentTransaction.TransactionStatus.CAPTURED,
            refund_status=PaymentTransaction.RefundStatus.REVIEW_REQUIRED,
        )

        response = self.client.get("/api/admin/dashboard/?range=7d")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        series_by_date = {
            row["date"]: row for row in response.data["period"]["sales_series"]
        }
        self.assertEqual(series_by_date[day_1.date().isoformat()]["revenue"], "6800.00")
        self.assertEqual(series_by_date[day_1.date().isoformat()]["orders"], 2)
        self.assertEqual(series_by_date[day_2.date().isoformat()]["revenue"], "2500.00")
        self.assertEqual(series_by_date[day_2.date().isoformat()]["orders"], 2)

        total_daily_net = sum(
            Decimal(row["revenue"]) for row in response.data["period"]["sales_series"]
        )
        self.assertEqual(
            f"{total_daily_net:.2f}",
            response.data["period"]["collected_revenue"],
        )
        self.assertEqual(response.data["period"]["collected_revenue"], "9300.00")

    def test_review_summary_zero_and_mixed_statuses_independent_of_date_filters(self):
        # Zero reviews
        res_empty = self.client.get("/api/admin/dashboard/")
        self.assertEqual(res_empty.status_code, status.HTTP_200_OK)
        self.assertEqual(
            res_empty.data["review_summary"],
            {
                "total_reviews": 0,
                "pending_reviews": 0,
                "approved_reviews": 0,
                "hidden_reviews": 0,
                "rejected_reviews": 0,
            },
        )

        # Create 5 reviews across all 4 statuses, with one old review outside 7d
        u3 = User.objects.create_user(
            username="revu3",
            email="revu3@example.com",
            password="TestPassword123!",
        )
        u4 = User.objects.create_user(
            username="revu4",
            email="revu4@example.com",
            password="TestPassword123!",
        )
        u5 = User.objects.create_user(
            username="revu5",
            email="revu5@example.com",
            password="TestPassword123!",
        )

        old_review = ProductReview.objects.create(
            user=self.user,
            product=self.product,
            rating=5,
            comment="Pending 1",
            status=ProductReview.Status.PENDING,
        )
        ProductReview.objects.filter(id=old_review.id).update(
            created_at=timezone.now() - timedelta(days=45)
        )
        ProductReview.objects.create(
            user=self.other_user,
            product=self.product,
            rating=4,
            comment="Pending 2",
            status=ProductReview.Status.PENDING,
        )
        ProductReview.objects.create(
            user=u3,
            product=self.product,
            rating=5,
            comment="Approved 1",
            status=ProductReview.Status.APPROVED,
        )
        ProductReview.objects.create(
            user=u4,
            product=self.product,
            rating=3,
            comment="Hidden 1",
            status=ProductReview.Status.HIDDEN,
        )
        ProductReview.objects.create(
            user=u5,
            product=self.product,
            rating=1,
            comment="Rejected 1",
            status=ProductReview.Status.REJECTED,
        )

        expected = {
            "total_reviews": 5,
            "pending_reviews": 2,
            "approved_reviews": 1,
            "hidden_reviews": 1,
            "rejected_reviews": 1,
        }

        for query in ["?range=7d", "?range=30d", "?range=all"]:
            res = self.client.get(f"/api/admin/dashboard/{query}")
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data["review_summary"], expected)


class OrderWalletExtensionTests(OrderTestBase):
    def test_order_defaults_and_wallet_payment_method_and_constraints(self):
        self.assertIn("wallet", Order.PaymentMethod.values)
        self.assertIn("cod", Order.PaymentMethod.values)
        self.assertIn("razorpay", Order.PaymentMethod.values)

        order = Order.objects.create(
            user=self.user,
            order_number="SNK-WAL-0001",
            subtotal=Decimal("1500.00"),
            total_amount=Decimal("1500.00"),
            shipping_full_name="Test Customer",
            shipping_phone="9876543210",
            shipping_address_line_1="123 Main Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        self.assertEqual(order.wallet_amount_used, Decimal("0.00"))
        self.assertEqual(order.payable_amount, Decimal("0.00"))
        self.assertEqual(order.payment_method, Order.PaymentMethod.COD)
        self.assertEqual(order.order_status, Order.OrderStatus.PENDING)

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Order.objects.create(
                    user=self.user,
                    order_number="SNK-WAL-NEG1",
                    subtotal=Decimal("1000.00"),
                    total_amount=Decimal("1000.00"),
                    wallet_amount_used=Decimal("-1.00"),
                    payable_amount=Decimal("1000.00"),
                    shipping_full_name="Test Customer",
                    shipping_phone="9876543210",
                    shipping_address_line_1="123 Main Street",
                    shipping_city="Kochi",
                    shipping_state="Kerala",
                    shipping_postal_code="682001",
                    shipping_country="India",
                )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Order.objects.create(
                    user=self.user,
                    order_number="SNK-WAL-NEG2",
                    subtotal=Decimal("1000.00"),
                    total_amount=Decimal("1000.00"),
                    wallet_amount_used=Decimal("0.00"),
                    payable_amount=Decimal("-1.00"),
                    shipping_full_name="Test Customer",
                    shipping_phone="9876543210",
                    shipping_address_line_1="123 Main Street",
                    shipping_city="Kochi",
                    shipping_state="Kerala",
                    shipping_postal_code="682001",
                    shipping_country="India",
                )

    def test_backfill_migration_sets_payable_amount_from_total_amount(self):
        import importlib
        backfill_module = importlib.import_module(
            "apps.orders.migrations.0008_backfill_order_payable_amount"
        )
        from django.apps import apps as django_apps

        order = Order.objects.create(
            user=self.user,
            order_number="SNK-BACKFILL-01",
            subtotal=Decimal("3250.00"),
            total_amount=Decimal("3250.00"),
            wallet_amount_used=Decimal("50.00"),
            payable_amount=Decimal("0.00"),
            shipping_full_name="Test Customer",
            shipping_phone="9876543210",
            shipping_address_line_1="123 Main Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )

        backfill_module.backfill_order_payable_amount(django_apps, None)
        order.refresh_from_db()
        self.assertEqual(order.total_amount, Decimal("3250.00"))
        self.assertEqual(order.wallet_amount_used, Decimal("0.00"))
        self.assertEqual(order.payable_amount, Decimal("3250.00"))


class OrderWalletCheckoutTests(OrderTestBase):
    def _create_percentage_coupon(self, code="SAVE10", discount="10.00"):
        return Coupon.objects.create(
            code=code,
            discount_type=Coupon.DiscountType.PERCENTAGE,
            discount_value=Decimal(discount),
            minimum_order_amount=Decimal("500.00"),
            usage_limit=10,
            start_at=timezone.now() - timedelta(days=1),
            expires_at=timezone.now() + timedelta(days=7),
            is_active=True,
            created_by=self.user,
        )

    def test_full_razorpay_without_wallet_sets_payable_amount(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=False,
        )
        self.assertEqual(order.total_amount, Decimal("5998.00"))
        self.assertEqual(order.wallet_amount_used, Decimal("0.00"))
        self.assertEqual(order.payable_amount, Decimal("5998.00"))
        self.assertEqual(order.payment_method, Order.PaymentMethod.RAZORPAY)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)
        self.assertEqual(order.order_status, Order.OrderStatus.PENDING)
        self.assertIsNotNone(order.payment_expires_at)

    def test_full_cod_without_wallet_sets_payable_amount(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.COD,
            use_wallet=False,
        )
        self.assertEqual(order.wallet_amount_used, Decimal("0.00"))
        self.assertEqual(order.payable_amount, Decimal("5998.00"))
        self.assertEqual(order.payment_method, Order.PaymentMethod.COD)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)
        self.assertIsNone(order.payment_expires_at)

    def test_full_wallet_checkout_succeeds_and_debits_once(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        credit_wallet(
            user=self.user,
            amount=Decimal("7000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="TOPUP-1",
            idempotency_key="topup-full-1",
            description="Wallet topup",
        )

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.WALLET,
        )
        self.assertEqual(order.wallet_amount_used, Decimal("5998.00"))
        self.assertEqual(order.payable_amount, Decimal("0.00"))
        self.assertEqual(order.payment_method, Order.PaymentMethod.WALLET)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
        self.assertEqual(order.order_status, Order.OrderStatus.CONFIRMED)
        self.assertIsNone(order.payment_expires_at)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1002.00"))
        self.assertEqual(
            WalletTransaction.objects.filter(
                wallet__user=self.user,
                reference_type=WalletTransaction.ReferenceType.ORDER_PAYMENT,
                reference_id=str(order.id),
            ).count(),
            1,
        )

    def test_full_wallet_insufficient_balance_rejected_and_rolled_back(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="TOPUP-2",
            idempotency_key="topup-insuff-1",
            description="Small topup",
        )

        with self.assertRaises(ValidationError):
            place_order(
                user=self.user,
                address_id=self.address.id,
                payment_method=Order.PaymentMethod.WALLET,
            )

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)
        self.assertEqual(Order.objects.filter(user=self.user).count(), 0)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))

    def test_full_wallet_with_coupon_redeems_coupon_immediately(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        coupon = self._create_percentage_coupon(code="WALLET10", discount="10.00")
        credit_wallet(
            user=self.user,
            amount=Decimal("6000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="TOPUP-3",
            idempotency_key="topup-coupon-1",
            description="Wallet topup",
        )

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.WALLET,
            coupon_code="WALLET10",
        )
        # 5998.00 - 10% (599.80) = 5398.20
        self.assertEqual(order.discount_amount, Decimal("599.80"))
        self.assertEqual(order.total_amount, Decimal("5398.20"))
        self.assertEqual(order.wallet_amount_used, Decimal("5398.20"))
        self.assertEqual(order.payable_amount, Decimal("0.00"))
        self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("601.80"))

        coupon.refresh_from_db()
        self.assertEqual(coupon.usage_count, 1)
        usage = CouponUsage.objects.get(order=order, coupon=coupon)
        self.assertEqual(usage.status, CouponUsage.UsageStatus.REDEEMED)

    def test_partial_wallet_plus_razorpay_reserves_coupon_and_sets_payable(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        coupon = self._create_percentage_coupon(code="PARTIAL10", discount="10.00")
        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="TOPUP-4",
            idempotency_key="topup-partial-rzp",
            description="Wallet topup",
        )

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            coupon_code="PARTIAL10",
            use_wallet=True,
        )
        self.assertEqual(order.total_amount, Decimal("5398.20"))
        self.assertEqual(order.wallet_amount_used, Decimal("1000.00"))
        self.assertEqual(order.payable_amount, Decimal("4398.20"))
        self.assertEqual(order.payment_method, Order.PaymentMethod.RAZORPAY)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)
        self.assertEqual(order.order_status, Order.OrderStatus.PENDING)
        self.assertIsNotNone(order.payment_expires_at)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))

        coupon.refresh_from_db()
        self.assertEqual(coupon.usage_count, 0)
        usage = CouponUsage.objects.get(order=order, coupon=coupon)
        self.assertEqual(usage.status, CouponUsage.UsageStatus.RESERVED)

    def test_partial_wallet_plus_cod_keeps_pending_and_redeems_coupon(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        coupon = self._create_percentage_coupon(code="COD10", discount="10.00")
        credit_wallet(
            user=self.user,
            amount=Decimal("1500.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="TOPUP-5",
            idempotency_key="topup-partial-cod",
            description="Wallet topup",
        )

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.COD,
            coupon_code="COD10",
            use_wallet=True,
        )
        self.assertEqual(order.total_amount, Decimal("5398.20"))
        self.assertEqual(order.wallet_amount_used, Decimal("1500.00"))
        self.assertEqual(order.payable_amount, Decimal("3898.20"))
        self.assertEqual(order.payment_method, Order.PaymentMethod.COD)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))

        coupon.refresh_from_db()
        self.assertEqual(coupon.usage_count, 1)
        usage = CouponUsage.objects.get(order=order, coupon=coupon)
        self.assertEqual(usage.status, CouponUsage.UsageStatus.REDEEMED)

    def test_use_wallet_exceeding_total_converts_to_wallet_payment(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        credit_wallet(
            user=self.user,
            amount=Decimal("10000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="TOPUP-6",
            idempotency_key="topup-exceed-1",
            description="Wallet topup",
        )

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )
        self.assertEqual(order.wallet_amount_used, Decimal("5998.00"))
        self.assertEqual(order.payable_amount, Decimal("0.00"))
        self.assertEqual(order.payment_method, Order.PaymentMethod.WALLET)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
        self.assertEqual(order.order_status, Order.OrderStatus.CONFIRMED)
        self.assertIsNone(order.payment_expires_at)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("4002.00"))

    def test_use_wallet_with_zero_balance_or_false_creates_no_wallet_tx(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        # Zero wallet balance with use_wallet=True
        order1 = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.COD,
            use_wallet=True,
        )
        self.assertEqual(order1.wallet_amount_used, Decimal("0.00"))
        self.assertEqual(order1.payable_amount, Decimal("5998.00"))
        self.assertEqual(WalletTransaction.objects.filter(wallet__user=self.user).count(), 0)

        # Re-add item and fund wallet, then place with use_wallet=False
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)
        credit_wallet(
            user=self.user,
            amount=Decimal("2000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="TOPUP-7",
            idempotency_key="topup-unused",
            description="Unused wallet",
        )
        order2 = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=False,
        )
        self.assertEqual(order2.wallet_amount_used, Decimal("0.00"))
        self.assertEqual(order2.payable_amount, Decimal("2999.00"))
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("2000.00"))

    def test_atomicity_rollback_on_wallet_debit_stock_and_coupon_failures(self):
        from unittest.mock import patch

        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        credit_wallet(
            user=self.user,
            amount=Decimal("8000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="TOPUP-8",
            idempotency_key="topup-rollback",
            description="Rollback test topup",
        )

        # 1. Wallet debit failure rolls back order, stock, cart
        with patch("apps.orders.services.debit_wallet", side_effect=RuntimeError("Wallet failure")):
            with self.assertRaises(RuntimeError):
                place_order(
                    user=self.user,
                    address_id=self.address.id,
                    payment_method=Order.PaymentMethod.WALLET,
                )
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)
        self.assertEqual(Order.objects.filter(user=self.user).count(), 0)
        self.assertEqual(CartItem.objects.filter(cart=self.cart).count(), 1)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("8000.00"))

        # 2. Stock movement failure rolls back wallet debit
        with patch("apps.orders.services.record_stock_movement", side_effect=RuntimeError("Stock failure")):
            with self.assertRaises(RuntimeError):
                place_order(
                    user=self.user,
                    address_id=self.address.id,
                    payment_method=Order.PaymentMethod.WALLET,
                )
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)
        self.assertEqual(Order.objects.filter(user=self.user).count(), 0)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("8000.00"))

        # 3. Order creation failure leaves wallet unchanged
        with patch("apps.orders.services.Order.objects.create", side_effect=RuntimeError("Order create failure")):
            with self.assertRaises(RuntimeError):
                place_order(
                    user=self.user,
                    address_id=self.address.id,
                    payment_method=Order.PaymentMethod.WALLET,
                )
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("8000.00"))

        # 4. Coupon failure leaves wallet unchanged
        with self.assertRaises(ValidationError):
            place_order(
                user=self.user,
                address_id=self.address.id,
                payment_method=Order.PaymentMethod.WALLET,
                coupon_code="NONEXISTENT",
            )
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("8000.00"))

    def test_place_order_api_exposes_readonly_breakdown_and_blocks_injection(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="TOPUP-API",
            idempotency_key="topup-api-1",
            description="API topup",
        )

        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            "/api/orders/place/",
            {
                "address_id": self.address.id,
                "payment_method": Order.PaymentMethod.COD,
                "use_wallet": True,
                "wallet_amount_used": "5998.00",
                "payable_amount": "0.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["total_amount"], "5998.00")
        self.assertEqual(response.data["wallet_amount_used"], "1000.00")
        self.assertEqual(response.data["payable_amount"], "4998.00")
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))


class OrderWalletCheckoutConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="conc_checkout",
            email="conc_checkout@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Puma", slug="puma")
        self.category = Category.objects.create(name="Runners", slug="runners")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Velocity",
            slug="velocity",
            gender=Product.Gender.MEN,
            price=Decimal("2000.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="PUMA-VEL-1",
            size="9",
            color="White",
            stock_quantity=5,
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name="Conc User",
            phone_number="9876543210",
            address_line_1="Street 1",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)

    def test_concurrent_duplicate_checkout_does_not_double_debit_wallet(self):
        import threading
        from django.db import connections
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        credit_wallet(
            user=self.user,
            amount=Decimal("5000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="CONC-TOPUP",
            idempotency_key="conc-checkout-topup",
            description="Concurrency topup",
        )

        orders = []
        errors = []
        barrier = threading.Barrier(2)

        def worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                order = place_order(
                    user=self.user,
                    address_id=self.address.id,
                    payment_method=Order.PaymentMethod.WALLET,
                )
                orders.append(order.id)
            except ValidationError as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        threads = [threading.Thread(target=worker) for _ in range(2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=10)

        self.assertEqual(len(orders), 1)
        self.assertEqual(len(errors), 1)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("3000.00"))
        self.assertEqual(Order.objects.filter(user=self.user).count(), 1)


class OrderWalletCancellationTests(OrderTestBase):
    def setUp(self):
        super().setUp()
        self.admin = User.objects.create_user(
            username="admincancel",
            email="admincancel@example.com",
            password="AdminPassword123!",
            role="admin",
        )

    def _create_coupon(self, code="REV10"):
        return Coupon.objects.create(
            code=code,
            discount_type=Coupon.DiscountType.PERCENTAGE,
            discount_value=Decimal("10.00"),
            minimum_order_amount=Decimal("500.00"),
            usage_limit=10,
            start_at=timezone.now() - timedelta(days=1),
            expires_at=timezone.now() + timedelta(days=7),
            is_active=True,
            created_by=self.admin,
        )

    def test_full_wallet_customer_cancellation_restores_wallet_stock_and_preserves_redeemed_coupon(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        coupon = self._create_coupon("FULLWAL10")
        credit_wallet(
            user=self.user,
            amount=Decimal("6000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="CW-1",
            idempotency_key="cw-topup-1",
            description="Initial topup",
        )

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.WALLET,
            coupon_code="FULLWAL10",
        )
        # 5998.00 - 599.80 = 5398.20
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("601.80"))

        self.client.force_authenticate(user=self.user)
        res = self.client.post(
            f"/api/orders/{order.id}/cancel/",
            {"cancellation_reason": "Changed mind"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(order.payment_status, Order.PaymentStatus.REFUNDED)
        self.assertEqual(order.cancellation_reason, "Changed mind")
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("6000.00"))

        reversal_tx = WalletTransaction.objects.get(
            idempotency_key=f"order_reversal:{order.id}"
        )
        self.assertEqual(reversal_tx.transaction_type, WalletTransaction.TransactionType.CREDIT)
        self.assertEqual(reversal_tx.reference_type, WalletTransaction.ReferenceType.ORDER_REVERSAL)
        self.assertEqual(reversal_tx.reference_id, str(order.id))
        self.assertEqual(reversal_tx.amount, Decimal("5398.20"))

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)

        coupon.refresh_from_db()
        self.assertEqual(coupon.usage_count, 1)
        usage = CouponUsage.objects.get(order=order, coupon=coupon)
        self.assertEqual(usage.status, CouponUsage.UsageStatus.REDEEMED)

        # Duplicate customer cancellation rejected without double-credit
        dup_res = self.client.post(f"/api/orders/{order.id}/cancel/", {}, format="json")
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("6000.00"))

    def test_full_wallet_admin_cancellation_restores_wallet_and_blocks_duplicate(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance
        from apps.orders.services import admin_update_order_status

        credit_wallet(
            user=self.user,
            amount=Decimal("6000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="AW-1",
            idempotency_key="aw-topup-1",
            description="Initial topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.WALLET,
        )

        self.client.force_authenticate(user=self.admin)
        res = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.CANCELLED},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(order.payment_status, Order.PaymentStatus.REFUNDED)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("6000.00"))
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)

        with self.assertRaises(ValidationError):
            admin_update_order_status(
                order_id=order.id,
                new_status=Order.OrderStatus.CANCELLED,
            )
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("6000.00"))

    def test_partial_wallet_cod_and_uncaptured_razorpay_cancellation(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        coupon = self._create_coupon("PARTRZP10")
        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="PW-1",
            idempotency_key="pw-topup-1",
            description="Partial topup",
        )

        # 1. Partial Wallet + COD
        cod_order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.COD,
            use_wallet=True,
        )
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))
        cancel_order(user=self.user, order_id=cod_order.id, cancellation_reason="COD cancel")
        cod_order.refresh_from_db()
        self.assertEqual(cod_order.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(cod_order.payment_status, Order.PaymentStatus.PENDING)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))

        # 2. Partial Wallet + uncaptured Razorpay (with RESERVED coupon)
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)
        rzp_order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            coupon_code="PARTRZP10",
            use_wallet=True,
        )
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))
        cancel_order(user=self.user, order_id=rzp_order.id, cancellation_reason="RZP cancel")
        rzp_order.refresh_from_db()
        self.assertEqual(rzp_order.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(rzp_order.payment_status, Order.PaymentStatus.PENDING)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))

        usage = CouponUsage.objects.get(order=rzp_order, coupon=coupon)
        self.assertEqual(usage.status, CouponUsage.UsageStatus.RELEASED)

    def test_zero_wallet_cancellation_creates_no_reversal_transaction(self):
        from apps.wallets.models import WalletTransaction

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.COD,
            use_wallet=False,
        )
        cancel_order(user=self.user, order_id=order.id)
        self.assertEqual(WalletTransaction.objects.filter(wallet__user=self.user).count(), 0)

    def test_captured_razorpay_cancellation_blocked_without_wallet_reversal(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="CAP-1",
            idempotency_key="cap-topup-1",
            description="Topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )
        payment = Payment.objects.create(
            order=order,
            attempt_number=1,
            provider=Payment.Provider.RAZORPAY,
            provider_order_id="order_cap_1",
            amount=order.payable_amount,
            status=Payment.PaymentStatus.CAPTURED,
        )
        PaymentTransaction.objects.create(
            payment=payment,
            provider_payment_id="pay_cap_1",
            amount=order.payable_amount,
            status=PaymentTransaction.TransactionStatus.CAPTURED,
        )

        with self.assertRaises(ValidationError):
            cancel_order(user=self.user, order_id=order.id)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))
        self.assertFalse(
            WalletTransaction.objects.filter(idempotency_key=f"order_reversal:{order.id}").exists()
        )

    def test_wallet_credit_failure_rolls_back_complete_cancellation(self):
        from unittest.mock import patch
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        coupon = self._create_coupon("ROLLBACK10")
        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="RB-1",
            idempotency_key="rb-cancel-topup",
            description="Topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            coupon_code="ROLLBACK10",
            use_wallet=True,
        )

        with patch("apps.orders.services.credit_wallet", side_effect=RuntimeError("Credit failed")):
            with self.assertRaises(RuntimeError):
                cancel_order(user=self.user, order_id=order.id)

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.PENDING)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)
        usage = CouponUsage.objects.get(order=order, coupon=coupon)
        self.assertEqual(usage.status, CouponUsage.UsageStatus.RESERVED)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))

    def test_invalid_status_and_delivered_wallet_orders_cannot_be_cancelled(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance
        from apps.orders.services import admin_update_order_status

        credit_wallet(
            user=self.user,
            amount=Decimal("7000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="STAT-1",
            idempotency_key="stat-topup-1",
            description="Topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.WALLET,
        )
        admin_update_order_status(order_id=order.id, new_status=Order.OrderStatus.PROCESSING)

        # Customer cannot cancel PROCESSING order
        with self.assertRaises(ValidationError):
            cancel_order(user=self.user, order_id=order.id)

        # Deliver order; neither customer nor admin can cancel DELIVERED order
        admin_update_order_status(order_id=order.id, new_status=Order.OrderStatus.DELIVERED)
        with self.assertRaises(ValidationError):
            cancel_order(user=self.user, order_id=order.id)
        with self.assertRaises(ValidationError):
            admin_update_order_status(order_id=order.id, new_status=Order.OrderStatus.CANCELLED)

        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1002.00"))


class OrderWalletCancellationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="conc_cancel",
            email="conc_cancel@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Reebok", slug="reebok")
        self.category = Category.objects.create(name="Trainers", slug="trainers")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Nano",
            slug="nano",
            gender=Product.Gender.MEN,
            price=Decimal("2500.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="RBK-NANO-1",
            size="9",
            color="Grey",
            stock_quantity=5,
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name="Conc Cancel",
            phone_number="9876543210",
            address_line_1="Street 2",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)

    def test_concurrent_customer_and_admin_cancellation_credits_and_restores_once(self):
        import threading
        from django.db import connections
        from apps.orders.services import admin_update_order_status
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        credit_wallet(
            user=self.user,
            amount=Decimal("3000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="CONC-C-1",
            idempotency_key="conc-cancel-topup",
            description="Topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.WALLET,
        )

        successes = []
        failures = []
        barrier = threading.Barrier(2)

        def customer_worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                cancel_order(user=self.user, order_id=order.id)
                successes.append("customer")
            except ValidationError as exc:
                failures.append(exc)
            finally:
                connections.close_all()

        def admin_worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                admin_update_order_status(
                    order_id=order.id,
                    new_status=Order.OrderStatus.CANCELLED,
                )
                successes.append("admin")
            except ValidationError as exc:
                failures.append(exc)
            finally:
                connections.close_all()

        t1 = threading.Thread(target=customer_worker)
        t2 = threading.Thread(target=admin_worker)
        t1.start()
        t2.start()
        t1.join(timeout=10)
        t2.join(timeout=10)

        self.assertEqual(len(successes), 1)
        self.assertEqual(len(failures), 1)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("3000.00"))
        self.assertEqual(
            WalletTransaction.objects.filter(idempotency_key=f"order_reversal:{order.id}").count(),
            1,
        )
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 5)


class ExpiredRazorpayOrderServiceTests(OrderTestBase):
    def setUp(self):
        super().setUp()
        self.admin = User.objects.create_user(
            username="expadmin",
            email="expadmin@example.com",
            password="AdminPassword123!",
            role="admin",
        )

    def _create_coupon(self, code="EXP10"):
        return Coupon.objects.create(
            code=code,
            discount_type=Coupon.DiscountType.PERCENTAGE,
            discount_value=Decimal("10.00"),
            minimum_order_amount=Decimal("500.00"),
            usage_limit=10,
            start_at=timezone.now() - timedelta(days=1),
            expires_at=timezone.now() + timedelta(days=7),
            is_active=True,
            created_by=self.admin,
        )

    def _place_razorpay_order(
        self,
        *,
        quantity=1,
        coupon_code=None,
        wallet_topup=None,
        expired_minutes_ago=16,
        provider_order_id=None,
    ):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet

        CartItem.objects.filter(cart=self.cart).delete()
        CartItem.objects.create(
            cart=self.cart,
            product_variant=self.variant,
            quantity=quantity,
        )

        use_wallet = False
        if wallet_topup is not None and wallet_topup > Decimal("0.00"):
            credit_wallet(
                user=self.user,
                amount=wallet_topup,
                reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
                reference_id=f"EXP-TOPUP-{Order.objects.count()}",
                idempotency_key=f"exp-topup-{Order.objects.count()}-{timezone.now().timestamp()}",
                description="Test topup",
            )
            use_wallet = True

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            coupon_code=coupon_code,
            use_wallet=use_wallet,
        )

        if expired_minutes_ago is not None:
            Order.objects.filter(id=order.id).update(
                payment_expires_at=timezone.now() - timedelta(minutes=expired_minutes_ago)
            )
            order.refresh_from_db()

        if provider_order_id is not None:
            Payment.objects.create(
                order=order,
                attempt_number=1,
                provider=Payment.Provider.RAZORPAY,
                provider_order_id=provider_order_id,
                amount=order.payable_amount,
                status=Payment.PaymentStatus.CREATED,
            )

        return order

    def test_eligible_expired_razorpay_orders_restored_once_and_idempotent(self):
        from unittest.mock import MagicMock, patch
        from apps.inventory.models import InventoryStockAdjustment
        from apps.orders.services import expire_abandoned_razorpay_orders
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import get_wallet_balance

        coupon = self._create_coupon("EXPCLEAN10")
        order_no_payment = self._place_razorpay_order(
            quantity=1,
            coupon_code="EXPCLEAN10",
            wallet_topup=Decimal("500.00"),
            expired_minutes_ago=20,
            provider_order_id=None,
        )
        order_with_payment = self._place_razorpay_order(
            quantity=1,
            wallet_topup=Decimal("400.00"),
            expired_minutes_ago=16,
            provider_order_id="order_exp_eligible_1",
        )
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 8)

        mock_client = MagicMock()
        mock_client.order.payments.return_value = {"items": [{"status": "failed"}]}

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            summary = expire_abandoned_razorpay_orders()

        self.assertEqual(summary["candidates"], 2)
        self.assertEqual(summary["cancelled"], 2)
        self.assertEqual(summary["skipped"], 0)
        self.assertEqual(summary["failed"], 0)

        order_no_payment.refresh_from_db()
        order_with_payment.refresh_from_db()
        self.assertEqual(order_no_payment.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(order_with_payment.order_status, Order.OrderStatus.CANCELLED)

        # Stock, coupon, and wallet restored exactly once
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)
        self.assertEqual(
            InventoryStockAdjustment.objects.filter(
                order=order_no_payment,
                adjustment_type=InventoryStockAdjustment.AdjustmentType.INCREASE,
                source=InventoryStockAdjustment.Source.CUSTOMER_CANCELLATION,
            ).count(),
            1,
        )
        usage = CouponUsage.objects.get(order=order_no_payment, coupon=coupon)
        self.assertEqual(usage.status, CouponUsage.UsageStatus.RELEASED)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("900.00"))
        self.assertEqual(
            WalletTransaction.objects.filter(
                idempotency_key=f"order_reversal:{order_no_payment.id}"
            ).count(),
            1,
        )
        self.assertEqual(
            WalletTransaction.objects.filter(
                idempotency_key=f"order_reversal:{order_with_payment.id}"
            ).count(),
            1,
        )

        # Repeated run does nothing
        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            second_summary = expire_abandoned_razorpay_orders()
        self.assertEqual(second_summary["candidates"], 0)
        self.assertEqual(second_summary["cancelled"], 0)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("900.00"))

    def test_ineligible_orders_remain_unchanged(self):
        from apps.orders.services import expire_abandoned_razorpay_orders

        # 1. Unexpired Razorpay
        unexpired = self._place_razorpay_order(expired_minutes_ago=-10)

        # 2. COD
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)
        cod_order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.COD,
        )

        # 3. WALLET (PAID + CONFIRMED)
        wallet_order = self._place_razorpay_order(
            wallet_topup=Decimal("5000.00"),
            expired_minutes_ago=None,
        )

        # 4. Already PAID Razorpay
        paid_rzp = self._place_razorpay_order(expired_minutes_ago=25)
        Order.objects.filter(id=paid_rzp.id).update(payment_status=Order.PaymentStatus.PAID)

        # 5. Already CANCELLED Razorpay
        cancelled_rzp = self._place_razorpay_order(expired_minutes_ago=25)
        Order.objects.filter(id=cancelled_rzp.id).update(order_status=Order.OrderStatus.CANCELLED)

        # 6. DELIVERED order
        delivered = self._place_razorpay_order(expired_minutes_ago=25)
        Order.objects.filter(id=delivered.id).update(
            order_status=Order.OrderStatus.DELIVERED,
            payment_status=Order.PaymentStatus.PAID,
        )

        summary = expire_abandoned_razorpay_orders()
        self.assertEqual(summary["candidates"], 0)
        self.assertEqual(summary["cancelled"], 0)

        for obj, expected_status in [
            (unexpired, Order.OrderStatus.PENDING),
            (cod_order, Order.OrderStatus.PENDING),
            (wallet_order, Order.OrderStatus.CONFIRMED),
            (paid_rzp, Order.OrderStatus.PENDING),
            (cancelled_rzp, Order.OrderStatus.CANCELLED),
            (delivered, Order.OrderStatus.DELIVERED),
        ]:
            obj.refresh_from_db()
            self.assertEqual(obj.order_status, expected_status)

    def test_invalid_limits_rejected_and_limit_caps_candidates(self):
        from apps.orders.services import expire_abandoned_razorpay_orders

        for bad_limit in (0, -1, True, False, "10", 1.5):
            with self.assertRaises(ValidationError):
                expire_abandoned_razorpay_orders(limit=bad_limit)

        o1 = self._place_razorpay_order(expired_minutes_ago=30)
        o2 = self._place_razorpay_order(expired_minutes_ago=25)
        o3 = self._place_razorpay_order(expired_minutes_ago=20)

        summary = expire_abandoned_razorpay_orders(limit=2)
        self.assertEqual(summary["candidates"], 2)
        self.assertEqual(summary["cancelled"], 2)

        o1.refresh_from_db()
        o2.refresh_from_db()
        o3.refresh_from_db()
        self.assertEqual(o1.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(o2.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(o3.order_status, Order.OrderStatus.PENDING)

    def test_wallet_credit_failure_rolls_back_and_records_error(self):
        from unittest.mock import patch
        from apps.orders.services import expire_abandoned_razorpay_orders
        from apps.wallets.services import get_wallet_balance

        coupon = self._create_coupon("EXPRB10")
        order = self._place_razorpay_order(
            quantity=1,
            coupon_code="EXPRB10",
            wallet_topup=Decimal("500.00"),
            expired_minutes_ago=20,
        )

        with patch("apps.orders.services.credit_wallet", side_effect=RuntimeError("Credit DB error")):
            summary = expire_abandoned_razorpay_orders()

        self.assertEqual(summary["candidates"], 1)
        self.assertEqual(summary["cancelled"], 0)
        self.assertEqual(summary["failed"], 1)
        self.assertEqual(summary["errors"][0]["order_id"], order.id)

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.PENDING)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 9)
        self.assertEqual(CouponUsage.objects.get(order=order, coupon=coupon).status, CouponUsage.UsageStatus.RESERVED)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))

    def test_gateway_blocking_and_uncertain_responses_skip_without_mutation(self):
        from unittest.mock import MagicMock, patch
        from apps.orders.services import expire_abandoned_razorpay_orders
        from apps.wallets.services import get_wallet_balance

        coupon = self._create_coupon("EXPGW10")
        order = self._place_razorpay_order(
            quantity=1,
            coupon_code="EXPGW10",
            wallet_topup=Decimal("500.00"),
            expired_minutes_ago=20,
            provider_order_id="order_gw_skip",
        )

        mock_client = MagicMock()
        responses = [
            {"items": [{"status": "created"}]},
            {"items": [{"status": "authorized"}]},
            {"items": [{"status": "captured"}]},
            {"items": [{"status": "refunded"}]},
            {"items": [{"status": "unknown_status"}]},
            {"unexpected": "shape"},
        ]
        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            for payload in responses:
                mock_client.order.payments.return_value = payload
                summary = expire_abandoned_razorpay_orders()
                self.assertEqual(summary["skipped"], 1)
                self.assertEqual(summary["cancelled"], 0)
                self.assertEqual(summary["failed"], 0)

            mock_client.order.payments.side_effect = RuntimeError("Gateway timeout")
            summary = expire_abandoned_razorpay_orders()
            self.assertEqual(summary["skipped"], 1)
            self.assertEqual(summary["cancelled"], 0)
            self.assertEqual(summary["failed"], 0)

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.PENDING)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 9)
        self.assertEqual(CouponUsage.objects.get(order=order, coupon=coupon).status, CouponUsage.UsageStatus.RESERVED)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))

    def test_payment_snapshot_races_skip_order_safely(self):
        from unittest.mock import patch
        from apps.orders.services import expire_abandoned_razorpay_orders

        # 1. New Payment row appears during gateway pre-check
        o1 = self._place_razorpay_order(expired_minutes_ago=20)
        def add_payment_during_check(order):
            Payment.objects.create(
                order=order,
                attempt_number=1,
                provider=Payment.Provider.RAZORPAY,
                provider_order_id="order_race_new",
                amount=order.payable_amount,
                status=Payment.PaymentStatus.CREATED,
            )
        with patch("apps.payments.services.ensure_razorpay_order_cancellable", side_effect=add_payment_during_check):
            s1 = expire_abandoned_razorpay_orders()
        self.assertEqual(s1["skipped"], 1)
        self.assertEqual(s1["cancelled"], 0)
        o1.refresh_from_db()
        self.assertEqual(o1.order_status, Order.OrderStatus.PENDING)

        # Clean up o1 so next subtest only targets o2
        Order.objects.filter(id=o1.id).update(order_status=Order.OrderStatus.CANCELLED)

        # 2. Existing Payment row changes status during gateway pre-check
        o2 = self._place_razorpay_order(expired_minutes_ago=20, provider_order_id="order_race_mod")
        def modify_payment_during_check(order):
            p = Payment.objects.get(order=order)
            p.status = Payment.PaymentStatus.FAILED
            p.save(update_fields=["status", "updated_at"])
        with patch("apps.payments.services.ensure_razorpay_order_cancellable", side_effect=modify_payment_during_check):
            s2 = expire_abandoned_razorpay_orders()
        self.assertEqual(s2["skipped"], 1)
        self.assertEqual(s2["cancelled"], 0)
        o2.refresh_from_db()
        self.assertEqual(o2.order_status, Order.OrderStatus.PENDING)
        Order.objects.filter(id=o2.id).update(order_status=Order.OrderStatus.CANCELLED)

        # 3. AUTHORIZED/CAPTURED PaymentTransaction appears during gateway pre-check
        o3 = self._place_razorpay_order(expired_minutes_ago=20, provider_order_id="order_race_tx")
        def add_captured_tx(order):
            p = Payment.objects.get(order=order)
            PaymentTransaction.objects.create(
                payment=p,
                provider_payment_id="pay_race_cap",
                amount=p.amount,
                status=PaymentTransaction.TransactionStatus.CAPTURED,
            )
        with patch("apps.payments.services.ensure_razorpay_order_cancellable", side_effect=add_captured_tx):
            s3 = expire_abandoned_razorpay_orders()
        self.assertEqual(s3["skipped"], 1)
        self.assertEqual(s3["cancelled"], 0)
        o3.refresh_from_db()
        self.assertEqual(o3.order_status, Order.OrderStatus.PENDING)

    def test_batch_failure_isolation_and_mixed_skip_success(self):
        from unittest.mock import MagicMock, patch
        from apps.orders.services import expire_abandoned_razorpay_orders
        from apps.wallets.services import credit_wallet as real_credit_wallet, get_wallet_balance

        order_ok = self._place_razorpay_order(
            quantity=1,
            wallet_topup=Decimal("300.00"),
            expired_minutes_ago=30,
        )
        order_fail = self._place_razorpay_order(
            quantity=1,
            wallet_topup=Decimal("200.00"),
            expired_minutes_ago=25,
        )
        order_skip = self._place_razorpay_order(
            quantity=1,
            wallet_topup=Decimal("100.00"),
            expired_minutes_ago=20,
            provider_order_id="order_batch_skip",
        )

        mock_client = MagicMock()
        mock_client.order.payments.return_value = {"items": [{"status": "captured"}]}

        def selective_credit_wallet(**kwargs):
            if kwargs["reference_id"] == str(order_fail.id):
                raise RuntimeError("Simulated reversal failure")
            return real_credit_wallet(**kwargs)

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            with patch("apps.orders.services.credit_wallet", side_effect=selective_credit_wallet):
                summary = expire_abandoned_razorpay_orders()

        self.assertEqual(summary["candidates"], 3)
        self.assertEqual(summary["cancelled"], 1)
        self.assertEqual(summary["skipped"], 1)
        self.assertEqual(summary["failed"], 1)
        self.assertEqual(len(summary["errors"]), 1)
        self.assertEqual(summary["errors"][0]["order_id"], order_fail.id)
        self.assertIn("Simulated reversal failure", summary["errors"][0]["error"])

        order_ok.refresh_from_db()
        order_fail.refresh_from_db()
        order_skip.refresh_from_db()
        self.assertEqual(order_ok.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(order_fail.order_status, Order.OrderStatus.PENDING)
        self.assertEqual(order_skip.order_status, Order.OrderStatus.PENDING)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("300.00"))


class ExpiredRazorpayOrderConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="conc_expiry",
            email="conc_expiry@example.com",
            password="TestPassword123!",
        )
        self.brand = Brand.objects.create(name="Puma", slug="puma-exp")
        self.category = Category.objects.create(name="Running", slug="running-exp")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Nitro",
            slug="nitro-exp",
            gender=Product.Gender.MEN,
            price=Decimal("3000.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="PUMA-EXP-9",
            size="9",
            color="Black",
            stock_quantity=5,
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name="Conc Exp",
            phone_number="9876543210",
            address_line_1="Street 5",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)

    def test_two_concurrent_expiry_workers_cancel_and_restore_once(self):
        import threading
        from django.db import connections
        from apps.orders.services import expire_abandoned_razorpay_orders
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="CONC-EXP-1",
            idempotency_key="conc-exp-topup-1",
            description="Topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )
        Order.objects.filter(id=order.id).update(
            payment_expires_at=timezone.now() - timedelta(minutes=20)
        )

        summaries = []
        errors = []
        barrier = threading.Barrier(2)

        def worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                summaries.append(expire_abandoned_razorpay_orders(limit=10))
            except Exception as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        t1 = threading.Thread(target=worker)
        t2 = threading.Thread(target=worker)
        t1.start()
        t2.start()
        t1.join(timeout=10)
        t2.join(timeout=10)

        self.assertEqual(errors, [])
        self.assertEqual(sum(s["cancelled"] for s in summaries), 1)
        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 5)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))
        self.assertEqual(
            WalletTransaction.objects.filter(idempotency_key=f"order_reversal:{order.id}").count(),
            1,
        )

    def test_concurrent_verify_and_expiry_maintain_consistent_state(self):
        import threading
        from unittest.mock import MagicMock, patch
        from django.db import connections
        from apps.orders.services import expire_abandoned_razorpay_orders
        from apps.payments.services import create_razorpay_payment, verify_razorpay_payment
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet, get_wallet_balance

        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="CONC-EXP-2",
            idempotency_key="conc-exp-topup-2",
            description="Topup",
        )
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=True,
        )

        mock_client = MagicMock()
        mock_client.order.create.return_value = {"id": "order_conc_exp_1"}
        mock_client.order.payments.return_value = {"items": []}
        mock_client.payment.fetch.return_value = {
            "id": "pay_conc_exp_1",
            "order_id": "order_conc_exp_1",
            "amount": 200000,
            "currency": "INR",
            "status": "captured",
        }

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            create_razorpay_payment(order_id=order.id)
            Order.objects.filter(id=order.id).update(
                payment_expires_at=timezone.now() - timedelta(minutes=20)
            )

            verify_errors = []
            expiry_errors = []
            barrier = threading.Barrier(2)

            def verify_worker():
                connections.close_all()
                try:
                    barrier.wait(timeout=5)
                    verify_razorpay_payment(
                        razorpay_order_id="order_conc_exp_1",
                        razorpay_payment_id="pay_conc_exp_1",
                        razorpay_signature="sig_ok",
                    )
                except Exception as exc:
                    verify_errors.append(exc)
                finally:
                    connections.close_all()

            def expiry_worker():
                connections.close_all()
                try:
                    barrier.wait(timeout=5)
                    expire_abandoned_razorpay_orders(limit=10)
                except Exception as exc:
                    expiry_errors.append(exc)
                finally:
                    connections.close_all()

            t1 = threading.Thread(target=verify_worker)
            t2 = threading.Thread(target=expiry_worker)
            t1.start()
            t2.start()
            t1.join(timeout=10)
            t2.join(timeout=10)

        self.assertEqual(verify_errors, [])
        self.assertEqual(expiry_errors, [])
        order.refresh_from_db()
        tx = PaymentTransaction.objects.get(provider_payment_id="pay_conc_exp_1")

        if order.order_status == Order.OrderStatus.CONFIRMED:
            self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
            self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))
            self.assertEqual(tx.refund_status, PaymentTransaction.RefundStatus.NOT_REQUIRED)
        else:
            self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
            self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))
            self.assertEqual(tx.refund_status, PaymentTransaction.RefundStatus.REVIEW_REQUIRED)


class CancelExpiredRazorpayOrdersCommandTests(OrderTestBase):
    def test_command_default_limit_and_summary_output(self):
        from io import StringIO
        from unittest.mock import patch
        from django.core.management import call_command

        out = StringIO()
        with patch(
            "apps.orders.management.commands.cancel_expired_razorpay_orders.expire_abandoned_razorpay_orders",
            return_value={
                "candidates": 3,
                "cancelled": 2,
                "skipped": 1,
                "failed": 0,
                "errors": [],
            },
        ) as mock_service:
            call_command("cancel_expired_razorpay_orders", stdout=out)

        mock_service.assert_called_once_with(limit=100)
        output = out.getvalue()
        self.assertIn("Candidates: 3", output)
        self.assertIn("Cancelled: 2", output)
        self.assertIn("Skipped: 1", output)
        self.assertIn("Failed: 0", output)
        self.assertIn("Completed expired Razorpay order cleanup.", output)

    def test_command_custom_limit_and_invalid_limits(self):
        from io import StringIO
        from unittest.mock import patch
        from django.core.management import CommandError, call_command

        with patch(
            "apps.orders.management.commands.cancel_expired_razorpay_orders.expire_abandoned_razorpay_orders",
            return_value={
                "candidates": 0,
                "cancelled": 0,
                "skipped": 0,
                "failed": 0,
                "errors": [],
            },
        ) as mock_service:
            call_command("cancel_expired_razorpay_orders", "--limit", "50", stdout=StringIO())
        mock_service.assert_called_once_with(limit=50)

        for bad in ("0", "-5", "abc"):
            with self.assertRaises(CommandError):
                call_command("cancel_expired_razorpay_orders", "--limit", bad, stdout=StringIO())

    def test_command_displays_failed_order_details_and_surfaces_service_error(self):
        from io import StringIO
        from unittest.mock import patch
        from django.core.management import CommandError, call_command

        out = StringIO()
        with patch(
            "apps.orders.management.commands.cancel_expired_razorpay_orders.expire_abandoned_razorpay_orders",
            return_value={
                "candidates": 2,
                "cancelled": 1,
                "skipped": 0,
                "failed": 1,
                "errors": [{"order_id": 99, "error": "RuntimeError: DB failure"}],
            },
        ):
            with self.assertRaises(CommandError) as ctx:
                call_command("cancel_expired_razorpay_orders", stdout=out)

        self.assertIn("1 failure(s)", str(ctx.exception))
        output = out.getvalue()
        self.assertIn("Candidates: 2", output)
        self.assertIn("Cancelled: 1", output)
        self.assertIn("Skipped: 0", output)
        self.assertIn("Failed: 1", output)
        self.assertIn("Order #99 failed: RuntimeError: DB failure", output)

        with patch(
            "apps.orders.management.commands.cancel_expired_razorpay_orders.expire_abandoned_razorpay_orders",
            side_effect=RuntimeError("Unexpected service crash"),
        ):
            with self.assertRaises(CommandError):
                call_command("cancel_expired_razorpay_orders", stdout=StringIO())


class Phase2PaymentCouponIntegrityTests(OrderTestBase):
    def setUp(self):
        super().setUp()
        self.user2 = User.objects.create_user(
            username="buyer2_p2",
            email="buyer2_p2@example.com",
            password="TestPassword123!",
        )
        self.address2 = Address.objects.create(
            user=self.user2,
            full_name="Buyer Two",
            phone_number="9876543211",
            address_line_1="Street 2",
            city="Kochi",
            state="Kerala",
            postal_code="682002",
            country="India",
        )
        self.cart2 = Cart.objects.create(user=self.user2)
        CartItem.objects.create(
            cart=self.cart2,
            product_variant=self.variant,
            quantity=1,
        )

    def _create_coupon(self, code="LIMIT1", discount="10.00", usage_limit=1):
        return Coupon.objects.create(
            code=code,
            discount_type=Coupon.DiscountType.PERCENTAGE,
            discount_value=Decimal(discount),
            start_at=timezone.now() - timedelta(days=1),
            expires_at=timezone.now() + timedelta(days=7),
            usage_limit=usage_limit,
            created_by=self.user,
        )

    def test_reserved_razorpay_usage_counts_toward_coupon_usage_limit(self):
        from rest_framework.exceptions import ValidationError as DRFValidationError
        from apps.coupons.services import validate_coupon

        coupon = self._create_coupon(code="LIMIT1", discount="10.00", usage_limit=1)

        order1 = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            coupon_code="LIMIT1",
        )
        self.assertEqual(
            CouponUsage.objects.get(order=order1).status,
            CouponUsage.UsageStatus.RESERVED,
        )
        coupon.refresh_from_db()
        self.assertEqual(coupon.usage_count, 0)

        # Second user is blocked by validate_coupon and place_order while RESERVED slot is held
        with self.assertRaises(DRFValidationError):
            validate_coupon(code="LIMIT1", user=self.user2, subtotal=Decimal("2999.00"))

        with self.assertRaises(DRFValidationError):
            place_order(
                user=self.user2,
                address_id=self.address2.id,
                payment_method=Order.PaymentMethod.RAZORPAY,
                coupon_code="LIMIT1",
            )

    def test_cancelled_razorpay_reservation_releases_coupon_slot_for_next_user(self):
        from unittest.mock import patch

        coupon = self._create_coupon(code="SLOT1", discount="10.00", usage_limit=1)

        order1 = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            coupon_code="SLOT1",
        )

        with patch("apps.payments.services.get_razorpay_client"):
            cancel_order(
                user=self.user,
                order_id=order1.id,
                cancellation_reason="Changed mind",
            )

        self.assertEqual(
            CouponUsage.objects.get(order=order1).status,
            CouponUsage.UsageStatus.RELEASED,
        )

        # Now user2 can use the released slot
        order2 = place_order(
            user=self.user2,
            address_id=self.address2.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            coupon_code="SLOT1",
        )
        self.assertEqual(
            CouponUsage.objects.get(order=order2, coupon=coupon).status,
            CouponUsage.UsageStatus.RESERVED,
        )

    def test_cod_cancellation_preserves_redeemed_coupon(self):
        from unittest.mock import patch

        coupon = self._create_coupon(code="CODKEEP", discount="10.00", usage_limit=2)
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.COD,
            coupon_code="CODKEEP",
        )

        with patch("apps.payments.services.get_razorpay_client"):
            cancel_order(
                user=self.user,
                order_id=order.id,
                cancellation_reason="Cancel COD",
            )

        coupon.refresh_from_db()
        self.assertEqual(coupon.usage_count, 1)
        self.assertEqual(
            CouponUsage.objects.get(order=order).status,
            CouponUsage.UsageStatus.REDEEMED,
        )

    def test_zero_amount_coupon_orders_preserve_method_and_cancel_without_refund(self):
        from unittest.mock import patch
        from apps.payments.services import create_razorpay_payment
        from apps.wallets.models import WalletTransaction

        coupon_cod = self._create_coupon(code="FREE100A", discount="100.00", usage_limit=5)
        order_cod = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.COD,
            coupon_code="FREE100A",
            use_wallet=False,
        )

        self.assertEqual(order_cod.payment_method, Order.PaymentMethod.COD)
        self.assertEqual(order_cod.payment_status, Order.PaymentStatus.PAID)
        self.assertEqual(order_cod.order_status, Order.OrderStatus.CONFIRMED)
        self.assertEqual(order_cod.wallet_amount_used, Decimal("0.00"))
        self.assertEqual(order_cod.payable_amount, Decimal("0.00"))
        self.assertIsNone(order_cod.payment_expires_at)
        self.assertEqual(WalletTransaction.objects.filter(reference_id=str(order_cod.id)).count(), 0)
        coupon_cod.refresh_from_db()
        self.assertEqual(coupon_cod.usage_count, 1)
        self.assertEqual(
            CouponUsage.objects.get(order=order_cod).status,
            CouponUsage.UsageStatus.REDEEMED,
        )

        with patch("apps.payments.services.get_razorpay_client"):
            cancel_order(
                user=self.user,
                order_id=order_cod.id,
                cancellation_reason="Cancel free COD",
            )
        order_cod.refresh_from_db()
        self.assertEqual(order_cod.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(order_cod.payment_status, Order.PaymentStatus.PAID)
        self.assertEqual(WalletTransaction.objects.filter(reference_id=str(order_cod.id)).count(), 0)

        # Razorpay zero-amount coupon order
        self._create_coupon(code="FREE100B", discount="100.00", usage_limit=5)
        order_rzp = place_order(
            user=self.user2,
            address_id=self.address2.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            coupon_code="FREE100B",
            use_wallet=False,
        )

        self.assertEqual(order_rzp.payment_method, Order.PaymentMethod.RAZORPAY)
        self.assertEqual(order_rzp.payment_status, Order.PaymentStatus.PAID)
        self.assertEqual(order_rzp.order_status, Order.OrderStatus.CONFIRMED)
        self.assertIsNone(order_rzp.payment_expires_at)
        self.assertEqual(
            CouponUsage.objects.get(order=order_rzp).status,
            CouponUsage.UsageStatus.REDEEMED,
        )
        with self.assertRaises(ValidationError):
            create_razorpay_payment(order_id=order_rzp.id)

        with patch("apps.payments.services.get_razorpay_client"):
            cancel_order(
                user=self.user2,
                order_id=order_rzp.id,
                cancellation_reason="Cancel free RZP",
            )
        order_rzp.refresh_from_db()
        self.assertEqual(order_rzp.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(order_rzp.payment_status, Order.PaymentStatus.PAID)


class Phase2CouponReservationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.brand = Brand.objects.create(name="Puma", slug="puma-p2")
        self.category = Category.objects.create(name="Runners", slug="runners-p2")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Velocity P2",
            slug="velocity-p2",
            gender=Product.Gender.MEN,
            price=Decimal("2000.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="PUMA-P2-1",
            size="9",
            color="Black",
            stock_quantity=10,
        )

        self.user1 = User.objects.create_user(
            username="p2_conc_1",
            email="p2_conc_1@example.com",
            password="TestPassword123!",
        )
        self.address1 = Address.objects.create(
            user=self.user1,
            full_name="User One",
            phone_number="9876543210",
            address_line_1="Street 1",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.cart1 = Cart.objects.create(user=self.user1)
        CartItem.objects.create(cart=self.cart1, product_variant=self.variant, quantity=1)

        self.user2 = User.objects.create_user(
            username="p2_conc_2",
            email="p2_conc_2@example.com",
            password="TestPassword123!",
        )
        self.address2 = Address.objects.create(
            user=self.user2,
            full_name="User Two",
            phone_number="9876543211",
            address_line_1="Street 2",
            city="Kochi",
            state="Kerala",
            postal_code="682002",
            country="India",
        )
        self.cart2 = Cart.objects.create(user=self.user2)
        CartItem.objects.create(cart=self.cart2, product_variant=self.variant, quantity=1)

        self.coupon = Coupon.objects.create(
            code="ONEUSE",
            discount_type=Coupon.DiscountType.PERCENTAGE,
            discount_value=Decimal("10.00"),
            start_at=timezone.now() - timedelta(days=1),
            expires_at=timezone.now() + timedelta(days=7),
            usage_limit=1,
            created_by=self.user1,
        )

    def test_concurrent_razorpay_checkouts_respect_coupon_usage_limit(self):
        import threading
        from django.db import connections

        orders = []
        errors = []
        barrier = threading.Barrier(2)

        def worker(user, address_id):
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                order = place_order(
                    user=user,
                    address_id=address_id,
                    payment_method=Order.PaymentMethod.RAZORPAY,
                    coupon_code="ONEUSE",
                )
                orders.append(order.id)
            except Exception as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        t1 = threading.Thread(target=worker, args=(self.user1, self.address1.id))
        t2 = threading.Thread(target=worker, args=(self.user2, self.address2.id))
        t1.start()
        t2.start()
        t1.join(timeout=10)
        t2.join(timeout=10)

        self.assertEqual(len(orders), 1)
        self.assertEqual(len(errors), 1)
        self.assertEqual(
            CouponUsage.objects.filter(
                coupon=self.coupon,
                status=CouponUsage.UsageStatus.RESERVED,
            ).count(),
            1,
        )

    def test_concurrent_payment_verification_idempotency_preserves_coupon_usage_count(self):
        import threading
        from unittest.mock import MagicMock, patch
        from django.db import connections
        from apps.payments.services import create_razorpay_payment, verify_razorpay_payment

        order = place_order(
            user=self.user1,
            address_id=self.address1.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            coupon_code="ONEUSE",
        )

        mock_client = MagicMock()
        mock_client.order.create.return_value = {"id": "order_rzp_conc_1"}
        mock_client.utility.verify_payment_signature.return_value = None
        mock_client.payment.fetch.return_value = {
            "id": "pay_rzp_conc_1",
            "order_id": "order_rzp_conc_1",
            "amount": 180000,
            "currency": "INR",
            "status": "captured",
        }

        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            create_razorpay_payment(order_id=order.id)

            tx_ids = []
            errors = []
            barrier = threading.Barrier(2)

            def verify_worker():
                connections.close_all()
                try:
                    barrier.wait(timeout=5)
                    tx = verify_razorpay_payment(
                        razorpay_order_id="order_rzp_conc_1",
                        razorpay_payment_id="pay_rzp_conc_1",
                        razorpay_signature="sig_valid",
                    )
                    tx_ids.append(tx.id)
                except Exception as exc:
                    errors.append(exc)
                finally:
                    connections.close_all()

            t1 = threading.Thread(target=verify_worker)
            t2 = threading.Thread(target=verify_worker)
            t1.start()
            t2.start()
            t1.join(timeout=10)
            t2.join(timeout=10)

        self.assertEqual(len(errors), 0)
        self.assertEqual(len(tx_ids), 2)
        self.coupon.refresh_from_db()
        self.assertEqual(self.coupon.usage_count, 1)
        self.assertEqual(
            CouponUsage.objects.get(order=order).status,
            CouponUsage.UsageStatus.REDEEMED,
        )



class OrderBrandCategoryValidationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="ordcatcust",
            email="ordcatcust@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.brand = Brand.objects.create(
            name="OrderBrand",
            slug="order-brand",
            is_active=True,
        )
        self.category = Category.objects.create(
            name="OrderCat",
            slug="order-cat",
            is_active=True,
            is_deleted=False,
        )
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Order Validation Shoe",
            slug="order-validation-shoe",
            gender=Product.Gender.UNISEX,
            price=Decimal("2000.00"),
            is_active=True,
            is_deleted=False,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="ORD-VAL-001",
            size="9",
            color="Black",
            stock_quantity=5,
            is_active=True,
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name="Order Customer",
            phone_number="9876543210",
            address_line_1="123 Main Street",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.cart = Cart.objects.create(user=self.user)
        self.cart_item = CartItem.objects.create(
            cart=self.cart,
            product_variant=self.variant,
            quantity=1,
        )
        from apps.wallets.services import credit_wallet
        from apps.wallets.models import WalletTransaction

        credit_wallet(
            user=self.user,
            amount=Decimal("5000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="seed-ord-val",
            idempotency_key="seed-ord-val-1",
            description="Seed wallet for validation tests",
        )

    def _assert_rejected_and_unchanged(self, *, payment_method, use_wallet=False):
        from apps.wallets.services import get_wallet_balance

        with self.assertRaises(ValidationError):
            place_order(
                user=self.user,
                address_id=self.address.id,
                payment_method=payment_method,
                use_wallet=use_wallet,
            )

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 5)
        self.assertEqual(CartItem.objects.filter(cart=self.cart).count(), 1)
        self.assertEqual(Order.objects.filter(user=self.user).count(), 0)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("5000.00"))

    def test_place_order_rejects_inactive_brand_without_side_effects(self):
        self.brand.is_active = False
        self.brand.save(update_fields=["is_active"])

        for method, use_wallet in [
            (Order.PaymentMethod.COD, False),
            (Order.PaymentMethod.RAZORPAY, False),
            (Order.PaymentMethod.WALLET, False),
            (Order.PaymentMethod.COD, True),
        ]:
            self._assert_rejected_and_unchanged(
                payment_method=method,
                use_wallet=use_wallet,
            )

    def test_place_order_rejects_inactive_category_without_side_effects(self):
        self.category.is_active = False
        self.category.save(update_fields=["is_active"])

        self._assert_rejected_and_unchanged(
            payment_method=Order.PaymentMethod.COD,
            use_wallet=True,
        )

    def test_place_order_rejects_soft_deleted_category_without_side_effects(self):
        self.category.is_deleted = True
        self.category.save(update_fields=["is_deleted"])

        self._assert_rejected_and_unchanged(
            payment_method=Order.PaymentMethod.RAZORPAY,
        )

    def test_place_order_succeeds_for_valid_brand_and_category(self):
        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.COD,
        )
        self.assertEqual(order.total_amount, Decimal("2000.00"))
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 4)
        self.assertEqual(CartItem.objects.filter(cart=self.cart).count(), 0)



class Phase2OrderSearchPaginationInvoiceTests(TestCase):
    def setUp(self):
        from .models import OrderItem

        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="p2admin",
            email="p2admin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )
        self.customer1 = User.objects.create_user(
            username="p2cust1",
            email="p2cust1@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.customer2 = User.objects.create_user(
            username="p2cust2",
            email="p2cust2@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.brand = Brand.objects.create(name="P2Brand", slug="p2-brand")
        self.category = Category.objects.create(name="P2Cat", slug="p2-cat")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="P2 Runner",
            slug="p2-runner",
            gender=Product.Gender.UNISEX,
            price=Decimal("1500.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="P2-RUN-9",
            size="9",
            color="Blue",
            stock_quantity=20,
            is_active=True,
        )
        self.order1 = Order.objects.create(
            user=self.customer1,
            order_number="SNK-P2-0001",
            order_status=Order.OrderStatus.CONFIRMED,
            payment_method=Order.PaymentMethod.COD,
            payment_status=Order.PaymentStatus.PENDING,
            subtotal=Decimal("1500.00"),
            discount_amount=Decimal("200.00"),
            shipping_fee=Decimal("50.00"),
            tax_amount=Decimal("0.00"),
            total_amount=Decimal("1350.00"),
            payable_amount=Decimal("1350.00"),
            shipping_full_name="Alice P2",
            shipping_phone="9876543210",
            shipping_address_line_1="Street 1",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
        )
        OrderItem.objects.create(
            order=self.order1,
            product=self.product,
            product_variant=self.variant,
            product_name=self.product.name,
            product_sku=self.variant.sku,
            size=self.variant.size,
            color=self.variant.color,
            unit_price=Decimal("1500.00"),
            quantity=1,
            line_total=Decimal("1500.00"),
        )
        self.order2 = Order.objects.create(
            user=self.customer2,
            order_number="SNK-P2-0002",
            order_status=Order.OrderStatus.OUT_FOR_DELIVERY,
            payment_method=Order.PaymentMethod.RAZORPAY,
            payment_status=Order.PaymentStatus.PAID,
            subtotal=Decimal("3000.00"),
            discount_amount=Decimal("0.00"),
            shipping_fee=Decimal("0.00"),
            tax_amount=Decimal("0.00"),
            total_amount=Decimal("3000.00"),
            payable_amount=Decimal("3000.00"),
            shipping_full_name="Bob P2",
            shipping_phone="9123456789",
            shipping_address_line_1="Street 2",
            shipping_city="Calicut",
            shipping_state="Kerala",
            shipping_postal_code="673001",
        )

    def test_admin_order_search_filter_sort_and_pagination(self):
        self.client.force_authenticate(user=self.admin)

        res = self.client.get(
            "/api/orders/admin/",
            {"search": "SNK-P2-0002", "order_status": "out_for_delivery", "payment_method": "razorpay"},
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["order_number"], "SNK-P2-0002")

        res_sorted = self.client.get("/api/orders/admin/", {"sort": "total_desc", "page_size": 1})
        self.assertEqual(res_sorted.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_sorted.data["results"]), 1)
        self.assertEqual(res_sorted.data["results"][0]["order_number"], "SNK-P2-0002")

        res_bad_sort = self.client.get("/api/orders/admin/", {"sort": "__import__"})
        self.assertEqual(res_bad_sort.status_code, status.HTTP_400_BAD_REQUEST)

    def test_customer_order_search_isolates_user_orders(self):
        self.client.force_authenticate(user=self.customer1)
        res = self.client.get("/api/orders/", {"search": "SNK-P2-0002"})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["count"], 0)

        res_own = self.client.get("/api/orders/", {"search": "P2 Runner"})
        self.assertEqual(res_own.status_code, status.HTTP_200_OK)
        self.assertEqual(res_own.data["count"], 1)
        self.assertEqual(res_own.data["results"][0]["order_number"], "SNK-P2-0001")

    def test_pdf_invoice_permissions_and_content(self):
        self.client.force_authenticate(user=self.customer1)
        res_own = self.client.get(f"/api/orders/{self.order1.id}/invoice/")
        self.assertEqual(res_own.status_code, status.HTTP_200_OK)
        self.assertEqual(res_own["Content-Type"], "application/pdf")
        self.assertTrue(res_own.content.startswith(b"%PDF-1.4"))
        self.assertIn(b"SNK-P2-0001", res_own.content)
        self.assertIn(b"Shipping Fee \\(non-refundable\\):", res_own.content)
        self.assertNotIn(b"Tax:", res_own.content)

        # Cannot access another customer's invoice
        res_other = self.client.get(f"/api/orders/{self.order2.id}/invoice/")
        self.assertEqual(res_other.status_code, status.HTTP_404_NOT_FOUND)

        # Customer cannot access admin invoice endpoint
        res_cust_admin = self.client.get(f"/api/orders/admin/{self.order2.id}/invoice/")
        self.assertEqual(res_cust_admin.status_code, status.HTTP_403_FORBIDDEN)

        # Admin can download any order's invoice
        self.client.force_authenticate(user=self.admin)
        res_admin = self.client.get(f"/api/orders/admin/{self.order2.id}/invoice/")
        self.assertEqual(res_admin.status_code, status.HTTP_200_OK)
        self.assertTrue(res_admin.content.startswith(b"%PDF-1.4"))



from unittest.mock import MagicMock, patch


class PaidRazorpayCancellationWalletRefundTests(TestCase):
    def setUp(self):
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import credit_wallet

        self.client = APIClient()
        self.user = User.objects.create_user(
            username="rzpcancel1",
            email="rzpcancel1@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.other_user = User.objects.create_user(
            username="rzpcancel2",
            email="rzpcancel2@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.admin = User.objects.create_user(
            username="rzpcanceladmin",
            email="rzpcanceladmin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )
        self.brand = Brand.objects.create(name="RzpCancelBrand", slug="rzp-cancel-brand")
        self.category = Category.objects.create(name="RzpCancelCat", slug="rzp-cancel-cat")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Rzp Cancel Shoe",
            slug="rzp-cancel-shoe",
            gender=Product.Gender.UNISEX,
            price=Decimal("3000.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="RZP-CAN-9",
            size="9",
            color="Black",
            stock_quantity=10,
            is_active=True,
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name="Rzp Cust",
            phone_number="9876543210",
            address_line_1="Street 1",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)
        credit_wallet(
            user=self.user,
            amount=Decimal("1000.00"),
            reference_type=WalletTransaction.ReferenceType.ADMIN_ADJUSTMENT,
            reference_id="seed-rzp-can",
            idempotency_key="seed-rzp-can-1",
            description="Seed wallet",
        )

    def _create_captured_razorpay_order(self, *, use_wallet=False):
        from apps.payments.services import create_razorpay_payment, verify_razorpay_payment

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
            use_wallet=use_wallet,
        )
        payable_paise = int(order.payable_amount * 100)
        mock_client = MagicMock()
        mock_client.order.create.return_value = {"id": f"order_rzp_{order.id}"}
        mock_client.utility.verify_payment_signature.return_value = None
        mock_client.payment.fetch.return_value = {
            "id": f"pay_rzp_{order.id}",
            "order_id": f"order_rzp_{order.id}",
            "amount": payable_paise,
            "currency": "INR",
            "status": "captured",
        }
        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            create_razorpay_payment(order_id=order.id)
            verify_razorpay_payment(
                razorpay_order_id=f"order_rzp_{order.id}",
                razorpay_payment_id=f"pay_rzp_{order.id}",
                razorpay_signature="sig_ok",
            )
        order.refresh_from_db()
        return order

    def test_full_razorpay_paid_order_cancellation_refunds_wallet_and_restores_stock(self):
        from apps.payments.models import PaymentTransaction
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import get_wallet_balance

        order = self._create_captured_razorpay_order(use_wallet=False)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))

        self.client.force_authenticate(user=self.user)
        res = self.client.post(
            f"/api/orders/{order.id}/cancel/",
            {"cancellation_reason": "Changed my mind"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(order.payment_status, Order.PaymentStatus.REFUNDED)
        self.assertEqual(order.cancellation_reason, "Changed my mind")
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("4000.00"))

        tx = PaymentTransaction.objects.get(payment__order=order)
        self.assertEqual(tx.refund_status, PaymentTransaction.RefundStatus.PROCESSED)
        self.assertEqual(tx.refund_amount, Decimal("3000.00"))

        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 10)

        # Repeated cancellation must fail without duplicate credit
        res_dup = self.client.post(f"/api/orders/{order.id}/cancel/", {}, format="json")
        self.assertEqual(res_dup.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("4000.00"))
        self.assertEqual(
            WalletTransaction.objects.filter(
                idempotency_key=f"order_razorpay_refund:{order.id}"
            ).count(),
            1,
        )

    def test_partial_wallet_plus_razorpay_cancellation_restores_both_once(self):
        from apps.wallets.services import get_wallet_balance

        order = self._create_captured_razorpay_order(use_wallet=True)
        self.assertEqual(order.wallet_amount_used, Decimal("1000.00"))
        self.assertEqual(order.payable_amount, Decimal("2000.00"))
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("0.00"))

        cancelled = cancel_order(
            user=self.user,
            order_id=order.id,
            cancellation_reason="Mixed cancel",
        )
        self.assertEqual(cancelled.order_status, Order.OrderStatus.CANCELLED)
        self.assertEqual(cancelled.payment_status, Order.PaymentStatus.REFUNDED)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("3000.00"))

    def test_unauthorized_and_ineligible_and_ledger_rollback(self):
        from apps.wallets.services import get_wallet_balance

        order = self._create_captured_razorpay_order(use_wallet=False)

        with self.assertRaises(ValidationError):
            cancel_order(user=self.other_user, order_id=order.id)

        # Ledger failure rolls back everything atomically
        with patch("apps.orders.services.credit_wallet", side_effect=RuntimeError("Ledger down")):
            with self.assertRaises(RuntimeError):
                cancel_order(user=self.user, order_id=order.id)

        order.refresh_from_db()
        self.assertEqual(order.order_status, Order.OrderStatus.CONFIRMED)
        self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 9)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("1000.00"))

        # Shipped order cannot be cancelled by customer
        order.order_status = Order.OrderStatus.SHIPPED
        order.save(update_fields=["order_status"])
        with self.assertRaises(ValidationError):
            cancel_order(user=self.user, order_id=order.id)

    def test_admin_can_cancel_paid_razorpay_order_with_actor_audit(self):
        from apps.inventory.models import InventoryStockAdjustment
        from apps.wallets.models import WalletTransaction
        from apps.wallets.services import get_wallet_balance

        order = self._create_captured_razorpay_order(use_wallet=False)
        self.client.force_authenticate(user=self.admin)
        res = self.client.patch(
            f"/api/orders/admin/{order.id}/status/",
            {"order_status": Order.OrderStatus.CANCELLED},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("4000.00"))
        adj = InventoryStockAdjustment.objects.filter(
            order=order, source=InventoryStockAdjustment.Source.ADMIN_CANCELLATION
        ).first()
        self.assertEqual(adj.adjusted_by, self.admin)
        wtx = WalletTransaction.objects.get(idempotency_key=f"order_razorpay_refund:{order.id}")
        self.assertEqual(wtx.created_by, self.admin)


class PaidRazorpayCancellationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="rzpconccust",
            email="rzpconccust@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.brand = Brand.objects.create(name="RzpConcBrand", slug="rzp-conc-brand")
        self.category = Category.objects.create(name="RzpConcCat", slug="rzp-conc-cat")
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Rzp Conc Shoe",
            slug="rzp-conc-shoe",
            gender=Product.Gender.UNISEX,
            price=Decimal("2000.00"),
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="RZP-CONC-9",
            size="9",
            color="White",
            stock_quantity=5,
            is_active=True,
        )
        self.address = Address.objects.create(
            user=self.user,
            full_name="Conc Cust",
            phone_number="9876543210",
            address_line_1="Street 1",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            country="India",
        )
        self.cart = Cart.objects.create(user=self.user)
        CartItem.objects.create(cart=self.cart, product_variant=self.variant, quantity=1)

    def test_concurrent_paid_razorpay_cancellations_refund_only_once(self):
        import threading
        from django.db import connections
        from apps.payments.services import create_razorpay_payment, verify_razorpay_payment
        from apps.wallets.services import get_wallet_balance

        order = place_order(
            user=self.user,
            address_id=self.address.id,
            payment_method=Order.PaymentMethod.RAZORPAY,
        )
        mock_client = MagicMock()
        mock_client.order.create.return_value = {"id": "order_rzp_conc_can"}
        mock_client.utility.verify_payment_signature.return_value = None
        mock_client.payment.fetch.return_value = {
            "id": "pay_rzp_conc_can",
            "order_id": "order_rzp_conc_can",
            "amount": 200000,
            "currency": "INR",
            "status": "captured",
        }
        with patch("apps.payments.services.get_razorpay_client", return_value=mock_client):
            create_razorpay_payment(order_id=order.id)
            verify_razorpay_payment(
                razorpay_order_id="order_rzp_conc_can",
                razorpay_payment_id="pay_rzp_conc_can",
                razorpay_signature="sig_ok",
            )

        successes = []
        errors = []
        barrier = threading.Barrier(2)

        def worker():
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                cancel_order(user=self.user, order_id=order.id)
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
        self.assertEqual(get_wallet_balance(user=self.user), Decimal("2000.00"))
        self.variant.refresh_from_db()
        self.assertEqual(self.variant.stock_quantity, 5)


class MultiPageInvoicePDFTests(TestCase):
    def test_invoice_pdf_paginates_more_than_25_items_across_multiple_pages(self):
        from .invoice_pdf import generate_order_invoice_pdf
        from .models import OrderItem

        user = User.objects.create_user(
            username="invuser",
            email="invuser@example.com",
            password="Password123!",
        )
        brand = Brand.objects.create(name="InvBrand", slug="invbrand", is_active=True)
        category = Category.objects.create(name="InvCat", slug="invcat", is_active=True)
        product = Product.objects.create(
            name="InvShoe",
            slug="invshoe",
            brand=brand,
            category=category,
            price=Decimal("100.00"),
            is_active=True,
        )
        variant = ProductVariant.objects.create(
            product=product,
            sku="INV-SKU-1",
            size="9",
            color="Black",
            stock_quantity=50,
            is_active=True,
        )
        order = Order.objects.create(
            user=user,
            order_number="SNK-INV-MULTI-1",
            order_status=Order.OrderStatus.DELIVERED,
            payment_method=Order.PaymentMethod.COD,
            payment_status=Order.PaymentStatus.PAID,
            subtotal=Decimal("2800.00"),
            discount_amount=Decimal("0.00"),
            shipping_fee=Decimal("0.00"),
            tax_amount=Decimal("0.00"),
            total_amount=Decimal("2800.00"),
            payable_amount=Decimal("2800.00"),
            shipping_full_name="Invoice Tester",
            shipping_phone="9876543210",
            shipping_address_line_1="123 Test Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
        )
        for idx in range(1, 29):
            OrderItem.objects.create(
                order=order,
                product=product,
                product_variant=variant,
                product_name=f"MultiPage Sneaker Item {idx:02d}",
                product_sku=f"INV-SKU-{idx:02d}",
                size="9",
                color="Black",
                unit_price=Decimal("100.00"),
                quantity=1,
                line_total=Decimal("100.00"),
            )

        pdf_bytes = generate_order_invoice_pdf(order)
        self.assertTrue(pdf_bytes.startswith(b"%PDF-1.4"))
        self.assertIn(b"/Count 2", pdf_bytes)
        self.assertIn(b"MultiPage Sneaker Item 01", pdf_bytes)
        self.assertIn(b"MultiPage Sneaker Item 28", pdf_bytes)
        self.assertIn(b"Grand Total:", pdf_bytes)
        self.assertIn(b"Page 2 of 2", pdf_bytes)
