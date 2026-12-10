
from django.shortcuts import get_object_or_404

from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from .models import CustomerProfile, Address
from .permissions import IsCustomer
from .serializers import (
    CustomerProfileSerializer,
    AddressSerializer,
)


class CustomerProfileView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def get_object(self, user):
        profile, created = CustomerProfile.objects.get_or_create(
            user=user
        )
        return profile

    def get(self, request):
        profile = self.get_object(request.user)

        serializer = CustomerProfileSerializer(
            profile,
            context={"request": request},
        )

        return Response(serializer.data)

    def patch(self, request):
        profile = self.get_object(request.user)

        serializer = CustomerProfileSerializer(
            profile,
            data=request.data,
            partial=True,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(serializer.data)


class AddressListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def get(self, request):
        addresses = Address.objects.filter(
            user=request.user
        ).order_by(
            "-is_default",
            "-updated_at",
            "-id",
        )

        serializer = AddressSerializer(
            addresses,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)

    def post(self, request):
        serializer = AddressSerializer(
            data=request.data,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED,
        )


class AddressDetailView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def get_object(self, user, address_id):
        return get_object_or_404(
            Address,
            id=address_id,
            user=user,
        )

    def get(self, request, address_id):
        address = self.get_object(
            request.user,
            address_id,
        )

        serializer = AddressSerializer(
            address,
            context={"request": request},
        )

        return Response(serializer.data)

    def patch(self, request, address_id):
        address = self.get_object(
            request.user,
            address_id,
        )

        serializer = AddressSerializer(
            address,
            data=request.data,
            partial=True,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(serializer.data)

    def delete(self, request, address_id):
        address = self.get_object(
            request.user,
            address_id,
        )

        address.delete()

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )
