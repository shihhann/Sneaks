from datetime import datetime, time, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db.models import Count, F, Q, Sum
from django.db.models.functions import Coalesce, TruncDate
from django.utils import timezone

from apps.categories.models import Category
from apps.payments.models import PaymentTransaction
from apps.products.models import Product, ProductVariant
from apps.reviews.models import ProductReview

from .models import Order

User = get_user_model()

VALID_RANGES = {
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "all": None,
}


def _parse_date_bounds(*, range_key, start_date_str, end_date_str):
    """Resolve and validate date-range filter parameters into UTC-aware datetimes."""
    if start_date_str or end_date_str:
        if not (start_date_str and end_date_str):
            raise ValidationError(
                "Both start_date and end_date are required when filtering by custom dates."
            )

        try:
            start_date = datetime.strptime(start_date_str, "%Y-%m-%d").date()
            end_date = datetime.strptime(end_date_str, "%Y-%m-%d").date()
        except ValueError:
            raise ValidationError(
                "Invalid date format. Use YYYY-MM-DD."
            )

        if start_date > end_date:
            raise ValidationError(
                "start_date cannot be after end_date."
            )

        current_tz = timezone.get_current_timezone()
        start_dt = timezone.make_aware(datetime.combine(start_date, time.min), current_tz)
        end_dt = timezone.make_aware(datetime.combine(end_date, time.max), current_tz)

        return {
            "range": "custom",
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
            "start_dt": start_dt,
            "end_dt": end_dt,
        }

    normalized_range = (range_key or "30d").strip().lower()
    if normalized_range not in VALID_RANGES:
        raise ValidationError(
            "Invalid range. Choose 7d, 30d, 90d, or all."
        )

    days = VALID_RANGES[normalized_range]
    if days is None:
        return {
            "range": "all",
            "start_date": None,
            "end_date": None,
            "start_dt": None,
            "end_dt": None,
        }

    now = timezone.now()
    start_dt = (now - timedelta(days=days - 1)).replace(
        hour=0,
        minute=0,
        second=0,
        microsecond=0,
    )
    return {
        "range": normalized_range,
        "start_date": start_dt.date().isoformat(),
        "end_date": now.date().isoformat(),
        "start_dt": start_dt,
        "end_dt": now,
    }


