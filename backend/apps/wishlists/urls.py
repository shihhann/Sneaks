
from django.urls import path

from .views import (
    WishlistView,
    WishlistItemListCreateView,
    WishlistItemDetailView,
)

urlpatterns = [
    path("", WishlistView.as_view(), name="wishlist"),
    path("items/", WishlistItemListCreateView.as_view(), name="wishlist-item-list-create",),
    path("items/<int:item_id>/", WishlistItemDetailView.as_view(), name="wishlist-item-detail",),
]
