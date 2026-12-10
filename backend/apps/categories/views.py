from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import status
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import IsAuthenticated, AllowAny

from apps.accounts.permissions import IsAdminRole

from .models import Category
from .serializers import CategorySerializer


class CategoryPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class CategoryListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    pagination_class = CategoryPagination
    parser_classes = [
        MultiPartParser,
        FormParser,
        JSONParser,
    ]

    def get(self, request):
        categories = Category.objects.filter(
            is_deleted=False,
        ).order_by(
            "-created_at",
            "-id",
        )

        search = request.query_params.get("search", "").strip()

        if search:
            categories = categories.filter(
                Q(name__icontains=search)
                | Q(slug__icontains=search)
                | Q(description__icontains=search)
            )

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(
            categories,
            request,
            view=self,
        )

        serializer = CategorySerializer(
            page,
            many=True,
            context={"request": request},
        )

        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        serializer = CategorySerializer(
            data=request.data,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED,
        )


class CategoryDetailView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    parser_classes = [
        MultiPartParser,
        FormParser,
        JSONParser,
    ]

    def get_object(self, category_id):
        return get_object_or_404(
            Category,
            id=category_id,
            is_deleted=False,
        )

    def get(self, request, category_id):
        category = self.get_object(category_id)

        serializer = CategorySerializer(
            category,
            context={"request": request},
        )

        return Response(serializer.data)

    def patch(self, request, category_id):
        category = self.get_object(category_id)

        serializer = CategorySerializer(
            category,
            data=request.data,
            partial=True,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(serializer.data)

    def delete(self, request, category_id):
        category = self.get_object(category_id)

        category.is_deleted = True
        category.deleted_at = timezone.now()

        category.save(
            update_fields=[
                "is_deleted",
                "deleted_at",
                "updated_at",
            ]
        )

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )


class DeletedCategoryListView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]
    pagination_class = CategoryPagination

    def get(self, request):
        categories = Category.objects.filter(
            is_deleted=True,
        ).order_by(
            "-deleted_at",
            "-id",
        )

        search = request.query_params.get(
            "search",
            "",
        ).strip()

        if search:
            categories = categories.filter(
                Q(name__icontains=search)
                | Q(slug__icontains=search)
                | Q(description__icontains=search)
            )

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(
            categories,
            request,
            view=self,
        )

        serializer = CategorySerializer(
            page,
            many=True,
            context={"request": request},
        )

        return paginator.get_paginated_response(serializer.data)


class CategoryRestoreView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def post(self, request, category_id):
        category = get_object_or_404(
            Category,
            id=category_id,
            is_deleted=True,
        )

        conflicts = Category.objects.filter(
            is_deleted=False,
        ).filter(
            Q(name__iexact=category.name)
            | Q(slug__iexact=category.slug)
        )

        if conflicts.filter(name__iexact=category.name).exists():
            return Response(
                {
                    "name": [
                        "An active category with this name already exists."
                    ]
                },
                status=status.HTTP_409_CONFLICT,
            )

        if conflicts.filter(slug__iexact=category.slug).exists():
            return Response(
                {
                    "slug": [
                        "An active category with this slug already exists."
                    ]
                },
                status=status.HTTP_409_CONFLICT,
            )

        category.is_deleted = False
        category.deleted_at = None

        category.save(
            update_fields=[
                "is_deleted",
                "deleted_at",
                "updated_at",
            ]
        )

        serializer = CategorySerializer(
            category,
            context={"request": request},
        )

        return Response(serializer.data)

class PublicCategoryListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        categories = Category.objects.filter(
            is_active = True,
            is_deleted = False
        ).order_by(
            "display_order",
            "name",
        )

        serializer = CategorySerializer(
            categories,
            many =True,
            context={"request":request},
        )

        return Response(serializer.data)
