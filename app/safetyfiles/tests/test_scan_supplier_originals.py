"""TH-012: every stored supplier original can be rescanned, and nothing is changed."""

from __future__ import annotations

import pytest
from django.core.management import CommandError, call_command

from app.api.tests.test_sources import adopted as adopted
from app.api.tests.test_sources import head, upload
from app.api.tests.test_sources import owner_client as owner_client
from app.api.tests.test_sources import team_context as team_context
from app.api.tests.test_sources import uploaded as uploaded
from app.safetyfiles import scanners
from safety_file.tests.scanners import FakeScanner

pytestmark = pytest.mark.django_db


def run(capsys) -> str:
    call_command("scan_supplier_originals")
    return capsys.readouterr().out


def test_clean_originals_are_counted_and_nothing_changes(adopted, uploaded, capsys) -> None:
    before = head(adopted)

    output = run(capsys)

    assert "Scanned 1 supplier originals. 0 need attention." in output
    assert head(adopted) == before


def test_a_finding_names_the_file_source_and_checksum(
    adopted, uploaded, capsys, monkeypatch
) -> None:
    before = head(adopted)
    monkeypatch.setattr(
        scanners, "configured_scanner", lambda: FakeScanner(signature="Fictional.Test.Signature")
    )

    with pytest.raises(CommandError, match="1 supplier originals need attention"):
        call_command("scan_supplier_originals")

    output = capsys.readouterr().out
    slug = adopted["file"].slug
    sha256 = uploaded["source"]["original"]["sha256"]
    assert f"FOUND Fictional.Test.Signature in {slug} SRC-001 sha256={sha256}" in output
    assert head(adopted) == before
    assert adopted["file"].repository().source("SRC-001").status == "active"


def test_a_scanner_that_cannot_answer_is_reported_not_passed(
    adopted, uploaded, capsys, monkeypatch
) -> None:
    monkeypatch.setattr(
        scanners, "configured_scanner", lambda: FakeScanner(unavailable="Connection refused")
    )

    with pytest.raises(CommandError):
        call_command("scan_supplier_originals")

    assert "NOT SCANNED" in capsys.readouterr().out


def test_every_file_s_originals_are_scanned(adopted, owner_client, capsys) -> None:
    from app.api.tests.test_sources import PDF

    assert upload(owner_client, adopted).status_code == 201
    second = upload(owner_client, adopted, PDF, supplier_version="3.2")
    assert second.status_code == 201

    output = run(capsys)

    assert "Scanned 2 supplier originals." in output
