from decimal import Decimal

from django.db import migrations
from django.db.models import F


def backfill_order_payable_amount(apps, schema_editor):
    Order = apps.get_model("orders", "Order")
    Order.objects.all().update(
        wallet_amount_used=Decimal("0.00"),
        payable_amount=F("total_amount"),
    )


class Migration(migrations.Migration):

    dependencies = [
        ("orders", "0007_order_payable_amount_order_wallet_amount_used_and_more"),
    ]

    operations = [
        migrations.RunPython(
            backfill_order_payable_amount,
            reverse_code=migrations.RunPython.noop,
        ),
    ]
