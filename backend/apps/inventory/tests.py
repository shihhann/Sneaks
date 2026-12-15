from django.test import TestCase

from .models import InventoryStockAdjustment


class InventorySourceModelTests(TestCase):
    def test_return_restock_and_existing_sources_available(self):
        values = set(InventoryStockAdjustment.Source.values)
        self.assertIn("return_restock", values)
        self.assertEqual(
            InventoryStockAdjustment.Source.RETURN_RESTOCK,
            "return_restock",
        )
        for existing in {
            "manual",
            "order_placed",
            "customer_cancellation",
            "admin_cancellation",
            "admin_reactivation",
        }:
            self.assertIn(existing, values)



class InventoryStockAdjustmentAPITests(TestCase):
    def setUp(self):
        from decimal import Decimal
        from django.contrib.auth import get_user_model
        from rest_framework.test import APIClient
        from apps.categories.models import Category
        from apps.products.models import Brand, Product, ProductVariant

        User = get_user_model()
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="invadmin1",
            email="invadmin1@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )
        self.customer = User.objects.create_user(
            username="invcust1",
            email="invcust1@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.brand = Brand.objects.create(name="InvBrand", slug="inv-brand")
        self.category = Category.objects.create(name="InvCat", slug="inv-cat")
        self.active_product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Inv Active Shoe",
            slug="inv-active-shoe",
            gender="unisex",
            price=Decimal("2000.00"),
            is_deleted=False,
        )
        self.active_variant = ProductVariant.objects.create(
            product=self.active_product,
            sku="INV-ACT-9",
            size="9",
            color="Black",
            stock_quantity=5,
            is_active=True,
        )
        self.deleted_product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Inv Deleted Shoe",
            slug="inv-deleted-shoe",
            gender="unisex",
            price=Decimal("2000.00"),
            is_deleted=True,
        )
        self.deleted_variant = ProductVariant.objects.create(
            product=self.deleted_product,
            sku="INV-DEL-9",
            size="9",
            color="Red",
            stock_quantity=5,
            is_active=True,
        )

    def test_stock_adjustment_handles_deleted_nonexistent_unauthorized_and_valid(self):
        import uuid
        from rest_framework import status

        self.client.force_authenticate(user=self.customer)
        res_unauth = self.client.post(
            "/api/inventory/admin/adjustments/",
            {
                "product_variant": self.active_variant.id,
                "adjustment_type": "increase",
                "quantity": 2,
                "reason": "Restock",
                "idempotency_key": str(uuid.uuid4()),
            },
            format="json",
        )
        self.assertEqual(res_unauth.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin)
        res_deleted = self.client.post(
            "/api/inventory/admin/adjustments/",
            {
                "product_variant": self.deleted_variant.id,
                "adjustment_type": "increase",
                "quantity": 2,
                "reason": "Restock deleted",
                "idempotency_key": str(uuid.uuid4()),
            },
            format="json",
        )
        self.assertEqual(res_deleted.status_code, status.HTTP_400_BAD_REQUEST)

        res_missing = self.client.post(
            "/api/inventory/admin/adjustments/",
            {
                "product_variant": 999999,
                "adjustment_type": "increase",
                "quantity": 2,
                "reason": "Restock missing",
                "idempotency_key": str(uuid.uuid4()),
            },
            format="json",
        )
        self.assertEqual(res_missing.status_code, status.HTTP_400_BAD_REQUEST)

        res_ok = self.client.post(
            "/api/inventory/admin/adjustments/",
            {
                "product_variant": self.active_variant.id,
                "adjustment_type": "increase",
                "quantity": 3,
                "reason": "Restock active",
                "idempotency_key": str(uuid.uuid4()),
            },
            format="json",
        )
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)
        self.active_variant.refresh_from_db()
        self.assertEqual(self.active_variant.stock_quantity, 8)
