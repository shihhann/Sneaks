
from django.db import transaction
from django.db.models import Avg, Count, F, FloatField, IntegerField, OuterRef, Q, Subquery, Value
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from decimal import Decimal, InvalidOperation

from rest_framework import status
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import (
    MultiPartParser,
    FormParser,
    JSONParser,
)

from apps.accounts.permissions import IsAdminRole
from apps.reviews.models import ProductReview

from .models import Brand, Product, ProductVariant, ProductImage
from .serializers import (
    ProductSerializer,
    ProductVariantSerializer,
    ProductImageSerializer,
    PublicProductListSerializer,
    PublicProductDetailSerializer,
    PublicProductCardSerializer,
)


def annotate_product_ratings(queryset):
    """Annotate approved-only review_count and average_rating using correlated subqueries."""
    approved_reviews = (
        ProductReview.objects.filter(
            product=OuterRef("pk"),
            status=ProductReview.Status.APPROVED,
        )
        .order_by()
        .values("product")
    )

    review_count_subquery = approved_reviews.annotate(
        total=Count("id"),
    ).values("total")[:1]

    average_rating_subquery = approved_reviews.annotate(
        avg_rating=Avg("rating"),
    ).values("avg_rating")[:1]

    return queryset.annotate(
        review_count=Coalesce(
            Subquery(review_count_subquery, output_field=IntegerField()),
            Value(0),
            output_field=IntegerField(),
        ),
        average_rating=Subquery(
            average_rating_subquery,
            output_field=FloatField(),
        ),
    )


class ProductPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


def _parse_positive_int_query_param(raw_value, field_name):
    text = str(raw_value).strip()
    if not text.isdigit():
        raise ValidationError({field_name: f"Enter a valid {field_name}."})
    parsed = int(text)
    if parsed <= 0:
        raise ValidationError({field_name: f"Enter a valid {field_name}."})
    return parsed


class ProductListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    pagination_class = ProductPagination

    parser_classes = [
        MultiPartParser,
        FormParser,
        JSONParser,
    ]

    def get(self, request):
        products = Product.objects.select_related(
            "brand",
            "category",
        ).prefetch_related(
            "images",
            "variants",
        ).filter(
            is_deleted=False,
        ).order_by(
            "-created_at",
            "-id",
        )

        # Search
        search = request.query_params.get(
            "search",
            "",
        ).strip()

        if search:
            products = products.filter(
                Q(name__icontains=search)
                | Q(slug__icontains=search)
                | Q(brand__name__icontains=search)
                | Q(category__name__icontains=search)
            )

        # Category filter
        category_id = request.query_params.get("category")

        if category_id:
            products = products.filter(
                category_id=_parse_positive_int_query_param(category_id, "category"),
            )

        # Brand filter
        brand_id = request.query_params.get("brand")

        if brand_id:
            products = products.filter(
                brand_id=_parse_positive_int_query_param(brand_id, "brand"),
            )

        # Gender filter
        gender = request.query_params.get("gender")

        if gender:
            if gender not in Product.Gender.values:
                raise ValidationError({"gender": "Invalid gender filter."})
            products = products.filter(
                gender=gender,
            )

        # Active status filter
        is_active = request.query_params.get("is_active")

        if is_active in ["true", "false"]:
            products = products.filter(
                is_active=(is_active == "true"),
            )

        # Sorting
        sort_by = request.query_params.get("sort", "newest")

        sort_options = {
            "newest": ("-created_at", "-id"),
            "oldest": ("created_at", "id"),
            "price_low": ("price", "id"),
            "price_high": ("-price", "-id"),
            "name_asc": ("name", "id"),
            "name_desc": ("-name", "-id"),
        }

        products = products.order_by(
            *sort_options.get(sort_by, sort_options["newest"])
        )

        paginator = self.pagination_class()

        page = paginator.paginate_queryset(
            products,
            request,
            view=self,
        )

        serializer = ProductSerializer(
            page,
            many=True,
            context={"request": request},
        )

        return paginator.get_paginated_response(
            serializer.data
        )

    def post(self, request):
        serializer = ProductSerializer(
            data=request.data,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)
        product = serializer.save()

        return Response(
            ProductSerializer(
                product,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class ProductDetailView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    parser_classes = [
        MultiPartParser,
        FormParser,
        JSONParser,
    ]

    def get_object(self, product_id):
        return get_object_or_404(
            Product.objects.select_related(
                "brand",
                "category",
            ),
            id=product_id,
            is_deleted=False,
        )

    def get(self, request, product_id):
        product = self.get_object(product_id)

        serializer = ProductSerializer(
            product,
            context={"request": request},
        )

        return Response(serializer.data)

    def patch(self, request, product_id):
        product = self.get_object(product_id)

        serializer = ProductSerializer(
            product,
            data=request.data,
            partial=True,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(serializer.data)

    def delete(self, request, product_id):
        product = self.get_object(product_id)

        product.is_deleted = True
        product.deleted_at = timezone.now()

        product.save(
            update_fields=[
                "is_deleted",
                "deleted_at",
                "updated_at",
            ]
        )

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )


class ProductVariantListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def get_product(self, product_id):
        return get_object_or_404(
            Product,
            id=product_id,
            is_deleted=False,
        )

    def get(self, request, product_id):
        product = self.get_product(product_id)

        variants = ProductVariant.objects.filter(
            product=product,
        ).order_by(
            "size",
            "color",
        )

        serializer = ProductVariantSerializer(
            variants,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)

    def post(self, request, product_id):
        product = self.get_product(product_id)

        data = request.data.copy()
        data["product"] = product.id

        serializer = ProductVariantSerializer(
            data=data,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED,
        )


class ProductVariantDetailView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def get_object(self, product_id, variant_id):
        product = get_object_or_404(
            Product,
            id=product_id,
            is_deleted=False,
        )

        return get_object_or_404(
            ProductVariant,
            id=variant_id,
            product=product,
        )

    def get(self, request, product_id, variant_id):
        variant = self.get_object(
            product_id,
            variant_id,
        )

        serializer = ProductVariantSerializer(
            variant,
            context={"request": request},
        )

        return Response(serializer.data)

    def patch(self, request, product_id, variant_id):
        variant = self.get_object(
            product_id,
            variant_id,
        )

        if "stock_quantity" in request.data:
            raise ValidationError({
                "stock_quantity": (
                    "Stock cannot be updated here. "
                    "Use the Inventory Stock Adjustment API."
                )
            })

        data = request.data.copy()
        data["product"] = variant.product_id

        serializer = ProductVariantSerializer(
            variant,
            data=data,
            partial=True,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(serializer.data)

    def delete(self, request, product_id, variant_id):
        variant = self.get_object(
            product_id,
            variant_id,
        )

        variant.is_active = False

        variant.save(
            update_fields=[
                "is_active",
                "updated_at",
            ]
        )

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )


class ProductImageListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    parser_classes = [
        MultiPartParser,
        FormParser,
        JSONParser,
    ]

    def get_product(self, product_id):
        return get_object_or_404(
            Product,
            id=product_id,
            is_deleted=False,
        )

    def get(self, request, product_id):
        product = self.get_product(product_id)

        images = ProductImage.objects.filter(
            product=product,
        ).select_related(
            "product_variant",
        ).order_by(
            "display_order",
            "id",
        )

        serializer = ProductImageSerializer(
            images,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)

    def post(self, request, product_id):
        product = self.get_product(product_id)

        data = request.data.copy()
        data["product"] = product.id

        serializer = ProductImageSerializer(
            data=data,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED,
        )


class ProductImageDetailView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    parser_classes = [
        MultiPartParser,
        FormParser,
        JSONParser,
    ]

    def get_object(self, product_id, image_id):
        product = get_object_or_404(
            Product,
            id=product_id,
            is_deleted=False,
        )

        return get_object_or_404(
            ProductImage,
            id=image_id,
            product=product,
        )

    def get(self, request, product_id, image_id):
        product_image = self.get_object(
            product_id,
            image_id,
        )

        serializer = ProductImageSerializer(
            product_image,
            context={"request": request},
        )

        return Response(serializer.data)

    def patch(self, request, product_id, image_id):
        product_image = self.get_object(
            product_id,
            image_id,
        )

        old_image_name = product_image.image.name
        old_image_storage = product_image.image.storage

        data = request.data.copy()
        data["product"] = product_image.product_id

        serializer = ProductImageSerializer(
            product_image,
            data=data,
            partial=True,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            updated_image = serializer.save()

            new_image_name = updated_image.image.name

            if (
                old_image_name
                and old_image_name != new_image_name
            ):
                transaction.on_commit(
                    lambda: old_image_storage.delete(
                        old_image_name
                    )
                )

        return Response(serializer.data)

    def delete(self, request, product_id, image_id):
        product_image = self.get_object(
            product_id,
            image_id,
        )

        image_name = product_image.image.name
        image_storage = product_image.image.storage

        with transaction.atomic():
            product_image.delete()

            if image_name:
                transaction.on_commit(
                    lambda: image_storage.delete(image_name)
                )

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )



# Brand List View 
class BrandListView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request):
        brands = Brand.objects.filter(
            is_active=True,
        ).order_by("name")

        search = request.query_params.get("search", "").strip()

        if search:
            brands = brands.filter(
                name__icontains=search,
            )

        data = list(
            brands.values("id", "name", "slug")
        )

        return Response(data)




# Customer - Featured Products
class PublicFeaturedProductsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        products = annotate_product_ratings(
            Product.objects.select_related(
                "brand",
                "category",
            ).prefetch_related(
                "images",
                "variants",
            ).filter(
                is_featured=True,
                is_active=True,
                is_deleted=False,
                brand__is_active=True,
                category__is_active=True,
                category__is_deleted=False,
                variants__is_active=True,
                variants__stock_quantity__gt=0,
            ).distinct()
        ).order_by(
            "-created_at",
            "-id",
        )

        serializer = PublicProductListSerializer(
            products,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)


# Customer - New Arrivals
class PublicNewArrivalsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        products = annotate_product_ratings(
            Product.objects.select_related(
                "brand",
                "category",
            ).prefetch_related(
                "images",
                "variants",
            ).filter(
                is_active=True,
                is_deleted=False,
                brand__is_active=True,
                category__is_active=True,
                category__is_deleted=False,
                variants__is_active=True,
                variants__stock_quantity__gt=0,
            ).distinct()
        ).order_by(
            "-created_at",
            "-id",
        )[:4]

        serializer = PublicProductListSerializer(
            products,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)



# Customer - Public Product Listing

class PublicProductListView(APIView):
    permission_classes = [AllowAny]
    pagination_class = ProductPagination

    def get(self, request):
        products = Product.objects.select_related(
            "brand",
            "category",
        ).prefetch_related(
            "images",
            "variants",
        ).filter(
            is_active=True,
            is_deleted=False,
            brand__is_active=True,
            category__is_active=True,
            category__is_deleted=False,
            variants__is_active=True,
            variants__stock_quantity__gt=0,
        ).distinct()

        # Search
        search = request.query_params.get("search", "").strip()

        if search:
            products = products.filter(
                Q(name__icontains=search)
                | Q(slug__icontains=search)
                | Q(brand__name__icontains=search)
                | Q(category__name__icontains=search)
            )

        # Category filter
        category_id = request.query_params.get("category")

        if category_id:
            products = products.filter(
                category_id=_parse_positive_int_query_param(category_id, "category")
            )

        # Brand filter
        brand_id = request.query_params.get("brand")

        if brand_id:
            products = products.filter(
                brand_id=_parse_positive_int_query_param(brand_id, "brand")
            )

        # Gender filter
        gender = request.query_params.get("gender")

        if gender:
            if gender not in Product.Gender.values:
                raise ValidationError({"gender": "Invalid gender filter."})
            products = products.filter(gender=gender)

        # Price filters
        min_price = request.query_params.get("min_price")
        max_price = request.query_params.get("max_price")

        try:
            if min_price:
                min_price = Decimal(min_price)

            if max_price:
                max_price = Decimal(max_price)

        except InvalidOperation:
            raise ValidationError({
                "price": "Enter valid minimum and maximum prices."
            })

        if min_price is not None and not min_price.is_finite():
            raise ValidationError({
                "min_price": "Minimum price must be a finite number."
            })

        if max_price is not None and not max_price.is_finite():
            raise ValidationError({
                "max_price": "Maximum price must be a finite number."
            })

        if min_price is not None and min_price < 0:
            raise ValidationError({
                "min_price": "Minimum price cannot be negative."
            })

        if max_price is not None and max_price < 0:
            raise ValidationError({
                "max_price": "Maximum price cannot be negative."
            })

        if (
            min_price is not None
            and max_price is not None
            and min_price > max_price
        ):
            raise ValidationError({
                "price": "Minimum price cannot exceed maximum price."
            })

        if min_price is not None:
            products = products.filter(price__gte=min_price)

        if max_price is not None:
            products = products.filter(price__lte=max_price)

        # Sorting
        sort_by = request.query_params.get("sort", "newest")

        sort_options = {
            "newest": ("-created_at", "-id"),
            "price_low": ("price", "id"),
            "price_high": ("-price", "-id"),
            "name_asc": ("name", "id"),
            "name_desc": ("-name", "-id"),
        }

        if sort_by not in sort_options:
            raise ValidationError({
                "sort": "Invalid sorting option."
            })

        products = annotate_product_ratings(products).order_by(*sort_options[sort_by])

        # Pagination
        paginator = self.pagination_class()

        page = paginator.paginate_queryset(
            products,
            request,
            view=self,
        )

        serializer = PublicProductListSerializer(
            page,
            many=True,
            context={"request": request},
        )

        return paginator.get_paginated_response(serializer.data)



# ==========================================
# Customer - Public Product Details
# ==========================================

class PublicProductDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, product_id):
        product = get_object_or_404(
            annotate_product_ratings(
                Product.objects.select_related(
                    "brand",
                    "category",
                ).prefetch_related(
                    "images",
                    "variants",
                )
            ),
            id=product_id,
            is_active=True,
            is_deleted=False,
            brand__is_active=True,
            category__is_active=True,
            category__is_deleted=False,
        )

        serializer = PublicProductDetailSerializer(
            product,
            context={"request": request},
        )

        return Response(serializer.data)



# Customer - Public Brand List
class PublicBrandListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        brands = Brand.objects.filter(
            is_active=True,
        ).order_by("name")

        data = list(
            brands.values("id", "name", "slug")
        )

        return Response(data)

# Customer - Public Product Recommendations
class PublicProductRecommendationsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, product_id):
        current_product = get_object_or_404(
            Product,
            id=product_id,
            is_active=True,
            is_deleted=False,
            brand__is_active=True,
            category__is_active=True,
            category__is_deleted=False,
        )

        products = annotate_product_ratings(
            Product.objects.select_related(
                "brand",
                "category",
            )
            .prefetch_related("images")
            .filter(
                category_id=current_product.category_id,
                gender=current_product.gender,
                is_active=True,
                is_deleted=False,
                brand__is_active=True,
                category__is_active=True,
                category__is_deleted=False,
                variants__is_active=True,
                variants__stock_quantity__gt=0,
            )
            .exclude(id=current_product.id)
            .distinct()
        ).order_by("-created_at", "-id")[:4]

        serializer = PublicProductCardSerializer(
            products,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)