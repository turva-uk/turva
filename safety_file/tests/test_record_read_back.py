"""A hazard's or mitigation's save is read back from Git, as a document's is (ADR 0014).

Git can change what it stores, through a line-ending rule or a filter in
`.gitattributes`. A narrative is proven before it is written, so the save
then reads each file it wrote back from the new commit, and compares it
byte for byte. A mismatch names the commit and leaves it for an
administrator, never reset. Each test uses a throwaway safety file from
`conftest.py`.
"""

from __future__ import annotations

from dataclasses import replace

import pytest

from safety_file import Author, SafetyFileRepository, git
from safety_file.errors import DocumentIntegrityError, DocumentReadBackError
from safety_file.models import Hazard, Mitigation

from .test_record_decision import decide, in_cso_words
from .test_record_decision import read as read
from .test_record_decision import unread as unread

#: A narrative written with carriage returns, which a line-ending rule rewrites.
WINDOWS_NARRATIVE = "## Notes\r\n\r\nA fictional note with Windows line endings.\r\n"


def commit_count(repo: SafetyFileRepository) -> int:
    return len(repo.history(limit=None))


def committed_bytes(repo: SafetyFileRepository, path: str) -> bytes:
    entry = git.tree_entry(repo.root, "HEAD", path)
    assert entry is not None

    return git.blob_bytes(repo.root, entry[2])


def rewrite_line_endings(repo: SafetyFileRepository, author: Author) -> None:
    """Commit a rule that makes Git store line feeds for text written with CRLF."""
    (repo.root / ".gitattributes").write_text("*.md text eol=lf\n", encoding="utf-8")
    git.run(["add", "--all"], cwd=repo.root)
    git.run(["commit", "--quiet", "-m", "test: line endings"], cwd=repo.root, author=author)


def test_a_hazard_save_git_holds_exactly_is_returned_as_usual(
    repo: SafetyFileRepository, author: Author, hazard: Hazard
) -> None:
    sha = repo.save_hazard(hazard, author)

    assert sha == repo.head_sha
    assert repo.hazard("HAZ-001").body.strip() == hazard.body.strip()
    assert repo.is_clean


def test_a_hazards_narrative_git_rewrote_raises_and_the_commit_is_kept(
    repo: SafetyFileRepository, author: Author, hazard: Hazard
) -> None:
    rewrite_line_endings(repo, author)
    before = commit_count(repo)

    with pytest.raises(DocumentReadBackError) as mismatch:
        repo.save_hazard(replace(hazard, body=WINDOWS_NARRATIVE), author)

    assert mismatch.value.commit == repo.head_sha
    assert mismatch.value.commit in str(mismatch.value)
    assert "has not been undone" in str(mismatch.value)
    assert commit_count(repo) == before + 1
    path = repo.path_for(hazard)
    assert committed_bytes(repo, path).endswith(b"A fictional note with Windows line endings.\n")


def test_a_mitigations_narrative_git_rewrote_raises(
    repo: SafetyFileRepository, author: Author, mitigation: Mitigation
) -> None:
    rewrite_line_endings(repo, author)

    with pytest.raises(DocumentReadBackError) as mismatch:
        repo.save_mitigation(replace(mitigation, body=WINDOWS_NARRATIVE), author)

    assert mismatch.value.commit == repo.head_sha


def test_the_check_reads_what_git_stored_not_the_working_tree(
    repo: SafetyFileRepository,
    author: Author,
    hazard: Hazard,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # If the read-back read the working tree, a filter that changed only the
    # stored copy would pass. Force a mismatch at the object level alone.
    real = git.blob_bytes
    monkeypatch.setattr(git, "blob_bytes", lambda root, obj: real(root, obj) + b"changed")

    with pytest.raises(DocumentReadBackError):
        repo.save_hazard(hazard, author)


def test_a_save_git_would_store_as_no_change_is_refused_without_a_commit(
    repo: SafetyFileRepository, author: Author, hazard: Hazard
) -> None:
    # Saved once with line feeds, then again with carriage returns under a
    # line-ending rule: Git stores no change, so no commit is made. What was
    # meant is still not what Git holds, and that must not pass.
    repo.save_hazard(replace(hazard, body="## Notes\n\nA fictional note.\n"), author)
    rewrite_line_endings(repo, author)
    head = repo.head_sha

    with pytest.raises(DocumentIntegrityError, match="Nothing was committed"):
        repo.save_hazard(replace(hazard, body="## Notes\r\n\r\nA fictional note.\r\n"), author)

    assert repo.head_sha == head


def test_a_promoted_hazards_narrative_git_rewrote_raises(
    read: SafetyFileRepository, author: Author, hazard: Hazard
) -> None:
    rewrite_line_endings(read, author)

    with pytest.raises(DocumentReadBackError) as mismatch:
        decide(
            read,
            author,
            "C-001",
            "promoted",
            new_hazard=replace(in_cso_words(hazard), body=WINDOWS_NARRATIVE),
        )

    assert mismatch.value.commit == read.head_sha
