from decimal import Decimal

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.categories.models import Category
from apps.reviews.models import ProductReview

from .models import Brand, Product, ProductVariant
from .serializers import ProductSerializer, PublicProductDetailSerializer


class PublicProductRatingAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.admin = User.objects.create_user(
            username="prodadmin",
            email="prodadmin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )
        self.u1 = User.objects.create_user(
            username="u1",
            email="u1@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.u2 = User.objects.create_user(
            username="u2",
            email="u2@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.u3 = User.objects.create_user(
            username="u3",
            email="u3@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )
        self.u4 = User.objects.create_user(
            username="u4",
            email="u4@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
        )

        self.brand = Brand.objects.create(name="Nike", slug="nike", is_active=True)
        self.category = Category.objects.create(name="Sneakers", slug="sneakers", is_active=True)

        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Air Zoom 1",
            slug="air-zoom-1",
            gender="men",
            price=Decimal("4500.00"),
            is_featured=True,
            is_active=True,
        )
        self.variant1 = ProductVariant.objects.create(
            product=self.product,
            sku="AZ1-9-BLK",
            size="9",
            color="Black",
            stock_quantity=5,
            is_active=True,
        )
        self.variant2 = ProductVariant.objects.create(
            product=self.product,
            sku="AZ1-10-WHT",
            size="10",
            color="White",
            stock_quantity=7,
            is_active=True,
        )

        self.related_product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="Air Zoom 2",
            slug="air-zoom-2",
            gender="men",
            price=Decimal("5200.00"),
            is_featured=True,
            is_active=True,
        )
        ProductVariant.objects.create(
            product=self.related_product,
            sku="AZ2-9-BLK",
            size="9",
            color="Black",
            stock_quantity=4,
            is_active=True,
        )

    def test_zero_approved_reviews_returns_null_average_and_zero_count_across_all_public_endpoints(self):
        # Pending review must not count
        ProductReview.objects.create(
            user=self.u1,
            product=self.product,
            rating=5,
            comment="Pending only",
            status=ProductReview.Status.PENDING,
        )

        res_list = self.client.get("/api/products/")
        self.assertEqual(res_list.status_code, status.HTTP_200_OK)
        for item in res_list.data["results"]:
            self.assertIsNone(item["average_rating"])
            self.assertEqual(item["review_count"], 0)

        res_featured = self.client.get("/api/products/featured/")
        self.assertEqual(res_featured.status_code, status.HTTP_200_OK)
        for item in res_featured.data:
            self.assertIsNone(item["average_rating"])
            self.assertEqual(item["review_count"], 0)

        res_new = self.client.get("/api/products/new-arrivals/")
        self.assertEqual(res_new.status_code, status.HTTP_200_OK)
        for item in res_new.data:
            self.assertIsNone(item["average_rating"])
            self.assertEqual(item["review_count"], 0)

        res_detail = self.client.get(f"/api/products/{self.product.id}/")
        self.assertEqual(res_detail.status_code, status.HTTP_200_OK)
        self.assertIsNone(res_detail.data["average_rating"])
        self.assertEqual(res_detail.data["review_count"], 0)

        res_rec = self.client.get(f"/api/products/{self.related_product.id}/recommendations/")
        self.assertEqual(res_rec.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_rec.data), 1)
        self.assertIsNone(res_rec.data[0]["average_rating"])
        self.assertEqual(res_rec.data[0]["review_count"], 0)

    def test_only_approved_reviews_contribute_and_variants_do_not_multiply_counts(self):
        # 3 approved reviews: (5 + 4 + 5) / 3 = 4.67
        ProductReview.objects.create(
            user=self.u1,
            product=self.product,
            rating=5,
            comment="Approved 1",
            status=ProductReview.Status.APPROVED,
        )
        ProductReview.objects.create(
            user=self.u2,
            product=self.product,
            rating=4,
            comment="Approved 2",
            status=ProductReview.Status.APPROVED,
        )
        ProductReview.objects.create(
            user=self.u3,
            product=self.product,
            rating=5,
            comment="Approved 3",
            status=ProductReview.Status.APPROVED,
        )
        # Non-approved reviews must be excluded
        ProductReview.objects.create(
            user=self.u4,
            product=self.product,
            rating=1,
            comment="Rejected",
            status=ProductReview.Status.REJECTED,
        )

        # Product has 2 active in-stock variants; review_count must remain 3 (not 6)
        res_detail = self.client.get(f"/api/products/{self.product.id}/")
        self.assertEqual(res_detail.status_code, status.HTTP_200_OK)
        self.assertEqual(res_detail.data["review_count"], 3)
        self.assertEqual(res_detail.data["average_rating"], 4.67)
        self.assertIsInstance(res_detail.data["review_count"], int)
        self.assertIsInstance(res_detail.data["average_rating"], float)

        res_list = self.client.get("/api/products/")
        by_id = {item["id"]: item for item in res_list.data["results"]}
        self.assertEqual(by_id[self.product.id]["review_count"], 3)
        self.assertEqual(by_id[self.product.id]["average_rating"], 4.67)

        res_rec = self.client.get(f"/api/products/{self.related_product.id}/recommendations/")
        self.assertEqual(res_rec.data[0]["review_count"], 3)
        self.assertEqual(res_rec.data[0]["average_rating"], 4.67)

    def test_product_list_does_not_introduce_n_plus_one_queries(self):
        ProductReview.objects.create(
            user=self.u1,
            product=self.product,
            rating=5,
            comment="Great",
            status=ProductReview.Status.APPROVED,
        )
        with CaptureQueriesContext(connection) as ctx_small:
            res_small = self.client.get("/api/products/")
            self.assertEqual(res_small.status_code, status.HTTP_200_OK)

        # Add more products & reviews; query count should stay constant
        for idx in range(3):
            p = Product.objects.create(
                brand=self.brand,
                category=self.category,
                name=f"Extra Shoe {idx}",
                slug=f"extra-shoe-{idx}",
                gender="unisex",
                price=Decimal("3000.00"),
                is_active=True,
            )
            ProductVariant.objects.create(
                product=p,
                sku=f"EX-{idx}-9",
                size="9",
                color="Gray",
                stock_quantity=3,
                is_active=True,
            )
            ProductReview.objects.create(
                user=self.u2,
                product=p,
                rating=4,
                comment="Nice",
                status=ProductReview.Status.APPROVED,
            )

        with CaptureQueriesContext(connection) as ctx_larger:
            res_larger = self.client.get("/api/products/")
            self.assertEqual(res_larger.status_code, status.HTTP_200_OK)

        self.assertEqual(len(ctx_small), len(ctx_larger))

    def test_admin_serializer_and_endpoint_remain_unchanged_and_absent_annotations_safe(self):
        self.assertNotIn("average_rating", ProductSerializer.Meta.fields)
        self.assertNotIn("review_count", ProductSerializer.Meta.fields)

        # Unannotated model instance does not raise in PublicProductDetailSerializer
        unannotated_data = PublicProductDetailSerializer(self.product).data
        self.assertIsNone(unannotated_data["average_rating"])
        self.assertEqual(unannotated_data["review_count"], 0)

        self.client.force_authenticate(user=self.admin)
        res_admin = self.client.get("/api/admin/products/")
        self.assertEqual(res_admin.status_code, status.HTTP_200_OK)
        for item in res_admin.data["results"]:
            self.assertNotIn("average_rating", item)
            self.assertNotIn("review_count", item)



class FeaturedAndNewArrivalsStockFilterTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.active_brand = Brand.objects.create(
            name="FilterBrand",
            slug="filter-brand",
            is_active=True,
        )
        self.inactive_brand = Brand.objects.create(
            name="InactiveBrand",
            slug="inactive-brand",
            is_active=False,
        )
        self.active_category = Category.objects.create(
            name="FilterCat",
            slug="filter-cat",
            is_active=True,
            is_deleted=False,
        )
        self.inactive_category = Category.objects.create(
            name="InactiveCat",
            slug="inactive-cat",
            is_active=False,
            is_deleted=False,
        )
        self.deleted_category = Category.objects.create(
            name="DeletedCat",
            slug="deleted-cat",
            is_active=True,
            is_deleted=True,
        )

        # Eligible product with multiple active in-stock variants (must appear once)
        self.eligible_multi = Product.objects.create(
            brand=self.active_brand,
            category=self.active_category,
            name="Eligible Multi",
            slug="eligible-multi",
            gender="unisex",
            price=Decimal("4000.00"),
            is_featured=True,
            is_active=True,
            is_deleted=False,
        )
        ProductVariant.objects.create(
            product=self.eligible_multi,
            sku="ELIG-M-8",
            size="8",
            color="Black",
            stock_quantity=3,
            is_active=True,
        )
        ProductVariant.objects.create(
            product=self.eligible_multi,
            sku="ELIG-M-9",
            size="9",
            color="White",
            stock_quantity=2,
            is_active=True,
        )

        # Only inactive variant
        self.only_inactive_variant = Product.objects.create(
            brand=self.active_brand,
            category=self.active_category,
            name="Inactive Variant Shoe",
            slug="inactive-variant-shoe",
            gender="unisex",
            price=Decimal("4000.00"),
            is_featured=True,
            is_active=True,
        )
        ProductVariant.objects.create(
            product=self.only_inactive_variant,
            sku="INACT-V-8",
            size="8",
            color="Black",
            stock_quantity=5,
            is_active=False,
        )

        # Only zero-stock variant
        self.zero_stock_product = Product.objects.create(
            brand=self.active_brand,
            category=self.active_category,
            name="Zero Stock Shoe",
            slug="zero-stock-shoe",
            gender="unisex",
            price=Decimal("4000.00"),
            is_featured=True,
            is_active=True,
        )
        ProductVariant.objects.create(
            product=self.zero_stock_product,
            sku="ZERO-S-8",
            size="8",
            color="Black",
            stock_quantity=0,
            is_active=True,
        )

        # No variants at all
        self.no_variant_product = Product.objects.create(
            brand=self.active_brand,
            category=self.active_category,
            name="No Variant Shoe",
            slug="no-variant-shoe",
            gender="unisex",
            price=Decimal("4000.00"),
            is_featured=True,
            is_active=True,
        )

        # Inactive / deleted product, inactive brand, inactive/deleted category
        for slug, kwargs in [
            ("inactive-prod", {"brand": self.active_brand, "category": self.active_category, "is_active": False}),
            ("deleted-prod", {"brand": self.active_brand, "category": self.active_category, "is_deleted": True}),
            ("inact-brand-prod", {"brand": self.inactive_brand, "category": self.active_category}),
            ("inact-cat-prod", {"brand": self.active_brand, "category": self.inactive_category}),
            ("del-cat-prod", {"brand": self.active_brand, "category": self.deleted_category}),
        ]:
            prod = Product.objects.create(
                name=slug,
                slug=slug,
                gender="unisex",
                price=Decimal("4000.00"),
                is_featured=True,
                **kwargs,
            )
            ProductVariant.objects.create(
                product=prod,
                sku=f"SKU-{slug}",
                size="9",
                color="Red",
                stock_quantity=4,
                is_active=True,
            )

    def test_featured_products_excludes_ineligible_and_deduplicates(self):
        res = self.client.get("/api/products/featured/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = [item["id"] for item in res.data]
        self.assertEqual(ids, [self.eligible_multi.id])

    def test_new_arrivals_excludes_ineligible_deduplicates_and_preserves_limit(self):
        extra_eligible_ids = []
        for idx in range(4):
            p = Product.objects.create(
                brand=self.active_brand,
                category=self.active_category,
                name=f"Newest {idx}",
                slug=f"newest-{idx}",
                gender="unisex",
                price=Decimal("3500.00"),
                is_active=True,
            )
            ProductVariant.objects.create(
                product=p,
                sku=f"NEW-{idx}-9",
                size="9",
                color="Blue",
                stock_quantity=2,
                is_active=True,
            )
            extra_eligible_ids.append(p.id)

        res = self.client.get("/api/products/new-arrivals/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        ids = [item["id"] for item in res.data]
        self.assertEqual(len(ids), 4)
        self.assertEqual(ids, list(reversed(extra_eligible_ids)))
        self.assertEqual(len(set(ids)), 4)



class Phase3ProductExperienceTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="p3admin",
            email="p3admin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )
        self.brand = Brand.objects.create(name="P3Brand", slug="p3-brand", is_active=True)
        self.category = Category.objects.create(
            name="P3Cat",
            slug="p3-cat",
            is_active=True,
            is_deleted=False,
        )
        self.product = Product.objects.create(
            brand=self.brand,
            category=self.category,
            name="P3 Highlight Shoe",
            slug="p3-highlight-shoe",
            gender="unisex",
            price=Decimal("3000.00"),
            compare_at_price=Decimal("4000.00"),
            highlights=["Breathable mesh", "Cushioned midsole"],
            is_active=True,
        )
        ProductVariant.objects.create(
            product=self.product,
            sku="P3-HL-9",
            size="9",
            color="Black",
            stock_quantity=5,
            is_active=True,
        )

    def test_public_product_detail_exposes_highlights_and_category_id(self):
        res = self.client.get(f"/api/products/{self.product.id}/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["category_id"], self.category.id)
        self.assertEqual(res.data["highlights"], ["Breathable mesh", "Cushioned midsole"])

    def test_admin_highlights_validation(self):
        self.client.force_authenticate(user=self.admin)
        res_bad = self.client.patch(
            f"/api/admin/products/{self.product.id}/",
            {"highlights": [f"Item {i}" for i in range(11)]},
            format="json",
        )
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)

        res_ok = self.client.patch(
            f"/api/admin/products/{self.product.id}/",
            {"highlights": ["  Lightweight  ", "", "Grip outsole"]},
            format="json",
        )
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(res_ok.data["highlights"], ["Lightweight", "Grip outsole"])

    def test_product_image_validation_and_resize(self):
        from io import BytesIO
        from django.core.files.uploadedfile import SimpleUploadedFile
        from PIL import Image
        from .serializers import ProductImageSerializer

        # 1. Oversized valid image (2400x1800) gets resized <= 1600 preserving aspect ratio
        buf_large = BytesIO()
        Image.new("RGB", (2400, 1800), color="red").save(buf_large, format="JPEG")
        large_file = SimpleUploadedFile("large.jpg", buf_large.getvalue(), content_type="image/jpeg")
        serializer = ProductImageSerializer()
        processed = serializer.validate_image(large_file)
        with Image.open(processed) as out_img:
            self.assertEqual(out_img.size, (1600, 1200))

        # 2. Too small image (< 200x200) rejected
        buf_small = BytesIO()
        Image.new("RGB", (100, 100), color="blue").save(buf_small, format="JPEG")
        small_file = SimpleUploadedFile("small.jpg", buf_small.getvalue(), content_type="image/jpeg")
        from rest_framework.exceptions import ValidationError as DRFValidationError
        with self.assertRaises(DRFValidationError):
            serializer.validate_image(small_file)

        # 3. Spoofed file rejected
        spoofed = SimpleUploadedFile("fake.jpg", b"not-an-image", content_type="image/jpeg")
        with self.assertRaises(DRFValidationError):
            serializer.validate_image(spoofed)

    def test_public_product_card_serializer_includes_category_name(self):
        from .serializers import PublicProductCardSerializer

        data = PublicProductCardSerializer(self.product).data
        self.assertIn("category_name", data)
        self.assertEqual(data["category_name"], self.category.name)

    def test_public_product_list_rejects_invalid_query_params_with_400(self):
        invalid_urls = [
            "/api/products/?category=abc",
            "/api/products/?brand=xyz",
            "/api/products/?category=-1",
            "/api/products/?brand=0",
            "/api/products/?min_price=NaN",
            "/api/products/?max_price=Infinity",
            "/api/products/?min_price=notanumber",
            "/api/products/?gender=aliens",
        ]
        for url in invalid_urls:
            res = self.client.get(url)
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, msg=url)

        res_ok = self.client.get(
            f"/api/products/?category={self.category.id}&brand={self.brand.id}&min_price=10&max_price=99999"
        )
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.admin)
        res_admin_bad = self.client.get("/api/admin/products/?category=abc")
        self.assertEqual(res_admin_bad.status_code, status.HTTP_400_BAD_REQUEST)

    def test_variant_sku_case_insensitive_uniqueness_and_decompression_bomb_handled(self):
        from unittest.mock import patch
        from PIL import Image
        from rest_framework.exceptions import ValidationError as DRFValidationError
        from .serializers import ProductImageSerializer, ProductVariantSerializer

        existing_variant = self.product.variants.first()

        ser = ProductVariantSerializer(
            data={
                "sku": existing_variant.sku.lower(),
                "size": "10",
                "color": "Blue",
                "color_code": "#0000FF",
                "stock_quantity": 3,
                "low_stock_threshold": 1,
                "is_active": True,
            }
        )
        self.assertFalse(ser.is_valid())
        self.assertIn("sku", ser.errors)

        img_ser = ProductImageSerializer()
        with patch("apps.products.serializers.Image.open", side_effect=Image.DecompressionBombError("too big")):
            from django.core.files.uploadedfile import SimpleUploadedFile
            fake = SimpleUploadedFile("bomb.jpg", b"1234", content_type="image/jpeg")
            with self.assertRaises(DRFValidationError):
                img_ser.validate_image(fake)
