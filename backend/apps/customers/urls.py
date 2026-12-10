
from django.urls import path

from .views import (
    CustomerProfileView,
    AddressListCreateView,
    AddressDetailView,
)

urlpatterns = [
    # Customer Profile
    path("profile/", CustomerProfileView.as_view(), name="customer-profile",),

    # Address Management
    path("addresses/", AddressListCreateView.as_view(), name="address-list-create",),
    path("addresses/<int:address_id>/", AddressDetailView.as_view(), name="address-detail",),
]
