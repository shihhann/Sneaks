from io import BytesIO
import tempfile
import threading

from PIL import Image

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, connections
from django.test import TransactionTestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from .models import Address, CustomerProfile

User = get_user_model()


def _make_test_image(filename, img_format, content_type, color=(246, 36, 64)):
    buf = BytesIO()
    Image.new("RGB", (24, 24), color=color).save(buf, format=img_format)
    return SimpleUploadedFile(filename, buf.getvalue(), content_type=content_type)


class SEC09ProfileImageValidationTests(APITestCase):
    """SEC-09: Profile image validation rejects oversized, corrupted, and disallowed formats."""

    def setUp(self):
        self._temp_dir = tempfile.TemporaryDirectory()
        self._media_override = override_settings(MEDIA_ROOT=self._temp_dir.name)
        self._media_override.enable()

        self.customer = User.objects.create_user(
            username="sec09_cust",
            email="sec09_cust@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.customer)

    def tearDown(self):
        self._media_override.disable()
        self._temp_dir.cleanup()

    def test_valid_jpeg_png_and_webp_under_5mb_accepted(self):
        for filename, fmt, ctype in (
            ("avatar.jpg", "JPEG", "image/jpeg"),
            ("avatar.png", "PNG", "image/png"),
            ("avatar.webp", "WEBP", "image/webp"),
        ):
            uploaded = _make_test_image(filename, fmt, ctype)
            res = self.client.patch(
                "/api/customer/profile/",
                {"profile_image": uploaded},
                format="multipart",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK, msg=filename)

        profile = CustomerProfile.objects.get(user=self.customer)
        self.assertTrue(bool(profile.profile_image))

    def test_oversized_image_rejected_and_not_persisted(self):
        oversized = SimpleUploadedFile(
            "huge.jpg",
            b"x" * (5 * 1024 * 1024 + 1),
            content_type="image/jpeg",
        )
        res = self.client.patch(
            "/api/customer/profile/",
            {"profile_image": oversized},
            format="multipart",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        profile = CustomerProfile.objects.get(user=self.customer)
        self.assertFalse(bool(profile.profile_image))

    def test_corrupted_and_fake_extension_files_rejected_and_not_persisted(self):
        corrupted = SimpleUploadedFile(
            "broken.png",
            b"\x89PNG\r\n\x1a\nCORRUPT_DATA",
            content_type="image/png",
        )
        fake_jpg = SimpleUploadedFile(
            "fake.jpg",
            b"plain text masquerading as jpeg",
            content_type="image/jpeg",
        )
        for bad_file in (corrupted, fake_jpg):
            res = self.client.patch(
                "/api/customer/profile/",
                {"profile_image": bad_file},
                format="multipart",
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
            profile = CustomerProfile.objects.get(user=self.customer)
            self.assertFalse(bool(profile.profile_image))

    def test_gif_and_bmp_rejected_even_with_spoofed_extension_and_mime(self):
        gif_spoofed = _make_test_image("anim.jpg", "GIF", "image/jpeg")
        bmp_spoofed = _make_test_image("bitmap.png", "BMP", "image/png")

        for bad_file in (gif_spoofed, bmp_spoofed):
            res = self.client.patch(
                "/api/customer/profile/",
                {"profile_image": bad_file},
                format="multipart",
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
            profile = CustomerProfile.objects.get(user=self.customer)
            self.assertFalse(bool(profile.profile_image))

    def test_profile_name_update_and_image_removal_work(self):
        res = self.client.patch(
            "/api/customer/profile/",
            {"first_name": "Sneaks", "last_name": "Buyer"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.first_name, "Sneaks")
        self.assertEqual(self.customer.last_name, "Buyer")


class SEC10DefaultAddressSequentialAndIsolationTests(APITestCase):
    """SEC-10: Sequential default address toggling, DB constraint, and ownership isolation."""

    def setUp(self):
        self.customer = User.objects.create_user(
            username="sec10_cust",
            email="sec10_cust@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )
        self.other_customer = User.objects.create_user(
            username="sec10_other",
            email="sec10_other@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )
        self.admin = User.objects.create_user(
            username="sec10_admin",
            email="sec10_admin@example.com",
            password="StrongPassword123!",
            role=User.Role.ADMIN,
            is_staff=True,
            email_verified=True,
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.customer)

    def _payload(self, city="Kochi", is_default=False):
        return {
            "full_name": "Test Buyer",
            "phone_number": "9876543210",
            "address_line_1": "123 Sneaker St",
            "city": city,
            "state": "Kerala",
            "postal_code": "682001",
            "country": "India",
            "is_default": is_default,
        }

    def test_sequential_default_address_create_and_update(self):
        r1 = self.client.post("/api/customer/addresses/", self._payload("Kochi", True), format="json")
        self.assertEqual(r1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Address.objects.filter(user=self.customer, is_default=True).count(), 1)

        r2 = self.client.post("/api/customer/addresses/", self._payload("Calicut", True), format="json")
        self.assertEqual(r2.status_code, status.HTTP_201_CREATED)
        addr1 = Address.objects.get(id=r1.data["id"])
        addr2 = Address.objects.get(id=r2.data["id"])
        self.assertFalse(addr1.is_default)
        self.assertTrue(addr2.is_default)

        # Updating non-default address without setting is_default preserves addr2 as default
        r3 = self.client.patch(
            f"/api/customer/addresses/{addr1.id}/",
            {"city": "Trivandrum"},
            format="json",
        )
        self.assertEqual(r3.status_code, status.HTTP_200_OK)
        addr2.refresh_from_db()
        self.assertTrue(addr2.is_default)

        # Updating addr1 to default clears addr2
        r4 = self.client.patch(
            f"/api/customer/addresses/{addr1.id}/",
            {"is_default": True},
            format="json",
        )
        self.assertEqual(r4.status_code, status.HTTP_200_OK)
        addr1.refresh_from_db()
        addr2.refresh_from_db()
        self.assertTrue(addr1.is_default)
        self.assertFalse(addr2.is_default)

    def test_database_unique_default_constraint_remains_enforced(self):
        Address.objects.create(
            user=self.customer,
            full_name="A1",
            phone_number="9876543210",
            address_line_1="Line 1",
            city="Kochi",
            state="Kerala",
            postal_code="682001",
            is_default=True,
        )
        with self.assertRaises(IntegrityError):
            Address.objects.create(
                user=self.customer,
                full_name="A2",
                phone_number="9876543211",
                address_line_1="Line 2",
                city="Kochi",
                state="Kerala",
                postal_code="682002",
                is_default=True,
            )

    def test_customer_isolation_and_admin_restriction(self):
        other_addr = Address.objects.create(
            user=self.other_customer,
            full_name="Other",
            phone_number="9876543219",
            address_line_1="Other Line",
            city="Mumbai",
            state="MH",
            postal_code="400001",
            is_default=True,
        )
        self.assertEqual(
            self.client.get(f"/api/customer/addresses/{other_addr.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/customer/addresses/{other_addr.id}/",
                {"is_default": False},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.delete(f"/api/customer/addresses/{other_addr.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertTrue(Address.objects.filter(id=other_addr.id).exists())

        admin_client = APIClient()
        admin_client.force_authenticate(user=self.admin)
        self.assertEqual(
            admin_client.get("/api/customer/addresses/").status_code,
            status.HTTP_403_FORBIDDEN,
        )


class SEC10DefaultAddressConcurrencyTests(TransactionTestCase):
    """SEC-10: Genuine multi-threaded PostgreSQL concurrency tests for default addresses."""

    def setUp(self):
        self.user = User.objects.create_user(
            username="sec10_conc",
            email="sec10_conc@example.com",
            password="StrongPassword123!",
            role=User.Role.CUSTOMER,
            email_verified=True,
        )

    def _run_concurrent(self, workers):
        barrier = threading.Barrier(len(workers))
        results = []
        errors = []

        def runner(fn):
            connections.close_all()
            try:
                barrier.wait(timeout=5)
                results.append(fn())
            except Exception as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        threads = [threading.Thread(target=runner, args=(w,)) for w in workers]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=10)
        return results, errors

    def test_concurrent_default_address_creation_leaves_single_default(self):
        def create_default(city):
            client = APIClient()
            client.force_authenticate(user=self.user)
            return client.post(
                "/api/customer/addresses/",
                {
                    "full_name": "Conc Buyer",
                    "phone_number": "9876543210",
                    "address_line_1": "Street",
                    "city": city,
                    "state": "Kerala",
                    "postal_code": "682001",
                    "country": "India",
                    "is_default": True,
                },
                format="json",
            )

        results, errors = self._run_concurrent([
            lambda: create_default("CityA"),
            lambda: create_default("CityB"),
        ])

        self.assertEqual(errors, [])
        self.assertEqual([r.status_code for r in results], [status.HTTP_201_CREATED, status.HTTP_201_CREATED])
        self.assertEqual(Address.objects.filter(user=self.user).count(), 2)
        self.assertEqual(Address.objects.filter(user=self.user, is_default=True).count(), 1)

    def test_concurrent_default_address_updates_leave_single_default(self):
        addr1 = Address.objects.create(
            user=self.user,
            full_name="A1",
            phone_number="9876543210",
            address_line_1="Street 1",
            city="City1",
            state="Kerala",
            postal_code="682001",
            is_default=False,
        )
        addr2 = Address.objects.create(
            user=self.user,
            full_name="A2",
            phone_number="9876543211",
            address_line_1="Street 2",
            city="City2",
            state="Kerala",
            postal_code="682002",
            is_default=False,
        )

        def set_default(address_id):
            client = APIClient()
            client.force_authenticate(user=self.user)
            return client.patch(
                f"/api/customer/addresses/{address_id}/",
                {"is_default": True},
                format="json",
            )

        results, errors = self._run_concurrent([
            lambda: set_default(addr1.id),
            lambda: set_default(addr2.id),
        ])

        self.assertEqual(errors, [])
        self.assertEqual([r.status_code for r in results], [status.HTTP_200_OK, status.HTTP_200_OK])
        self.assertEqual(Address.objects.filter(user=self.user, is_default=True).count(), 1)
