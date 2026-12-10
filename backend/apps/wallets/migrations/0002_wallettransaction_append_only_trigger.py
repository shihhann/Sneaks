from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("wallets", "0001_initial"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            CREATE OR REPLACE FUNCTION prevent_wallet_transaction_mutation()
            RETURNS TRIGGER AS $$
            BEGIN
                RAISE EXCEPTION 'WalletTransaction records are append-only and cannot be %.', TG_OP;
            END;
            $$ LANGUAGE plpgsql;

            CREATE TRIGGER wallet_transactions_append_only_trigger
            BEFORE UPDATE OR DELETE ON wallet_transactions
            FOR EACH ROW
            EXECUTE FUNCTION prevent_wallet_transaction_mutation();
            """,
            reverse_sql="""
            DROP TRIGGER IF EXISTS wallet_transactions_append_only_trigger ON wallet_transactions;
            DROP FUNCTION IF EXISTS prevent_wallet_transaction_mutation();
            """,
        ),
    ]
