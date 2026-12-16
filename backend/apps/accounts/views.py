import logging
from smtplib import SMTPException

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status, serializers, generics
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from django.conf import settings
from .models import User, EmailOTP
from django.middleware.csrf import get_token
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from .authentication import CookieJWTAuthentication
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework.filters import SearchFilter
from rest_framework.pagination import PageNumberPagination
from django.shortcuts import get_object_or_404
from django.db import transaction
from django.db.models.deletion import ProtectedError

from django.core.mail import send_mail
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.utils.encoding import force_bytes, force_str

from .serializers import (
    UserRegistrationSerializer, 
    EmailOTPRequestSerializer,
    EmailOTPVerifySerializer,
    CurrentUserSerializer,
    AdminUserListSerializer,
    GoogleLoginSerializer,
    CookieTokenObtainPairSerializer,
    ForgotPasswordSerializer,
    ResetPasswordSerializer,
    ChangePasswordSerializer,
    EmailChangeOTPRequestSerializer,
    EmailChangeVerifySerializer,
    AdminUserDetailSerializer,
    AdminCustomerUpdateSerializer,
)

from .permissions import IsAdminRole

from .services import request_email_otp, verify_email_otp

logger = logging.getLogger(__name__)
# Create your views here.

#User Registration View
class UserRegistrationView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth_register"

    def post(self, request):
        serializer = UserRegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            {
                "message": "Registration successful.",
                "user": {
                    "id": user.id,
                    "username": user.username,
                    "email": user.email,
                    "email_verified": user.email_verified,
                    "role": user.role,
                },
            },
            status=status.HTTP_201_CREATED,
        )


#OTP Send View
class SendEmailOTPView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth_otp_send"

    def post(self, request):
        serializer = EmailOTPRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]

        try:
            result = request_email_otp(email)
        except DjangoValidationError as error:
            raise serializers.ValidationError({
                "email": error.messages
            })

        return Response(
            result,
            status=status.HTTP_200_OK,
        )
    
#verify the email otp view
class VerifyEmailOTPView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth_otp_verify"

    def post(self, request):
        serializer = EmailOTPVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        otp = serializer.validated_data["otp"]

        try:
            verify_email_otp(email, otp)
        except DjangoValidationError as error:
            raise serializers.ValidationError({"otp": error.messages})

        return Response(
            {"message": "Email verified successfully."},
            status=status.HTTP_200_OK,
        )


class CurrentUserView(APIView):
    def get(self, request):
        serializer = CurrentUserSerializer(request.user)
        return Response(serializer.data, status=status.HTTP_200_OK)

#Google Login View 

class GoogleLoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_scope = "auth_google"

    def post(self, request):
        if request.headers.get("X-Requested-With") != "XmlHttpRequest":
            return Response(
                {"detail": "Invalid Google authentication request."},
                status=status.HTTP_403_FORBIDDEN,
            )

        CookieJWTAuthentication().enforce_csrf(request)

        serializer = GoogleLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        google_user = serializer.validated_data["code"]

        email = google_user["email"].strip().lower()
        google_sub = google_user["sub"]
        first_name = google_user.get("given_name", "")
        last_name = google_user.get("family_name", "")

        try:
            user = User.objects.filter(google_sub=google_sub).first()

            if not user:
                user = User.objects.filter(email__iexact=email).first()

            if user:
                # Prevent blocked users from logging in through Google.
                if not user.is_active:
                    return Response(
                        {
                            "detail": "Your account has been blocked. Please contact support."
                        },
                        status=status.HTTP_403_FORBIDDEN,
                    )

                if user.google_sub and user.google_sub != google_sub:
                    return Response(
                        {
                            "detail": "This account is linked to another Google account."
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                user.google_sub = google_sub
                user.email_verified = True

                if not user.first_name:
                    user.first_name = first_name

                if not user.last_name:
                    user.last_name = last_name

                user.save()

            else:
                user = User.objects.create_user(
                    username=f"google_{google_sub}",
                    email=email,
                    google_sub=google_sub,
                    first_name=first_name,
                    last_name=last_name,
                    email_verified=True,
                )

            # Generate JWT tokens
            refresh = RefreshToken.for_user(user)
            access = refresh.access_token

            # Prepare response
            response = Response(
                {
                    "message": "Google login successful.",
                    "user": {
                        "id": user.id,
                        "username": user.username,
                        "email": user.email,
                        "email_verified": user.email_verified,
                        "role": user.role,
                    },
                },
                status=status.HTTP_200_OK,
            )

            # Set access token cookie
            response.set_cookie(
                key=settings.AUTH_COOKIE_ACCESS,
                value=str(access),
                max_age=settings.AUTH_COOKIE_ACCESS_MAX_AGE,
                httponly=settings.AUTH_COOKIE_HTTP_ONLY,
                secure=settings.AUTH_COOKIE_SECURE,
                samesite=settings.AUTH_COOKIE_SAME_SITE,
                path="/",
            )

            # Set refresh token cookie
            response.set_cookie(
                key=settings.AUTH_COOKIE_REFRESH,
                value=str(refresh),
                max_age=settings.AUTH_COOKIE_REFRESH_MAX_AGE,
                httponly=settings.AUTH_COOKIE_HTTP_ONLY,
                secure=settings.AUTH_COOKIE_SECURE,
                samesite=settings.AUTH_COOKIE_SAME_SITE,
                path="/",
            )

            # Generate CSRF token
            get_token(request)

            return response

        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages)


# CSRF Cookie View
class CSRFCookieView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        get_token(request)

        return Response(
            {"message": "CSRF cookie set successfully."},
            status=status.HTTP_200_OK,
        )

#Cookie based JWT Login
class CookieTokenObtainPairView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_scope = "auth_login"

    def handle_exception(self, exc):
        response = super().handle_exception(exc)
        if isinstance(exc, AuthenticationFailed) and response is not None:
            response.status_code = status.HTTP_401_UNAUTHORIZED
        return response

    def post(self, request):
        CookieJWTAuthentication().enforce_csrf(request)
        serializer = CookieTokenObtainPairSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        get_token(request)

        access_token = serializer.validated_data["access"]
        refresh_token = serializer.validated_data["refresh"]
        user_data = serializer.validated_data["user"]

        response = Response(
            {
                "message":"Login Successful",
                "user":user_data,
            },
            status=status.HTTP_200_OK,
        )
        response.set_cookie(
            key=settings.AUTH_COOKIE_ACCESS,
            value=access_token,
            max_age=settings.AUTH_COOKIE_ACCESS_MAX_AGE,
            httponly=settings.AUTH_COOKIE_HTTP_ONLY,
            secure=settings.AUTH_COOKIE_SECURE,
            samesite=settings.AUTH_COOKIE_SAME_SITE,
            path="/",
        )
        response.set_cookie(
            key=settings.AUTH_COOKIE_REFRESH,
            value=refresh_token,
            max_age=settings.AUTH_COOKIE_REFRESH_MAX_AGE,
            httponly=settings.AUTH_COOKIE_HTTP_ONLY,
            secure=settings.AUTH_COOKIE_SECURE,
            samesite=settings.AUTH_COOKIE_SAME_SITE,
            path="/",
        )

        return response

def _clear_auth_cookies(response):
    """Remove JWT access and refresh cookies from the response."""
    response.delete_cookie(
        settings.AUTH_COOKIE_ACCESS,
        path="/",
        samesite=settings.AUTH_COOKIE_SAME_SITE,
    )
    response.delete_cookie(
        settings.AUTH_COOKIE_REFRESH,
        path="/",
        samesite=settings.AUTH_COOKIE_SAME_SITE,
    )
    return response


#Cookie based JWT refresh 
class CookieTokenRefreshView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_scope = "auth_token_refresh"

    def post(self, request):
        CookieJWTAuthentication().enforce_csrf(request)

        refresh_token = request.COOKIES.get(
            settings.AUTH_COOKIE_REFRESH
        )

        if not refresh_token:
            response = Response(
                {"detail": "Refresh token not found."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
            return _clear_auth_cookies(response)

        try:
            token = RefreshToken(refresh_token)
        except TokenError:
            response = Response(
                {"detail": "Invalid or expired refresh token."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
            return _clear_auth_cookies(response)

        user_id = token.get("user_id")
        user = User.objects.filter(id=user_id).first()
        if not user or not user.is_active:
            response = Response(
                {"detail": "User account is inactive or blocked."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
            return _clear_auth_cookies(response)

        serializer = TokenRefreshSerializer(
            data={"refresh": refresh_token}
        )
        try:
            serializer.is_valid(raise_exception=True)
        except (TokenError, AuthenticationFailed, serializers.ValidationError):
            response = Response(
                {"detail": "Invalid or expired refresh token."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
            return _clear_auth_cookies(response)

        access_token = serializer.validated_data["access"]
        new_refresh_token = serializer.validated_data.get("refresh")
        response = Response(
            {"message": "Token refreshed successfully."},
            status=status.HTTP_200_OK,
        )

        response.set_cookie(
            key=settings.AUTH_COOKIE_ACCESS,
            value=access_token,
            max_age=settings.AUTH_COOKIE_ACCESS_MAX_AGE,
            httponly=settings.AUTH_COOKIE_HTTP_ONLY,
            secure=settings.AUTH_COOKIE_SECURE,
            samesite=settings.AUTH_COOKIE_SAME_SITE,
            path="/",
        )

        if new_refresh_token:
            response.set_cookie(
                key=settings.AUTH_COOKIE_REFRESH,
                value=new_refresh_token,
                max_age=settings.AUTH_COOKIE_REFRESH_MAX_AGE,
                httponly=settings.AUTH_COOKIE_HTTP_ONLY,
                secure=settings.AUTH_COOKIE_SECURE,
                samesite=settings.AUTH_COOKIE_SAME_SITE,
                path="/",
            )

        return response

# Cookie based JWT Logout
class CookieLogoutView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        # Validate CSRF protection
        CookieJWTAuthentication().enforce_csrf(request)

        refresh_token = request.COOKIES.get(
            settings.AUTH_COOKIE_REFRESH
        )

        if refresh_token:
            try:
                # Blacklist the refresh token when present and valid
                token = RefreshToken(refresh_token)
                token.blacklist()
            except TokenError:
                pass

        response = Response(
            {"message": "Logout successful."},
            status=status.HTTP_200_OK,
        )

        # Always remove authentication cookies on logout
        return _clear_auth_cookies(response)


def _blacklist_user_refresh_tokens(user):
    for outstanding_token in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=outstanding_token)



# Forgot Password View
class ForgotPasswordView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_scope = "auth_password_reset_request"

    def post(self, request):
        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data["email"]

        user = User.objects.filter(
            email__iexact=email,
            is_active=True,
        ).first()

        if user:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)

            frontend_url = settings.FRONTEND_URL.rstrip("/")
            reset_link = (
                f"{frontend_url}/reset-password"
                f"?uid={uid}&token={token}"
            )

            try:
                send_mail(
                    subject="Reset Your Sneaks Password",
                    message=(
                        "We received a request to reset your Sneaks password.\n\n"
                        f"Use this link to reset your password:\n{reset_link}\n\n"
                        "If you did not request this, you can ignore this email."
                    ),
                    from_email=settings.DEFAULT_FROM_EMAIL,
                    recipient_list=[user.email],
                    fail_silently=False,
                )
            except (SMTPException, OSError) as exc:
                logger.warning(
                    "Password reset email delivery failed (%s).",
                    type(exc).__name__,
                )

        return Response(
            {
                "message": (
                    "If an account exists with this email, "
                    "a password reset link has been sent."
                )
            },
            status=status.HTTP_200_OK,
        )


# Reset Password View
class ResetPasswordView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_scope = "auth_password_reset_confirm"

    def post(self, request):
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        uid = serializer.validated_data["uid"]
        token = serializer.validated_data["token"]
        new_password = serializer.validated_data["new_password"]

        try:
            user_id = force_str(urlsafe_base64_decode(uid))
            user = User.objects.get(pk=user_id, is_active=True)
        except (
            ValueError,
            TypeError,
            OverflowError,
            User.DoesNotExist,
        ):
            return Response(
                {"detail": "Invalid or expired password reset link."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not default_token_generator.check_token(user, token):
            return Response(
                {"detail": "Invalid or expired password reset link."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as error:
            raise serializers.ValidationError({
                "new_password": error.messages
            })

        with transaction.atomic():
            user.set_password(new_password)
            user.save(update_fields=["password"])
            _blacklist_user_refresh_tokens(user)

        response = Response(
            {"message": "Password has been reset successfully."},
            status=status.HTTP_200_OK,
        )
        return _clear_auth_cookies(response)

# change password
class ChangePasswordView(APIView):
    permission_classes =[IsAuthenticated]
    throttle_scope = "auth_change_password"

    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            request.user.set_password(
                serializer.validated_data["new_password"]
            )
            request.user.save(update_fields=["password"])
            _blacklist_user_refresh_tokens(request.user)

        response = Response(
            {"message": "Password changed successfully."},
            status=status.HTTP_200_OK,
        )
        return _clear_auth_cookies(response)


# Admin User Management
class AdminUserPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50

class AdminUserListView(generics.ListAPIView):
    serializer_class = AdminUserListSerializer
    permission_classes = [IsAdminRole]
    pagination_class = AdminUserPagination
    filter_backends = [SearchFilter]
    search_fields = [
        "username",
        "email",
        "phone_number",
        "first_name",
        "last_name",
    ]
    def get_queryset(self):
        queryset = User.objects.filter(
            role=User.Role.CUSTOMER,
            is_staff=False,
            is_superuser=False,
        )

        status_filter = self.request.query_params.get("status", "").strip().lower()
        if status_filter and status_filter != "all":
            if status_filter == "active":
                queryset = queryset.filter(is_active=True)
            elif status_filter == "blocked":
                queryset = queryset.filter(is_active=False)
            else:
                raise serializers.ValidationError(
                    {"status": "Invalid status filter. Use 'active', 'blocked', or 'all'."}
                )

        return queryset.order_by("-date_joined", "-id")


# Admin User Management - Customer Details
class AdminUserDetailView(generics.RetrieveAPIView):
    serializer_class = AdminUserDetailSerializer
    permission_classes = [IsAdminRole]
    lookup_field = "id"
    lookup_url_kwarg = "user_id"

    def get_queryset(self):
        return (
            User.objects.filter(
                role=User.Role.CUSTOMER,
                is_staff=False,
                is_superuser=False,
            )
            .select_related("customer_profiel")
            .prefetch_related("addresses")
        )

# Admin User Management - Block User
class AdminUserBlockView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, user_id):
        with transaction.atomic():
            user = get_object_or_404(
                User.objects.select_for_update(),
                id=user_id,
            )

            if user.id == request.user.id:
                return Response(
                    {"detail": "You cannot block your own account."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if user.role != "customer" or user.is_staff or user.is_superuser:
                return Response(
                    {"detail": "You cannot block an admin account."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            already_blocked = not user.is_active
            if user.is_active:
                user.is_active = False
                user.save(update_fields=["is_active"])

            _blacklist_user_refresh_tokens(user)

            if already_blocked:
                return Response(
                    {"message": "User is already blocked."},
                    status=status.HTTP_200_OK,
                )

        return Response(
            {"message": "User blocked successfully."},
            status=status.HTTP_200_OK,
        )


# Admin User Management - Unblock User
class AdminUserUnblockView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, user_id):
        user = get_object_or_404(User, id=user_id)

        if user.role != "customer" or user.is_staff or user.is_superuser:
            return Response(
                {"detail": "You cannot unblock an admin account."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if user.is_active:
            return Response(
                {"message": "User is already active."},
                status=status.HTTP_200_OK,
            )

        user.is_active = True
        user.save(update_fields=["is_active"])

        return Response(
            {"message": "User unblocked successfully."},
            status=status.HTTP_200_OK,
        )

# Admin Customer Update
class AdminUserUpdateView(generics.UpdateAPIView):
    serializer_class = AdminCustomerUpdateSerializer
    permission_classes = [IsAdminRole]
    lookup_field = "id"
    lookup_url_kwarg = "user_id"

    queryset = User.objects.filter(
        role=User.Role.CUSTOMER,
        is_staff=False,
        is_superuser=False,
    )

    # Admin User Management - Delete Customer
class AdminUserDeleteView(APIView):
    permission_classes = [IsAdminRole]

    def delete(self, request, user_id):

        try:
            with transaction.atomic():

                user = get_object_or_404(
                    User.objects.select_for_update(),
                    id=user_id,
                    role=User.Role.CUSTOMER,
                )

                # Prevent deleting admin accounts
                if user.is_staff or user.is_superuser:
                    return Response(
                        {"detail": "You cannot delete an admin account."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                # Prevent deleting the logged-in account
                if user.id == request.user.id:
                    return Response(
                        {"detail": "You cannot delete your own account."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                # Capture profile image information before deletion
                profile = getattr(user, "customer_profiel", None)

                image_name = None
                image_storage = None

                if profile and profile.profile_image:
                    image_name = profile.profile_image.name
                    image_storage = profile.profile_image.storage

                # Remove OTP records associated with this email
                if user.email:
                    EmailOTP.objects.filter(
                        email__iexact=user.email
                    ).delete()

                # Delete customer account and CASCADE-related records
                user.delete()

                # Delete stored profile image after database commit
                if image_name and image_storage:
                    transaction.on_commit(
                        lambda: image_storage.delete(image_name)
                    )

        except ProtectedError:
            return Response(
                {
                    "detail": (
                        "This customer cannot be deleted because "
                        "other records depend on this account."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )

        return Response(
            {"message": "Customer account deleted successfully."},
            status=status.HTTP_200_OK,
        )



class CheckUsernameAvailabilityView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth_otp_send"

    def get(self, request):
        username = (request.query_params.get("username") or "").strip().lower()
        if not username:
            raise serializers.ValidationError({"username": "Username is required."})
        if len(username) < 3 or len(username) > 30:
            raise serializers.ValidationError({"username": "Username must be between 3 and 30 characters."})

        available = not User.objects.filter(username__iexact=username).exists()
        return Response({"available": available}, status=status.HTTP_200_OK)


class RequestEmailChangeOTPView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "auth_otp_send"

    def post(self, request):
        serializer = EmailChangeOTPRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        current_password = serializer.validated_data["current_password"]
        if not request.user.has_usable_password() or not request.user.check_password(current_password):
            raise serializers.ValidationError(
                {"current_password": "Current password is incorrect."}
            )

        new_email = serializer.validated_data["new_email"]
        current_email = (request.user.email or "").strip().lower()
        if new_email == current_email:
            raise serializers.ValidationError(
                {"new_email": "New email must be different from your current email."}
            )

        neutral_message = "If this email address is available, a verification OTP has been sent."

        if User.objects.filter(email__iexact=new_email).exclude(pk=request.user.pk).exists():
            return Response({"message": neutral_message}, status=status.HTTP_200_OK)

        try:
            request_email_otp(new_email)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"new_email": exc.messages})
        except (SMTPException, OSError):
            logger.exception("Failed sending email change OTP to %s", new_email)
            return Response(
                {"detail": "Unable to send verification OTP right now. Please try again later."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response({"message": neutral_message}, status=status.HTTP_200_OK)


class ConfirmEmailChangeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "auth_otp_verify"

    def post(self, request):
        serializer = EmailChangeVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        new_email = serializer.validated_data["new_email"]
        otp = serializer.validated_data["otp"]
        current_password = serializer.validated_data["current_password"]

        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=request.user.pk)
            if not user.has_usable_password() or not user.check_password(current_password):
                raise serializers.ValidationError(
                    {"current_password": "Current password is incorrect."}
                )

            current_email = (user.email or "").strip().lower()

            if new_email == current_email:
                raise serializers.ValidationError(
                    {"new_email": "New email must be different from your current email."}
                )

            if User.objects.filter(email__iexact=new_email).exclude(pk=user.pk).exists():
                raise serializers.ValidationError(
                    {"detail": "Unable to verify and update email address."}
                )

            try:
                verify_email_otp(new_email, otp)
            except DjangoValidationError as exc:
                raise serializers.ValidationError({"otp": exc.messages})

            otp_record = (
                EmailOTP.objects.select_for_update()
                .filter(email=new_email, is_verified=True, is_used=False)
                .order_by("-created_at")
                .first()
            )
            if otp_record:
                otp_record.is_used = True
                otp_record.save(update_fields=["is_used"])

            user.email = new_email
            user.email_verified = True
            user.save(update_fields=["email", "email_verified", "updated_at"])
            _blacklist_user_refresh_tokens(user)

        response = Response(
            {
                "message": "Email address updated successfully. Please log in again.",
                "email": user.email,
            },
            status=status.HTTP_200_OK,
        )
        _clear_auth_cookies(response)
        return response
