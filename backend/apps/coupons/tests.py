from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

User = get_user_model()


class CustomerCouponValidationThrottleTests(APITestCase):
    """SEC-03: Coupon validation endpoint enforces per-user-ID rate limiting."""

    def setUp(self):
        cache.clear()
        self.user1 = User.objects.create_user(
            username="coupon_u1",
            email="coupon_u1@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )
        self.user2 = User.objects.create_user(
            username="coupon_u2",
            email="coupon_u2@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )

    def tearDown(self):
        cache.clear()

    def test_coupon_validate_throttles_by_user_id_and_isolates_users(self):
        c1 = APIClient()
        c1.force_authenticate(user=self.user1)

        for _ in range(20):
            res = c1.post(
                "/api/coupons/validate/",
                {"code": "NONEXISTENT"},
                format="json",
                REMOTE_ADDR="10.0.6.1",
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        throttled = c1.post(
            "/api/coupons/validate/",
            {"code": "NONEXISTENT"},
            format="json",
            REMOTE_ADDR="10.0.6.1",
        )
        self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        # User 2 sharing the same IP is NOT throttled
        c2 = APIClient()
        c2.force_authenticate(user=self.user2)
        res2 = c2.post(
            "/api/coupons/validate/",
            {"code": "NONEXISTENT"},
            format="json",
            REMOTE_ADDR="10.0.6.1",
        )
        self.assertEqual(res2.status_code, status.HTTP_400_BAD_REQUEST)
