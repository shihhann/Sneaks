from django.db import models
from django.db.models import Q, F
from django.db.models.functions import Lower

from apps.categories.models import Category


class Brand(models.Model):
    name = models.CharField(max_length=100)
    slug = models.SlugField(max_length=120)
    description = models.TextField(blank=True)

    logo = models.ImageField(
        upload_to="catalog/brands/",
        blank=True,
        null=True,
    )

    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "brands"
        ordering = ["name"]

        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="unique_brand_name_ci",
            ),
            models.UniqueConstraint(
                Lower("slug"),
                name="unique_brand_slug_ci",
            ),
        ]

        indexes = [
            models.Index(fields=["is_active"]),
        ]

    def __str__(self):
        return self.name


class Product(models.Model):

    class Gender(models.TextChoices):
        MEN = "men", "Men"
        WOMEN = "women", "Women"
        UNISEX = "unisex", "Unisex"

    brand = models.ForeignKey(
        Brand,
        on_delete=models.PROTECT,
        related_name="products",
    )

    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="products",
    )

    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=220, unique=True)
    description = models.TextField(blank=True)

    gender = models.CharField(
        max_length=20,
        choices=Gender.choices,
    )

    price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
    )

    compare_at_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
    )

    highlights = models.JSONField(
        default=list,
        blank=True,
    )

    is_featured = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    is_deleted = models.BooleanField(default=False)

    deleted_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "products"
        ordering = ["-created_at"]

        constraints = [
            models.CheckConstraint(
                condition=Q(price__gt=0),
                name="product_price_positive",
            ),
            models.CheckConstraint(
                condition=(
                    Q(compare_at_price__isnull=True)
                    | Q(compare_at_price__gt=F("price"))
                ),
                name="product_compare_price_valid",
            ),
        ]

        indexes = [
            models.Index(fields=["is_active"]),
            models.Index(fields=["is_featured"]),
            models.Index(fields=["gender"]),
            models.Index(fields=["is_deleted"]),
        ]

    def __str__(self):
        return self.name


class ProductVariant(models.Model):
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="variants",
    )

    sku = models.CharField(max_length=100, unique=True)
    size = models.CharField(max_length=20)
    color = models.CharField(max_length=50)

    color_code = models.CharField(
        max_length=7,
        blank=True,
    )

    stock_quantity = models.PositiveIntegerField(default=0)
    low_stock_threshold = models.PositiveIntegerField(default=5)

    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "product_variants"
        ordering = ["product", "size", "color"]

        constraints = [
            models.UniqueConstraint(
                models.F("product"),
                Lower("size"),
                Lower("color"),
                name="unique_product_size_color_ci",
            ),
        ]

        indexes = [
            models.Index(fields=["is_active"]),
        ]

    def __str__(self):
        return f"{self.product.name} - {self.color} - {self.size}"


class ProductImage(models.Model):
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="images",
    )

    product_variant = models.ForeignKey(
        ProductVariant,
        on_delete=models.SET_NULL,
        related_name="images",
        null=True,
        blank=True,
    )

    color = models.CharField(
        max_length=50,
        null=True,
        blank=True,
    )

    image = models.ImageField(
        upload_to="catalog/products/",
    )

    alt_text = models.CharField(
        max_length=255,
        blank=True,
    )

    is_primary = models.BooleanField(default=False)
    display_order = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "product_images"
        ordering = ["display_order", "created_at"]

        constraints = [
            models.UniqueConstraint(
                fields=["product"],
                condition=Q(is_primary=True),
                name="unique_primary_image_per_product",
            ),
        ]

        indexes = [
            models.Index(
                fields=["product", "display_order"],
            ),
        ]

    def __str__(self):
        return f"Image for {self.product.name}"