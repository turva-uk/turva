"""TH-010: recording what Turva read, as an immutable, attributed run.

Needs `python-docx`, from `safety_file/requirements.in`, to read the fictional
Word fixture.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import date
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest

from safety_file import Author, SafetyFileRepository, git
from safety_file.errors import StaleVersionError, ValidationError
from safety_file.sources import Extraction
from safety_file.sources.originals import sha256_of
from safety_file.sources.scanning import check_upload
from safety_file.sources.word import read_word
from safety_file.team import FileTeam, TeamPerson

from .scanners import CLEAN

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"
WORD = (FIXTURES / "example-dcb0129.docx").read_bytes()


@pytest.fixture
def sourced(repo: SafetyFileRepository, author: Author, tmp_path: Path) -> SafetyFileRepository:
    person = TeamPerson(
        user_id=str(uuid4()),
        membership_id=str(uuid4()),
        appointment_id=str(uuid4()),
        name="Fictional Anita Patel",
        email="anita@riverbank.example.nhs.uk",
    )
    repo.save_team(
        FileTeam(
            organisation_id=str(uuid4()),
            organisation_name="Fictional Riverbank Federation",
            accountable=person,
            collaborators=(),
            members=(),
            reason="Fictional adoption.",
        ),
        author,
    )
    repo.enable_supplier_sources(author)
    repo.add_source(
        check_upload(WORD, scanner=CLEAN),
        author=author,
        title="ExampleRecord clinical safety case report",
        supplier="Example Supplier Ltd (fictional)",
        supplier_reference="EXR-CSCR-0042",
        supplier_version="3.1",
        supplier_date=date(2026, 5, 1),
        supplied_filename="EXR CSCR v3.1 FINAL.docx",
    )
    return repo


def reading(extraction_id: str = "EXT-999", **options: Any) -> Extraction:
    return read_word(
        WORD,
        source_id="SRC-001",
        source_sha256=sha256_of(WORD),
        extraction_id=extraction_id,
        **options,
    )


def test_a_run_is_one_attributed_commit_of_its_own_file(
    sourced: SafetyFileRepository, author: Author
) -> None:
    before = sourced.head_sha

    run = sourced.add_extraction(reading(), author=author)

    assert run.id == "EXT-001"
    changed = git.run(["diff", "--name-only", before, "HEAD"], cwd=sourced.root).split()
    assert changed == ["sources/SRC-001/extractions/EXT-001.yaml"]
    assert sourced.history()[0].author_email == author.email
    assert sourced.extractions("SRC-001") == [run]
    assert sourced.validate() == []


def test_re_reading_adds_a_run_and_keeps_the_old_one(
    sourced: SafetyFileRepository, author: Author
) -> None:
    first = sourced.add_extraction(reading(), author=author)
    corrected = sourced.add_extraction(
        reading(column_map={**first.column_map, "cause": 3, "effect": 2}), author=author
    )

    assert corrected.id == "EXT-002"
    assert [run.id for run in sourced.extractions("SRC-001")] == ["EXT-001", "EXT-002"]
    assert sourced.extractions("SRC-001")[0] == first
    assert sourced.validate() == []


def test_a_reading_of_other_bytes_is_refused(sourced: SafetyFileRepository, author: Author) -> None:
    head = sourced.head_sha
    with pytest.raises(ValidationError, match="different bytes"):
        sourced.add_extraction(replace(reading(), source_sha256="0" * 64), author=author)
    assert sourced.head_sha == head


def test_a_withdrawn_source_is_not_read_again(
    sourced: SafetyFileRepository, author: Author
) -> None:
    sourced.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)
    with pytest.raises(ValidationError, match="withdrawn"):
        sourced.add_extraction(reading(), author=author)


def test_a_reading_of_an_unknown_source_is_refused(
    sourced: SafetyFileRepository, author: Author
) -> None:
    with pytest.raises(ValidationError, match="no supplier source SRC-009"):
        sourced.add_extraction(replace(reading(), source="SRC-009"), author=author)


def test_a_run_uses_the_opened_version(sourced: SafetyFileRepository, author: Author) -> None:
    opened = sourced.head_sha
    sourced.add_extraction(reading(), author=author)
    with pytest.raises(StaleVersionError), sourced.edit(expected_head=opened):
        sourced.add_extraction(reading(), author=author)


@pytest.mark.parametrize(
    ("column_map", "message"),
    [
        ({"title": 99}, "does not have"),
        ({"title": 1, "cause": 1}, "one column for two fields"),
        ({"title": 1, "risk": 8}, "unknown fields"),
    ],
)
def test_a_corrected_map_must_name_real_columns_once_each(
    column_map: dict[str, int], message: str
) -> None:
    with pytest.raises(ValidationError, match=message):
        reading(column_map=column_map)
