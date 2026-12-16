from django.core.exceptions import ValidationError
from django.core.exceptions import ValidationError as DjangoValidationError
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from django.core.validators import RegexValidator
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from django.contrib.auth.tokens import PasswordResetTokenGenerator

from .validators import validate_human_name, validate_phone_number


from apps.customers.models import CustomerProfile
from apps.customers.serializers import AddressSerializer

from datetime import timedelta
from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import User, EmailOTP
from .services import (
    exchange_google_authorization_code,
    is_email_verified_for_registration,
)

#User Registration 
class UserRegistrationSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(
        write_only=True,
        max_length=301,
    )

    username = serializers.CharField(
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

    email = serializers.EmailField(required=True)

    password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        validators=[validate_password],
    )

    confirm_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    class Meta:
        model = User
        fields = [
            "full_name",
            "username",
            "email",
            "password",
            "confirm_password",
        ]

    def validate_full_name(self, value):
        try:
            cleaned = validate_human_name(
                value,
                field_label="Full name",
                min_length=2,
                max_length=301,
                allow_blank=False,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

        parts = cleaned.split()
        first_name = parts[0]
        last_name = " ".join(parts[1:])

        if len(first_name) > 150 or len(last_name) > 150:
            raise serializers.ValidationError(
                "First name and last name must not exceed 150 characters each."
            )

        return cleaned

    def validate_username(self, value):
        return value.strip().lower()

    def validate_email(self, value):
        return value.strip().lower()

    def validate(self, attrs):
        if attrs["password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({
                "confirm_password": "Passwords do not match."
            })

        email = attrs["email"]
        username = attrs["username"]

        if not is_email_verified_for_registration(email):
            raise serializers.ValidationError({
                "email": (
                    "Email verification is required or "
                    "the registration window has expired."
                )
            })

        if User.objects.filter(username__iexact=username).exists():
            raise serializers.ValidationError({
                "username": "This username is already taken."
            })

        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError({
                "email": "An account with this email already exists."
            })

        return attrs

    def create(self, validated_data):
        validated_data.pop("confirm_password")

        full_name = validated_data.pop("full_name")
        name_parts = full_name.split()

        validated_data["first_name"] = name_parts[0]
        validated_data["last_name"] = " ".join(name_parts[1:])

        email = validated_data["email"]
        now = timezone.now()

        try:
            with transaction.atomic():
                otp_record = (
                    EmailOTP.objects.select_for_update()
                    .filter(email=email)
                    .order_by("-created_at")
                    .first()
                )

                if (
                    not otp_record
                    or not otp_record.is_verified
                    or otp_record.is_used
                    or not otp_record.verified_at
                ):
                    raise serializers.ValidationError({
                        "email": "Valid email verification is required."
                    })

                registration_expires_at = (
                    otp_record.verified_at + timedelta(minutes=10)
                )

                if now >= registration_expires_at:
                    raise serializers.ValidationError({
                        "email": "Registration window has expired."
                    })

                validated_data["email_verified"] = True

                user = User.objects.create_user(**validated_data)

                otp_record.is_used = True
                otp_record.save(update_fields=["is_used"])

                return user
        except IntegrityError as exc:
            raise serializers.ValidationError(
                "An account with this username or email already exists."
            ) from exc


#Email Send OTP
class EmailOTPRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        return value.strip().lower()


#Email OTP Verification
class EmailOTPVerifySerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(
        min_length=6,
        max_length=6,
        trim_whitespace=True,
    )

    def validate_email(self, value):
        return value.strip().lower()

    def validate_otp(self, value):
        if not value.isdigit():
            raise serializers.ValidationError(
                "OTP must contain exactly 6 digits."
            )

        return value

#Current User
class CurrentUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "phone_number",
            "email_verified",
            "phone_verified",
            "role",
        ]
        read_only_fields = fields

#Admin user list 
class AdminUserListSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "id", 
            "username",
            "email",
            'phone_number',
            "first_name",
            "last_name",
            "role",
            'is_active',
            'date_joined',
        ]
        read_only_fields = fields

#google authentication serializer
class GoogleLoginSerializer(serializers.Serializer):
    code = serializers.CharField(
        write_only=True,
        trim_whitespace=True,
    )

    def validate_code(self, value):
        try:
            return exchange_google_authorization_code(value)
        except ValidationError as error:
            raise serializers.ValidationError(error.messages)


