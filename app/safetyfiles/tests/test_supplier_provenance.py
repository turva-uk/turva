"""TH-007/TH-010: supplier provenance in the PDF, and originals after a restore.

The PDF names each supplier document by its checksum and stated details, with
none of the supplier's own text. Each original is committed in the safety
file's history (ADR 0011), so restoring the file restores its originals.
"""

from __future__ import annotations

from datetime import date
from io import BytesIO, StringIO
from pathlib import Path
from uuid import uuid4

import pytest
from django.core.management import call_command
from pypdf import PdfReader

import safety_file as storage_layer
from app.accounts.models import User
from app.organisations.testing import owner_controlled_file
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.pdf_export import safety_file_pdf
from app.safetyfiles.pdf_worker import provenance
from app.safetyfiles.services import SafetyFileDetails
from app.safetyfiles.sources import originals_available
from demo.build import build as build_demo
from safety_file import Author, SafetyFileRepository
from safety_file.sources.scanning import check_upload
from safety_file.team import FileTeam, TeamPerson
from safety_file.tests.scanners import CLEAN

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
            members=(),
            reason="Fictional adoption.",
        ),
        AUTHOR,
    )
    repository.enable_supplier_sources(AUTHOR)
    repository.add_source(
        check_upload(WORD, scanner=CLEAN),
        author=AUTHOR,
        title="ExampleRecord clinical safety case report",
        supplier="Example Supplier Ltd (fictional)",
        supplier_reference="EXR-CSCR-0042",
        supplier_version="3.1",
        supplier_date=date(2026, 5, 1),
        supplied_filename="EXR CSCR v3.1 FINAL.docx",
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


def test_a_file_under_an_nda_says_so_on_its_cover(settings):
    """ADR 0011: a printed copy of a file under an NDA carries the warning."""
    repository = with_a_source(build_demo(settings.SAFETY_FILE_ROOT / "nda-demo"))
    assert "non-disclosure agreement" not in pdf_text(repository)

    repository.set_confidentiality(under_nda=True, reason="", author=AUTHOR)
    cover = pdf_text(repository).split("Controlled contents")[0].replace("\n", " ")

    assert "Under a non-disclosure agreement (NDA): not to be shared" in cover
    assert "the organisation named on its clinical safety team." in cover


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
class TestRestoreFromGitAlone:
    """ADR 0011: the original is in the file's history, so a restored file has it."""

    def test_a_reindexed_file_still_has_its_original(self):
        owner = User.objects.create_user(
            email="a.patel@riverbank.example.nhs.uk",
            password="correct-horse-battery-7",  # nosec B106 - fictional account fixture.
        )
        owner.is_verified = True
        owner.save(update_fields=["is_verified"])
        # An older file, which `with_a_source()` adopts into a team of its own.
        file = owner_controlled_file(
            SafetyFileDetails(
                name="BP@Home remote blood pressure monitoring",
                standard="DCB0160",
                intended_use="Remote blood pressure monitoring.",
            ),
            owner,
        )
        repository = with_a_source(file.repository())
        # The database came back empty; only the safety files were restored.
        SafetyFile.objects.all().delete()

        out = StringIO()
        call_command("reindex_safety_files", owner=owner.email, stdout=out)

        assert SafetyFile.objects.count() == 1, out.getvalue()
        assert repository.original("SRC-001") == WORD
        assert originals_available(repository, repository.sources()) == {"SRC-001": True}
