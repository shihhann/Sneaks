
from PIL import Image, UnidentifiedImageError

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import RegexValidator
from django.db import IntegrityError, transaction
from rest_framework import serializers

from apps.accounts.validators import (
    validate_address_line,
    validate_human_name,
    validate_phone_number as validate_phone_value,
    validate_place_name,
    validate_postal_code as validate_postal_value,
)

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
        required=False,
        min_length=3,
        max_length=30,
        validators=[
            RegexValidator(
                regex=r"^(?!.*__)[A-Za-z][A-Za-z0-9_]*$",
                message=(
                    "Username must start with a letter and contain only "
                    "letters, numbers, and underscores. "
                    "Consecutive underscores are not allowed."
                ),
            )
        ],
    )
    email = serializers.EmailField(
        source="user.email",
        read_only=True,
    )
    phone_number = serializers.CharField(
        source="user.phone_number",
        required=False,
        allow_blank=True,
        allow_null=True,
        max_length=16,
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
            "email",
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

    def validate_first_name(self, value):
        try:
            return validate_human_name(
                value,
                field_label="First name",
                min_length=2,
                max_length=150,
                allow_blank=False,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_last_name(self, value):
        try:
            return validate_human_name(
                value,
                field_label="Last name",
                min_length=2,
                max_length=150,
                allow_blank=True,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_username(self, value):
        username = value.strip().lower()
        queryset = User.objects.filter(username__iexact=username)
        if self.instance:
            queryset = queryset.exclude(pk=self.instance.user_id)
        if queryset.exists():
            raise serializers.ValidationError("This username is already taken.")
        return username

    def validate_phone_number(self, value):
        if value is None:
            return None

        try:
            phone = validate_phone_value(value, required=False)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

        if not phone:
            return None

        queryset = User.objects.filter(phone_number=phone)
        if self.instance:
            queryset = queryset.exclude(pk=self.instance.user_id)

        if queryset.exists():
            raise serializers.ValidationError(
                "An account with this phone number already exists."
            )

        return phone

    def update(self, instance, validated_data):
        remove_image = validated_data.pop(
            "remove_profile_image",
            False,
        )

        user_data = validated_data.pop("user", {})
        user = instance.user
        old_phone = user.phone_number

        for field, value in user_data.items():
            setattr(user, field, value)

        if "phone_number" in user_data and user_data["phone_number"] != old_phone:
            user.phone_verified = False

        try:
            with transaction.atomic():
                if user_data:
                    user.save()

                if remove_image and instance.profile_image:
                    instance.profile_image.delete(save=False)
                    instance.profile_image = None

                return super().update(instance, validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                "A customer with this username or phone number already exists."
            ) from exc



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

    def validate_full_name(self, value):
        try:
            return validate_human_name(
                value,
                field_label="Full name",
                min_length=2,
                max_length=150,
                allow_blank=False,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_phone_number(self, value):
        try:
            return validate_phone_value(value, required=True)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_address_line_1(self, value):
        try:
            return validate_address_line(
                value,
                field_label="Address line 1",
                min_length=3,
                max_length=255,
                required=True,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_address_line_2(self, value):
        try:
            return validate_address_line(
                value,
                field_label="Address line 2",
                min_length=1,
                max_length=255,
                required=False,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_landmark(self, value):
        try:
            return validate_address_line(
                value,
                field_label="Landmark",
                min_length=2,
                max_length=150,
                required=False,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_city(self, value):
        try:
            return validate_place_name(value, field_label="City", min_length=2, max_length=100)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_state(self, value):
        try:
            return validate_place_name(value, field_label="State", min_length=2, max_length=100)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_country(self, value):
        try:
            return validate_place_name(value, field_label="Country", min_length=2, max_length=100)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate(self, attrs):
        country = attrs.get("country")
        if country is None:
            country = self.instance.country if self.instance else "India"

        postal_code = attrs.get("postal_code")
        if postal_code is None and self.instance is not None and "country" in attrs:
            postal_code = self.instance.postal_code

        if postal_code is not None:
            try:
                validated_postal = validate_postal_value(postal_code, country=country)
            except DjangoValidationError as exc:
                raise serializers.ValidationError({"postal_code": exc.messages[0]})
            if "postal_code" in attrs:
                attrs["postal_code"] = validated_postal

        return attrs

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
