from django.urls import path

from .views import (
    CustomerReturnCancelView,
    CustomerReturnDetailView,
    CustomerReturnListCreateView,
)

app_name = "returns"

urlpatterns = [
    path("", CustomerReturnListCreateView.as_view(), name="return-list-create"),
    path("<int:pk>/", CustomerReturnDetailView.as_view(), name="return-detail"),
    path("<int:pk>/cancel/", CustomerReturnCancelView.as_view(), name="return-cancel"),
]
