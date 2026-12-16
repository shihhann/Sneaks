
import re

from io import BytesIO
from django.core.files.uploadedfile import InMemoryUploadedFile
from PIL import Image, ImageOps, UnidentifiedImageError

from django.db import IntegrityError, transaction
from django.utils.text import slugify

from rest_framework import serializers

from apps.categories.models import Category
from .models import Brand, Product, ProductVariant, ProductImage


class ProductSerializer(serializers.ModelSerializer):
    brand_name = serializers.CharField(
        write_only=True,
        max_length=100,
        required=False,
    )

    brand = serializers.StringRelatedField(read_only=True)
    brand_id = serializers.IntegerField(read_only=True)

    category_name = serializers.CharField(
        source="category.name",
        read_only=True,
    )

    primary_image = serializers.SerializerMethodField()
    total_stock = serializers.SerializerMethodField()
    available_stock = serializers.SerializerMethodField()

    category = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.filter(
            is_active=True,
            is_deleted=False,
        )
    )

    def get_primary_image(self, product):
        primary_image = next(
            (
                image
                for image in product.images.all()
                if image.is_primary
            ),
            None,
        )

        if not primary_image or not primary_image.image:
            return None

        request = self.context.get("request")
        image_url = primary_image.image.url

        if request:
            return request.build_absolute_uri(image_url)

        return image_url

    def get_total_stock(self, product):
        return sum(
            variant.stock_quantity
            for variant in product.variants.all()
            if variant.is_active
        )

    def get_available_stock(self, product):
        return sum(
            variant.stock_quantity
            for variant in product.variants.all()
            if variant.is_active
        )

    def validate_brand_name(self, value):
        value = value.strip()

        if not value:
            raise serializers.ValidationError(
                "Brand name cannot be empty."
            )

        return value

    def validate_gender(self, value):
        if value not in Product.Gender.values:
            raise serializers.ValidationError(
                "Gender must be men, women, or unisex."
            )

        return value

    def validate(self, attrs):
        if self.instance is None and not attrs.get("brand_name"):
            raise serializers.ValidationError({
                "brand_name": "Brand name is required."
            })

        price = attrs.get(
            "price",
            self.instance.price if self.instance else None,
        )

        compare_at_price = attrs.get(
            "compare_at_price",
            self.instance.compare_at_price if self.instance else None,
        )

        if price is not None and price <= 0:
            raise serializers.ValidationError({
                "price": "Price must be greater than zero."
            })

        if (
            compare_at_price is not None
            and price is not None
            and compare_at_price <= price
        ):
            raise serializers.ValidationError({
                "compare_at_price": (
                    "Compare-at price must be greater than "
                    "the product price."
                )
            })

        return attrs

    def generate_brand_slug(self, brand_name):
        base_slug = slugify(brand_name) or "brand"
        slug = base_slug
        counter = 1

        while Brand.objects.filter(slug__iexact=slug).exists():
            slug = f"{base_slug}-{counter}"
            counter += 1

        return slug

    def get_or_create_brand(self, brand_name):
        for attempt in range(5):
            brand = Brand.objects.filter(
                name__iexact=brand_name
            ).first()

            if brand:
                if not brand.is_active:
                    raise serializers.ValidationError({
                        "brand_name": (
                            "This brand is inactive. "
                            "Please choose another brand."
                        )
                    })

                return brand

            slug = self.generate_brand_slug(brand_name)

            try:
                with transaction.atomic():
                    return Brand.objects.create(
                        name=brand_name,
                        slug=slug,
                    )

            except IntegrityError:
                brand = Brand.objects.filter(
                    name__iexact=brand_name
                ).first()

                if brand:
                    if not brand.is_active:
                        raise serializers.ValidationError({
                            "brand_name": (
                                "This brand is inactive. "
                                "Please choose another brand."
                            )
                        })

                    return brand

                if not Brand.objects.filter(
                    slug__iexact=slug
                ).exists():
                    raise

        raise serializers.ValidationError(
            "Unable to create brand. Please try again."
        )

    def generate_product_slug(self, name):
        base_slug = slugify(name) or "product"
        slug = base_slug
        counter = 1

        while Product.objects.filter(slug__iexact=slug).exists():
            slug = f"{base_slug}-{counter}"
            counter += 1

        return slug

    @transaction.atomic
    def create(self, validated_data):
        brand_name = validated_data.pop("brand_name")
        brand = self.get_or_create_brand(brand_name)

        product_name = validated_data.get("name")

        for attempt in range(5):
            slug = self.generate_product_slug(product_name)

            try:
                with transaction.atomic():
                    return Product.objects.create(
                        brand=brand,
                        slug=slug,
                        **validated_data,
                    )

            except IntegrityError:
                if Product.objects.filter(
                    slug__iexact=slug
                ).exists():
                    continue

                raise

        raise serializers.ValidationError(
            "Unable to create product. Please try again."
        )

    @transaction.atomic
    def update(self, instance, validated_data):
        brand_name = validated_data.pop("brand_name", None)

        if brand_name is not None:
            instance.brand = self.get_or_create_brand(brand_name)

        return super().update(instance, validated_data)

    def validate_highlights(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError("Highlights must be a list of text items.")
        if len(value) > 10:
            raise serializers.ValidationError("A product can have at most 10 highlights.")

        cleaned = []
        for entry in value:
            if not isinstance(entry, str):
                raise serializers.ValidationError("Each highlight must be a string.")
            item = entry.strip()
            if not item:
                continue
            if len(item) > 160:
                raise serializers.ValidationError(
                    "Each highlight cannot exceed 160 characters."
                )
            cleaned.append(item)
        return cleaned

    class Meta:
        model = Product

        fields = [
            "id",
            "name",
            "slug",
            "brand",
            "brand_id",
            "brand_name",
            "category",
            "category_name",
            "description",
            "highlights",
            "gender",
            "price",
            "compare_at_price",
            "is_featured",
            "is_active",
            "is_deleted",
            "deleted_at",
            "primary_image",
            "total_stock",
            "available_stock",
            "created_at",
            "updated_at",
        ]

        read_only_fields = [
            "id",
            "slug",
            "brand",
            "brand_id",
            "category_name",
            "is_deleted",
            "deleted_at",
            "primary_image",
            "total_stock",
            "available_stock",
            "created_at",
            "updated_at",
        ]


class ProductVariantSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductVariant

        fields = [
            "id",
            "product",
            "sku",
            "size",
            "color",
            "color_code",
            "stock_quantity",
            "low_stock_threshold",
            "is_active",
            "created_at",
            "updated_at",
        ]

        read_only_fields = [
            "id",
            "created_at",
            "updated_at",
        ]

    def validate_sku(self, value):
        value = value.strip()

        if not value:
            raise serializers.ValidationError(
                "SKU cannot be empty."
            )

        existing = ProductVariant.objects.filter(sku__iexact=value)
        if self.instance:
            existing = existing.exclude(pk=self.instance.pk)
        if existing.exists():
            raise serializers.ValidationError(
                "A product variant with this SKU already exists."
            )

        return value

    def create(self, validated_data):
        try:
            return super().create(validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"sku": "A product variant with this SKU already exists."}
            ) from exc

    def update(self, instance, validated_data):
        try:
            return super().update(instance, validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"sku": "A product variant with this SKU already exists."}
            ) from exc

    def validate_size(self, value):
        value = value.strip()

        if not value:
            raise serializers.ValidationError(
                "Size cannot be empty."
            )

        return value

    def validate_color(self, value):
        value = value.strip()

        if not value:
            raise serializers.ValidationError(
                "Color cannot be empty."
            )

        return value

    def validate_color_code(self, value):
        value = value.strip()

        if value and not re.fullmatch(r"#[0-9A-Fa-f]{6}", value):
            raise serializers.ValidationError(
                "Color code must be a valid hexadecimal color (e.g. #000000)."
            )

        return value.upper()

    def validate(self, attrs):
        product = attrs.get(
            "product",
            self.instance.product if self.instance else None,
        )

        size = attrs.get(
            "size",
            self.instance.size if self.instance else None,
        )

        color = attrs.get(
            "color",
            self.instance.color if self.instance else None,
        )

        stock_quantity = attrs.get(
            "stock_quantity",
            self.instance.stock_quantity if self.instance else 0,
        )

        if product and size and color:
            queryset = ProductVariant.objects.filter(
                product=product,
                size__iexact=size,
                color__iexact=color,
            )

            if self.instance:
                queryset = queryset.exclude(
                    pk=self.instance.pk
                )

            if queryset.exists():
                raise serializers.ValidationError({
                    "size": (
                        "This size and colour combination "
                        "already exists for this product."
                    )
                })

        return attrs


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage

        fields = [
            "id",
            "product",
            "product_variant",
            "color",
            "image",
            "alt_text",
            "is_primary",
            "display_order",
            "created_at",
            "updated_at",
        ]

        read_only_fields = [
            "id",
            "created_at",
            "updated_at",
        ]

    def validate_image(self, image):
        if image.size > 5 * 1024 * 1024:
            raise serializers.ValidationError(
                "Product image size cannot exceed 5 MB."
            )

        try:
            image_file = Image.open(image)
            image_file.verify()
            img_format = image_file.format

            if img_format not in ["JPEG", "PNG", "WEBP"]:
                raise serializers.ValidationError(
                    "Only JPEG, PNG, and WEBP images are allowed."
                )

            image.seek(0)
            with Image.open(image) as reopened:
                reopened = ImageOps.exif_transpose(reopened)
                width, height = reopened.size
                if width < 200 or height < 200:
                    raise serializers.ValidationError(
                        "Product image dimensions must be at least 200x200 pixels."
                    )
                if width > 6000 or height > 6000:
                    raise serializers.ValidationError(
                        "Product image dimensions cannot exceed 6000x6000 pixels."
                    )

                max_dim = 1600
                if width > max_dim or height > max_dim:
                    reopened.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
                    buffer = BytesIO()
                    save_img = (
                        reopened.convert("RGB")
                        if img_format == "JPEG" and reopened.mode not in ("RGB", "L")
                        else reopened
                    )
                    save_kwargs = {"quality": 88, "optimize": True} if img_format in ("JPEG", "WEBP") else {"optimize": True}
                    save_img.save(buffer, format=img_format, **save_kwargs)
                    buffer.seek(0)
                    content_type_map = {
                        "JPEG": "image/jpeg",
                        "PNG": "image/png",
                        "WEBP": "image/webp",
                    }
                    return InMemoryUploadedFile(
                        file=buffer,
                        field_name=getattr(image, "field_name", "image"),
                        name=image.name,
                        content_type=content_type_map[img_format],
                        size=buffer.getbuffer().nbytes,
                        charset=None,
                    )

        except serializers.ValidationError:
            raise
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError):
            raise serializers.ValidationError(
                "Invalid image file."
            )
        finally:
            try:
                image.seek(0)
            except Exception:
                pass

        return image

    def validate(self, attrs):
        product = attrs.get(
            "product",
            self.instance.product if self.instance else None,
        )

        product_variant = attrs.get(
            "product_variant",
            self.instance.product_variant if self.instance else None,
        )

        color = attrs.get(
            "color",
            self.instance.color if self.instance else None,
        )

        # 1. Verify that the selected variant belongs to this product.
        if (
            product_variant
            and product_variant.product_id != product.id
        ):
            raise serializers.ValidationError({
                "product_variant": (
                    "Selected variant does not belong to this product."
                )
            })

        # 2. Verify that the image colour exists among this product's variants.
        if color:
            color = color.strip()

            if not ProductVariant.objects.filter(
                product=product,
                color__iexact=color,
            ).exists():
                raise serializers.ValidationError({
                    "color": (
                        "Selected colour does not exist "
                        "for this product."
                    )
                })

            # 3. If a variant is selected, its colour must match the image colour.
            if (
                product_variant
                and product_variant.color.lower() != color.lower()
            ):
                raise serializers.ValidationError({
                    "color": (
                        "Image colour must match the selected variant colour."
                    )
                })

            attrs["color"] = color

        is_primary = attrs.get(
            "is_primary",
            self.instance.is_primary if self.instance else False,
        )

        if is_primary and product:
            queryset = ProductImage.objects.filter(
                product=product,
                is_primary=True,
            )

            if self.instance:
                queryset = queryset.exclude(
                    pk=self.instance.pk
                )

            if queryset.exists():
                raise serializers.ValidationError({
                    "is_primary": (
                        "This product already has a primary image."
                    )
                })

        return attrs




