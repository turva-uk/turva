"""Saving a document page: written byte for byte, committed alone, and read back.

Each test uses a throwaway safety file from `conftest.py`. Nothing touches a
real safety file.
"""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from safety_file import Author, SafetyFileRepository, ValidationError, git
from safety_file.errors import (
    DirtyRepositoryError,
    DocumentIntegrityError,
    DocumentReadBackError,
    StaleVersionError,
)
from safety_file.repository import document_path

PLAN = "docs/clinical-risk-management-plan.md"


def committed_bytes(repo: SafetyFileRepository, revision: str, path: str) -> bytes:
    entry = git.tree_entry(repo.root, revision, path)
    assert entry is not None
    return git.blob_bytes(repo.root, entry[2])


def commit_count(repo: SafetyFileRepository) -> int:
    return len(repo.history(limit=None))


@pytest.mark.parametrize(
    "text",
    [
        pytest.param("# Plan\r\n\r\nWindows line endings.\r\n", id="windows line endings"),
        pytest.param("﻿# Plan\n\nA byte-order mark.\n", id="byte-order mark"),
        pytest.param("# Plan\n\nA line break  \nand trailing spaces.   \n", id="trailing spaces"),
        pytest.param("# Plan\n\nNo final newline.", id="missing final newline"),
        pytest.param("# Plan\n\n<!-- A note for the author. -->\n\nText.\n", id="comment"),
        pytest.param("# Plan\n\n| A | B |\n| - | - |\n| 1 | 2 |\n", id="table"),
    ],
)
def test_the_committed_blob_matches_byte_for_byte(
    repo: SafetyFileRepository, author: Author, text: str
) -> None:
    sha = repo.save_document(PLAN, text, author, message="docs(plan): update")

    assert sha is not None
    assert committed_bytes(repo, sha, PLAN) == text.encode("utf-8")
    assert (repo.root / PLAN).read_bytes() == text.encode("utf-8")


def test_only_the_document_is_in_the_commit(repo: SafetyFileRepository, author: Author) -> None:
    sha = repo.save_document(PLAN, "# Plan\n\nChanged.\n", author, message="docs(plan): update")
    assert sha is not None

    changed = git.run(["show", "--name-only", "--format=", sha], cwd=repo.root).split()
    assert changed == [PLAN]
    assert repo.history()[0].subject == "docs(plan): update"


