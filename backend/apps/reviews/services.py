from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Avg, Count

from apps.orders.models import Order, OrderItem

from .models import ProductReview


def get_customer_delivered_order_item(*, user, product, order_item_id=None):
    """Validate that the customer purchased the product in a delivered order and hasn't reviewed it."""
    if not user or not user.is_authenticated or getattr(user, "role", None) != "customer":
        raise ValidationError("Only customers can submit product reviews.")

    if ProductReview.objects.filter(user=user, product=product).exists():
        raise ValidationError("You have already reviewed this product.")

    if order_item_id is not None:
        item = (
            OrderItem.objects.select_related("order")
            .filter(id=order_item_id)
            .first()
        )
        if not item or item.order.user_id != user.id:
            raise ValidationError("Invalid order item.")
        if item.product_id != product.id:
            raise ValidationError("This order item does not match the selected product.")
        if item.order.order_status != Order.OrderStatus.DELIVERED:
            raise ValidationError("You can only review products from delivered orders.")
        return item

    item = (
        OrderItem.objects.filter(
            order__user=user,
            order__order_status=Order.OrderStatus.DELIVERED,
            product=product,
        )
        .order_by("-order__delivered_at", "-created_at", "-id")
        .first()
    )
    if not item:
        raise ValidationError(
            "You can only review products you have purchased in a delivered order."
        )
    return item


@transaction.atomic
def create_product_review(
    *,
    user,
    product,
    rating,
    title="",
    comment="",
    order_item_id=None,
):
    """Create a pending ProductReview after enforcing server-side purchase eligibility."""
    order_item = get_customer_delivered_order_item(
        user=user,
        product=product,
        order_item_id=order_item_id,
    )

    try:
        with transaction.atomic():
            review = ProductReview.objects.create(
                user=user,
                product=product,
                order_item=order_item,
                rating=rating,
                title=title.strip(),
                comment=comment.strip(),
                status=ProductReview.Status.PENDING,
            )
    except IntegrityError:
        raise ValidationError("You have already reviewed this product.")

    return review


def get_product_review_summary(*, product, user=None):
    """Return approved review aggregates plus authenticated customer's review/eligibility."""
    approved_qs = ProductReview.objects.filter(
        product=product,
        status=ProductReview.Status.APPROVED,
    )
    agg = approved_qs.aggregate(
        average_rating=Avg("rating"),
        review_count=Count("id"),
    )

    my_review = None
    can_review = False

    if user and user.is_authenticated and getattr(user, "role", None) == "customer":
        my_review = (
            ProductReview.objects.select_related("user")
            .filter(user=user, product=product)
            .first()
        )
        if my_review is None:
            can_review = OrderItem.objects.filter(
                order__user=user,
                order__order_status=Order.OrderStatus.DELIVERED,
                product=product,
            ).exists()

    avg_rating = agg["average_rating"]
    return {
        "average_rating": round(float(avg_rating), 2) if avg_rating is not None else 0.0,
        "review_count": agg["review_count"],
        "can_review": can_review,
        "my_review": my_review,
    }
