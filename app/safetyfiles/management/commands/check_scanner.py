"""Check the malware scanner, and email an alert before it stops uploads.

ADR 0013. Run every 15 minutes, by the `scanner-watch` service in Compose
and a CronJob in the Helm chart. See `app/safetyfiles/scanner_alerts.py`.
"""

from __future__ import annotations

from datetime import UTC

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from app.safetyfiles.clamd import ClamdScanner
from app.safetyfiles.scanner_alerts import check_and_alert


class Command(BaseCommand):
    help = "Check the malware scanner, and email an alert before it stops uploads."

    def handle(self, *args: object, **options: object) -> None:
        if not settings.CLAMD_HOST:
            raise CommandError("No ClamAV daemon is configured: set CLAMD_HOST.")
        if not settings.SCANNER_ALERT_EMAILS:
            raise CommandError("No one would be told: set SCANNER_ALERT_EMAILS.")

        scanner = ClamdScanner(
            host=settings.CLAMD_HOST, port=settings.CLAMD_PORT, timeout=settings.CLAMD_TIMEOUT
        )
        sent = check_and_alert(scanner, timezone.now().astimezone(UTC))

        self.stdout.write(f"Sent: {sent}" if sent else "Nothing to send.")