def get_admin_dashboard_data(*, range_key="30d", start_date=None, end_date=None):
    """Aggregate period-based and current-snapshot metrics for the admin dashboard."""
    bounds = _parse_date_bounds(
        range_key=range_key,
        start_date_str=start_date,
        end_date_str=end_date,
    )

    period_orders = Order.objects.all()
    if bounds["start_dt"] is not None:
        period_orders = period_orders.filter(created_at__gte=bounds["start_dt"])
    if bounds["end_dt"] is not None:
        period_orders = period_orders.filter(created_at__lte=bounds["end_dt"])

    # Period-based order and revenue aggregations (single query, no join multiplication)
    earned_order_filter = Q(payment_status=Order.PaymentStatus.PAID) & ~Q(
        order_status=Order.OrderStatus.CANCELLED
    )

    period_agg = period_orders.aggregate(
        total_orders=Count("id"),
        delivered_orders=Count(
            "id",
            filter=Q(order_status=Order.OrderStatus.DELIVERED),
        ),
        gross_collected_revenue=Coalesce(
            Sum("total_amount", filter=earned_order_filter),
            Decimal("0.00"),
        ),
    )

    # Subtract any processed transaction-level refunds on otherwise paid, non-cancelled orders,
    # grouped by the order's created_at date so daily net revenue matches collected_revenue.
    paid_active_order_ids = period_orders.filter(earned_order_filter).values("id")
    daily_refunds_qs = (
        PaymentTransaction.objects.filter(
            payment__order_id__in=paid_active_order_ids,
            refund_status=PaymentTransaction.RefundStatus.PROCESSED,
        )
        .annotate(date=TruncDate("payment__order__created_at"))
        .values("date")
        .annotate(
            refund_total=Coalesce(Sum("refund_amount"), Decimal("0.00")),
        )
    )
    daily_refunds_by_date = {
        row["date"]: row["refund_total"]
        for row in daily_refunds_qs
    }
    processed_refunds = sum(
        daily_refunds_by_date.values(),
        Decimal("0.00"),
    )

    collected_revenue = max(
        period_agg["gross_collected_revenue"] - processed_refunds,
        Decimal("0.00"),
    )

    # Order status breakdown for the period (all 7 statuses initialized to 0)
    status_counts_qs = (
        period_orders.values("order_status")
        .annotate(count=Count("id"))
    )
    order_status_breakdown = {
        status_choice: 0
        for status_choice, _ in Order.OrderStatus.choices
    }
    for row in status_counts_qs:
        order_status_breakdown[row["order_status"]] = row["count"]

    # Daily sales series for the period (net of processed refunds, clamped at 0.00)
    sales_series_qs = (
        period_orders.annotate(date=TruncDate("created_at"))
        .values("date")
        .annotate(
            orders=Count("id"),
            revenue=Coalesce(
                Sum("total_amount", filter=earned_order_filter),
                Decimal("0.00"),
            ),
        )
        .order_by("date")
    )
    sales_series = [
        {
            "date": row["date"].isoformat(),
            "orders": row["orders"],
            "revenue": f"{max(row['revenue'] - daily_refunds_by_date.get(row['date'], Decimal('0.00')), Decimal('0.00')):.2f}",
        }
        for row in sales_series_qs
    ]

    # Current snapshot metrics (independent of date-range filter)
    customer_agg = User.objects.filter(role=User.Role.CUSTOMER).aggregate(
        total_customers=Count("id"),
        active_customers=Count("id", filter=Q(is_active=True)),
    )
    product_agg = Product.objects.filter(is_deleted=False).aggregate(
        total_products=Count("id"),
        active_products=Count("id", filter=Q(is_active=True)),
    )
    total_categories = Category.objects.filter(is_deleted=False).count()
    current_pending_orders = Order.objects.filter(
        order_status=Order.OrderStatus.PENDING
    ).count()
    outstanding_manual_refund_reviews = PaymentTransaction.objects.filter(
        refund_status=PaymentTransaction.RefundStatus.REVIEW_REQUIRED
    ).count()

    low_stock_qs = (
        ProductVariant.objects.select_related("product", "product__brand", "product__category")
        .filter(
            product__is_deleted=False,
            product__is_active=True,
            is_active=True,
            stock_quantity__lte=F("low_stock_threshold"),
        )
        .order_by("stock_quantity", "id")[:10]
    )
    low_stock_variants = [
        {
            "id": variant.id,
            "product_id": variant.product_id,
            "product_name": variant.product.name,
            "sku": variant.sku,
            "size": variant.size,
            "color": variant.color,
            "stock_quantity": variant.stock_quantity,
            "low_stock_threshold": variant.low_stock_threshold,
        }
        for variant in low_stock_qs
    ]

    recent_orders_qs = (
        Order.objects.select_related("user")
        .prefetch_related("items")
        .order_by("-created_at")[:8]
    )

    # All-time review moderation summary (independent of date-range filter)
    review_summary = ProductReview.objects.aggregate(
        total_reviews=Count("id"),
        pending_reviews=Count(
            "id",
            filter=Q(status=ProductReview.Status.PENDING),
        ),
        approved_reviews=Count(
            "id",
            filter=Q(status=ProductReview.Status.APPROVED),
        ),
        hidden_reviews=Count(
            "id",
            filter=Q(status=ProductReview.Status.HIDDEN),
        ),
        rejected_reviews=Count(
            "id",
            filter=Q(status=ProductReview.Status.REJECTED),
        ),
    )

    return {
        "filters": {
            "range": bounds["range"],
            "start_date": bounds["start_date"],
            "end_date": bounds["end_date"],
        },
        "period": {
            "total_orders": period_agg["total_orders"],
            "collected_revenue": f"{collected_revenue:.2f}",
            "delivered_orders": period_agg["delivered_orders"],
            "order_status_breakdown": order_status_breakdown,
            "sales_series": sales_series,
        },
        "snapshot": {
            "total_customers": customer_agg["total_customers"],
            "active_customers": customer_agg["active_customers"],
            "total_products": product_agg["total_products"],
            "active_products": product_agg["active_products"],
            "total_categories": total_categories,
            "current_pending_orders": current_pending_orders,
            "outstanding_manual_refund_reviews": outstanding_manual_refund_reviews,
            "low_stock_variants": low_stock_variants,
        },
        "review_summary": review_summary,
        "recent_orders_qs": recent_orders_qs,
    }
