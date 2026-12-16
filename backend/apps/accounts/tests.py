from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient, APITestCase
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework_simplejwt.tokens import RefreshToken

User = get_user_model()


class BlockedUserJWTRefreshTests(APITestCase):
    def setUp(self):
        self.customer = User.objects.create_user(
            username="customer1",
            email="customer1@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )
        self.admin = User.objects.create_user(
            username="admin1",
            email="admin1@example.com",
            password="StrongPassword123!",
            role=User.Role.ADMIN,
            is_staff=True,
            email_verified=True,
        )

    def _login_customer(self):
        client = APIClient()
        response = client.post(
            "/api/auth/token/",
            {
                "username": "customer1",
                "password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return client

    def _admin_client(self):
        client = APIClient()
        client.force_authenticate(user=self.admin)
        return client

    def test_active_user_can_refresh_token(self):
        client = self._login_customer()

        response = client.post("/api/auth/token/refresh/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["message"],
            "Token refreshed successfully.",
        )
        self.assertIn(settings.AUTH_COOKIE_ACCESS, response.cookies)
        self.assertTrue(response.cookies[settings.AUTH_COOKIE_ACCESS].value)

    def test_blocked_user_cannot_refresh_and_cookies_are_cleared(self):
        client = self._login_customer()
        old_refresh = client.cookies[settings.AUTH_COOKIE_REFRESH].value

        # Simulate inactive user even if token wasn't blacklisted directly
        self.customer.is_active = False
        self.customer.save(update_fields=["is_active"])

        client.cookies[settings.AUTH_COOKIE_REFRESH] = old_refresh
        response = client.post("/api/auth/token/refresh/")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            response.cookies[settings.AUTH_COOKIE_ACCESS].value,
            "",
        )
        self.assertEqual(
            response.cookies[settings.AUTH_COOKIE_REFRESH].value,
            "",
        )

    def test_existing_refresh_token_becomes_blacklisted_after_blocking(self):
        client = self._login_customer()
        old_refresh = client.cookies[settings.AUTH_COOKIE_REFRESH].value
        jti = RefreshToken(old_refresh)["jti"]

        admin_client = self._admin_client()
        block_response = admin_client.post(
            f"/api/auth/admin/users/{self.customer.id}/block/"
        )
        self.assertEqual(block_response.status_code, status.HTTP_200_OK)

        self.customer.refresh_from_db()
        self.assertFalse(self.customer.is_active)

        outstanding = OutstandingToken.objects.get(jti=jti)
        self.assertTrue(
            BlacklistedToken.objects.filter(token=outstanding).exists()
        )

        refresh_response = client.post("/api/auth/token/refresh/")
        self.assertEqual(
            refresh_response.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            refresh_response.cookies[settings.AUTH_COOKIE_ACCESS].value,
            "",
        )
        self.assertEqual(
            refresh_response.cookies[settings.AUTH_COOKIE_REFRESH].value,
            "",
        )

    def test_unblocking_does_not_restore_old_refresh_tokens(self):
        client = self._login_customer()
        old_refresh = client.cookies[settings.AUTH_COOKIE_REFRESH].value

        admin_client = self._admin_client()
        block_response = admin_client.post(
            f"/api/auth/admin/users/{self.customer.id}/block/"
        )
        self.assertEqual(block_response.status_code, status.HTTP_200_OK)

        unblock_response = admin_client.post(
            f"/api/auth/admin/users/{self.customer.id}/unblock/"
        )
        self.assertEqual(unblock_response.status_code, status.HTTP_200_OK)

        self.customer.refresh_from_db()
        self.assertTrue(self.customer.is_active)

        # Old refresh token issued before blocking must remain invalid
        client.cookies[settings.AUTH_COOKIE_REFRESH] = old_refresh
        refresh_response = client.post("/api/auth/token/refresh/")
        self.assertEqual(
            refresh_response.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            refresh_response.cookies[settings.AUTH_COOKIE_REFRESH].value,
            "",
        )

    def test_admin_cannot_block_self(self):
        admin_client = self._admin_client()

        response = admin_client.post(
            f"/api/auth/admin/users/{self.admin.id}/block/"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["detail"],
            "You cannot block your own account.",
        )
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_active)

    def test_missing_refresh_token_returns_401_and_clears_cookies(self):
        client = APIClient()
        client.cookies[settings.AUTH_COOKIE_ACCESS] = "stale-access-token"

        response = client.post("/api/auth/token/refresh/")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            response.cookies[settings.AUTH_COOKIE_ACCESS].value,
            "",
        )
        self.assertEqual(
            response.cookies[settings.AUTH_COOKIE_REFRESH].value,
            "",
        )

    def test_invalid_refresh_token_returns_401_and_clears_cookies(self):
        client = APIClient()
        client.cookies[settings.AUTH_COOKIE_REFRESH] = "not.a.valid.jwt"

        response = client.post("/api/auth/token/refresh/")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            response.cookies[settings.AUTH_COOKIE_ACCESS].value,
            "",
        )
        self.assertEqual(
            response.cookies[settings.AUTH_COOKIE_REFRESH].value,
            "",
        )

    def test_expired_refresh_token_returns_401_and_clears_cookies(self):
        token = RefreshToken.for_user(self.customer)
        token.set_exp(lifetime=-timedelta(minutes=5))

        client = APIClient()
        client.cookies[settings.AUTH_COOKIE_REFRESH] = str(token)

        response = client.post("/api/auth/token/refresh/")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            response.cookies[settings.AUTH_COOKIE_ACCESS].value,
            "",
        )
        self.assertEqual(
            response.cookies[settings.AUTH_COOKIE_REFRESH].value,
            "",
        )

    def test_blacklisted_refresh_token_returns_401_and_clears_cookies(self):
        client = self._login_customer()
        refresh_token = client.cookies[settings.AUTH_COOKIE_REFRESH].value
        RefreshToken(refresh_token).blacklist()

        response = client.post("/api/auth/token/refresh/")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            response.cookies[settings.AUTH_COOKIE_ACCESS].value,
            "",
        )
        self.assertEqual(
            response.cookies[settings.AUTH_COOKIE_REFRESH].value,
            "",
        )


