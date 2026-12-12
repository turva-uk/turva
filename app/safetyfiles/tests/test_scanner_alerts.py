"""TH-012: the people running Turva hear before the scanner stops uploads.

Each test runs `check_scanner`'s checks against the fake clamd in
`conftest.py`, whose signatures are from 11 December 2026 at 08:24 UTC.
Uploads are refused once they are more than 7 days old, after 18 December.
"""

from __future__ import annotations

import socket
from datetime import UTC, datetime, timedelta

import pytest
from django.core import mail
from django.core.management import CommandError, call_command

from app.safetyfiles.clamd import ClamdScanner
from app.safetyfiles.models import ScannerAlertState
from app.safetyfiles.scanner_alerts import check_and_alert
from app.safetyfiles.scanners import scanner_is_configured

pytestmark = pytest.mark.django_db

PUBLISHED = datetime(2026, 12, 11, 8, 24, 1, tzinfo=UTC)
FOUR_DAYS_ON = PUBLISHED + timedelta(days=4, hours=1)


@pytest.fixture(autouse=True)
def _alert_addresses(settings) -> None:
    settings.SCANNER_ALERT_EMAILS = ["scanner-alerts@turva.test"]
    settings.SITE_BASE_URL = "https://turva.example"


def unreachable() -> ClamdScanner:
    with socket.socket() as unused:
        unused.bind(("127.0.0.1", 0))
        port = unused.getsockname()[1]

    return ClamdScanner(host="127.0.0.1", port=port, timeout=1)


class TestSignatureAge:
    def test_fresh_signatures_send_nothing(self, clamd) -> None:
        _, scanner = clamd

        sent = check_and_alert(scanner, PUBLISHED + timedelta(days=3, hours=23))

        assert sent is None
        assert mail.outbox == []

    def test_signatures_four_days_old_send_one_alert_naming_when_uploads_stop(self, clamd) -> None:
        _, scanner = clamd

        check_and_alert(scanner, FOUR_DAYS_ON)

        [message] = mail.outbox
        assert message.to == ["scanner-alerts@turva.test"]
        assert message.subject == (
            "Turva's malware signatures are 4 days old: https://turva.example"
        )
        assert "downloads will be refused from 18 December 2026 08:24 UTC" in message.body
        assert "database.clamav.net" in message.body
        assert "freshclam" in message.body

    def test_a_second_run_the_same_day_sends_nothing(self, clamd) -> None:
        _, scanner = clamd

        check_and_alert(scanner, FOUR_DAYS_ON)
        check_and_alert(scanner, FOUR_DAYS_ON + timedelta(minutes=15))
        check_and_alert(scanner, FOUR_DAYS_ON + timedelta(hours=23))

        assert len(mail.outbox) == 1

    def test_a_run_a_day_later_sends_a_reminder(self, clamd) -> None:
        _, scanner = clamd

        check_and_alert(scanner, FOUR_DAYS_ON)
        check_and_alert(scanner, FOUR_DAYS_ON + timedelta(days=1))

        assert [message.subject for message in mail.outbox] == [
            "Turva's malware signatures are 4 days old: https://turva.example",
            "Turva's malware signatures are 5 days old: https://turva.example",
        ]

    def test_once_uploads_have_stopped_the_alert_says_so(self, clamd) -> None:
        _, scanner = clamd

        check_and_alert(scanner, PUBLISHED + timedelta(days=8))

        [message] = mail.outbox
        assert "downloads have been refused since 18 December 2026 08:24 UTC" in message.body

    def test_recovery_sends_one_all_clear(self, clamd) -> None:
        fake, scanner = clamd
        check_and_alert(scanner, FOUR_DAYS_ON)
        fake.version = b"ClamAV 1.5.5/27855/Tue Dec 15 07:00:00 2026"

        check_and_alert(scanner, FOUR_DAYS_ON + timedelta(minutes=15))
        check_and_alert(scanner, FOUR_DAYS_ON + timedelta(minutes=30))

        assert len(mail.outbox) == 2
        all_clear = mail.outbox[1]
        assert all_clear.subject == (
            "Turva's malware scanner is working again: https://turva.example"
        )
        assert "27855" in all_clear.body


class TestUnreachable:
    def test_unreachable_for_ten_minutes_sends_nothing(self) -> None:
        start = datetime(2026, 12, 12, 9, 0, tzinfo=UTC)
        scanner = unreachable()

        check_and_alert(scanner, start)
        check_and_alert(scanner, start + timedelta(minutes=10))

        assert mail.outbox == []

    def test_unreachable_for_fifteen_minutes_sends_one_alert(self) -> None:
        start = datetime(2026, 12, 12, 9, 0, tzinfo=UTC)
        scanner = unreachable()

        check_and_alert(scanner, start)
        check_and_alert(scanner, start + timedelta(minutes=15))
        check_and_alert(scanner, start + timedelta(minutes=30))

        [message] = mail.outbox
        assert message.subject == (
            "Turva's malware scanner cannot be reached: https://turva.example"
        )
        assert "since 12 December 2026 09:00 UTC" in message.body
        assert "Every supplier upload and download is refused" in message.body

    def test_a_restart_that_recovers_in_time_sends_no_all_clear(self, clamd) -> None:
        _, scanner = clamd
        start = datetime(2026, 12, 12, 9, 0, tzinfo=UTC)

        check_and_alert(unreachable(), start)
        check_and_alert(scanner, start + timedelta(minutes=10))

        assert mail.outbox == []
        assert ScannerAlertState.objects.get().alert_open is False

    def test_a_failed_send_is_tried_again_next_run(self, clamd, monkeypatch) -> None:
        _, scanner = clamd

        def refuse(*args: object, **kwargs: object) -> None:
            raise OSError("fictional: the mail server is down")

        monkeypatch.setattr("app.safetyfiles.scanner_alerts.send_mail", refuse)
        with pytest.raises(OSError):
            check_and_alert(scanner, FOUR_DAYS_ON)
        monkeypatch.undo()

        check_and_alert(scanner, FOUR_DAYS_ON + timedelta(minutes=15))

        assert len(mail.outbox) == 1


class TestCommand:
    def test_it_checks_the_configured_scanner(self, clamd, settings) -> None:
        _, scanner = clamd
        settings.CLAMD_HOST = scanner.host
        settings.CLAMD_PORT = scanner.port

        call_command("check_scanner")

        assert ScannerAlertState.objects.get().condition in {"fine", "stale"}

    def test_it_refuses_without_a_scanner(self, settings) -> None:
        settings.CLAMD_HOST = ""

        with pytest.raises(CommandError, match="CLAMD_HOST"):
            call_command("check_scanner")

    def test_it_refuses_without_anyone_to_tell(self, settings) -> None:
        settings.CLAMD_HOST = "clamav"
        settings.SCANNER_ALERT_EMAILS = []

        with pytest.raises(CommandError, match="SCANNER_ALERT_EMAILS"):
            call_command("check_scanner")


class TestStartUpCheck:
    def test_production_without_alert_addresses_will_not_start(self, settings) -> None:
        settings.DEBUG = False
        settings.CLAMD_HOST = "clamav"
        settings.SCANNER_ALERT_EMAILS = []

        [error] = scanner_is_configured()

        assert error.id == "safetyfiles.E002"
