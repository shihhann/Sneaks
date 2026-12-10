import uuid

from .models import InventoryStockAdjustment


def record_stock_movement(
    *,
    variant,
    order,
    adjustment_type,
    source,
    quantity,
    stock_before,
    stock_after,
    reason,
    adjusted_by=None,
):
    return InventoryStockAdjustment.objects.create(
        product_variant=variant,
        order=order,
        adjustment_type=adjustment_type,
        source=source,
        quantity=quantity,
        stock_before=stock_before,
        stock_after=stock_after,
        reason=reason,
        idempotency_key=uuid.uuid4(),
        adjusted_by=adjusted_by,
    )