
from django.db import IntegrityError
from rest_framework import serializers

from .models import Category


class CategorySerializer(serializers.ModelSerializer):
    remove_image = serializers.BooleanField(
        write_only=True,
        required=False,
        default=False,
    )

    class Meta:
        model = Category

        fields = [
            "id",
            "name",
            "slug",
            "description",
            "image",
            "remove_image",
            "is_active",
            "display_order",
            "created_at",
            "updated_at",
            "deleted_at",
        ]

        read_only_fields = [
            "id",
            "created_at",
            "updated_at",
            "deleted_at",
        ]

    def validate_name(self, value):
        value = value.strip()

        if not value:
            raise serializers.ValidationError(
                "Category name cannot be empty."
            )

        queryset = Category.objects.filter(
            name__iexact=value,
            is_deleted=False,
        )

        if self.instance:
            queryset = queryset.exclude(
                pk=self.instance.pk
            )

        if queryset.exists():
            raise serializers.ValidationError(
                "A category with this name already exists."
            )

        return value

    def validate_slug(self, value):
        value = value.strip()

        if not value:
            raise serializers.ValidationError(
                "Category slug cannot be empty."
            )

        queryset = Category.objects.filter(
            slug__iexact=value,
            is_deleted=False,
        )

        if self.instance:
            queryset = queryset.exclude(
                pk=self.instance.pk
            )

        if queryset.exists():
            raise serializers.ValidationError(
                "A category with this slug already exists."
            )

        return value

    def validate_image(self, image):
        if not image:
            return image

        if image.size > 5 * 1024 * 1024:
            raise serializers.ValidationError(
                "Category image size cannot exceed 5 MB."
            )

        from PIL import Image, UnidentifiedImageError

        try:
            image.seek(0)
            with Image.open(image) as img:
                img.verify()
                img_format = (img.format or "").upper()
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError):
            raise serializers.ValidationError("Upload a valid image file.")
        finally:
            image.seek(0)

        if img_format not in {"JPEG", "PNG", "WEBP"}:
            raise serializers.ValidationError(
                "Unsupported image format. Allowed formats: JPEG, PNG, WEBP."
            )

        return image

    def validate(self, attrs):
        if (
            attrs.get("remove_image", False)
            and attrs.get("image")
        ):
            raise serializers.ValidationError({
                "image": (
                    "Upload a new image or remove the existing image, "
                    "not both."
                )
            })

        return attrs

    def create(self, validated_data):
        validated_data.pop("remove_image", False)

        try:
            return super().create(validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                "A category with this name or slug already exists."
            ) from exc

    def update(self, instance, validated_data):
        remove_image = validated_data.pop(
            "remove_image",
            False,
        )

        old_image = instance.image
        new_image_uploaded = "image" in validated_data

        if remove_image:
            instance.image = None

        try:
            updated_instance = super().update(
                instance,
                validated_data,
            )
        except IntegrityError as exc:
            raise serializers.ValidationError(
                "A category with this name or slug already exists."
            ) from exc

        if (
            old_image
            and (remove_image or new_image_uploaded)
            and (
                not updated_instance.image
                or old_image.name != updated_instance.image.name
            )
        ):
            old_image.delete(save=False)

        return updated_instance
