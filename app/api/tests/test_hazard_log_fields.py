"""#279: a typed field the hazard log cannot show as typed is refused, never shown.

Every save that writes a hazard or a mitigation into the log is checked
before anything is committed, and the Hazard log page and the PDF export
check the committed fields again with the reading each uses (TH-001,
TH-007, TH-010). Every test runs the real path: the API or the shared
service, and a real Git repository.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import date

import pytest
from django.core.management import call_command
from django.urls import reverse

from app.api.tests.parts import written
from app.api.tests.test_narrative_saves import HAZARD, MITIGATION, NARRATIVE_PARTS
from app.api.tests.test_narrative_saves import file as file
from app.api.tests.test_narrative_saves import owner as owner
from app.api.tests.test_narrative_saves import url as record_url
from app.api.tests.test_safety_documents import commit_change
from app.api.tests.test_sources import adopted as adopted
from app.api.tests.test_sources import head as source_head
from app.api.tests.test_sources import owner_client as owner_client
from app.api.tests.test_sources import team_context as team_context
from app.api.tests.test_sources import uploaded as uploaded
from app.api.tests.test_supplier_decisions import decide, in_cso_words
from app.api.tests.test_supplier_decisions import read as read
from app.safetyfiles.log_report import hazard_log_report
from app.safetyfiles.pdf_contract import PDFExportError
from app.safetyfiles.pdf_export import safety_file_pdf
from safety_file import Author
from safety_file.models import Mitigation
from safety_file.render import draws_callouts, render_hazard_log

pytestmark = pytest.mark.django_db

#: A bell, which no view of the log can show.
UNSHOWABLE = "The daily review\x07 is missed."

FICTIONAL = Author("Fictional operator", "operator@riverbank.example.nhs.uk")


def _post(client, file, kind: str, values: dict):
    return client.post(
        record_url(file, kind),
        {
            **values,
            "narrative": [written(part) for part in NARRATIVE_PARTS],
            "expected_head": file.repository().head_sha,
        },
        content_type="application/json",
    )


def _assert_nothing_saved(response, file, before: str, field: str) -> None:
    assert response.status_code == 422, response.content
    detail = response.json()["detail"]
    assert detail.startswith("Nothing was saved.")
    assert field in detail.lower()
    assert file.repository().head_sha == before
    assert file.repository().is_clean


def _committed_as_typed(file, **changes) -> None:
    """HAZ-001 changed straight through the storage layer, which checks nothing."""
    repository = file.repository()
    hazard = repository.hazard("HAZ-001")
    repository.save_hazard(replace(hazard, **changes), FICTIONAL)


def test_a_hazard_with_a_field_no_view_can_show_is_not_saved(client, owner, file):
    client.force_login(owner)
    before = file.repository().head_sha

    response = _post(client, file, "hazard", {**HAZARD, "cause": UNSHOWABLE})

    _assert_nothing_saved(response, file, before, "the cause holds a character")


def test_an_edit_naming_the_field_is_refused(client, owner, file):
    client.force_login(owner)
    before = file.repository().head_sha

    response = client.patch(
        record_url(file, "hazard", "HAZ-001"),
        {"expected_head": before, "harm": "Harm\x1b[31m in red"},
        content_type="application/json",
    )

    _assert_nothing_saved(response, file, before, "the potential harm")


def test_a_mitigation_with_a_title_no_view_can_show_is_not_saved(client, owner, file):
    client.force_login(owner)
    before = file.repository().head_sha

    response = _post(client, file, "mitigation", {**MITIGATION, "title": "Daily\x07 netting"})

    _assert_nothing_saved(response, file, before, "the title")


def test_a_promoted_hazard_with_a_field_no_view_can_show_is_not_saved(owner_client, read):
    before = source_head(read)

    response = decide(
        owner_client,
        read,
        item="C-001",
        decision="promoted",
        new_hazard=in_cso_words(read, effect="The clinician\x08 reads the wrong results."),
    )

    assert response.status_code == 422, response.content
    assert response.json()["detail"].startswith("Nothing was saved.")
    assert "the effect" in response.json()["detail"].lower()
    assert source_head(read) == before


def test_marks_typed_in_a_field_are_saved_and_shown_as_typed(client, owner, file):
    client.force_login(owner)

    response = client.patch(
        record_url(file, "hazard", "HAZ-001"),
        {
            "expected_head": file.repository().head_sha,
            "cause": "1. Check *before* the batch\n2. See <s>the report</s> (c) $x$",
        },
        content_type="application/json",
    )
    assert response.status_code == 200, response.content

    log = (file.repository_path / "docs/hazards/index.md").read_text(encoding="utf-8")
    assert "1\\. Check \\*before\\* the batch\n\n2\\. See &lt;s&gt;the report&lt;/s&gt;" in log
    page = client.get(
        reverse("v1:safety-document", kwargs={"slug": file.slug, "key": "hazard-log"})
    )
    assert page.json()["document"]["available"] is True


def test_the_hazard_log_page_refuses_a_committed_field_it_cannot_show(client, owner, file):
    client.force_login(owner)
    _committed_as_typed(file, cause=UNSHOWABLE)

    document = client.get(
        reverse("v1:safety-document", kwargs={"slug": file.slug, "key": "hazard-log"})
    ).json()["document"]

    assert document["available"] is False
    assert document["reason"] == "hazard-log-field-unfaithful"
    assert "HAZ-001's cause" in document["message"]
    assert document["blocks"] == []


def test_the_export_refuses_a_committed_field_it_cannot_show(owner, file):
    _committed_as_typed(file, justification=UNSHOWABLE)
    repository = file.repository()

    with pytest.raises(PDFExportError, match="HAZ-001's justification of residual risk"):
        safety_file_pdf(repository, expected_head=repository.head_sha)


def test_an_unlinked_mitigation_is_not_in_the_log_so_is_not_checked(client, owner, file):
    client.force_login(owner)
    file.repository().save_mitigation(
        Mitigation(
            id="MIT-001",
            title="Unlinked\x07 netting",
            status="proposed",
            owner=owner.email,
            created=date(2026, 12, 22),
            updated=date(2026, 12, 22),
            control_type="procedural",
        ),
        FICTIONAL,
    )

    document = client.get(
        reverse("v1:safety-document", kwargs={"slug": file.slug, "key": "hazard-log"})
    ).json()["document"]

    assert document["available"] is True


class TestTheReport:
    def test_a_current_log_is_reported_current(self, file):
        report = hazard_log_report(file.repository())

        assert report.state == "current"
        assert report.unfaithful is None

    def test_a_log_written_before_names_the_hazards_its_next_save_changes(self, file):
        repository = file.repository()
        _committed_as_typed(file, cause="Check *before* the batch")
        older = render_hazard_log(
            hazards=repository.hazards(),
            mitigations=repository.mitigations(),
            name=repository.manifest.name,
            words="lines",
            callouts=draws_callouts(repository.site_settings_at(repository.head_sha)),
        )
        commit_change(file, "docs/hazards/index.md", older)

        report = hazard_log_report(file.repository())

        assert report.state == "older"
        assert report.writing == "lines"
        assert report.changed == ("HAZ-001",)

    def test_a_stale_log_is_reported_out_of_date(self, file):
        commit_change(file, "docs/hazards/index.md", "# Hazard log\n\nFictional stale text.\n")

        assert hazard_log_report(file.repository()).state == "out-of-date"

    def test_a_field_no_view_can_show_is_named(self, file):
        _committed_as_typed(file, cause=UNSHOWABLE)

        assert hazard_log_report(file.repository()).unfaithful == "HAZ-001's cause"

    def test_the_command_writes_nothing(self, file, capsys):
        before = file.repository().head_sha

        call_command("hazard_log_report", file.slug)

        out = capsys.readouterr().out
        assert f"{file.slug}: its hazard log is written as a save writes it now." in out
        assert out.rstrip().endswith("Nothing was written.")
        assert file.repository().head_sha == before
