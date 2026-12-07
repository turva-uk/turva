"""TH-010: adding, superseding and withdrawing a supplier source.

Rejected cases 1, 2, 3 and 5 from `specifications/supplier-input-storage.md`.
The documents are the fictional ones in `fixtures/supplier/`.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import date
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest

from safety_file import Author, SafetyFileRepository, git
from safety_file.errors import (
    DirtyRepositoryError,
    DuplicateSourceError,
    GitError,
    StaleVersionError,
    SupplierClashError,
    UnacceptableDocumentError,
    ValidationError,
)
from safety_file.sources.intake import DOCX, PDF
from safety_file.sources.store import FolderOriginalStore, sha256_of
from safety_file.team import FileTeam, TeamPerson

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"
WORD = (FIXTURES / "example-dcb0129.docx").read_bytes()
PDF_BYTES = (FIXTURES / "example-dcb0129.pdf").read_bytes()


def team() -> FileTeam:
    return FileTeam(
        organisation_id=str(uuid4()),
        organisation_name="Fictional Riverbank Federation",
        accountable=TeamPerson(
            user_id=str(uuid4()),
            membership_id=str(uuid4()),
            appointment_id=str(uuid4()),
            name="Fictional Anita Patel",
            email="anita@riverbank.example.nhs.uk",
        ),
        collaborators=(),
        reason="Explicit fictional adoption.",
    )


@pytest.fixture
def v3(repo: SafetyFileRepository, author: Author) -> SafetyFileRepository:
    repo.save_team(team(), author)
    repo.enable_supplier_sources(author)
    return repo


@pytest.fixture
def store(tmp_path: Path) -> FolderOriginalStore:
    # Outside the safety file's repository, as ADR 0009 requires.
    return FolderOriginalStore(tmp_path / "original-store")


def details(**changes: Any) -> dict[str, Any]:
    data: dict[str, Any] = {
        "title": "ExampleRecord clinical safety case report",
        "supplier": "Example Supplier Ltd (fictional)",
        "supplier_reference": "EXR-CSCR-0042",
        "supplier_version": "3.1",
        "supplier_date": date(2026, 5, 1),
        "supplied_filename": "EXR CSCR v3.1 FINAL.docx",
        "reason": "Supplier's DCB0129 for the release being deployed.",
    }
    data.update(changes)
    return data


def add(repo, store, author, data: bytes = WORD, **changes: Any):
    return repo.add_source(data, store=store, author=author, **details(**changes))


class TestAdding:
    def test_the_original_is_filed_and_only_its_record_is_committed(self, v3, store, author):
        before = v3.head_sha
        source = add(v3, store, author)

        assert source.id == "SRC-001"
        assert source.original.sha256 == sha256_of(WORD)
        assert source.original.size_bytes == len(WORD)
        assert source.original.media_type == DOCX
        assert store.get(source.original.sha256) == WORD
        changed = git.run(["diff", "--name-only", before, "HEAD"], cwd=v3.root).split()
        assert changed == ["sources/SRC-001/source.yaml"]
        assert not any(path.suffix in {".docx", ".pdf"} for path in v3.root.rglob("*"))
        assert v3.history()[0].author_email == author.email
        assert v3.is_clean
        assert v3.sources() == [source]
        assert v3.validate() == []

    def test_a_pdf_is_recorded_as_a_pdf(self, v3, store, author):
        assert add(v3, store, author, PDF_BYTES).original.media_type == PDF

    def test_numbers_follow_on_and_are_never_reused(self, v3, store, author):
        add(v3, store, author)
        second = add(v3, store, author, PDF_BYTES, supplier_version="3.2")
        assert second.id == "SRC-002"

    def test_a_version_two_file_must_enable_sources_first(self, repo, store, author):
        repo.save_team(team(), author)
        with pytest.raises(ValidationError, match="Enable supplier sources"):
            add(repo, store, author)
        assert not store.root.exists()

    def test_an_upload_uses_the_opened_version(self, v3, store, author):
        opened = v3.head_sha
        add(v3, store, author)
        with pytest.raises(StaleVersionError), v3.edit(expected_head=opened):
            add(v3, store, author, PDF_BYTES, supplier_version="3.2")


class TestRefusedBeforeWriting:
    def assert_nothing_written(self, repo, store, head):
        assert repo.head_sha == head
        assert repo.is_clean
        assert not (repo.root / "sources").exists()
        assert not store.root.exists()
        assert repo.next_source_id() == "SRC-001"

    @pytest.mark.parametrize(
        "name",
        [
            "truncated.docx",  # rejected case 2
            "renamed-legacy.docx",  # rejected case 3
            "password-protected.docx",
            "macro-enabled.docx",
        ],
    )
    def test_an_unacceptable_document_writes_nothing(self, v3, store, author, name):
        head = v3.head_sha
        with pytest.raises(UnacceptableDocumentError):
            add(v3, store, author, (FIXTURES / name).read_bytes())
        self.assert_nothing_written(v3, store, head)

    def test_an_oversized_document_writes_nothing(self, v3, store, author):
        head = v3.head_sha
        with pytest.raises(UnacceptableDocumentError, match="limit"):
            v3.add_source(WORD, store=store, author=author, max_bytes=len(WORD) - 1, **details())
        self.assert_nothing_written(v3, store, head)

    def test_rejected_case_1_a_duplicate_under_a_new_name_names_the_source(self, v3, store, author):
        add(v3, store, author)
        head = v3.head_sha
        with pytest.raises(DuplicateSourceError) as refused:
            add(v3, store, author, supplied_filename="renamed.docx", supplier_version="9")
        assert refused.value.existing == "SRC-001"
        assert v3.head_sha == head
        assert v3.next_source_id() == "SRC-002"

    def test_a_withdrawn_duplicate_is_not_reinstated(self, v3, store, author):
        add(v3, store, author)
        v3.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)
        with pytest.raises(DuplicateSourceError):
            add(v3, store, author)

    def test_the_same_supplier_version_with_other_bytes_needs_confirmation(self, v3, store, author):
        add(v3, store, author)
        with pytest.raises(SupplierClashError) as refused:
            add(v3, store, author, PDF_BYTES)
        assert refused.value.existing == ["SRC-001"]
        source = v3.add_source(
            PDF_BYTES, store=store, author=author, confirm_clash=True, **details()
        )
        assert source.id == "SRC-002"

    def test_an_invalid_file_is_not_added_to(self, v3, store, author):
        (v3.root / "sources").mkdir()
        (v3.root / "sources" / "original.docx").write_bytes(WORD)
        git.commit_all(v3.root, "an original added outside Turva", author=author)
        with pytest.raises(ValidationError, match="does not validate"):
            add(v3, store, author)


class TestSupersedeAndWithdraw:
    def test_a_new_version_supersedes_the_old_in_one_commit(self, v3, store, author):
        add(v3, store, author)
        commits = len(v3.history())
        new = add(v3, store, author, PDF_BYTES, supplier_version="3.2", supersedes="SRC-001")
        old = v3.source("SRC-001")
        assert new.supersedes == "SRC-001"
        assert old.status == "superseded" and old.superseded_by == "SRC-002"
        assert len(v3.history()) == commits + 1
        assert v3.validate() == []

    def test_only_an_active_source_can_be_superseded(self, v3, store, author):
        add(v3, store, author)
        v3.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)
        with pytest.raises(ValidationError, match="only an active source"):
            add(v3, store, author, PDF_BYTES, supplier_version="3.2", supersedes="SRC-001")

    def test_withdrawal_needs_a_reason_and_keeps_the_record(self, v3, store, author):
        source = add(v3, store, author)
        with pytest.raises(ValidationError, match="withdrawn_reason"):
            v3.withdraw_source("SRC-001", reason=" ", author=author)
        withdrawn = v3.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)
        assert withdrawn.status == "withdrawn"
        assert v3.source("SRC-001").original == source.original
        # Removing the original from the store is an administrator's separate act.
        assert store.check(source.original.sha256)
        assert v3.validate() == []
        with pytest.raises(ValidationError, match="already withdrawn"):
            v3.withdraw_source("SRC-001", reason="Again.", author=author)


class TestFailedWrite:
    def test_rejected_case_5_a_failed_commit_leaves_the_tree_for_inspection(
        self, v3, store, author, monkeypatch
    ):
        def fail(*args: Any, **kwargs: Any) -> None:
            raise GitError(["commit"], 1, "fictional failure")

        monkeypatch.setattr(git, "commit_all", fail)
        with pytest.raises(GitError):
            add(v3, store, author)
        monkeypatch.undo()

        # Not reset: the record is left for an administrator to inspect, and it
        # blocks further saves rather than being attributed to someone else.
        assert (v3.root / "sources/SRC-001/source.yaml").exists()
        assert not v3.is_clean
        with pytest.raises(DirtyRepositoryError):
            add(v3, store, author, PDF_BYTES, supplier_version="3.2")
        # The original was filed whole, under its checksum, before the commit.
        assert store.get(sha256_of(WORD)) == WORD


class TestReviewFindings:
    """Found in the Phase 2 review: every write refuses a file that does not validate."""

    def break_file(self, repo, author):
        (repo.root / "sources").mkdir(exist_ok=True)
        (repo.root / "sources" / "original.docx").write_bytes(WORD)
        git.commit_all(repo.root, "an original added outside Turva", author=author)

    def test_withdrawal_refuses_a_file_that_does_not_validate(self, v3, store, author):
        add(v3, store, author)
        self.break_file(v3, author)
        head = v3.head_sha
        with pytest.raises(ValidationError, match="does not validate"):
            v3.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)
        assert v3.head_sha == head

    def test_enabling_sources_refuses_a_file_that_does_not_validate(self, repo, author, hazard):
        repo.save_team(team(), author)
        repo.save_hazard(replace(hazard, mitigations=[]), author)
        path = repo.root / repo.path_for(repo.hazard("HAZ-001"))
        path.write_text(
            path.read_text(encoding="utf-8")
            .replace("mitigations: []\n", "")
            .replace("---\n", "---\nmitigations:\n- MIT-009\n", 1),
            encoding="utf-8",
        )
        git.commit_all(repo.root, "a dangling link added outside Turva", author=author)
        head = repo.head_sha
        with pytest.raises(ValidationError, match="does not validate"):
            repo.enable_supplier_sources(author)
        assert repo.head_sha == head


class TestPhase12Findings:
    """A first upload makes the layout upgrade only once nothing can refuse it."""

    @pytest.fixture
    def v2(self, repo: SafetyFileRepository, author: Author) -> SafetyFileRepository:
        repo.save_team(team(), author)
        return repo

    @pytest.mark.parametrize(
        "changes",
        [
            {"data": (FIXTURES / "renamed-legacy.docx").read_bytes()},
            {"supersedes": "SRC-009"},
        ],
    )
    def test_a_refused_first_upload_leaves_the_file_as_it_was(self, v2, store, author, changes):
        head = v2.head_sha

        with pytest.raises((ValidationError, UnacceptableDocumentError)):
            add(v2, store, author, enable_sources=True, **changes)

        assert v2.head_sha == head
        assert not v2.supports_sources

    def test_an_accepted_first_upload_upgrades_then_records(self, v2, store, author):
        source = add(v2, store, author, enable_sources=True)

        assert source.id == "SRC-001"
        assert v2.supports_sources
        assert [commit.subject for commit in v2.history(limit=2)][1] == (
            "feat(sources): allow supplier sources in this safety file"
        )
        assert v2.validate() == []
