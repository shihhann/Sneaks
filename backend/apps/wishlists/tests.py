from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

User = get_user_model()


class WishlistPayloadValidationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="wishvaluser",
            email="wishval@example.com",
            password="Password123!",
        )
        self.client.force_authenticate(user=self.user)

    def test_wishlist_rejects_boolean_float_zero_negative_and_malformed_variant_ids(self):
        for bad_id in [True, False, 0, -5, 1.2, {"id": 1}, [1], "abc", ""]:
            res = self.client.post(
                "/api/wishlist/items/",
                {"variant_id": bad_id},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, msg=f"bad_id={bad_id!r}")
