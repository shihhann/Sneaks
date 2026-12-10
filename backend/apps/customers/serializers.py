
from PIL import Image, UnidentifiedImageError

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from rest_framework import serializers

from .models import CustomerProfile, Address

User = get_user_model()


class CustomerProfileSerializer(serializers.ModelSerializer):
    first_name = serializers.CharField(
        source="user.first_name",
        required=False,
        allow_blank=True,
        max_length=150,
    )
    last_name = serializers.CharField(
        source="user.last_name",
        required=False,
        allow_blank=True,
        max_length=150,
    )
    username = serializers.CharField(
        source="user.username",
        read_only=True,
    )
    email = serializers.EmailField(
        source="user.email",
        read_only=True,
    )
    phone_number = serializers.CharField(
        source="user.phone_number",
        read_only=True,
        allow_null=True,
    )
    email_verified = serializers.BooleanField(
        source="user.email_verified",
        read_only=True,
    )
    phone_verified = serializers.BooleanField(
        source="user.phone_verified",
        read_only=True,
    )

    remove_profile_image = serializers.BooleanField(
        write_only=True,
        required=False,
        default=False,
    )

    class Meta:
        model = CustomerProfile
        fields = [
            "id",
            "first_name",
            "last_name",
            "username",
            "email",
            "phone_number",
            "email_verified",
            "phone_verified",
            "profile_image",
            "remove_profile_image",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "username",
            "email",
            "phone_number",
            "email_verified",
            "phone_verified",
            "created_at",
            "updated_at",
        ]

    def validate_profile_image(self, image):
        if image is None:
            return None

        if image.size > 5 * 1024 * 1024:
            raise serializers.ValidationError(
                "Profile image size cannot exceed 5 MB."
            )

        try:
            image_file = Image.open(image)
            image_file.verify()

            if image_file.format not in ["JPEG", "PNG", "WEBP"]:
                raise serializers.ValidationError(
                    "Only JPEG, PNG, and WEBP images are allowed."
                )
        except (
            UnidentifiedImageError,
            Image.DecompressionBombError,
            OSError,
            SyntaxError,
        ):
            raise serializers.ValidationError(
                "Invalid image file."
            )
        finally:
            image.seek(0)

        return image

    def validate(self, attrs):
        if (
            attrs.get("remove_profile_image")
            and attrs.get("profile_image")
        ):
            raise serializers.ValidationError({
                "profile_image": (
                    "Upload an image or remove the existing image, "
                    "not both."
                )
            })

        return attrs

    def update(self, instance, validated_data):
        remove_image = validated_data.pop(
            "remove_profile_image",
            False,
        )

        user_data = validated_data.pop("user", {})
        user = instance.user

        for field, value in user_data.items():
            setattr(user, field, value)

        if user_data:
            user.save()

        if remove_image and instance.profile_image:
            instance.profile_image.delete(save=False)
            instance.profile_image = None

        return super().update(instance, validated_data)



class AddressSerializer(serializers.ModelSerializer):
    class Meta:
        model = Address
        fields = [
            "id",
            "full_name",
            "phone_number",
            "address_line_1",
            "address_line_2",
            "landmark",
            "city",
            "state",
            "postal_code",
            "country",
            "address_type",
            "is_default",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "created_at",
            "updated_at",
        ]

    def create(self, validated_data):
        user = self.context["request"].user
        is_default = validated_data.get("is_default", False)

        try:
            with transaction.atomic():
                if is_default:
                    User.objects.select_for_update().get(pk=user.pk)
                    Address.objects.filter(
                        user=user,
                        is_default=True,
                    ).update(is_default=False)

                return Address.objects.create(
                    user=user,
                    **validated_data,
                )
        except IntegrityError as exc:
            raise serializers.ValidationError(
                "Unable to save default address due to a concurrent update. Please try again."
            ) from exc

    def update(self, instance, validated_data):
        will_be_default = validated_data.get("is_default", instance.is_default)

        try:
            with transaction.atomic():
                if will_be_default:
                    User.objects.select_for_update().get(pk=instance.user_id)
                    Address.objects.filter(
                        user=instance.user,
                        is_default=True,
                    ).exclude(pk=instance.pk).update(is_default=False)

                return super().update(instance, validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                "Unable to update default address due to a concurrent update. Please try again."
            ) from exc
