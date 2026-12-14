"""A record's saves and its file at a past version, found by its identifier.

A hazard's or mitigation's file is named from its identifier and title,
so a retitle moves it. These find the record under any of its names, so a
form reopened on a newer version can say who changed what. Each test uses
a throwaway safety file from `conftest.py`.
"""

from __future__ import annotations

from dataclasses import replace

import pytest

from safety_file import Author, SafetyFileRepository, ValidationError, git
from safety_file.models import Hazard, Mitigation


def test_a_retitled_record_is_found_at_each_version(
    repo: SafetyFileRepository, author: Author, hazard: Hazard
) -> None:
    first = repo.save_hazard(hazard, author)
    second = repo.save_hazard(replace(hazard, title="A fictional new title"), author)
    assert first and second

    assert repo.record_path_at(first, "HAZ-001") == repo.path_for(hazard)
    assert repo.record_path_at(second, "HAZ-001") == "docs/hazards/HAZ-001-a-fictional-new-title.md"


def test_a_record_not_yet_saved_has_no_path(
    repo: SafetyFileRepository, author: Author, hazard: Hazard
) -> None:
    before = repo.head_sha
    repo.save_hazard(hazard, author)

    assert repo.record_path_at(before, "HAZ-001") is None


def test_the_saves_between_follow_a_retitle_and_leave_out_other_records(
    repo: SafetyFileRepository, author: Author, hazard: Hazard
) -> None:
    opened = repo.save_hazard(hazard, author)
    assert opened
    retitled = repo.save_hazard(replace(hazard, title="A fictional new title"), author)
    other = repo.save_hazard(
        replace(hazard, id="HAZ-010", title="Another fictional hazard"), author
    )
    changed = repo.save_hazard(
        replace(hazard, title="A fictional new title", cause="A fictional new cause."), author
    )

    saves = repo.record_history_between("HAZ-001", opened, repo.head_sha)

    assert [commit.sha for commit in saves] == [retitled, changed]
    assert other not in [commit.sha for commit in saves]


def test_a_mitigation_is_found_in_its_own_directory(
    repo: SafetyFileRepository, author: Author, hazard: Hazard, mitigation: Mitigation
) -> None:
    repo.save_hazard(replace(hazard, mitigations=[]), author)
    saved = repo.save_mitigation(replace(mitigation, hazards=[]), author)
    assert saved

    assert repo.record_path_at(saved, "MIT-001") == repo.path_for(mitigation)


def test_two_files_for_one_record_are_refused(
    repo: SafetyFileRepository, author: Author, hazard: Hazard
) -> None:
    repo.save_hazard(hazard, author)
    copy = repo.root / "docs/hazards/HAZ-001-a-second-copy.md"
    copy.write_text((repo.root / repo.path_for(hazard)).read_text(encoding="utf-8"))
    git.run(["add", "--all"], cwd=repo.root)
    git.run(["commit", "--quiet", "-m", "test: a second copy"], cwd=repo.root, author=author)

    with pytest.raises(ValidationError, match="more than one file"):
        repo.record_path_at(repo.head_sha, "HAZ-001")


@pytest.mark.parametrize(
    "identifier",
    ["HAZ-001\n", "HAZ-1", "HAZ-001*", "../HAZ-001", "SRC-001", "haz-001", ""],
)
def test_anything_but_a_record_identifier_is_refused(
    repo: SafetyFileRepository, identifier: str
) -> None:
    with pytest.raises(ValueError, match="identifier"):
        repo.record_path_at(repo.head_sha, identifier)
    with pytest.raises(ValueError, match="identifier"):
        repo.record_history_between(identifier, repo.head_sha, repo.head_sha)
