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



class CouponValidationTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="cpnadmin1",
            email="cpnadmin1@example.com",
            password="TestPassword123!",
            role=User.Role.ADMIN,
        )
        self.client.force_authenticate(user=self.admin)

    def test_coupon_usage_limit_validation_rejects_zero_and_negative(self):
        from datetime import timedelta
        from django.utils import timezone

        now = timezone.now()
        payload = {
            "code": "ZERO10",
            "discount_type": "fixed",
            "discount_value": "100.00",
            "minimum_order_amount": "500.00",
            "start_at": now.isoformat(),
            "expires_at": (now + timedelta(days=5)).isoformat(),
            "usage_limit": 0,
            "is_active": True,
        }
        res_zero = self.client.post("/api/admin/coupons/", payload, format="json")
        self.assertEqual(res_zero.status_code, status.HTTP_400_BAD_REQUEST)

        payload["usage_limit"] = -1
        res_neg = self.client.post("/api/admin/coupons/", payload, format="json")
        self.assertEqual(res_neg.status_code, status.HTTP_400_BAD_REQUEST)

        payload["usage_limit"] = 5
        res_ok = self.client.post("/api/admin/coupons/", payload, format="json")
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)

        # Partial PATCH switching percentage -> fixed clears maximum_discount_amount cleanly
        pct_payload = {
            "code": "PCT20",
            "discount_type": "percentage",
            "discount_value": "20.00",
            "maximum_discount_amount": "300.00",
            "start_at": now.isoformat(),
            "expires_at": (now + timedelta(days=5)).isoformat(),
            "usage_limit": 5,
            "is_active": True,
        }
        res_pct = self.client.post("/api/admin/coupons/", pct_payload, format="json")
        self.assertEqual(res_pct.status_code, status.HTTP_201_CREATED)
        coupon_id = res_pct.data["id"]

        res_patch = self.client.patch(
            f"/api/admin/coupons/{coupon_id}/",
            {"discount_type": "fixed", "discount_value": "150.00"},
            format="json",
        )
        self.assertEqual(res_patch.status_code, status.HTTP_200_OK)
        self.assertIsNone(res_patch.data["maximum_discount_amount"])
