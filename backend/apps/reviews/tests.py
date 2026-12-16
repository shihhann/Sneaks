from decimal import Decimal

from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.categories.models import Category
from apps.orders.models import Order, OrderItem
from apps.products.models import Brand, Product, ProductVariant

from .models import ProductReview


class ReviewAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.customer = User.objects.create_user(
            username="reviewer1",
            email="reviewer1@example.com",
            password="TestPassword123!",
            first_name="Alex",
            last_name="Runner",
            role=User.Role.CUSTOMER,
        )
        self.other_customer = User.objects.create_user(
            username="reviewer2",
            email="reviewer2@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.admin = User.objects.create_user(
            username="reviewadmin",
            email="reviewadmin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )

        self.brand = Brand.objects.create(name="Nike", slug="nike", is_active=True)
        self.category = Category.objects.create(name="Sneakers", slug="sneakers", is_active=True)
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Air Zoom",
            slug="air-zoom",
            gender="men",
            price=Decimal("4500.00"),
            is_active=True,
        )
        self.variant = ProductVariant.objects.create(
            product=self.product,
            sku="AZ-9-BLK",
            size="9",
            color="Black",
            stock_quantity=10,
            is_active=True,
        )
        self.other_product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Pegasus Trail",
            slug="pegasus-trail",
            gender="men",
            price=Decimal("5500.00"),
            is_active=True,
        )
        self.other_variant = ProductVariant.objects.create(
            product=self.other_product,
            sku="PT-9-BLU",
            size="9",
            color="Blue",
            stock_quantity=10,
            is_active=True,
        )

    def _create_order_with_item(self, *, user, product, variant, order_status):
        order = Order.objects.create(
            user=user,
            order_number=f"SNK-REV-{Order.objects.count() + 1:05d}",
            order_status=order_status,
            payment_method=Order.PaymentMethod.COD,
            payment_status=Order.PaymentStatus.PENDING,
            subtotal=product.price,
            discount_amount=Decimal("0.00"),
            shipping_fee=Decimal("0.00"),
            tax_amount=Decimal("0.00"),
            total_amount=product.price,
            shipping_full_name="Test User",
            shipping_phone="9876543210",
            shipping_address_line_1="123 Street",
            shipping_city="Kochi",
            shipping_state="Kerala",
            shipping_postal_code="682001",
            shipping_country="India",
        )
        item = OrderItem.objects.create(
            order=order,
            product=product,
            product_variant=variant,
            product_name=product.name,
            product_sku=variant.sku,
            size=variant.size,
            color=variant.color,
            quantity=1,
            unit_price=product.price,
            line_total=product.price,
        )
        return order, item

    def test_anonymous_access_restrictions(self):
        res_get = self.client.get(f"/api/products/{self.product.id}/reviews/")
        self.assertEqual(res_get.status_code, status.HTTP_200_OK)
        self.assertFalse(res_get.data["can_review"])
        self.assertIsNone(res_get.data["my_review"])

        res_post = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {"rating": 5, "comment": "Great shoe"},
            format="json",
        )
        self.assertEqual(res_post.status_code, status.HTTP_401_UNAUTHORIZED)

        review = ProductReview.objects.create(
            user=self.customer,
            product=self.product,
            rating=5,
            comment="Great shoe",
        )
        res_patch = self.client.patch(
            f"/api/reviews/{review.id}/",
            {"rating": 4},
            format="json",
        )
        self.assertEqual(res_patch.status_code, status.HTTP_401_UNAUTHORIZED)

        res_delete = self.client.delete(f"/api/reviews/{review.id}/")
        self.assertEqual(res_delete.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_non_purchaser_review_rejected(self):
        self.client.force_authenticate(user=self.customer)
        res = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {"rating": 5, "comment": "Never bought it"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_pending_and_shipped_order_review_rejected(self):
        self._create_order_with_item(
            user=self.customer,
            product=self.product,
            variant=self.variant,
            order_status=Order.OrderStatus.PENDING,
        )
        self._create_order_with_item(
            user=self.customer,
            product=self.product,
            variant=self.variant,
            order_status=Order.OrderStatus.SHIPPED,
        )

        self.client.force_authenticate(user=self.customer)
        res = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {"rating": 4, "comment": "Not delivered yet"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_delivered_purchase_review_succeeds_and_ignores_client_status(self):
        _, item = self._create_order_with_item(
            user=self.customer,
            product=self.product,
            variant=self.variant,
            order_status=Order.OrderStatus.DELIVERED,
        )

        self.client.force_authenticate(user=self.customer)
        res = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {
                "rating": 5,
                "title": "Awesome fit",
                "comment": "Very comfortable for daily runs.",
                "status": "approved",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["status"], ProductReview.Status.PENDING)
        self.assertTrue(res.data["is_verified_purchase"])

        review = ProductReview.objects.get(id=res.data["id"])
        self.assertEqual(review.order_item_id, item.id)
        self.assertEqual(review.status, ProductReview.Status.PENDING)

    def test_wrong_product_order_item_mismatch_rejected(self):
        _, other_item = self._create_order_with_item(
            user=self.customer,
            product=self.other_product,
            variant=self.other_variant,
            order_status=Order.OrderStatus.DELIVERED,
        )

        self.client.force_authenticate(user=self.customer)
        res = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {
                "rating": 5,
                "comment": "Trying wrong item",
                "order_item": other_item.id,
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_duplicate_review_rejected(self):
        self._create_order_with_item(
            user=self.customer,
            product=self.product,
            variant=self.variant,
            order_status=Order.OrderStatus.DELIVERED,
        )
        self.client.force_authenticate(user=self.customer)

        res1 = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {"rating": 1, "comment": "Minimum valid rating"},
            format="json",
        )
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)

        res2 = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {"rating": 5, "comment": "Second review attempt"},
            format="json",
        )
        self.assertEqual(res2.status_code, status.HTTP_400_BAD_REQUEST)

    def test_rating_boundaries_and_invalid_values(self):
        self._create_order_with_item(
            user=self.customer,
            product=self.product,
            variant=self.variant,
            order_status=Order.OrderStatus.DELIVERED,
        )
        self.client.force_authenticate(user=self.customer)

        for bad_rating in [0, 6, -1]:
            res = self.client.post(
                f"/api/products/{self.product.id}/reviews/",
                {"rating": bad_rating, "comment": "Invalid rating"},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_customer_edit_resets_approved_review_to_pending_and_owner_only(self):
        review = ProductReview.objects.create(
            user=self.customer,
            product=self.product,
            rating=5,
            title="Initial",
            comment="Great!",
            status=ProductReview.Status.APPROVED,
        )

        # Other customer cannot edit or delete
        self.client.force_authenticate(user=self.other_customer)
        res_other_edit = self.client.patch(
            f"/api/reviews/{review.id}/",
            {"rating": 2},
            format="json",
        )
        self.assertEqual(res_other_edit.status_code, status.HTTP_403_FORBIDDEN)

        res_other_del = self.client.delete(f"/api/reviews/{review.id}/")
        self.assertEqual(res_other_del.status_code, status.HTTP_403_FORBIDDEN)

        # Owner edit resets status to pending even if status="approved" is passed
        self.client.force_authenticate(user=self.customer)
        res_edit = self.client.patch(
            f"/api/reviews/{review.id}/",
            {"rating": 4, "comment": "Updated comment", "status": "approved"},
            format="json",
        )
        self.assertEqual(res_edit.status_code, status.HTTP_200_OK)
        self.assertEqual(res_edit.data["status"], ProductReview.Status.PENDING)

        review.refresh_from_db()
        self.assertEqual(review.status, ProductReview.Status.PENDING)
        self.assertEqual(review.rating, 4)

        # Owner can delete
        res_del = self.client.delete(f"/api/reviews/{review.id}/")
        self.assertEqual(res_del.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ProductReview.objects.filter(id=review.id).exists())

    def test_public_list_only_includes_approved_reviews_and_own_review(self):
        ProductReview.objects.create(
            user=self.customer,
            product=self.product,
            rating=5,
            comment="Approved review",
            status=ProductReview.Status.APPROVED,
        )
        ProductReview.objects.create(
            user=self.other_customer,
            product=self.product,
            rating=2,
            comment="Pending review",
            status=ProductReview.Status.PENDING,
        )

        # Anonymous sees only 1 approved review and no my_review
        res_anon = self.client.get(f"/api/products/{self.product.id}/reviews/")
        self.assertEqual(res_anon.status_code, status.HTTP_200_OK)
        self.assertEqual(res_anon.data["count"], 1)
        self.assertEqual(res_anon.data["review_count"], 1)
        self.assertEqual(res_anon.data["average_rating"], 5.0)
        self.assertIsNone(res_anon.data["my_review"])

        # other_customer sees 1 approved in results + their own pending in my_review
        self.client.force_authenticate(user=self.other_customer)
        res_other = self.client.get(f"/api/products/{self.product.id}/reviews/")
        self.assertEqual(res_other.status_code, status.HTTP_200_OK)
        self.assertEqual(res_other.data["count"], 1)
        self.assertEqual(res_other.data["my_review"]["comment"], "Pending review")
        self.assertEqual(res_other.data["my_review"]["status"], ProductReview.Status.PENDING)

    def test_admin_moderation_search_filter_pagination_and_permissions(self):
        r1 = ProductReview.objects.create(
            user=self.customer,
            product=self.product,
            rating=5,
            title="Fast sneakers",
            comment="Love these",
            status=ProductReview.Status.PENDING,
        )
        r2 = ProductReview.objects.create(
            user=self.other_customer,
            product=self.other_product,
            rating=3,
            title="Okay",
            comment="Decent trail grip",
            status=ProductReview.Status.APPROVED,
        )

        # Customer blocked from admin endpoints
        self.client.force_authenticate(user=self.customer)
        self.assertEqual(
            self.client.get("/api/admin/reviews/").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/admin/reviews/{r1.id}/",
                {"status": "approved"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(f"/api/admin/reviews/{r1.id}/").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Admin list, search, filters, pagination
        self.client.force_authenticate(user=self.admin)
        res_all = self.client.get("/api/admin/reviews/?page_size=1")
        self.assertEqual(res_all.status_code, status.HTTP_200_OK)
        self.assertEqual(res_all.data["count"], 2)
        self.assertEqual(len(res_all.data["results"]), 1)

        res_search = self.client.get("/api/admin/reviews/?search=trail")
        self.assertEqual(res_search.data["count"], 1)
        self.assertEqual(res_search.data["results"][0]["id"], r2.id)

        res_status = self.client.get("/api/admin/reviews/?status=pending")
        self.assertEqual(res_status.data["count"], 1)
        self.assertEqual(res_status.data["results"][0]["id"], r1.id)

        res_rating = self.client.get("/api/admin/reviews/?rating=5")
        self.assertEqual(res_rating.data["count"], 1)

        res_product = self.client.get(f"/api/admin/reviews/?product={self.other_product.id}")
        self.assertEqual(res_product.data["count"], 1)

        # Invalid moderation status rejected
        res_bad = self.client.patch(
            f"/api/admin/reviews/{r1.id}/",
            {"status": "published"},
            format="json",
        )
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)

        # Admin approves r1
        res_approve = self.client.patch(
            f"/api/admin/reviews/{r1.id}/",
            {"status": "approved"},
            format="json",
        )
        self.assertEqual(res_approve.status_code, status.HTTP_200_OK)
        r1.refresh_from_db()
        self.assertEqual(r1.status, ProductReview.Status.APPROVED)

        # Admin deletes r2
        res_del = self.client.delete(f"/api/admin/reviews/{r2.id}/")
        self.assertEqual(res_del.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ProductReview.objects.filter(id=r2.id).exists())

    def test_explicit_order_item_from_other_user_or_non_delivered_order_rejected(self):
        _, other_user_item = self._create_order_with_item(
            user=self.other_customer,
            product=self.product,
            variant=self.variant,
            order_status=Order.OrderStatus.DELIVERED,
        )
        _, shipped_item = self._create_order_with_item(
            user=self.customer,
            product=self.product,
            variant=self.variant,
            order_status=Order.OrderStatus.SHIPPED,
        )

        self.client.force_authenticate(user=self.customer)
        res_other_user = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {"rating": 5, "comment": "Other user item", "order_item": other_user_item.id},
            format="json",
        )
        self.assertEqual(res_other_user.status_code, status.HTTP_400_BAD_REQUEST)

        res_not_delivered = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {"rating": 5, "comment": "Shipped item", "order_item": shipped_item.id},
            format="json",
        )
        self.assertEqual(res_not_delivered.status_code, status.HTTP_400_BAD_REQUEST)

    def test_blank_comment_empty_patch_and_rating_five_boundary(self):
        self._create_order_with_item(
            user=self.customer,
            product=self.product,
            variant=self.variant,
            order_status=Order.OrderStatus.DELIVERED,
        )
        self.client.force_authenticate(user=self.customer)

        res_blank_post = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {"rating": 5, "comment": "   "},
            format="json",
        )
        self.assertEqual(res_blank_post.status_code, status.HTTP_400_BAD_REQUEST)

        res_five = self.client.post(
            f"/api/products/{self.product.id}/reviews/",
            {"rating": 5, "comment": "Top rating"},
            format="json",
        )
        self.assertEqual(res_five.status_code, status.HTTP_201_CREATED)
        review_id = res_five.data["id"]

        res_blank_patch = self.client.patch(
            f"/api/reviews/{review_id}/",
            {"comment": "   "},
            format="json",
        )
        self.assertEqual(res_blank_patch.status_code, status.HTTP_400_BAD_REQUEST)

        res_empty_patch = self.client.patch(
            f"/api/reviews/{review_id}/",
            {},
            format="json",
        )
        self.assertEqual(res_empty_patch.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_moderation_hidden_and_rejected_excluded_from_public_list(self):
        r_hidden = ProductReview.objects.create(
            user=self.customer,
            product=self.product,
            rating=5,
            comment="Will be hidden",
            status=ProductReview.Status.APPROVED,
        )
        r_rejected = ProductReview.objects.create(
            user=self.other_customer,
            product=self.product,
            rating=4,
            comment="Will be rejected",
            status=ProductReview.Status.APPROVED,
        )

        self.client.force_authenticate(user=self.admin)
        res_hide = self.client.patch(
            f"/api/admin/reviews/{r_hidden.id}/",
            {"status": "hidden"},
            format="json",
        )
        self.assertEqual(res_hide.status_code, status.HTTP_200_OK)

        res_reject = self.client.patch(
            f"/api/admin/reviews/{r_rejected.id}/",
            {"status": "rejected"},
            format="json",
        )
        self.assertEqual(res_reject.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=None)
        res_public = self.client.get(f"/api/products/{self.product.id}/reviews/")
        self.assertEqual(res_public.status_code, status.HTTP_200_OK)
        self.assertEqual(res_public.data["count"], 0)
        self.assertEqual(res_public.data["review_count"], 0)
        self.assertEqual(res_public.data["average_rating"], 0.0)

    def test_admin_review_summary_endpoint_permissions_counts_and_updates(self):
        # Anonymous & customer rejected
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get("/api/admin/reviews/summary/").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.client.force_authenticate(user=self.customer)
        self.assertEqual(
            self.client.get("/api/admin/reviews/summary/").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Admin sees zero counts initially
        self.client.force_authenticate(user=self.admin)
        res_zero = self.client.get("/api/admin/reviews/summary/")
        self.assertEqual(res_zero.status_code, status.HTTP_200_OK)
        self.assertEqual(
            res_zero.data,
            {
                "total_reviews": 0,
                "pending_reviews": 0,
                "approved_reviews": 0,
                "hidden_reviews": 0,
                "rejected_reviews": 0,
            },
        )

    def test_review_comment_max_length_enforced_on_create_and_update(self):
        from .serializers import CustomerReviewCreateSerializer, CustomerReviewUpdateSerializer

        too_long = "x" * 2001
        create_ser = CustomerReviewCreateSerializer(
            data={"rating": 5, "title": "Nice", "comment": too_long}
        )
        self.assertFalse(create_ser.is_valid())
        self.assertIn("comment", create_ser.errors)

        update_ser = CustomerReviewUpdateSerializer(data={"comment": too_long})
        self.assertFalse(update_ser.is_valid())
        self.assertIn("comment", update_ser.errors)

        # Mixed statuses
        r_pending = ProductReview.objects.create(
            user=self.customer,
            product=self.product,
            rating=5,
            comment="Pending",
            status=ProductReview.Status.PENDING,
        )
        r_hidden = ProductReview.objects.create(
            user=self.other_customer,
            product=self.product,
            rating=3,
            comment="Hidden",
            status=ProductReview.Status.HIDDEN,
        )
        res_mixed = self.client.get("/api/admin/reviews/summary/")
        self.assertEqual(res_mixed.status_code, status.HTTP_200_OK)
        self.assertEqual(
            res_mixed.data,
            {
                "total_reviews": 2,
                "pending_reviews": 1,
                "approved_reviews": 0,
                "hidden_reviews": 1,
                "rejected_reviews": 0,
            },
        )

        # Moderate pending -> approved, then delete hidden
        self.client.patch(
            f"/api/admin/reviews/{r_pending.id}/",
            {"status": "approved"},
            format="json",
        )
        self.client.delete(f"/api/admin/reviews/{r_hidden.id}/")

        res_after = self.client.get("/api/admin/reviews/summary/")
        self.assertEqual(res_after.status_code, status.HTTP_200_OK)
        self.assertEqual(
            res_after.data,
            {
                "total_reviews": 1,
                "pending_reviews": 0,
                "approved_reviews": 1,
                "hidden_reviews": 0,
                "rejected_reviews": 0,
            },
        )

    def test_review_comment_max_length_enforced_on_create_and_update(self):
        from .serializers import CustomerReviewCreateSerializer, CustomerReviewUpdateSerializer

        too_long = "x" * 2001
        create_ser = CustomerReviewCreateSerializer(
            data={"rating": 5, "title": "Nice", "comment": too_long}
        )
        self.assertFalse(create_ser.is_valid())
        self.assertIn("comment", create_ser.errors)

        update_ser = CustomerReviewUpdateSerializer(data={"comment": too_long})
        self.assertFalse(update_ser.is_valid())
        self.assertIn("comment", update_ser.errors)
