from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.management.base import BaseCommand, CommandError

from apps.orders.services import expire_abandoned_razorpay_orders


class Command(BaseCommand):
    help = "Cancel abandoned Razorpay orders whose payment deadline has expired."

    def add_arguments(self, parser):
        parser.add_argument(
            "--limit",
            type=int,
            default=100,
            help="Maximum number of expired Razorpay orders to process (default: 100).",
        )

    def handle(self, *args, **options):
        limit = options["limit"]
        if limit <= 0:
            raise CommandError("--limit must be a positive integer.")

        try:
            summary = expire_abandoned_razorpay_orders(limit=limit)
        except DjangoValidationError as exc:
            raise CommandError("; ".join(exc.messages)) from exc
        except Exception as exc:
            raise CommandError(
                f"Failed to process expired Razorpay orders: {exc}"
            ) from exc

        self.stdout.write(f"Candidates: {summary['candidates']}")
        self.stdout.write(f"Cancelled: {summary['cancelled']}")
        self.stdout.write(f"Skipped: {summary['skipped']}")
        self.stdout.write(f"Failed: {summary['failed']}")

        errors = summary.get("errors") or []
        if errors:
            for item in errors:
                self.stdout.write(
                    self.style.ERROR(
                        f"Order #{item['order_id']} failed: {item['error']}"
                    )
                )

        if summary["failed"] > 0:
            raise CommandError(
                f"Expired Razorpay order cleanup completed with {summary['failed']} failure(s)."
            )

        self.stdout.write(
            self.style.SUCCESS(
                "Completed expired Razorpay order cleanup."
            )
        )
