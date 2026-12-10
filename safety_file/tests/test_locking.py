"""Local Git writes are serialised and stale/dirty saves fail closed (TH-004)."""

from __future__ import annotations

import subprocess
import sys
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from pathlib import Path
from typing import NoReturn, cast

import pytest

from safety_file import Author, SafetyFileRepository, git
from safety_file.errors import (
    DirtyRepositoryError,
    InvalidRiskScore,
    StaleVersionError,
    ValidationError,
)
from safety_file.models import Hazard, Mitigation


def child(root: Path, mode: str) -> str:
    code = """
import sys
from pathlib import Path
from safety_file import SafetyFileRepository
from safety_file.errors import RepositoryBusyError
repo = SafetyFileRepository(Path(sys.argv[1]))
context = repo.snapshot(timeout=0) if sys.argv[2] == 'read' else repo.edit(timeout=0)
try:
    with context:
        pass
except RepositoryBusyError:
    print('busy')
else:
    print('acquired')
"""
    # Fixed interpreter and constant child code; arguments are isolated test fixtures.
    return subprocess.check_output([sys.executable, "-c", code, str(root), mode], text=True).strip()  # nosec B603


def test_an_edit_excludes_other_process_readers_and_writers(repo: SafetyFileRepository) -> None:
    with repo.edit():
        assert child(repo.root, "read") == "busy"
        assert child(repo.root, "write") == "busy"
    assert child(repo.root, "write") == "acquired"


def test_read_snapshots_share_the_lock_but_exclude_writes(repo: SafetyFileRepository) -> None:
    with repo.snapshot():
        assert child(repo.root, "read") == "acquired"
        assert child(repo.root, "write") == "busy"


def test_nested_saves_keep_the_outer_edit_lock(
    repo: SafetyFileRepository, hazard: Hazard, author: Author
) -> None:
    with repo.edit(expected_head=repo.head_sha):
        repo.save_hazard(hazard, author)
        assert child(repo.root, "write") == "busy"
    assert repo.is_clean
    assert repo.hazard(hazard.id).title == hazard.title


def test_competing_saves_check_the_opened_version_inside_the_lock(
    repo: SafetyFileRepository, hazard: Hazard, author: Author
) -> None:
    """TH-004: only one form opened at the same version may commit."""
    head = repo.head_sha
    ready = threading.Barrier(2)

    def save(title: str) -> str:
        repository = SafetyFileRepository(repo.root)
        ready.wait(timeout=5)
        try:
            with repository.edit(expected_head=head):
                repository.save_hazard(replace(hazard, title=title), author)
            return "saved"
        except StaleVersionError:
            return "stale"

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(save, ["First judgement", "Second judgement"]))
    assert sorted(outcomes) == ["saved", "stale"]
    assert len(repo.history()) == 2  # scaffold and the one accepted judgement
    assert repo.is_clean


def test_concurrent_allocations_and_generated_log_are_serialised(
    repo: SafetyFileRepository, hazard: Hazard, author: Author
) -> None:
    ready = threading.Barrier(2)

    def save(title: str) -> str:
        repository = SafetyFileRepository(repo.root)
        ready.wait(timeout=5)
        with repository.edit():
            identifier = repository.next_hazard_id()
            repository.save_hazard(replace(hazard, id=identifier, title=title), author)
        return identifier

    with ThreadPoolExecutor(max_workers=2) as pool:
        identifiers = list(pool.map(save, ["First hazard", "Second hazard"]))
    assert sorted(identifiers) == ["HAZ-001", "HAZ-002"]
    log = (repo.root / "docs/hazards/index.md").read_text()
    assert "First hazard" in log and "Second hazard" in log
    assert repo.is_clean


def test_a_read_snapshot_cannot_be_upgraded_to_a_write(
    repo: SafetyFileRepository, hazard: Hazard, author: Author
) -> None:
    before = repo.head_sha
    with repo.snapshot(), pytest.raises(RuntimeError, match="read-only"):
        repo.save_hazard(hazard, author)
    assert repo.head_sha == before


