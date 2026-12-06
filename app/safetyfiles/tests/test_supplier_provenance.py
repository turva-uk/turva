"""TH-007/TH-010: supplier provenance in the PDF, and originals after a restore.

The PDF names each supplier document by its checksum and stated details, with
none of the supplier's own text. A restore that brings a safety file back
without its originals reports them as missing rather than present.
"""

from __future__ import annotations

from datetime import date
from io import BytesIO, StringIO
from pathlib import Path
from uuid import uuid4

import pytest
from django.core.files.storage import storages
from django.core.management import call_command
from pypdf import PdfReader

import safety_file as storage_layer
from app.accounts.models import User
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.pdf_export import safety_file_pdf
from app.safetyfiles.pdf_worker import provenance
from app.safetyfiles.services import SafetyFileDetails, create_safety_file
from app.safetyfiles.sources import original_store, originals_available
from demo.build import build as build_demo
from safety_file import Author, SafetyFileRepository, git
from safety_file.team import FileTeam, TeamPerson

FIXTURES = Path(storage_layer.__file__).resolve().parent / "tests" / "fixtures" / "supplier"
WORD = (FIXTURES / "example-dcb0129.docx").read_bytes()
AUTHOR = Author("Fictional CSO", "cso@riverbank.example.nhs.uk")


def with_a_source(repository: SafetyFileRepository) -> SafetyFileRepository:
    person = TeamPerson(
        user_id=str(uuid4()),
        membership_id=str(uuid4()),
        appointment_id=str(uuid4()),
        name="Fictional Anita Patel",
        email="anita@riverbank.example.nhs.uk",
    )
    repository.save_team(
        FileTeam(
            organisation_id=str(uuid4()),
            organisation_name="Fictional Riverbank Federation",
            accountable=person,
            collaborators=(),
            reason="Fictional adoption.",
        ),
        AUTHOR,
    )
    repository.enable_supplier_sources(AUTHOR)
    repository.add_source(
        WORD,
        store=original_store(),
        author=AUTHOR,
        title="ExampleRecord clinical safety case report",
        supplier="Example Supplier Ltd (fictional)",
        supplier_reference="EXR-CSCR-0042",
        supplier_version="3.1",
        supplier_date=date(2026, 5, 1),
        supplied_filename="EXR CSCR v3.1 FINAL.docx",
        reason="Supplier's DCB0129 for the release being deployed.",
    )
    return repository


def pdf_text(repository: SafetyFileRepository) -> str:
    result = safety_file_pdf(repository, expected_head=repository.head_sha)
    reader = PdfReader(BytesIO(result.path.read_bytes()))
    return "\n".join(page.extract_text() for page in reader.pages)


def test_the_demo_pdf_names_each_source_by_checksum_without_supplier_text(settings):
    repository = with_a_source(build_demo(settings.SAFETY_FILE_ROOT / "sourced-demo"))
    [source] = repository.sources()

    text = pdf_text(repository)
    joined = text.replace("\n", "").replace(" ", "")

    assert "Supplier source provenance" in text
    assert "SRC-001" in text
    assert "EXR-CSCR-0042" in text
    assert "2026-05-01" in text
    assert source.original.sha256 in joined
    assert "identifiers and checksums, no supplier text" in text
    # Neither the document's own title nor any of its hazard rows.
    assert "ExampleRecord" not in text
    assert "Wrong patient record displayed" not in text
    assert repository.is_clean


def test_a_file_without_sources_has_no_provenance_appendix():
    assert provenance([]) == ""


def test_stated_details_are_escaped_and_blanks_are_named():
    html = provenance(
        [
            {
                "id": "SRC-001",
                "status": "active",
                "supplier": "<script>not active</script>",
                "supplier_reference": "",
                "supplier_version": "",
                "supplier_date": "",
                "sha256": "a" * 64,
            }
        ]
    )
    assert "<script>" not in html
    assert "&lt;script&gt;" in html
    assert html.count("Not stated") == 3


@pytest.mark.django_db
class TestRestoreWithoutOriginals:
    @pytest.fixture
    def restored(self, settings):
        owner = User.objects.create_user(
            email="a.patel@riverbank.example.nhs.uk",
            password="correct-horse-battery-7",  # nosec B106 - fictional account fixture.
        )
        file = create_safety_file(
            SafetyFileDetails(
                name="BP@Home remote blood pressure monitoring",
                standard="DCB0160",
                organisation="Riverbank Health Federation",
                intended_use="Remote blood pressure monitoring.",
            ),
            owner,
        )
        repository = with_a_source(file.repository())
        [source] = repository.sources()
        # The restore brought back the safety files and the database, but the
        # original store came back empty.
        sha = source.original.sha256
        storages["supplier_originals"].delete(f"{sha[:2]}/{sha}")
        return repository, source

    def test_the_source_is_reported_without_its_original(self, restored):
        repository, source = restored
        assert originals_available(repository.sources()) == {source.id: False}

    def test_reindex_lists_the_missing_original(self, restored):
        repository, source = restored
        out = StringIO()
        call_command("reindex_safety_files", stdout=out)
        assert f"Supplier original missing: {repository.root.name} {source.id}" in out.getvalue()
        assert "1 supplier originals missing" in out.getvalue()

    def test_a_restored_original_is_available_again(self, restored):
        repository, source = restored
        original_store().put(source.original.sha256, WORD)
        assert originals_available(repository.sources()) == {source.id: True}
        out = StringIO()
        call_command("reindex_safety_files", stdout=out)
        assert "0 supplier originals missing" in out.getvalue()

    def test_a_broken_source_record_does_not_stop_the_file_being_indexed(self, restored):
        repository, _ = restored
        path = repository.root / "sources" / "SRC-001" / "source.yaml"
        path.write_text("id: [unclosed\n", encoding="utf-8")
        git.commit_all(repository.root, "a damaged source record", author=AUTHOR)
        SafetyFile.objects.all().delete()
        owner = User.objects.get()
        out = StringIO()
        call_command("reindex_safety_files", owner=owner.email, stdout=out)
        assert SafetyFile.objects.count() == 1, out.getvalue()
        assert "could not check its supplier originals" in out.getvalue()

    def test_an_unreadable_original_counts_as_unavailable(self, restored):
        repository, source = restored
        sha = source.original.sha256
        original_store().put(sha, WORD)
        path = Path(storages["supplier_originals"].path(f"{sha[:2]}/{sha}"))
        path.chmod(0)
        try:
            assert originals_available(repository.sources()) == {source.id: False}
        finally:
            path.chmod(0o600)
