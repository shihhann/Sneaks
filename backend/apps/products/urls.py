from django.urls import path

from .views import (
    ProductListCreateView,
    ProductDetailView,
    ProductVariantListCreateView,
    ProductVariantDetailView,
    ProductImageListCreateView,
    ProductImageDetailView,
    BrandListView,
)

urlpatterns = [
    #brand
    path("brands/", BrandListView.as_view(), name="brand-list"),
    
    #Products
    path("products/",ProductListCreateView.as_view(),name="product-list-create",),
    path("products/<int:product_id>/",ProductDetailView.as_view(),name="product-detail",),

    #Product Variants
    path("products/<int:product_id>/variants/",ProductVariantListCreateView.as_view(),name="product-variant-list-create",),
    path("products/<int:product_id>/variants/<int:variant_id>/",ProductVariantDetailView.as_view(),name="product-variant-detail",),

    #Product Images
    path("products/<int:product_id>/images/",ProductImageListCreateView.as_view(),name="product-image-list-create",),
    path("products/<int:product_id>/images/<int:image_id>/",ProductImageDetailView.as_view(),name="product-image-detail",),
]