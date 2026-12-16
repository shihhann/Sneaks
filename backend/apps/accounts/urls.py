from django.urls import path
from .views import (
    UserRegistrationView,
    SendEmailOTPView, 
    VerifyEmailOTPView,
    CurrentUserView,
    GoogleLoginView,
    CSRFCookieView,
    CookieTokenObtainPairView,
    CookieTokenRefreshView,
    CookieLogoutView,
    ForgotPasswordView,
    ResetPasswordView,
    ChangePasswordView,
    CheckUsernameAvailabilityView,
    RequestEmailChangeOTPView,
    ConfirmEmailChangeView,

    AdminUserListView,
    AdminUserDetailView,
    AdminUserUpdateView,
    AdminUserBlockView,
    AdminUserUnblockView,
    AdminUserDeleteView,
)


urlpatterns = [
    path('csrf/', CSRFCookieView.as_view(), name="csrf-cookie"),
    path('check-username/', CheckUsernameAvailabilityView.as_view(), name='check-username'),
    path('send-otp/', SendEmailOTPView.as_view(), name="send-email-otp"),
    path('verify-otp/', VerifyEmailOTPView.as_view(), name="verify-email-otp"),
    path('register/', UserRegistrationView.as_view(), name="user-registration"),
    path('me/', CurrentUserView.as_view(), name="current-user"),
    path("google/", GoogleLoginView.as_view(), name="google-login"),
    path("token/", CookieTokenObtainPairView.as_view(), name="token-obtain"),
    path("token/refresh/", CookieTokenRefreshView.as_view(), name="token-refresh"),
    path("logout/", CookieLogoutView.as_view(), name="logout"),
    path('forgot-password/', ForgotPasswordView.as_view(), name='forgot-password'),
    path('reset-password/', ResetPasswordView.as_view(), name='reset-password'),
    path('change-password/', ChangePasswordView.as_view(), name='change-password'),
    path('change-email/request-otp/', RequestEmailChangeOTPView.as_view(), name='change-email-request-otp'),
    path('change-email/verify/', ConfirmEmailChangeView.as_view(), name='change-email-verify'),


    path('admin/users/', AdminUserListView.as_view(), name='admin-user-list'),
    path("admin/users/<int:user_id>/", AdminUserDetailView.as_view(), name="admin-user-detail",),
    path("admin/users/<int:user_id>/update/",AdminUserUpdateView.as_view(),name="admin-user-update",),
    path("admin/users/<int:user_id>/block/", AdminUserBlockView.as_view(),name="admin-user-block",),
    path("admin/users/<int:user_id>/unblock/",AdminUserUnblockView.as_view(), name="admin-user-unblock",),
    path("admin/users/<int:user_id>/delete/", AdminUserDeleteView.as_view(), name="admin-user-delete",),
]