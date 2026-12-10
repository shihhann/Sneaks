
from django.conf import settings
from django.core.validators import MinValueValidator, MaxValueValidator
from django.db import models
from django.db.models import Q, F
from django.db.models.functions import Lower


class Coupon(models.Model):

    class DiscountType(models.TextChoices):
        PERCENTAGE = "percentage", "Percentage"
        FIXED = "fixed", "Fixed Amount"

    code = models.CharField(max_length=50)

    discount_type = models.CharField(
        max_length=20,
        choices=DiscountType.choices,
    )

    discount_value = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[
            MinValueValidator(0.01),
        ],
    )

    minimum_order_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
    )

    maximum_discount_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
    )

    start_at = models.DateTimeField()
    expires_at = models.DateTimeField()

    usage_limit = models.PositiveIntegerField(
        null=True,
        blank=True,
    )

    usage_count = models.PositiveIntegerField(default=0)

    is_active = models.BooleanField(default=True)
    is_deleted = models.BooleanField(default=False)

    deleted_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_coupons",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "coupons"
        ordering = ["-created_at"]

        constraints = [
            models.UniqueConstraint(
                Lower("code"),
                name="unique_coupon_code_ci",
            ),
            models.CheckConstraint(
                condition=Q(discount_value__gt=0),
                name="coupon_discount_positive",
            ),
            models.CheckConstraint(
                condition=(
                    Q(discount_type="fixed")
                    | (
                        Q(discount_type="percentage")
                        & Q(discount_value__lte=100)
                    )
                ),
                name="coupon_percentage_max_100",
            ),
            models.CheckConstraint(
                condition=Q(expires_at__gt=F("start_at")),
                name="coupon_expiry_after_start",
            ),
            models.CheckConstraint(
                condition=(
                    Q(usage_limit__isnull=True)
                    | Q(usage_limit__gt=0)
                ),
                name="coupon_usage_limit_positive",
            ),
        ]

        indexes = [
            models.Index(
                fields=["is_active", "is_deleted"],
            ),
            models.Index(fields=["expires_at"]),
        ]

    def save(self, *args, **kwargs):
        self.code = self.code.strip().upper()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.code


class CouponUsage(models.Model):

    class UsageStatus(models.TextChoices):
        RESERVED = "reserved", "Reserved"
        REDEEMED = "redeemed", "Redeemed"
        RELEASED = "released", "Released"

    coupon = models.ForeignKey(
        Coupon,
        on_delete=models.PROTECT,
        related_name="usages",
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="coupon_usages",
    )

    order = models.OneToOneField(
        "orders.Order",
        on_delete=models.PROTECT,
        related_name="coupon_usage",
    )

    discount_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0)],
    )

    status = models.CharField(
        max_length=20,
        choices=UsageStatus.choices,
        default=UsageStatus.RESERVED,
    )

    redeemed_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "coupon_usages"
        ordering = ["-created_at"]

        constraints = [
            models.UniqueConstraint(
                fields=["coupon", "user"],
                condition=Q(
                    status__in=["reserved", "redeemed"]
                ),
                name="unique_active_coupon_usage_per_user",
            ),
            models.CheckConstraint(
                condition=Q(discount_amount__gte=0),
                name="coupon_usage_discount_non_negative",
            ),
        ]

        indexes = [
            models.Index(fields=["status"]),
        ]

    def __str__(self):
        return (
            f"{self.user.username} - "
            f"{self.coupon.code} - {self.status}"
        )
