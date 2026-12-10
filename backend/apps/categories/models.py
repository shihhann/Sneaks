from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower


class Category(models.Model):
    name = models.CharField(max_length=100)
    slug = models.SlugField(max_length=120)
    description = models.TextField(blank=True)

    image = models.ImageField(
        upload_to="catalog/categories/",
        blank=True,
        null=True,
    )

    is_active = models.BooleanField(default=True)
    is_deleted = models.BooleanField(default=False)
    display_order = models.PositiveIntegerField(default=0)

    deleted_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "categories"
        ordering = ["display_order", "-created_at"]

        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                condition=Q(is_deleted=False),
                name="unique_active_category_name_ci",
            ),
            models.UniqueConstraint(
                Lower("slug"),
                condition=Q(is_deleted=False),
                name="unique_active_category_slug_ci",
            ),
        ]

        indexes = [
            models.Index(fields=["is_active", "is_deleted"]),
            models.Index(fields=["display_order"]),
        ]

    def __str__(self):
        return self.name