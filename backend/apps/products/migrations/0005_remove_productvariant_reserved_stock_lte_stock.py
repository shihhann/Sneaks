from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("products", "0004_remove_productvariant_reserved_quantity"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            database_operations=[],
            state_operations=[
                migrations.RemoveConstraint(
                    model_name="productvariant",
                    name="reserved_stock_lte_stock",
                ),
            ],
        ),
    ]