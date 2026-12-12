"""TH-012: which scanner checks uploads, the log of every scan, and the start-up check."""

from __future__ import annotations

import logging

import pytest

from app.safetyfiles.clamd import ClamdScanner
from app.safetyfiles.scanners import (
    EICAR,
    LoggedScanner,
    NoScanner,
    StandInScanner,
    configured_scanner,
    scanner_is_configured,
)
from safety_file.errors import ScanUnavailableError
from safety_file.sources.originals import sha256_of
from safety_file.tests.scanners import FakeScanner

DOCUMENT = b"%PDF-1.7 Fictional supplier text that must stay out of the log"


class TestChoice:
    def test_a_configured_host_is_scanned_with_clamd(self, settings) -> None:
        settings.CLAMD_HOST = "clamav"
        settings.CLAMD_PORT = 3311
        settings.CLAMD_TIMEOUT = 30

        scanner = configured_scanner()

        assert scanner == ClamdScanner(host="clamav", port=3311, timeout=30)

    def test_development_without_a_host_uses_the_stand_in(self, settings) -> None:
        settings.CLAMD_HOST = ""
        settings.DEBUG = True

        assert isinstance(configured_scanner(), StandInScanner)

    def test_production_without_a_host_refuses_every_scan(self, settings) -> None:
        settings.CLAMD_HOST = ""
        settings.DEBUG = False

        scanner = configured_scanner()

        assert isinstance(scanner, NoScanner)
        with pytest.raises(ScanUnavailableError):
            scanner.scan(DOCUMENT)


class TestStandIn:
    def test_it_flags_only_the_eicar_test_string(self) -> None:
        assert StandInScanner().scan(DOCUMENT).verdict == "clean"

        result = StandInScanner().scan(DOCUMENT + EICAR)

        assert result.verdict == "infected"
        assert result.signature == "Eicar-Test-Signature"


class TestStartUpCheck:
    def test_production_without_a_scanner_will_not_start(self, settings) -> None:
        settings.CLAMD_HOST = ""
        settings.SCANNER_ALERT_EMAILS = ["scanner-alerts@turva.test"]
        settings.DEBUG = False

        [error] = scanner_is_configured()

        assert error.id == "safetyfiles.E001"
        assert error.is_serious()

    def test_production_with_a_scanner_starts(self, settings) -> None:
        settings.CLAMD_HOST = "clamav"
        settings.SCANNER_ALERT_EMAILS = ["scanner-alerts@turva.test"]
        settings.DEBUG = False

        assert scanner_is_configured() == []

    def test_development_may_use_the_stand_in(self, settings) -> None:
        settings.CLAMD_HOST = ""
        settings.DEBUG = True

        assert scanner_is_configured() == []


class TestLog:
    def scanner(self, inner: FakeScanner) -> LoggedScanner:
        return LoggedScanner(inner, user_id=42, safety_file="bp-at-home")

    def test_a_clean_scan_is_logged_with_who_what_and_which_signatures(self, caplog) -> None:
        with caplog.at_level(logging.INFO, logger="app.safetyfiles.scanners"):
            self.scanner(FakeScanner()).scan(DOCUMENT)

        [record] = caplog.records
        message = record.getMessage()
        assert record.levelno == logging.INFO
        for part in (
            "result=clean",
            "user=42",
            "safety_file=bp-at-home",
            f"sha256={sha256_of(DOCUMENT)}",
            "signatures=1 (Fri Dec 11 08:00:00 2026)",
        ):
            assert part in message
        assert "Fictional supplier text" not in message

    def test_an_infected_scan_is_logged_as_a_warning_naming_the_signature(self, caplog) -> None:
        with caplog.at_level(logging.INFO, logger="app.safetyfiles.scanners"):
            self.scanner(FakeScanner(signature="Fictional.Test.Signature")).scan(DOCUMENT)

        [record] = caplog.records
        assert record.levelno == logging.WARNING
        assert "result=infected signature=Fictional.Test.Signature" in record.getMessage()

    @pytest.mark.parametrize(
        ("purpose", "said"),
        [
            ("upload", "an upload"),
            ("download", "a download"),
            ("stored original", "a stored original"),
        ],
    )
    def test_the_log_says_what_the_scan_was_for(self, caplog, purpose, said) -> None:
        scanner = LoggedScanner(
            FakeScanner(), user_id=42, safety_file="bp-at-home", purpose=purpose
        )

        with caplog.at_level(logging.INFO, logger="app.safetyfiles.scanners"):
            scanner.scan(DOCUMENT)

        assert caplog.records[0].getMessage().startswith(f"Malware scan of {said}:")

    def test_a_scan_that_could_not_run_is_logged_and_still_refused(self, caplog) -> None:
        inner = FakeScanner(unavailable="clamd at clamav:3310 did not answer", stale=True)

        with caplog.at_level(logging.INFO, logger="app.safetyfiles.scanners"):
            with pytest.raises(ScanUnavailableError):
                self.scanner(inner).scan(DOCUMENT)

        [record] = caplog.records
        assert record.levelno == logging.WARNING
        assert "stale=True" in record.getMessage()
        assert "did not answer" in record.getMessage()