#Cookie based JWT Login
class CookieTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        data = super().validate(attrs)

        return{
            "user": CurrentUserSerializer(self.user).data,
            "refresh": data["refresh"],
            "access": data["access"],
        }



# Forgot Password
class ForgotPasswordSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        return value.strip().lower()


# Reset Password
class ResetPasswordSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        validators=[validate_password],
    )
    confirm_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    def validate(self, attrs):
        if attrs["new_password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({
                "confirm_password": "Passwords do not match."
            })

        return attrs


# Change Password
class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    new_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    confirm_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    def validate_current_password(self, value):
        user = self.context["request"].user

        if not user.check_password(value):
            raise serializers.ValidationError(
                "Current password is incorrect."
            )

        return value

    def validate_new_password(self, value):
        user = self.context["request"].user

        try:
            validate_password(value, user=user)
        except ValidationError as error:
            raise serializers.ValidationError(error.messages)

        return value

    def validate(self, attrs):
        if attrs["new_password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({
                "confirm_password": "Passwords do not match."
            })

        if attrs["current_password"] == attrs["new_password"]:
            raise serializers.ValidationError({
                "new_password": (
                    "New password must be different from current password."
                )
            })

        return attrs


# Admin Customer Profile Serializer
class AdminCustomerProfileSerializer(serializers.ModelSerializer):

    class Meta:
        model = CustomerProfile
        fields = [
            "id",
            "profile_image",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

# Admin User Detail Serializer
class AdminUserDetailSerializer(serializers.ModelSerializer):

    profile = serializers.SerializerMethodField()

    addresses = AddressSerializer(
        many=True,
        read_only=True,
    )

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "first_name",
            "last_name",
            "email",
            "phone_number",
            "role",
            "email_verified",
            "phone_verified",
            "is_active",
            "date_joined",
            "created_at",
            "updated_at",
            "profile",
            "addresses",
        ]
        read_only_fields = fields

    def get_profile(self, obj):
        try:
            profile = obj.customer_profiel
        except CustomerProfile.DoesNotExist:
            return None

        return AdminCustomerProfileSerializer(profile).data

# Admin Customer Update Serializer

class AdminCustomerUpdateSerializer(serializers.ModelSerializer):
    username = serializers.CharField(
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

    class Meta:
        model = User
        fields = [
            "username",
            "first_name",
            "last_name",
            "email",
            "phone_number",
        ]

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
            queryset = queryset.exclude(pk=self.instance.pk)

        if queryset.exists():
            raise serializers.ValidationError(
                "This username is already taken."
            )

        return username

    def validate_email(self, value):
        email = value.strip().lower()

        queryset = User.objects.filter(email__iexact=email)

        if self.instance:
            queryset = queryset.exclude(pk=self.instance.pk)

        if queryset.exists():
            raise serializers.ValidationError(
                "An account with this email already exists."
            )

        return email

    def validate_phone_number(self, value):
        if value is None:
            return None

        try:
            phone = validate_phone_number(value, required=False)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

        if not phone:
            return None

        queryset = User.objects.filter(phone_number=phone)
        if self.instance:
            queryset = queryset.exclude(pk=self.instance.pk)

        if queryset.exists():
            raise serializers.ValidationError(
                "An account with this phone number already exists."
            )

        return phone

    def update(self, instance, validated_data):
        old_email = (instance.email or "").strip().lower()
        old_phone = instance.phone_number

        if "email" in validated_data:
            new_email = (validated_data["email"] or "").strip().lower()
            if new_email != old_email:
                validated_data["email_verified"] = False

        if "phone_number" in validated_data:
            if validated_data["phone_number"] != old_phone:
                validated_data["phone_verified"] = False

        try:
            with transaction.atomic():
                return super().update(instance, validated_data)
        except IntegrityError as exc:
            raise serializers.ValidationError(
                "A customer with this username, email, or phone number already exists."
            ) from exc



class EmailChangeOTPRequestSerializer(serializers.Serializer):
    new_email = serializers.EmailField()
    current_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    def validate_new_email(self, value):
        return value.strip().lower()


class EmailChangeVerifySerializer(serializers.Serializer):
    new_email = serializers.EmailField()
    otp = serializers.CharField(min_length=6, max_length=6)
    current_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    def validate_new_email(self, value):
        return value.strip().lower()

    def validate_otp(self, value):
        cleaned = value.strip()
        if not cleaned.isdigit() or len(cleaned) != 6:
            raise serializers.ValidationError("OTP must be a 6-digit number.")
        return cleaned
