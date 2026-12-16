from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.categories.models import Category
from apps.products.models import Brand, Product, ProductVariant
from apps.wishlists.models import Wishlist, WishlistItem

from .models import CartItem

User = get_user_model()


class CartAddWishlistCleanupTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="cartwish1",
            email="cartwish1@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.other_user = User.objects.create_user(
            username="cartwish2",
            email="cartwish2@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.brand = Brand.objects.create(name="CartBrand", slug="cart-brand", is_active=True)
        self.category = Category.objects.create(
            name="CartCat",
            slug="cart-cat",
            is_active=True,
            is_deleted=False,
        )
        self.product1 = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Wish Shoe 1",
            slug="wish-shoe-1",
            gender=Product.Gender.UNISEX,
            price=Decimal("2500.00"),
            is_active=True,
        )
        self.variant1 = ProductVariant.objects.create(
            product=self.product1,
            sku="WISH-1-9",
            size="9",
            color="Black",
            stock_quantity=5,
            is_active=True,
        )
        self.product2 = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Wish Shoe 2",
            slug="wish-shoe-2",
            gender=Product.Gender.UNISEX,
            price=Decimal("3000.00"),
            is_active=True,
        )
        self.variant2 = ProductVariant.objects.create(
            product=self.product2,
            sku="WISH-2-9",
            size="9",
            color="White",
            stock_quantity=5,
            is_active=True,
        )

        self.wishlist = Wishlist.objects.create(user=self.user)
        WishlistItem.objects.create(wishlist=self.wishlist, product_variant=self.variant1)
        WishlistItem.objects.create(wishlist=self.wishlist, product_variant=self.variant2)

        self.other_wishlist = Wishlist.objects.create(user=self.other_user)
        WishlistItem.objects.create(wishlist=self.other_wishlist, product_variant=self.variant1)

        self.client.force_authenticate(user=self.user)

    def test_add_to_cart_removes_matching_wishlist_item_only(self):
        res = self.client.post(
            "/api/cart/items/",
            {"variant_id": self.variant1.id, "quantity": 1},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertFalse(
            WishlistItem.objects.filter(wishlist=self.wishlist, product_variant=self.variant1).exists()
        )
        # Other product & other user's wishlist untouched
        self.assertTrue(
            WishlistItem.objects.filter(wishlist=self.wishlist, product_variant=self.variant2).exists()
        )
        self.assertTrue(
            WishlistItem.objects.filter(wishlist=self.other_wishlist, product_variant=self.variant1).exists()
        )

    def test_failed_cart_validation_preserves_wishlist_item(self):
        res = self.client.post(
            "/api/cart/items/",
            {"variant_id": self.variant1.id, "quantity": 99},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(
            WishlistItem.objects.filter(wishlist=self.wishlist, product_variant=self.variant1).exists()
        )

    def test_add_non_wishlisted_and_repeat_update_cart_item_succeeds(self):
        WishlistItem.objects.filter(wishlist=self.wishlist, product_variant=self.variant1).delete()
        res1 = self.client.post(
            "/api/cart/items/",
            {"variant_id": self.variant1.id, "quantity": 1},
            format="json",
        )
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)

        # Re-add to wishlist, then update existing cart item via POST
        WishlistItem.objects.create(wishlist=self.wishlist, product_variant=self.variant1)
        res2 = self.client.post(
            "/api/cart/items/",
            {"variant_id": self.variant1.id, "quantity": 1},
            format="json",
        )
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(
            CartItem.objects.get(cart__user=self.user, product_variant=self.variant1).quantity,
            2,
        )
        self.assertFalse(
            WishlistItem.objects.filter(wishlist=self.wishlist, product_variant=self.variant1).exists()
        )



class CartMaxQuantityLimitTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="cartmax1",
            email="cartmax1@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.brand = Brand.objects.create(name="MaxBrand", slug="max-brand", is_active=True)
        self.category = Category.objects.create(
            name="MaxCat",
            slug="max-cat",
            is_active=True,
            is_deleted=False,
        )
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Max Qty Shoe",
            slug="max-qty-shoe",
            gender=Product.Gender.UNISEX,
            price=Decimal("1000.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="MAX-QTY-9",
            size="9",
            color="Black",
            stock_quantity=25,
            is_active=True,
        )
        self.client.force_authenticate(user=self.user)

    def test_max_cart_item_quantity_enforced_on_add_and_update(self):
        res_ok = self.client.post(
            "/api/cart/items/",
            {"variant_id": self.variant.id, "quantity": 10},
            format="json",
        )
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)
        item_data = res_ok.data["items"][0]
        self.assertEqual(Decimal(item_data["line_total"]), Decimal("10000.00"))

        res_over = self.client.post(
            "/api/cart/items/",
            {"variant_id": self.variant.id, "quantity": 1},
            format="json",
        )
        self.assertEqual(res_over.status_code, status.HTTP_400_BAD_REQUEST)

        res_patch_over = self.client.patch(
            f"/api/cart/items/{item_data['id']}/",
            {"quantity": 11},
            format="json",
        )
        self.assertEqual(res_patch_over.status_code, status.HTTP_400_BAD_REQUEST)

    def test_cart_summary_excludes_unavailable_items_and_deleted_category_message(self):
        res_add = self.client.post(
            "/api/cart/items/",
            {"variant_id": self.variant.id, "quantity": 2},
            format="json",
        )
        self.assertEqual(res_add.status_code, status.HTTP_201_CREATED)

        # Soft-delete the category after item is already in cart
        self.category.is_deleted = True
        self.category.save(update_fields=["is_deleted"])

        res_cart = self.client.get("/api/cart/")
        self.assertEqual(res_cart.status_code, status.HTTP_200_OK)
        self.assertEqual(res_cart.data["summary"]["total_items"], 2)
        self.assertEqual(res_cart.data["summary"]["unavailable_items"], 1)
        self.assertEqual(Decimal(res_cart.data["summary"]["subtotal"]), Decimal("0.00"))
        self.assertFalse(res_cart.data["items"][0]["is_available"])
        self.assertEqual(
            res_cart.data["items"][0]["availability_message"],
            "This product is currently unavailable.",
        )

    def test_empty_cart_summary_includes_unavailable_items_zero(self):
        res = self.client.get("/api/cart/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            res.data["summary"],
            {"total_items": 0, "subtotal": "0.00", "unavailable_items": 0},
        )
