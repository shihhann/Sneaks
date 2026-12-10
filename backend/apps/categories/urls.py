from django.urls import path

from .views import (
    CategoryListCreateView,
    CategoryDetailView,
    DeletedCategoryListView,
    CategoryRestoreView,
)

urlpatterns = [
    path("categories/",CategoryListCreateView.as_view(),name="category-list-create",),
    path("categories/<int:category_id>/",CategoryDetailView.as_view(),name="category-detail",),
    path("categories/deleted/",DeletedCategoryListView.as_view(),name="deleted-category-list",),
    path("categories/<int:category_id>/restore/",CategoryRestoreView.as_view(),name="category-restore",),
]