def test_stale_preconditions_do_not_change_files_or_history(
    repo: SafetyFileRepository, hazard: Hazard, author: Author
) -> None:
    old = repo.head_sha
    repo.save_hazard(hazard, author)
    head = repo.head_sha
    with pytest.raises(StaleVersionError), repo.edit(expected_head=old):
        pytest.fail("A stale edit was allowed to start")
    assert repo.head_sha == head
    assert repo.is_clean


@pytest.mark.parametrize("staged", [False, True])
def test_foreign_changes_cannot_be_attributed_to_the_next_person(
    repo: SafetyFileRepository, hazard: Hazard, author: Author, staged: bool
) -> None:
    before = repo.head_sha
    foreign = repo.root / "docs" / "unreviewed.md"
    foreign.write_text("An uncommitted edit made outside Turva.")
    if staged:
        git.run(["add", "--", "docs/unreviewed.md"], cwd=repo.root)
    with pytest.raises(DirtyRepositoryError):
        repo.save_hazard(hazard, author)
    with pytest.raises(DirtyRepositoryError), repo.snapshot():
        pytest.fail("Uncommitted content was presented as evidence")
    assert repo.head_sha == before
    assert foreign.read_text() == "An uncommitted edit made outside Turva."
    assert repo.hazards() == []


@pytest.mark.parametrize("mutation", ["score", "residual", "status"])
def test_mutated_objects_are_revalidated_before_any_write(
    repo: SafetyFileRepository, hazard: Hazard, author: Author, mutation: str
) -> None:
    if mutation == "score":
        hazard.initial.severity = True
    elif mutation == "residual":
        assert hazard.residual is not None
        hazard.residual.severity = 5
    else:
        hazard.status = "not-a-status"
    before = repo.head_sha
    with pytest.raises((ValidationError, InvalidRiskScore)):
        repo.save_hazard(hazard, author)
    assert repo.head_sha == before
    assert repo.is_clean
    assert repo.hazards() == []


def test_commit_failure_is_preserved_and_blocks_a_later_save(
    repo: SafetyFileRepository, hazard: Hazard, author: Author, monkeypatch: pytest.MonkeyPatch
) -> None:
    from safety_file.errors import GitError

    before = repo.head_sha

    def fail(*args: object, **kwargs: object) -> NoReturn:
        raise GitError(["commit"], 1, "simulated failure")

    monkeypatch.setattr(git, "commit_all", fail)
    with pytest.raises(GitError):
        repo.save_hazard(hazard, author)
    assert repo.head_sha == before
    assert not repo.is_clean
    assert repo.hazard(hazard.id).title == hazard.title
    with pytest.raises(DirtyRepositoryError):
        SafetyFileRepository(repo.root).save_hazard(hazard, author)


@pytest.mark.parametrize("kind", ["hazard", "mitigation"])
def test_ignored_evidence_cannot_be_presented_as_committed_or_captured_by_a_save(
    repo: SafetyFileRepository, hazard: Hazard, mitigation: Mitigation, author: Author, kind: str
) -> None:
    """TH-004: `git status` alone does not see ignored artefact files."""
    from safety_file import frontmatter

    artefact = hazard if kind == "hazard" else mitigation
    # The same condition chooses both the artefact and its matching writer;
    # only the type checker's lost correlation needs adapting here.
    save = cast(
        Callable[[Hazard | Mitigation, Author], str | None],
        repo.save_hazard if kind == "hazard" else repo.save_mitigation,
    )
    if kind == "mitigation":
        repo.save_hazard(hazard, author)
    pattern = "docs/hazards/HAZ-*.md" if kind == "hazard" else "docs/mitigations/MIT-*.md"
    (repo.root / ".gitignore").write_text(pattern + "\n")
    git.commit_all(repo.root, "test: ignored evidence policy", author)
    before = repo.head_sha
    with pytest.raises(ValidationError, match="Git ignores"):
        save(artefact, author)
    assert not (repo.root / repo.path_for(artefact)).exists()
    frontmatter.write(repo.root / repo.path_for(artefact), artefact.to_frontmatter(), artefact.body)
    assert repo.is_clean  # Git's definition alone is insufficient.
    for context in (repo.snapshot(), repo.edit()):
        with pytest.raises(DirtyRepositoryError), context:
            pytest.fail("Ignored safety evidence was accepted as committed")
    assert repo.head_sha == before
    assert (repo.root / repo.path_for(artefact)).is_file()
