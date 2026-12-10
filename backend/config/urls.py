"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static


from apps.categories.views import PublicCategoryListView
from apps.orders.views import AdminDashboardView
from apps.products.views import (
    PublicProductListView,
    PublicFeaturedProductsView,
    PublicNewArrivalsView,
    PublicProductDetailView,
    PublicBrandListView,
    PublicProductRecommendationsView,
)

urlpatterns = [
    path('admin/', admin.site.urls),

    #Authentication
    path("api/auth/", include("apps.accounts.urls")),

    #Customer
    path('api/customer/', include('apps.customers.urls')),

    #Admin - Dashboard
    path("api/admin/dashboard/", AdminDashboardView.as_view(), name="admin-dashboard"),

    #Admin - Categories
    path("api/admin/",include("apps.categories.urls"),),

    #Admin - Products
    path("api/admin/",include("apps.products.urls"),),

    # Customer - Categories
    path("api/categories/", PublicCategoryListView.as_view(), name="public-category-list",),

    # Customer - Products
    path("api/products/", PublicProductListView.as_view(), name="public-product-list",),
    path("api/products/featured/", PublicFeaturedProductsView.as_view(), name="public-featured-products",),
    path("api/products/new-arrivals/", PublicNewArrivalsView.as_view(), name="public-new-arrivals",),
    path("api/products/<int:product_id>/", PublicProductDetailView.as_view(), name="public-product-detail",),
    path("api/brands/", PublicBrandListView.as_view(), name="public-brand-list",),
    path("api/products/<int:product_id>/recommendations/", PublicProductRecommendationsView.as_view(), name="public-product-recommendations",),

    # Customer Cart
    path("api/cart/", include("apps.carts.urls")),

    #Customer Wishlist
    path("api/wishlist/", include("apps.wishlists.urls")),

    # Customer Orders
    path("api/orders/", include("apps.orders.urls")),

    #Inventory 
    path("api/inventory/", include("apps.inventory.urls")),

    # Coupons
    path("api/", include("apps.coupons.urls")),

    # Customer Payments
    path("api/payments/", include("apps.payments.urls")),

    # Customer Wallet
    path("api/wallet/", include("apps.wallets.urls")),

    # Customer Returns
    path("api/returns/", include("apps.returns.urls")),

    # Admin Returns
    path("api/admin/returns/", include("apps.returns.admin_urls")),

    # Reviews
    path("api/", include("apps.reviews.urls")),
    
]

if settings.DEBUG:
    urlpatterns += static(
        settings.MEDIA_URL,
        document_root=settings.MEDIA_ROOT,
    )