def test_the_author_is_the_one_passed_in_never_the_global_git_config(
    repo: SafetyFileRepository,
    author: Author,
    other_author: Author,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    config = tmp_path / "global.gitconfig"
    config.write_text("[user]\n\tname = Machine Account\n\temail = machine@example.org\n")
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", str(config))

    repo.save_document(PLAN, "# Plan\n\nChanged.\n", other_author, message="docs(plan): update")

    latest = repo.history()[0]
    assert (latest.author_name, latest.author_email) == (other_author.name, other_author.email)
    committer = git.run(["log", "-1", "--format=%cn <%ce>"], cwd=repo.root).strip()
    assert committer == f"{other_author.name} <{other_author.email}>"


def test_no_change_makes_no_commit(repo: SafetyFileRepository, author: Author) -> None:
    head = repo.head_sha
    text = repo.committed_text(head, PLAN, max_bytes=100_000)

    assert repo.save_document(PLAN, text, author, message="docs(plan): update") is None
    assert repo.head_sha == head


@pytest.mark.parametrize(
    "path",
    [
        "docs/hazards/index.md",
        "docs/hazards/HAZ-001-anything.md",
        "docs/mitigations/MIT-001-anything.md",
        "mkdocs.yml",
        "README.md",
        ".turva/manifest.yaml",
        "docs/index.txt",
        "docs",
        "/docs/index.md",
        "docs/../docs/index.md",
        "docs/./index.md",
        "docs//index.md",
        "docs\\index.md",
        "",
    ],
)
def test_a_path_that_is_not_a_document_is_refused_with_nothing_written(
    repo: SafetyFileRepository, author: Author, path: str
) -> None:
    head = repo.head_sha

    with pytest.raises(ValidationError):
        repo.save_document(path, "# Replaced\n", author, message="docs: update")

    assert repo.head_sha == head
    assert repo.is_clean


def test_a_new_file_is_refused_with_nothing_written(
    repo: SafetyFileRepository, author: Author
) -> None:
    head = repo.head_sha

    with pytest.raises(ValidationError, match="not a document already saved"):
        repo.save_document("docs/new-page.md", "# New\n", author, message="docs: add")

    assert repo.head_sha == head
    assert not (repo.root / "docs" / "new-page.md").exists()


def test_a_committed_symlink_is_refused_and_its_target_untouched(
    repo: SafetyFileRepository, author: Author, tmp_path: Path
) -> None:
    outside = tmp_path / "outside.md"
    outside.write_text("Not evidence.\n", encoding="utf-8")
    target = repo.root / PLAN
    target.unlink()
    os.symlink(outside, target)
    git.run(["add", "--all"], cwd=repo.root)
    git.run(["commit", "--quiet", "-m", "test: link"], cwd=repo.root, author=author)
    head = repo.head_sha

    with pytest.raises(ValidationError):
        repo.save_document(PLAN, "# Replaced\n", author, message="docs(plan): update")

    assert repo.head_sha == head
    assert outside.read_text(encoding="utf-8") == "Not evidence.\n"


@pytest.mark.parametrize(
    "text",
    [pytest.param("# Plan\n\0\n", id="NUL"), pytest.param("# Plan \ud800\n", id="lone surrogate")],
)
def test_text_that_cannot_be_stored_is_refused_before_writing(
    repo: SafetyFileRepository, author: Author, text: str
) -> None:
    head = repo.head_sha
    before = (repo.root / PLAN).read_bytes()

    with pytest.raises(ValidationError):
        repo.save_document(PLAN, text, author, message="docs(plan): update")

    assert repo.head_sha == head
    assert (repo.root / PLAN).read_bytes() == before


def test_a_stale_expected_head_is_refused_with_nothing_written(
    repo: SafetyFileRepository, author: Author
) -> None:
    stale = repo.head_sha
    repo.save_document(PLAN, "# Plan\n\nFirst edit.\n", author, message="docs(plan): first")
    head = repo.head_sha

    with pytest.raises(StaleVersionError), repo.edit(expected_head=stale):
        repo.save_document(PLAN, "# Plan\n\nSecond edit.\n", author, message="docs(plan): second")

    assert repo.head_sha == head
    assert (repo.root / PLAN).read_text(encoding="utf-8") == "# Plan\n\nFirst edit.\n"


def test_a_dirty_tree_is_refused_with_nothing_written(
    repo: SafetyFileRepository, author: Author
) -> None:
    head = repo.head_sha
    stray = repo.root / "docs" / "index.md"
    stray.write_text("# Changed outside Turva\n", encoding="utf-8")

    with pytest.raises(DirtyRepositoryError):
        repo.save_document(PLAN, "# Replaced\n", author, message="docs(plan): update")

    assert repo.head_sha == head
    assert "Replaced" not in (repo.root / PLAN).read_text(encoding="utf-8")


def test_a_file_that_does_not_validate_is_refused(
    repo: SafetyFileRepository, author: Author, monkeypatch: pytest.MonkeyPatch
) -> None:
    head = repo.head_sha
    monkeypatch.setattr(SafetyFileRepository, "validate", lambda self: ["HAZ-001 is broken"])

    with pytest.raises(ValidationError, match="does not validate"):
        repo.save_document(PLAN, "# Replaced\n", author, message="docs(plan): update")

    assert repo.head_sha == head


def test_a_read_back_mismatch_raises_and_is_not_reset(
    repo: SafetyFileRepository, author: Author
) -> None:
    # A line-ending rule makes Git store LF for text written with CRLF, so the
    # committed blob is not what was written. This is the real way it happens.
    (repo.root / ".gitattributes").write_text("*.md text eol=lf\n", encoding="utf-8")
    git.run(["add", "--all"], cwd=repo.root)
    git.run(["commit", "--quiet", "-m", "test: line endings"], cwd=repo.root, author=author)
    before = commit_count(repo)
    text = "# Plan\r\n\r\nWindows line endings.\r\n"

    with pytest.raises(DocumentReadBackError) as mismatch:
        repo.save_document(PLAN, text, author, message="docs(plan): update")

    assert mismatch.value.commit == repo.head_sha
    assert mismatch.value.commit in str(mismatch.value)
    assert commit_count(repo) == before + 1
    assert committed_bytes(repo, repo.head_sha, PLAN) == text.replace("\r\n", "\n").encode()


def test_the_check_sees_what_git_stored_not_the_working_tree(
    repo: SafetyFileRepository, author: Author, monkeypatch: pytest.MonkeyPatch
) -> None:
    # If the read-back read the working tree, a filter that changed only the
    # stored copy would pass. Force a mismatch at the object level alone.
    real = git.blob_bytes
    monkeypatch.setattr(git, "blob_bytes", lambda root, obj: real(root, obj) + b"changed")

    with pytest.raises(DocumentReadBackError):
        repo.save_document(PLAN, "# Plan\n\nChanged.\n", author, message="docs(plan): update")

    assert (repo.root / PLAN).read_text(encoding="utf-8") == "# Plan\n\nChanged.\n"


@pytest.mark.parametrize(
    "path",
    ["docs/index.md", "docs/clinical-risk-management-plan.md", "docs/sub/page.md"],
)
def test_a_document_path_is_given_back_unchanged(path: str) -> None:
    assert document_path(path) == path


def test_the_safety_file_still_opens_after_a_save(
    repo: SafetyFileRepository, author: Author
) -> None:
    repo.save_document(PLAN, "# Plan\n\nChanged.\n", author, message="docs(plan): update")

    reopened = SafetyFileRepository(Path(repo.root))
    assert reopened.is_clean
    assert reopened.validate() == []


def test_a_save_git_would_store_differently_is_refused_even_with_no_commit(
    repo: SafetyFileRepository, author: Author
) -> None:
    # The stored text has line feeds. Saving it with carriage returns under a
    # line-ending rule changes nothing Git stores, so no commit is made: but
    # what was meant is still not what Git holds, and that must not pass.
    (repo.root / ".gitattributes").write_text("*.md text eol=lf\n", encoding="utf-8")
    git.run(["add", "--all"], cwd=repo.root)
    git.run(["commit", "--quiet", "-m", "test: line endings"], cwd=repo.root, author=author)
    head = repo.head_sha
    stored = repo.committed_text(head, PLAN, max_bytes=100_000)

    with pytest.raises(DocumentIntegrityError, match="Nothing was committed"):
        repo.save_document(PLAN, stored.replace("\n", "\r\n"), author, message="docs(plan): update")

    assert repo.head_sha == head


@pytest.mark.parametrize(
    "message",
    [
        pytest.param("", id="empty"),
        pytest.param("   ", id="spaces"),
        pytest.param("a\0b", id="NUL"),
    ],
)
def test_a_commit_message_that_cannot_be_used_is_refused_before_writing(
    repo: SafetyFileRepository, author: Author, message: str
) -> None:
    head = repo.head_sha
    before = (repo.root / PLAN).read_bytes()

    with pytest.raises(ValidationError):
        repo.save_document(PLAN, "# Plan\n\nChanged.\n", author, message=message)

    assert repo.head_sha == head
    assert (repo.root / PLAN).read_bytes() == before
    assert repo.is_clean