# ==========================================
# Customer - Public Product Details Serializers
# ==========================================


class PublicProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage

        fields = [
            "id",
            "color",
            "image",
            "alt_text",
            "is_primary",
            "display_order",
        ]

        read_only_fields = fields


class PublicProductVariantSerializer(serializers.ModelSerializer):
    available_stock = serializers.SerializerMethodField()
    is_available = serializers.SerializerMethodField()

    class Meta:
        model = ProductVariant

        fields = [
            "id",
            "size",
            "color",
            "color_code",
            "stock_quantity",
            "available_stock",
            "is_available",
        ]

        read_only_fields = fields

    def get_available_stock(self, variant):
        return variant.stock_quantity

    def get_is_available(self, variant):
        return variant.is_active and variant.stock_quantity > 0


class ProductRatingMixin(serializers.Serializer):
    average_rating = serializers.SerializerMethodField()
    review_count = serializers.SerializerMethodField()

    def get_average_rating(self, obj):
        value = getattr(obj, "average_rating", None)
        if value is None:
            return None
        return round(float(value), 2)

    def get_review_count(self, obj):
        value = getattr(obj, "review_count", None)
        if value is None:
            return 0
        return int(value)


class PublicProductListSerializer(ProductRatingMixin, ProductSerializer):
    class Meta(ProductSerializer.Meta):
        fields = ProductSerializer.Meta.fields + [
            "average_rating",
            "review_count",
        ]
        read_only_fields = ProductSerializer.Meta.read_only_fields + [
            "average_rating",
            "review_count",
        ]