class AdminSuperuserProtectionTests(APITestCase):
    """SEC-01: Ordinary admins cannot list, view, or update staff/superuser accounts."""

    def setUp(self):
        self.customer = User.objects.create_user(
            username="sec01_cust",
            email="sec01_cust@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )
        self.admin = User.objects.create_user(
            username="sec01_admin",
            email="sec01_admin@example.com",
            password="StrongPassword123!",
            role=User.Role.ADMIN,
            is_staff=True,
            email_verified=True,
        )
        self.superuser = User.objects.create_superuser(
            username="sec01_super",
            email="sec01_super@example.com",
            password="StrongPassword123!",
        )

    def test_ordinary_admin_cannot_list_retrieve_or_update_superuser(self):
        client = APIClient()
        client.force_authenticate(user=self.admin)

        list_res = client.get("/api/auth/admin/users/")
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        listed_ids = [item["id"] for item in list_res.data["results"]]
        self.assertIn(self.customer.id, listed_ids)
        self.assertNotIn(self.superuser.id, listed_ids)

        detail_res = client.get(f"/api/auth/admin/users/{self.superuser.id}/")
        self.assertEqual(detail_res.status_code, status.HTTP_404_NOT_FOUND)

        update_res = client.patch(
            f"/api/auth/admin/users/{self.superuser.id}/update/",
            {"email": "attacker@example.com"},
            format="json",
        )
        self.assertEqual(update_res.status_code, status.HTTP_404_NOT_FOUND)
        self.superuser.refresh_from_db()
        self.assertEqual(self.superuser.email, "sec01_super@example.com")

    def test_legitimate_admin_can_view_and_update_customer_and_customer_denied(self):
        cust_client = APIClient()
        cust_client.force_authenticate(user=self.customer)
        self.assertEqual(
            cust_client.get("/api/auth/admin/users/").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        admin_client = APIClient()
        admin_client.force_authenticate(user=self.admin)
        detail_res = admin_client.get(f"/api/auth/admin/users/{self.customer.id}/")
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)

        update_res = admin_client.patch(
            f"/api/auth/admin/users/{self.customer.id}/update/",
            {"first_name": "Updated"},
            format="json",
        )
        self.assertEqual(update_res.status_code, status.HTTP_200_OK)
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.first_name, "Updated")


