"""TH-010: adding, superseding and withdrawing a supplier source.

Rejected cases 1, 2, 3 and 5 from `specifications/supplier-input-storage.md`.
The documents are the fictional ones in `fixtures/supplier/`.
"""

from __future__ import annotations

import inspect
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
    OriginalMismatchError,
    RefusedDownloadError,
    StaleVersionError,
    SupplierClashError,
    UnacceptableDocumentError,
    ValidationError,
)
from safety_file.models import Hazard
from safety_file.sources import Source
from safety_file.sources.intake import DOCX, PDF
from safety_file.sources.originals import sha256_of
from safety_file.sources.scanning import MalwareScanner, check_download, check_upload
from safety_file.team import FileTeam, TeamPerson

from .scanners import FakeScanner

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
        members=(),
        reason="Explicit fictional adoption.",
    )


@pytest.fixture
def v3(repo: SafetyFileRepository, author: Author) -> SafetyFileRepository:
    repo.save_team(team(), author)
    repo.enable_supplier_sources(author)
    return repo


def details(**changes: Any) -> dict[str, Any]:
    data: dict[str, Any] = {
        "title": "ExampleRecord clinical safety case report",
        "supplier": "Example Supplier Ltd (fictional)",
        "supplier_reference": "EXR-CSCR-0042",
        "supplier_version": "3.1",
        "supplier_date": date(2026, 5, 1),
        "supplied_filename": "EXR CSCR v3.1 FINAL.docx",
    }
    data.update(changes)
    return data


def add(
    repo: SafetyFileRepository,
    author: Author,
    data: bytes = WORD,
    *,
    scanner: MalwareScanner | None = None,
    **changes: Any,
) -> Source:
    upload = check_upload(data, scanner=scanner or FakeScanner())

    return repo.add_source(upload, author=author, **details(**changes))


