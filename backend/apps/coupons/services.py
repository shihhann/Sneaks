
from decimal import Decimal, ROUND_HALF_UP
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import Coupon, CouponUsage

def calculate_coupon_discount(coupon, subtotal):

    subtotal = Decimal(str(subtotal))

    if subtotal <= Decimal("0.00"):
        raise ValidationError({
            "subtotal": "Order subtotal must be greater than zero."
        })

    if coupon.discount_type == Coupon.DiscountType.PERCENTAGE:
        discount = (
            subtotal * coupon.discount_value / Decimal("100")
        )

        if coupon.maximum_discount_amount is not None:
            discount = min(
                discount,
                coupon.maximum_discount_amount,
            )

    else:
        discount = coupon.discount_value

    discount = min(discount, subtotal)

    return discount.quantize(
        Decimal("0.01"),
        rounding=ROUND_HALF_UP,
    )


def validate_coupon(code, user, subtotal, coupon_instance=None):

    if not code or not code.strip():
        raise ValidationError({
            "code": "Please enter a coupon code."
        })

    subtotal = Decimal(str(subtotal))

    if subtotal <= Decimal("0.00"):
        raise ValidationError({
            "subtotal": "Invalid order subtotal."
        })

    if coupon_instance is not None:
        coupon = coupon_instance
    else:
        try:
            coupon = Coupon.objects.get(
                code__iexact=code.strip(),
                is_deleted=False,
            )
        except Coupon.DoesNotExist:
            raise ValidationError({
                "code": "Invalid coupon code."
            })

    now = timezone.now()

    if not coupon.is_active:
        raise ValidationError({
            "code": "This coupon is inactive."
        })

    if now < coupon.start_at:
        raise ValidationError({
            "code": "This coupon is not available yet."
        })

    if now >= coupon.expires_at:
        raise ValidationError({
            "code": "This coupon has expired."
        })

    if coupon.usage_limit is not None:
        active_reserved_count = CouponUsage.objects.filter(
            coupon=coupon,
            status=CouponUsage.UsageStatus.RESERVED,
        ).count()
        if (coupon.usage_count + active_reserved_count) >= coupon.usage_limit:
            raise ValidationError({
                "code": "This coupon usage limit has been reached."
            })


    already_used = CouponUsage.objects.filter(
        coupon=coupon,
        user=user,
        status__in=[
            CouponUsage.UsageStatus.RESERVED,
            CouponUsage.UsageStatus.REDEEMED,
        ],
    ).exists()

    if already_used:
        raise ValidationError({
            "code": "You have already used this coupon."
        })

    if (
        coupon.minimum_order_amount is not None
        and subtotal < coupon.minimum_order_amount
    ):
        raise ValidationError({
            "code": (
                f"Minimum order amount is "
                f"₹{coupon.minimum_order_amount}."
            )
        })

    discount_amount = calculate_coupon_discount(
        coupon,
        subtotal,
    )

    return {
        "coupon": coupon,
        "discount_amount": discount_amount,
        "subtotal": subtotal,
        "total_after_discount": subtotal - discount_amount,
    }
