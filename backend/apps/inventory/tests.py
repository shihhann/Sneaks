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
