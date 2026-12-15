from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from PIL import Image
from rest_framework.exceptions import ValidationError as DRFValidationError

from .serializers import CategorySerializer


class CategoryImageValidationTests(TestCase):
    def test_validate_image_accepts_valid_png_and_rejects_spoofed_bytes(self):
        serializer = CategorySerializer()

        buf = BytesIO()
        Image.new("RGB", (64, 64), color="green").save(buf, format="PNG")
        valid_png = SimpleUploadedFile("cat.png", buf.getvalue(), content_type="image/png")
        validated = serializer.validate_image(valid_png)
        self.assertIsNotNone(validated)

        spoofed = SimpleUploadedFile("fake.png", b"not-an-image", content_type="image/png")
        with self.assertRaises(DRFValidationError):
            serializer.validate_image(spoofed)