class PasswordChangeResetTokenInvalidationTests(APITestCase):
    """SEC-04: Password reset & change blacklist refresh tokens and clear cookies."""

    def setUp(self):
        self.user = User.objects.create_user(
            username="sec04_user",
            email="sec04_user@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )
        self.other_user = User.objects.create_user(
            username="sec04_other",
            email="sec04_other@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )

    def _login(self, username):
        client = APIClient()
        res = client.post(
            "/api/auth/token/",
            {"username": username, "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        return client

    def test_password_reset_blacklists_user_tokens_only_and_clears_cookies(self):
        from django.contrib.auth.tokens import default_token_generator
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        user_client = self._login("sec04_user")
        other_client = self._login("sec04_other")

        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = default_token_generator.make_token(self.user)

        reset_res = user_client.post(
            "/api/auth/reset-password/",
            {
                "uid": uid,
                "token": token,
                "new_password": "NewStrongPassword123!",
                "confirm_password": "NewStrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(reset_res.status_code, status.HTTP_200_OK)
        self.assertEqual(reset_res.cookies[settings.AUTH_COOKIE_ACCESS].value, "")
        self.assertEqual(reset_res.cookies[settings.AUTH_COOKIE_REFRESH].value, "")

        refresh_res = user_client.post("/api/auth/token/refresh/")
        self.assertEqual(refresh_res.status_code, status.HTTP_401_UNAUTHORIZED)

        other_refresh = other_client.post("/api/auth/token/refresh/")
        self.assertEqual(other_refresh.status_code, status.HTTP_200_OK)

    def test_password_change_blacklists_tokens_and_clears_cookies(self):
        user_client = self._login("sec04_user")
        old_refresh = user_client.cookies[settings.AUTH_COOKIE_REFRESH].value

        change_res = user_client.post(
            "/api/auth/change-password/",
            {
                "current_password": "StrongPassword123!",
                "new_password": "ChangedStrongPass123!",
                "confirm_password": "ChangedStrongPass123!",
            },
            format="json",
        )
        self.assertEqual(change_res.status_code, status.HTTP_200_OK)
        self.assertEqual(change_res.cookies[settings.AUTH_COOKIE_ACCESS].value, "")
        self.assertEqual(change_res.cookies[settings.AUTH_COOKIE_REFRESH].value, "")

        verify_client = APIClient()
        verify_client.cookies[settings.AUTH_COOKIE_REFRESH] = old_refresh
        self.assertEqual(
            verify_client.post("/api/auth/token/refresh/").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )


class CookieLogoutHardeningTests(APITestCase):
    """SEC-07: Logout always clears cookies and enforces CSRF."""

    def setUp(self):
        self.user = User.objects.create_user(
            username="sec07_user",
            email="sec07_user@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )

    def test_logout_always_clears_cookies_across_token_states(self):
        c1 = APIClient()
        c1.cookies[settings.AUTH_COOKIE_ACCESS] = "stale-access"
        r1 = c1.post("/api/auth/logout/")
        self.assertEqual(r1.status_code, status.HTTP_200_OK)
        self.assertEqual(r1.cookies[settings.AUTH_COOKIE_ACCESS].value, "")
        self.assertEqual(r1.cookies[settings.AUTH_COOKIE_REFRESH].value, "")

        c2 = APIClient()
        c2.cookies[settings.AUTH_COOKIE_REFRESH] = "invalid.jwt.token"
        r2 = c2.post("/api/auth/logout/")
        self.assertEqual(r2.status_code, status.HTTP_200_OK)
        self.assertEqual(r2.cookies[settings.AUTH_COOKIE_ACCESS].value, "")
        self.assertEqual(r2.cookies[settings.AUTH_COOKIE_REFRESH].value, "")

        expired = RefreshToken.for_user(self.user)
        expired.set_exp(lifetime=-timedelta(minutes=5))
        c3 = APIClient()
        c3.cookies[settings.AUTH_COOKIE_REFRESH] = str(expired)
        r3 = c3.post("/api/auth/logout/")
        self.assertEqual(r3.status_code, status.HTTP_200_OK)
        self.assertEqual(r3.cookies[settings.AUTH_COOKIE_ACCESS].value, "")
        self.assertEqual(r3.cookies[settings.AUTH_COOKIE_REFRESH].value, "")

        valid = RefreshToken.for_user(self.user)
        c4 = APIClient()
        c4.cookies[settings.AUTH_COOKIE_REFRESH] = str(valid)
        r4 = c4.post("/api/auth/logout/")
        self.assertEqual(r4.status_code, status.HTTP_200_OK)
        self.assertTrue(BlacklistedToken.objects.filter(token__jti=valid["jti"]).exists())

        c5 = APIClient()
        c5.cookies[settings.AUTH_COOKIE_REFRESH] = str(valid)
        r5 = c5.post("/api/auth/logout/")
        self.assertEqual(r5.status_code, status.HTTP_200_OK)
        self.assertEqual(r5.cookies[settings.AUTH_COOKIE_ACCESS].value, "")
        self.assertEqual(r5.cookies[settings.AUTH_COOKIE_REFRESH].value, "")

    def test_logout_enforces_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        res = client.post("/api/auth/logout/")
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)


class AdminPublicCatalogBoundaryTests(APITestCase):
    """SEC-05: Unintended public catalog routes are removed from /api/admin/."""

    def setUp(self):
        self.admin = User.objects.create_user(
            username="sec05_admin",
            email="sec05_admin@example.com",
            password="StrongPassword123!",
            role=User.Role.ADMIN,
            is_staff=True,
            email_verified=True,
        )

    def test_public_routes_not_exposed_under_admin_prefix(self):
        for path in (
            "/api/admin/public/",
            "/api/admin/products/featured/",
            "/api/admin/products/new-arrivals/",
            "/api/admin/public/brands/",
        ):
            res = self.client.get(path)
            self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND, msg=path)

    def test_public_and_admin_catalog_routes_remain_intact(self):
        for path in (
            "/api/categories/",
            "/api/products/",
            "/api/products/featured/",
            "/api/products/new-arrivals/",
            "/api/brands/",
        ):
            res = self.client.get(path)
            self.assertEqual(res.status_code, status.HTTP_200_OK, msg=path)

        self.assertEqual(
            self.client.get("/api/admin/products/").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.get("/api/admin/categories/").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        admin_client = APIClient()
        admin_client.force_authenticate(user=self.admin)
        self.assertEqual(
            admin_client.get("/api/admin/products/").status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            admin_client.get("/api/admin/categories/").status_code,
            status.HTTP_200_OK,
        )


class ProductionSecurityConfigTests(APITestCase):
    """SEC-02: Environment-driven production configuration & same-origin checks."""

    def test_allowed_hosts_helper_enforces_prod_and_allows_dev_defaults(self):
        from django.core.exceptions import ImproperlyConfigured
        from config.settings import get_allowed_hosts

        self.assertEqual(
            get_allowed_hosts(debug=True, raw_hosts=[]),
            ["localhost", "127.0.0.1"],
        )
        self.assertEqual(
            get_allowed_hosts(debug=False, raw_hosts=["shop.example.com"]),
            ["shop.example.com"],
        )
        with self.assertRaises(ImproperlyConfigured):
            get_allowed_hosts(debug=False, raw_hosts=[])

    def test_same_origin_architecture_has_no_cors_and_defaults_are_safe(self):
        self.assertNotIn("corsheaders", settings.INSTALLED_APPS)
        self.assertNotIn("corsheaders.middleware.CorsMiddleware", settings.MIDDLEWARE)
        self.assertFalse(hasattr(settings, "CORS_ALLOW_ALL_ORIGINS"))
        self.assertTrue(settings.AUTH_COOKIE_HTTP_ONLY)
        self.assertTrue(settings.SESSION_COOKIE_HTTPONLY)
        self.assertEqual(settings.SECURE_HSTS_SECONDS, 0)
        self.assertFalse(settings.SECURE_HSTS_INCLUDE_SUBDOMAINS)
        self.assertFalse(settings.SECURE_HSTS_PRELOAD)

    def test_override_settings_production_security_flags(self):
        from django.test import override_settings

        with override_settings(
            DEBUG=False,
            ALLOWED_HOSTS=["your-domain.com"],
            CSRF_TRUSTED_ORIGINS=["https://your-domain.com"],
            CSRF_COOKIE_SECURE=True,
            SESSION_COOKIE_SECURE=True,
            SECURE_SSL_REDIRECT=True,
            SECURE_PROXY_SSL_HEADER=("HTTP_X_FORWARDED_PROTO", "https"),
            SECURE_HSTS_SECONDS=3600,
            SECURE_HSTS_INCLUDE_SUBDOMAINS=False,
            SECURE_HSTS_PRELOAD=False,
        ):
            from django.conf import settings as live_settings

            self.assertFalse(live_settings.DEBUG)
            self.assertEqual(live_settings.ALLOWED_HOSTS, ["your-domain.com"])
            self.assertEqual(live_settings.CSRF_TRUSTED_ORIGINS, ["https://your-domain.com"])
            self.assertTrue(live_settings.CSRF_COOKIE_SECURE)
            self.assertTrue(live_settings.SESSION_COOKIE_SECURE)
            self.assertTrue(live_settings.SECURE_SSL_REDIRECT)
            self.assertEqual(
                live_settings.SECURE_PROXY_SSL_HEADER,
                ("HTTP_X_FORWARDED_PROTO", "https"),
            )
            self.assertEqual(live_settings.SECURE_HSTS_SECONDS, 3600)
            self.assertFalse(live_settings.SECURE_HSTS_PRELOAD)


class AuthRateLimitingTests(APITestCase):
    """SEC-03: Auth endpoint throttling, identity isolation, and OTP preservation."""

    def setUp(self):
        from django.core.cache import cache

        cache.clear()
        self.user1 = User.objects.create_user(
            username="rl_user1",
            email="rl_user1@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )
        self.user2 = User.objects.create_user(
            username="rl_user2",
            email="rl_user2@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )

    def tearDown(self):
        from django.core.cache import cache

        cache.clear()

    def test_login_throttle_returns_429_ignores_untrusted_xff_and_isolates_by_ip(self):
        from django.test import override_settings

        with override_settings(TRUST_PROXY_IP_HEADERS=False):
            client = APIClient()
            for i in range(10):
                # Rotating X-Forwarded-For must NOT bypass IP throttling
                res = client.post(
                    "/api/auth/token/",
                    {"username": "rl_user1", "password": "WrongPassword!"},
                    format="json",
                    REMOTE_ADDR="10.0.0.1",
                    HTTP_X_FORWARDED_FOR=f"192.0.2.{i + 1}",
                )
                self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

            blocked = client.post(
                "/api/auth/token/",
                {"username": "rl_user1", "password": "StrongPassword123!"},
                format="json",
                REMOTE_ADDR="10.0.0.1",
            )
            self.assertEqual(blocked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

            # Different client IP still succeeds and sets HttpOnly cookies
            other_ip = client.post(
                "/api/auth/token/",
                {"username": "rl_user1", "password": "StrongPassword123!"},
                format="json",
                REMOTE_ADDR="10.0.0.2",
            )
            self.assertEqual(other_ip.status_code, status.HTTP_200_OK)
            self.assertIn(settings.AUTH_COOKIE_ACCESS, other_ip.cookies)
            self.assertIn(settings.AUTH_COOKIE_REFRESH, other_ip.cookies)

    def test_login_enforces_csrf_and_returns_403_without_csrf_token(self):
        csrf_client = APIClient(enforce_csrf_checks=True)
        res = csrf_client.post(
            "/api/auth/token/",
            {"username": "rl_user1", "password": "StrongPassword123!"},
            format="json",
            REMOTE_ADDR="10.0.0.9",
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_otp_send_preserves_cooldown_and_enforces_ip_throttle(self):
        from unittest.mock import patch

        client = APIClient()
        with patch("apps.accounts.services.send_otp_email"):
            first = client.post(
                "/api/auth/send-otp/",
                {"email": "new1@example.com"},
                format="json",
                REMOTE_ADDR="10.0.1.1",
            )
            self.assertEqual(first.status_code, status.HTTP_200_OK)

            # Same email within 60s still hits per-email cooldown (400)
            cooldown = client.post(
                "/api/auth/send-otp/",
                {"email": "new1@example.com"},
                format="json",
                REMOTE_ADDR="10.0.1.1",
            )
            self.assertEqual(cooldown.status_code, status.HTTP_400_BAD_REQUEST)

            for i in range(3):
                r = client.post(
                    "/api/auth/send-otp/",
                    {"email": f"new_{i + 2}@example.com"},
                    format="json",
                    REMOTE_ADDR="10.0.1.1",
                )
                self.assertEqual(r.status_code, status.HTTP_200_OK)

            throttled = client.post(
                "/api/auth/send-otp/",
                {"email": "new_6@example.com"},
                format="json",
                REMOTE_ADDR="10.0.1.1",
            )
            self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_otp_verify_preserves_five_attempts_and_enforces_throttle(self):
        from apps.accounts.services import create_email_otp

        create_email_otp("verify_rl@example.com")
        client = APIClient()
        for _ in range(5):
            r = client.post(
                "/api/auth/verify-otp/",
                {"email": "verify_rl@example.com", "otp": "000000"},
                format="json",
                REMOTE_ADDR="10.0.2.1",
            )
            self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)

        # 6th attempt hits 5-attempt OTP limit (400), up to 10th; 11th hits 429
        for _ in range(5):
            r = client.post(
                "/api/auth/verify-otp/",
                {"email": "verify_rl@example.com", "otp": "000000"},
                format="json",
                REMOTE_ADDR="10.0.2.1",
            )
            self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn("Maximum OTP attempts exceeded.", str(r.data))

        throttled = client.post(
            "/api/auth/verify-otp/",
            {"email": "verify_rl@example.com", "otp": "000000"},
            format="json",
            REMOTE_ADDR="10.0.2.1",
        )
        self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_forgot_and_reset_password_throttles(self):
        client = APIClient()
        for i in range(5):
            r = client.post(
                "/api/auth/forgot-password/",
                {"email": f"nobody{i}@example.com"},
                format="json",
                REMOTE_ADDR="10.0.3.1",
            )
            self.assertEqual(r.status_code, status.HTTP_200_OK)

        self.assertEqual(
            client.post(
                "/api/auth/forgot-password/",
                {"email": "nobody99@example.com"},
                format="json",
                REMOTE_ADDR="10.0.3.1",
            ).status_code,
            status.HTTP_429_TOO_MANY_REQUESTS,
        )

        for _ in range(10):
            r = client.post(
                "/api/auth/reset-password/",
                {
                    "uid": "invalid",
                    "token": "invalid",
                    "new_password": "NewStrongPassword123!",
                    "confirm_password": "NewStrongPassword123!",
                },
                format="json",
                REMOTE_ADDR="10.0.3.2",
            )
            self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)

        self.assertEqual(
            client.post(
                "/api/auth/reset-password/",
                {
                    "uid": "invalid",
                    "token": "invalid",
                    "new_password": "NewStrongPassword123!",
                    "confirm_password": "NewStrongPassword123!",
                },
                format="json",
                REMOTE_ADDR="10.0.3.2",
            ).status_code,
            status.HTTP_429_TOO_MANY_REQUESTS,
        )

    def test_change_password_throttle_is_isolated_by_user_id(self):
        c1 = APIClient()
        c1.force_authenticate(user=self.user1)
        for _ in range(10):
            r = c1.post(
                "/api/auth/change-password/",
                {
                    "current_password": "WrongPassword!",
                    "new_password": "NewStrongPassword123!",
                    "confirm_password": "NewStrongPassword123!",
                },
                format="json",
                REMOTE_ADDR="10.0.4.1",
            )
            self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)

        self.assertEqual(
            c1.post(
                "/api/auth/change-password/",
                {
                    "current_password": "WrongPassword!",
                    "new_password": "NewStrongPassword123!",
                    "confirm_password": "NewStrongPassword123!",
                },
                format="json",
                REMOTE_ADDR="10.0.4.1",
            ).status_code,
            status.HTTP_429_TOO_MANY_REQUESTS,
        )

        # Different user on the same IP is not throttled
        c2 = APIClient()
        c2.force_authenticate(user=self.user2)
        r2 = c2.post(
            "/api/auth/change-password/",
            {
                "current_password": "StrongPassword123!",
                "new_password": "NewStrongPassword123!",
                "confirm_password": "NewStrongPassword123!",
            },
            format="json",
            REMOTE_ADDR="10.0.4.1",
        )
        self.assertEqual(r2.status_code, status.HTTP_200_OK)

    def test_google_register_and_refresh_throttles(self):
        client = APIClient()
        for _ in range(15):
            r = client.post(
                "/api/auth/google/",
                {},
                format="json",
                REMOTE_ADDR="10.0.5.1",
            )
            self.assertEqual(r.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            client.post(
                "/api/auth/google/",
                {},
                format="json",
                REMOTE_ADDR="10.0.5.1",
            ).status_code,
            status.HTTP_429_TOO_MANY_REQUESTS,
        )

        for _ in range(10):
            r = client.post(
                "/api/auth/register/",
                {},
                format="json",
                REMOTE_ADDR="10.0.5.2",
            )
            self.assertEqual(r.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            client.post(
                "/api/auth/register/",
                {},
                format="json",
                REMOTE_ADDR="10.0.5.2",
            ).status_code,
            status.HTTP_429_TOO_MANY_REQUESTS,
        )

        for _ in range(30):
            r = client.post(
                "/api/auth/token/refresh/",
                {},
                format="json",
                REMOTE_ADDR="10.0.5.3",
            )
            self.assertEqual(r.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            client.post(
                "/api/auth/token/refresh/",
                {},
                format="json",
                REMOTE_ADDR="10.0.5.3",
            ).status_code,
            status.HTTP_429_TOO_MANY_REQUESTS,
        )


class SEC06AccountEnumerationTests(APITestCase):
    """SEC-06: Generic OTP/registration/forgot-password responses & SMTP handling."""

    def setUp(self):
        from django.core.cache import cache

        cache.clear()
        self.existing_user = User.objects.create_user(
            username="sec06_existing",
            email="sec06_existing@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )

    def tearDown(self):
        from django.core.cache import cache

        cache.clear()

    def test_send_otp_returns_generic_response_for_existing_and_new_emails(self):
        from unittest.mock import patch
        from apps.accounts.models import EmailOTP

        client = APIClient()
        with patch("apps.accounts.services.send_otp_email") as mock_send:
            existing_res = client.post(
                "/api/auth/send-otp/",
                {"email": "sec06_existing@example.com"},
                format="json",
                REMOTE_ADDR="10.10.0.1",
            )
            new_res = client.post(
                "/api/auth/send-otp/",
                {"email": "sec06_new@example.com"},
                format="json",
                REMOTE_ADDR="10.10.0.2",
            )

        self.assertEqual(existing_res.status_code, status.HTTP_200_OK)
        self.assertEqual(new_res.status_code, status.HTTP_200_OK)
        self.assertEqual(existing_res.data, new_res.data)
        self.assertEqual(
            EmailOTP.objects.filter(email="sec06_existing@example.com").count(),
            0,
        )
        self.assertEqual(mock_send.call_count, 1)
        self.assertEqual(mock_send.call_args[0][0], "sec06_new@example.com")

    def test_unverified_registration_does_not_leak_existing_username_or_email(self):
        client = APIClient()
        res = client.post(
            "/api/auth/register/",
            {
                "full_name": "Probe User",
                "username": "sec06_existing",
                "email": "sec06_existing@example.com",
                "password": "StrongPassword123!",
                "confirm_password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotIn("username", res.data)
        self.assertNotIn("already exists", str(res.data).lower())
        self.assertNotIn("already taken", str(res.data).lower())
        self.assertEqual(User.objects.filter(email="sec06_existing@example.com").count(), 1)

    def test_valid_otp_registration_still_succeeds(self):
        from unittest.mock import patch
        from apps.accounts.services import verify_email_otp

        client = APIClient()
        with patch("apps.accounts.services.send_otp_email") as mock_send:
            otp_res = client.post(
                "/api/auth/send-otp/",
                {"email": "sec06_fresh@example.com"},
                format="json",
            )
        self.assertEqual(otp_res.status_code, status.HTTP_200_OK)
        otp_code = mock_send.call_args[0][1]
        self.assertTrue(verify_email_otp("sec06_fresh@example.com", otp_code))

        reg_res = client.post(
            "/api/auth/register/",
            {
                "full_name": "Fresh Buyer",
                "username": "sec06_fresh_user",
                "email": "sec06_fresh@example.com",
                "password": "StrongPassword123!",
                "confirm_password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(reg_res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(User.objects.filter(email="sec06_fresh@example.com", email_verified=True).exists())

    def test_forgot_password_handles_smtp_error_without_500_or_secret_logs(self):
        from smtplib import SMTPException
        from unittest.mock import patch

        client = APIClient()
        with patch("apps.accounts.views.send_mail", side_effect=SMTPException("SMTP down")):
            with self.assertLogs("apps.accounts.views", level="WARNING") as logs:
                existing_res = client.post(
                    "/api/auth/forgot-password/",
                    {"email": "sec06_existing@example.com"},
                    format="json",
                    REMOTE_ADDR="10.10.1.1",
                )

        non_existing_res = client.post(
            "/api/auth/forgot-password/",
            {"email": "sec06_missing@example.com"},
            format="json",
            REMOTE_ADDR="10.10.1.2",
        )

        self.assertEqual(existing_res.status_code, status.HTTP_200_OK)
        self.assertEqual(non_existing_res.status_code, status.HTTP_200_OK)
        self.assertEqual(existing_res.data, non_existing_res.data)
        joined_logs = "\n".join(logs.output)
        self.assertIn("SMTPException", joined_logs)
        self.assertNotIn("sec06_existing@example.com", joined_logs)
        self.assertNotIn("reset-password", joined_logs)


class SEC08CustomerVerificationIntegrityTests(APITestCase):
    """SEC-08: Verification reset, blank/duplicate phone handling, and race safety."""

    def setUp(self):
        self.admin = User.objects.create_user(
            username="sec08_admin",
            email="sec08_admin@example.com",
            password="StrongPassword123!",
            role=User.Role.ADMIN,
            is_staff=True,
            email_verified=True,
        )
        self.customer1 = User.objects.create_user(
            username="sec08_cust1",
            email="sec08_cust1@example.com",
            phone_number="9876543210",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
            phone_verified=True,
        )
        self.customer2 = User.objects.create_user(
            username="sec08_cust2",
            email="sec08_cust2@example.com",
            phone_number="9876543211",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
            phone_verified=True,
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.admin)

    def test_unrelated_and_unchanged_fields_preserve_verification_flags(self):
        res = self.client.patch(
            f"/api/auth/admin/users/{self.customer1.id}/update/",
            {
                "first_name": "UpdatedName",
                "email": "sec08_cust1@example.com",
                "phone_number": "9876543210",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.customer1.refresh_from_db()
        self.assertTrue(self.customer1.email_verified)
        self.assertTrue(self.customer1.phone_verified)

    def test_email_and_phone_changes_reset_corresponding_verification_flags(self):
        res_email = self.client.patch(
            f"/api/auth/admin/users/{self.customer1.id}/update/",
            {"email": "sec08_cust1_new@example.com"},
            format="json",
        )
        self.assertEqual(res_email.status_code, status.HTTP_200_OK)
        self.customer1.refresh_from_db()
        self.assertFalse(self.customer1.email_verified)
        self.assertTrue(self.customer1.phone_verified)

        res_phone = self.client.patch(
            f"/api/auth/admin/users/{self.customer1.id}/update/",
            {"phone_number": "9876500000"},
            format="json",
        )
        self.assertEqual(res_phone.status_code, status.HTTP_200_OK)
        self.customer1.refresh_from_db()
        self.assertFalse(self.customer1.phone_verified)

    def test_blank_phone_normalizes_to_none_and_duplicate_phone_returns_400(self):
        res1 = self.client.patch(
            f"/api/auth/admin/users/{self.customer1.id}/update/",
            {"phone_number": ""},
            format="json",
        )
        res2 = self.client.patch(
            f"/api/auth/admin/users/{self.customer2.id}/update/",
            {"phone_number": "   "},
            format="json",
        )
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.customer1.refresh_from_db()
        self.customer2.refresh_from_db()
        self.assertIsNone(self.customer1.phone_number)
        self.assertIsNone(self.customer2.phone_number)

        self.client.patch(
            f"/api/auth/admin/users/{self.customer1.id}/update/",
            {"phone_number": "9999988888"},
            format="json",
        )
        dup_res = self.client.patch(
            f"/api/auth/admin/users/{self.customer2.id}/update/",
            {"phone_number": "9999988888"},
            format="json",
        )
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_concurrent_integrity_error_returns_400(self):
        from unittest.mock import patch
        from django.db import IntegrityError

        with patch.object(
            User,
            "save",
            side_effect=IntegrityError("duplicate key value"),
        ):
            res = self.client.patch(
                f"/api/auth/admin/users/{self.customer1.id}/update/",
                {"first_name": "Race"},
                format="json",
            )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)


class SEC11GoogleOAuthLoggingTests(APITestCase):
    """SEC-11: Google OAuth HTTP errors use safe structured logging without print()."""

    def test_exchange_google_code_logs_status_without_secrets_or_print(self):
        from io import BytesIO
        from unittest.mock import patch
        from urllib.error import HTTPError
        from django.core.exceptions import ValidationError as DjangoValidationError
        from apps.accounts.services import exchange_google_authorization_code

        raw_body = b'{"error":"invalid_grant","id_token":"secret_id_tok","client_secret":"top_secret"}'
        http_err = HTTPError(
            url="https://oauth2.googleapis.com/token",
            code=400,
            msg="Bad Request",
            hdrs=None,
            fp=BytesIO(raw_body),
        )

        with patch("apps.accounts.services.urlopen", side_effect=http_err):
            with patch("builtins.print") as mock_print:
                with self.assertLogs("apps.accounts.services", level="WARNING") as logs:
                    with self.assertRaises(DjangoValidationError):
                        exchange_google_authorization_code("secret_auth_code_123")

        mock_print.assert_not_called()
        joined_logs = "\n".join(logs.output)
        self.assertIn("400", joined_logs)
        self.assertNotIn("secret_id_tok", joined_logs)
        self.assertNotIn("top_secret", joined_logs)
        self.assertNotIn("secret_auth_code_123", joined_logs)
        self.assertIn("invalid_grant", joined_logs)



from unittest.mock import patch


class EmailChangeVerificationTests(APITestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="emailchg1",
            email="oldmail@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )
        self.other = User.objects.create_user(
            username="emailchg2",
            email="taken@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )
        self.client.force_authenticate(user=self.user)

    @patch("apps.accounts.services.send_otp_email")
    def test_email_change_request_and_verify_success_and_no_replay(self, mock_send):
        res_req = self.client.post(
            "/api/auth/change-email/request-otp/",
            {"new_email": "newmail@example.com", "current_password": "TestPassword123!"},
            format="json",
        )
        self.assertEqual(res_req.status_code, status.HTTP_200_OK)
        self.assertEqual(mock_send.call_count, 1)
        otp = mock_send.call_args[0][1]

        # Email must NOT be changed before verification
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "oldmail@example.com")

        # Invalid OTP rejected
        res_bad = self.client.post(
            "/api/auth/change-email/verify/",
            {"new_email": "newmail@example.com", "otp": "000000", "current_password": "TestPassword123!"},
            format="json",
        )
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "oldmail@example.com")

        # Valid OTP updates email
        res_ok = self.client.post(
            "/api/auth/change-email/verify/",
            {"new_email": "newmail@example.com", "otp": otp, "current_password": "TestPassword123!"},
            format="json",
        )
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "newmail@example.com")
        self.assertTrue(self.user.email_verified)

        # Replay of same OTP rejected
        res_replay = self.client.post(
            "/api/auth/change-email/verify/",
            {"new_email": "another@example.com", "otp": otp, "current_password": "TestPassword123!"},
            format="json",
        )
        self.assertEqual(res_replay.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("apps.accounts.services.send_otp_email")
    def test_email_change_prevents_enumeration_and_ownership_conflict(self, mock_send):
        from .models import EmailOTP

        res = self.client.post(
            "/api/auth/change-email/request-otp/",
            {"new_email": "taken@example.com", "current_password": "TestPassword123!"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        mock_send.assert_not_called()
        self.assertFalse(EmailOTP.objects.filter(email="taken@example.com").exists())


class GlobalExceptionHandlerTests(APITestCase):
    def test_unhandled_exception_does_not_leak_internal_details(self):
        from django.core.exceptions import ValidationError as DjangoValidationError
        from rest_framework.exceptions import PermissionDenied
        from config.exceptions import sneaks_exception_handler

        resp_500 = sneaks_exception_handler(RuntimeError("secret SQL details"), {"view": "test"})
        self.assertEqual(resp_500.status_code, status.HTTP_500_INTERNAL_SERVER_ERROR)
        self.assertEqual(
            resp_500.data,
            {"detail": "An unexpected error occurred. Please try again later."},
        )
        self.assertNotIn("secret SQL details", str(resp_500.data))

        resp_400 = sneaks_exception_handler(DjangoValidationError("Invalid value"), {"view": "test"})
        self.assertEqual(resp_400.status_code, status.HTTP_400_BAD_REQUEST)

        resp_403 = sneaks_exception_handler(PermissionDenied("Forbidden"), {"view": "test"})
        self.assertEqual(resp_403.status_code, status.HTTP_403_FORBIDDEN)



class AdminCustomerStatusFilterTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="custfiltadmin",
            email="custfiltadmin@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )
        self.active1 = User.objects.create_user(
            username="actcust1",
            email="actcust1@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
            is_active=True,
        )
        self.blocked1 = User.objects.create_user(
            username="blkcust1",
            email="blkcust1@example.com",
            password="TestPassword123!",
            role=User.Role.CUSTOMER,
            is_active=False,
        )

    def test_admin_customer_status_filter_and_permissions(self):
        self.client.force_authenticate(user=self.active1)
        res_unauth = self.client.get("/api/auth/admin/users/?status=blocked")
        self.assertEqual(res_unauth.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin)
        res_active = self.client.get("/api/auth/admin/users/?status=active")
        self.assertEqual(res_active.status_code, status.HTTP_200_OK)
        active_usernames = {row["username"] for row in res_active.data["results"]}
        self.assertIn("actcust1", active_usernames)
        self.assertNotIn("blkcust1", active_usernames)

        res_blocked = self.client.get("/api/auth/admin/users/?status=blocked")
        self.assertEqual(res_blocked.status_code, status.HTTP_200_OK)
        blocked_usernames = {row["username"] for row in res_blocked.data["results"]}
        self.assertIn("blkcust1", blocked_usernames)
        self.assertNotIn("actcust1", blocked_usernames)

        res_bad = self.client.get("/api/auth/admin/users/?status=unknown")
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)


class PhaseCAuthSecurityTests(APITestCase):
    def setUp(self):
        from django.core.cache import cache

        cache.clear()
        self.user = User.objects.create_user(
            username="phasecuser",
            email="phasec@example.com",
            password="Pass With Space 1!",
            role=User.Role.CUSTOMER,
        )
        self.admin = User.objects.create_user(
            username="phasecadmin",
            email="phasecadmin@example.com",
            password="AdminPassword123!",
            role=User.Role.ADMIN,
        )

    def test_password_whitespace_preserved_in_registration_reset_and_login(self):
        from django.contrib.auth.hashers import make_password
        from django.utils import timezone
        from .models import EmailOTP
        from .serializers import ResetPasswordSerializer, UserRegistrationSerializer

        EmailOTP.objects.create(
            email="spacepass@example.com",
            otp_hash=make_password("123456"),
            expires_at=timezone.now() + timedelta(minutes=5),
            is_verified=True,
            verified_at=timezone.now(),
        )

        # Registration keeps leading/trailing spaces
        reg_ser = UserRegistrationSerializer(
            data={
                "full_name": "Arun Kumar",
                "username": "spacepassuser",
                "email": "spacepass@example.com",
                "password": "  SpacePass123!  ",
                "confirm_password": "  SpacePass123!  ",
            }
        )
        self.assertTrue(reg_ser.is_valid(), reg_ser.errors)
        self.assertEqual(reg_ser.validated_data["password"], "  SpacePass123!  ")

        # ResetPasswordSerializer keeps spaces
        reset_ser = ResetPasswordSerializer(
            data={
                "uid": "MQ",
                "token": "tok",
                "new_password": "  NewSpace123!  ",
                "confirm_password": "  NewSpace123!  ",
            }
        )
        self.assertTrue(reset_ser.is_valid(), reset_ser.errors)
        self.assertEqual(reset_ser.validated_data["new_password"], "  NewSpace123!  ")

        # Login authenticates exact password with spaces
        self.assertTrue(self.user.check_password("Pass With Space 1!"))

    def test_email_change_requires_current_password_and_blacklists_refresh_tokens(self):
        from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
        from rest_framework_simplejwt.tokens import RefreshToken
        from .services import request_email_otp

        refresh = RefreshToken.for_user(self.user)
        self.client.force_authenticate(user=self.user)

        # Wrong password rejected on OTP request
        res_bad_pw = self.client.post(
            "/api/auth/change-email/request-otp/",
            {"new_email": "newphasec@example.com", "current_password": "wrongpassword"},
            format="json",
        )
        self.assertEqual(res_bad_pw.status_code, status.HTTP_400_BAD_REQUEST)

        # Correct password succeeds
        res_ok_req = self.client.post(
            "/api/auth/change-email/request-otp/",
            {"new_email": "newphasec@example.com", "current_password": "Pass With Space 1!"},
            format="json",
        )
        self.assertEqual(res_ok_req.status_code, status.HTTP_200_OK)

        # Generate deterministic OTP via service or check EmailOTP
        from django.contrib.auth.hashers import make_password
        from django.utils import timezone
        from .models import EmailOTP

        EmailOTP.objects.filter(email="newphasec@example.com").delete()
        EmailOTP.objects.create(
            email="newphasec@example.com",
            otp_hash=make_password("654321"),
            expires_at=timezone.now() + timedelta(minutes=5),
        )

        # Wrong password rejected on verify
        res_bad_verify = self.client.post(
            "/api/auth/change-email/verify/",
            {
                "new_email": "newphasec@example.com",
                "otp": "654321",
                "current_password": "wrongpassword",
            },
            format="json",
        )
        self.assertEqual(res_bad_verify.status_code, status.HTTP_400_BAD_REQUEST)

        # Correct password succeeds and blacklists refresh token
        res_verify = self.client.post(
            "/api/auth/change-email/verify/",
            {
                "new_email": "newphasec@example.com",
                "otp": "654321",
                "current_password": "Pass With Space 1!",
            },
            format="json",
        )
        self.assertEqual(res_verify.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "newphasec@example.com")
        outstanding = OutstandingToken.objects.get(jti=refresh["jti"])
        self.assertTrue(BlacklistedToken.objects.filter(token=outstanding).exists())

    def test_check_username_availability_and_admin_customer_validation(self):
        res_taken = self.client.get("/api/auth/check-username/?username=PhaseCUser")
        self.assertEqual(res_taken.status_code, status.HTTP_200_OK)
        self.assertFalse(res_taken.data["available"])

        res_avail = self.client.get("/api/auth/check-username/?username=brandnewuser99")
        self.assertEqual(res_avail.status_code, status.HTTP_200_OK)
        self.assertTrue(res_avail.data["available"])

        self.client.force_authenticate(user=self.admin)
        res_bad_admin_upd = self.client.patch(
            f"/api/auth/admin/users/{self.user.id}/update/",
            {"username": "1bad__name", "phone_number": "abc"},
            format="json",
        )
        self.assertEqual(res_bad_admin_upd.status_code, status.HTTP_400_BAD_REQUEST)