class PublicProductDetailSerializer(ProductRatingMixin, serializers.ModelSerializer):
    brand_name = serializers.CharField(
        source="brand.name",
        read_only=True,
    )

    category_id = serializers.IntegerField(
        source="category.id",
        read_only=True,
    )
    category_name = serializers.CharField(
        source="category.name",
        read_only=True,
    )

    images = PublicProductImageSerializer(
        many=True,
        read_only=True,
    )

    variants = serializers.SerializerMethodField()
    available_colors = serializers.SerializerMethodField()

    class Meta:
        model = Product

        fields = [
            "id",
            "name",
            "slug",
            "brand_name",
            "category_id",
            "category_name",
            "description",
            "highlights",
            "gender",
            "price",
            "compare_at_price",
            "is_featured",
            "images",
            "variants",
            "available_colors",
            "average_rating",
            "review_count",
        ]

        read_only_fields = fields

    def get_active_variants(self, product):
        return [
            variant
            for variant in product.variants.all()
            if variant.is_active
        ]

    def get_variants(self, product):
        variants = self.get_active_variants(product)

        return PublicProductVariantSerializer(
            variants,
            many=True,
            context=self.context,
        ).data

    def get_available_colors(self, product):
        variants = self.get_active_variants(product)

        colors = []
        seen_colors = set()

        for variant in variants:
            color = variant.color.strip()
            normalized_color = color.casefold()

            if normalized_color not in seen_colors:
                colors.append(color)
                seen_colors.add(normalized_color)

        return colors


class PublicProductCardSerializer(ProductRatingMixin, serializers.ModelSerializer):
    brand_name = serializers.CharField(
        source="brand.name",
        read_only=True,
    )
    category_name = serializers.CharField(
        source="category.name",
        read_only=True,
    )

    primary_image = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id",
            "name",
            "brand_name",
            "category_name",
            "price",
            "compare_at_price",
            "primary_image",
            "average_rating",
            "review_count",
        ]
        read_only_fields = fields

    def get_primary_image(self, product):
        primary_image = next(
            (
                image
                for image in product.images.all()
                if image.is_primary
            ),
            None,
        )

        if not primary_image or not primary_image.image:
            return None

        request = self.context.get("request")
        image_url = primary_image.image.url

        if request:
            return request.build_absolute_uri(image_url)

        return image_url