class TestAdding:
    def test_the_original_is_committed_beside_its_record(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        before = v3.head_sha
        source = add(v3, author)

        assert source.id == "SRC-001"
        assert source.original.sha256 == sha256_of(WORD)
        assert source.original.size_bytes == len(WORD)
        assert source.original.media_type == DOCX
        changed = git.run(["diff", "--name-only", before, "HEAD"], cwd=v3.root).split()
        assert changed == ["sources/SRC-001/original.docx", "sources/SRC-001/source.yaml"]
        assert v3.original("SRC-001") == WORD
        assert v3.original("SRC-001", version=v3.head_sha) == WORD
        assert v3.history()[0].author_email == author.email
        assert v3.is_clean
        assert v3.sources() == [source]
        assert v3.validate() == []

    def test_a_pdf_is_recorded_as_a_pdf(self, v3: SafetyFileRepository, author: Author) -> None:
        assert add(v3, author, PDF_BYTES).original.media_type == PDF

    def test_numbers_follow_on_and_are_never_reused(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)
        second = add(v3, author, PDF_BYTES, supplier_version="3.2")
        assert second.id == "SRC-002"

    def test_a_version_two_file_must_enable_sources_first(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.save_team(team(), author)
        with pytest.raises(ValidationError, match="Enable supplier sources"):
            add(repo, author)
        assert not (repo.root / "sources").exists()

    def test_an_upload_uses_the_opened_version(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        opened = v3.head_sha
        add(v3, author)
        with pytest.raises(StaleVersionError), v3.edit(expected_head=opened):
            add(v3, author, PDF_BYTES, supplier_version="3.2")


class TestRefusedBeforeWriting:
    def assert_nothing_written(self, repo: SafetyFileRepository, head: str) -> None:
        assert repo.head_sha == head
        assert repo.is_clean
        assert not (repo.root / "sources").exists()
        assert repo.next_source_id() == "SRC-001"

    @pytest.mark.parametrize(
        "name",
        [
            "truncated.docx",  # rejected case 2
            "renamed-legacy.docx",  # rejected case 3
            "password-protected.docx",
            "macro-enabled.docx",
            # TH-012: active content, refused before a number is used up.
            "activex-control.docx",
            "dde-field.docx",
            "embedded-nested.docx",
        ],
    )
    def test_an_unacceptable_document_writes_nothing(
        self, v3: SafetyFileRepository, author: Author, name: str
    ) -> None:
        head = v3.head_sha
        with pytest.raises(UnacceptableDocumentError):
            add(v3, author, (FIXTURES / name).read_bytes())
        self.assert_nothing_written(v3, head)

    def test_an_oversized_document_writes_nothing(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        head = v3.head_sha
        with pytest.raises(UnacceptableDocumentError, match="limit"):
            check_upload(WORD, scanner=FakeScanner(), max_bytes=len(WORD) - 1)
        self.assert_nothing_written(v3, head)

    def test_rejected_case_1_a_duplicate_under_a_new_name_names_the_source(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)
        head = v3.head_sha
        with pytest.raises(DuplicateSourceError) as refused:
            add(v3, author, supplied_filename="renamed.docx", supplier_version="9")
        assert refused.value.existing == "SRC-001"
        assert v3.head_sha == head
        assert v3.next_source_id() == "SRC-002"

    def test_a_withdrawn_duplicate_is_not_reinstated(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)
        v3.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)
        with pytest.raises(DuplicateSourceError):
            add(v3, author)

    def test_the_same_supplier_version_with_other_bytes_needs_confirmation(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)
        with pytest.raises(SupplierClashError) as refused:
            add(v3, author, PDF_BYTES)
        assert refused.value.existing == ["SRC-001"]
        source = add(v3, author, PDF_BYTES, confirm_clash=True)
        assert source.id == "SRC-002"

    def test_an_invalid_file_is_not_added_to(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        (v3.root / "sources").mkdir()
        (v3.root / "sources" / "original.docx").write_bytes(WORD)
        git.commit_all(v3.root, "an original added outside Turva", author=author)
        with pytest.raises(ValidationError, match="does not validate"):
            add(v3, author)


class TestMalwareScan:
    """TH-012: every upload is scanned for known malware before it is stored."""

    def assert_nothing_written(self, repo: SafetyFileRepository, head: str) -> None:
        TestRefusedBeforeWriting.assert_nothing_written(self, repo, head)  # type: ignore[arg-type]

    def test_a_clean_document_is_scanned_whole_then_stored(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        scanner = FakeScanner()

        source = add(v3, author, scanner=scanner)

        assert scanner.scanned == [WORD]
        assert source.id == "SRC-001"

    def test_the_scan_is_not_recorded_in_the_safety_file(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)

        record = (v3.root / "sources" / "SRC-001" / "source.yaml").read_text()
        message = git.run(["log", "-1", "--format=%B"], cwd=v3.root)
        for text in (record, message):
            assert "Fictional scanner" not in text
            assert "scan" not in text.lower()

    def test_an_infected_document_is_refused_naming_the_signature(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        head = v3.head_sha

        with pytest.raises(UnacceptableDocumentError) as refused:
            add(v3, author, scanner=FakeScanner(signature="Fictional.Test.Signature"))

        assert refused.value.reason == "malware-found"
        assert str(refused.value) == (
            "Turva's malware scanner found Fictional.Test.Signature in this document. Nothing "
            "was written. Ask the supplier for a clean copy."
        )
        self.assert_nothing_written(v3, head)

    def test_a_scanner_that_cannot_answer_refuses_the_upload(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        head = v3.head_sha

        with pytest.raises(UnacceptableDocumentError) as refused:
            add(v3, author, scanner=FakeScanner(unavailable="Connection refused"))

        assert refused.value.reason == "scan-unavailable"
        assert "could not check this document for malware" in str(refused.value)
        assert "Try again later" in str(refused.value)
        # The administrator's reason stays out of what the person is shown.
        assert "Connection refused" not in str(refused.value)
        self.assert_nothing_written(v3, head)

    def test_stale_signatures_refuse_the_upload_and_say_so(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        head = v3.head_sha
        scanner = FakeScanner(unavailable="Signatures from 1 December", stale=True)

        with pytest.raises(UnacceptableDocumentError) as refused:
            add(v3, author, scanner=scanner)

        assert refused.value.reason == "scan-unavailable"
        assert "signatures are out of date" in str(refused.value)
        self.assert_nothing_written(v3, head)

    def test_a_refused_first_upload_leaves_the_file_unupgraded(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.save_team(team(), author)
        head = repo.head_sha

        with pytest.raises(UnacceptableDocumentError):
            add(repo, author, scanner=FakeScanner(unavailable="Timed out"), enable_sources=True)

        assert repo.head_sha == head
        assert not repo.supports_sources

    def test_the_cheap_checks_run_before_the_scan(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        scanner = FakeScanner()

        with pytest.raises(UnacceptableDocumentError):
            add(v3, author, (FIXTURES / "macro-enabled.docx").read_bytes(), scanner=scanner)

        assert scanner.scanned == []

    def test_only_a_checked_upload_is_stored(self) -> None:
        # The type is the guarantee: a document reaches `add_source` only
        # through `check_upload`, which scans it.
        parameters = inspect.signature(SafetyFileRepository.add_source).parameters

        assert parameters["upload"].annotation == "CheckedUpload"
        assert "data" not in parameters


class TestSupersedeAndWithdraw:
    def test_a_new_version_supersedes_the_old_in_one_commit(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)
        commits = len(v3.history())
        new = add(v3, author, PDF_BYTES, supplier_version="3.2", supersedes="SRC-001")
        old = v3.source("SRC-001")
        assert new.supersedes == "SRC-001"
        assert old.status == "superseded" and old.superseded_by == "SRC-002"
        assert len(v3.history()) == commits + 1
        assert v3.validate() == []

    def test_only_an_active_source_can_be_superseded(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)
        v3.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)
        with pytest.raises(ValidationError, match="only an active source"):
            add(v3, author, PDF_BYTES, supplier_version="3.2", supersedes="SRC-001")

    def test_withdrawal_needs_a_reason_and_keeps_the_record(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        source = add(v3, author)
        with pytest.raises(ValidationError, match="withdrawn_reason"):
            v3.withdraw_source("SRC-001", reason=" ", author=author)
        withdrawn = v3.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)
        assert withdrawn.status == "withdrawn"
        assert v3.source("SRC-001").original == source.original
        # The original stays in the file: removing it means rewriting history.
        assert v3.original("SRC-001") == WORD
        assert v3.validate() == []
        with pytest.raises(ValidationError, match="already withdrawn"):
            v3.withdraw_source("SRC-001", reason="Again.", author=author)


class TestFailedWrite:
    def test_rejected_case_5_a_failed_commit_leaves_the_tree_for_inspection(
        self, v3: SafetyFileRepository, author: Author, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def fail(*args: Any, **kwargs: Any) -> None:
            raise GitError(["commit"], 1, "fictional failure")

        monkeypatch.setattr(git, "commit_all", fail)
        with pytest.raises(GitError):
            add(v3, author)
        monkeypatch.undo()

        # Not reset: the record is left for an administrator to inspect, and it
        # blocks further saves rather than being attributed to someone else.
        assert (v3.root / "sources/SRC-001/source.yaml").exists()
        assert not v3.is_clean
        with pytest.raises(DirtyRepositoryError):
            add(v3, author, PDF_BYTES, supplier_version="3.2")
        # The original is left beside its record, uncommitted, for inspection.
        assert (v3.root / "sources/SRC-001/original.docx").read_bytes() == WORD


class TestReviewFindings:
    """Found in the Phase 2 review: every write refuses a file that does not validate."""

    def break_file(self, repo: SafetyFileRepository, author: Author) -> None:
        (repo.root / "sources").mkdir(exist_ok=True)
        (repo.root / "sources" / "original.docx").write_bytes(WORD)
        git.commit_all(repo.root, "an original added outside Turva", author=author)

    def test_withdrawal_refuses_a_file_that_does_not_validate(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)
        self.break_file(v3, author)
        head = v3.head_sha
        with pytest.raises(ValidationError, match="does not validate"):
            v3.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)
        assert v3.head_sha == head

    def test_enabling_sources_refuses_a_file_that_does_not_validate(
        self, repo: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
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
    def test_a_refused_first_upload_leaves_the_file_as_it_was(
        self, v2: SafetyFileRepository, author: Author, changes: dict[str, Any]
    ) -> None:
        head = v2.head_sha

        with pytest.raises((ValidationError, UnacceptableDocumentError)):
            add(v2, author, enable_sources=True, **changes)

        assert v2.head_sha == head
        assert not v2.supports_sources

    def test_an_accepted_first_upload_upgrades_then_records(
        self, v2: SafetyFileRepository, author: Author
    ) -> None:
        source = add(v2, author, enable_sources=True)

        assert source.id == "SRC-001"
        assert v2.supports_sources
        assert [commit.subject for commit in v2.history(limit=2)][1] == (
            "feat(sources): allow supplier sources in this safety file"
        )
        assert v2.validate() == []


class TestTheOriginalInGit:
    """ADR 0011 and rule 9: each source holds exactly its original, matching its checksum."""

    def test_an_older_version_of_the_file_still_gives_the_original(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)
        opened = v3.head_sha
        v3.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)

        assert v3.original("SRC-001", version=opened) == WORD

    def test_rejected_case_7_a_changed_original_is_refused_and_reported(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)
        original = v3.root / "sources/SRC-001/original.docx"
        original.write_bytes(PDF_BYTES)
        git.commit_all(v3.root, "an original changed outside Turva", author=author)

        with pytest.raises(OriginalMismatchError):
            v3.original("SRC-001")
        with pytest.raises(OriginalMismatchError):
            v3.original("SRC-001", version=v3.head_sha)
        assert not v3.original_available(v3.source("SRC-001"))
        assert "SRC-001/original.docx does not match its recorded checksum" in v3.validate()

    def test_a_missing_original_is_reported(self, v3: SafetyFileRepository, author: Author) -> None:
        add(v3, author)
        (v3.root / "sources/SRC-001/original.docx").unlink()
        git.commit_all(v3.root, "an original removed outside Turva", author=author)

        problems = v3.validate()
        assert "SRC-001 has no original.docx" in problems
        assert (
            "sources/SRC-001/original.docx has been removed; supplier records are never deleted"
            in problems
        )
        with pytest.raises(FileNotFoundError):
            v3.original("SRC-001", version=v3.head_sha)

    def test_an_original_of_another_type_beside_it_is_refused(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        add(v3, author)
        (v3.root / "sources/SRC-001/original.pdf").write_bytes(PDF_BYTES)
        git.commit_all(v3.root, "a second original added outside Turva", author=author)

        assert "SRC-001 holds original.pdf, which a source must not contain" in v3.validate()


class TestDownloadRescan:
    """TH-012: a stored original is rescanned before it is given out, by the same rules."""

    def test_a_clean_original_passes(self) -> None:
        scanner = FakeScanner()

        result = check_download(WORD, scanner=scanner)

        assert result.verdict == "clean"
        assert scanner.scanned == [WORD]

    def test_an_infected_original_is_refused_telling_the_cso_to_tell_their_administrator(
        self,
    ) -> None:
        with pytest.raises(RefusedDownloadError) as refused:
            check_download(WORD, scanner=FakeScanner(signature="Fictional.Test.Signature"))

        assert refused.value.reason == "malware-found"
        assert "Fictional.Test.Signature" in str(refused.value)
        assert "Tell your administrator" in str(refused.value)

    @pytest.mark.parametrize(
        ("stale", "said"), [(False, "Try again later"), (True, "signatures are out of date")]
    )
    def test_nothing_is_given_out_unscanned(self, stale: bool, said: str) -> None:
        scanner = FakeScanner(unavailable="clamd did not answer", stale=stale)

        with pytest.raises(RefusedDownloadError) as refused:
            check_download(WORD, scanner=scanner)

        assert refused.value.reason == "scan-unavailable"
        assert said in str(refused.value)
        assert "not downloaded" in str(refused.value)
        assert "did not answer" not in str(refused.value)
