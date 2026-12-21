"""TH-004/TH-005: named accountability survives export and index loss."""

from collections.abc import Callable
from dataclasses import replace
from typing import Any, NoReturn
from uuid import uuid4

import pytest
import yaml

from safety_file import Author, SafetyFileRepository, git
from safety_file.delegation import Actor, DelegatedPerson, Delegation, Delegations
from safety_file.errors import DirtyRepositoryError, GitError, StaleVersionError, ValidationError
from safety_file.models import Hazard, Mitigation
from safety_file.team import FileTeam, TeamMember, TeamPerson

MEMBER: dict[str, Any] = {
    "user_id": str(uuid4()),
    "membership_id": str(uuid4()),
    "tenure_id": str(uuid4()),
    "name": "Fictional Sam Whitlock",
    "email": "sam@supplier.example.com",
}


@pytest.fixture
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


def test_explicit_adoption_upgrades_only_manifest_and_team_in_one_commit(
    repo: SafetyFileRepository, team: FileTeam, author: Author
) -> None:
    old = repo.head_sha
    pages = {
        str(path.relative_to(repo.root)): path.read_bytes()
        for path in (repo.root / "docs").rglob("*.md")
    }
    with repo.edit(expected_head=old):
        repo.save_team(team, author)
    assert repo.manifest.schema_version == 2
    assert repo.team() == team
    assert repo.history()[0].author_email == author.email
    assert len(repo.history()) == 2
    assert repo.is_clean
    assert pages == {
        str(path.relative_to(repo.root)): path.read_bytes()
        for path in (repo.root / "docs").rglob("*.md")
    }
    assert "schema_version: 1" in repo.version_at(old, ".turva/manifest.yaml")
    assert (
        FileTeam.from_dict(yaml.safe_load(repo.version_at(repo.head_sha, ".turva/team.yaml")))
        == team
    )
    assert repo.save_team(team, author) is None


def test_legacy_is_not_automatically_adopted(
    repo: SafetyFileRepository, hazard: Hazard, author: Author
) -> None:
    assert repo.manifest.schema_version == 1
    assert repo.team() is None
    repo.save_hazard(hazard, author)
    assert repo.manifest.schema_version == 1


def test_team_saves_share_stale_and_dirty_guards(
    repo: SafetyFileRepository, team: FileTeam, author: Author
) -> None:
    head = repo.head_sha
    repo.save_team(team, author)
    with pytest.raises(StaleVersionError), repo.edit(expected_head=head):
        repo.save_team(replace(team, reason="Stale decision"), author)
    (repo.root / "docs/index.md").write_text("Keep this unsaved work", encoding="utf-8")
    with pytest.raises(DirtyRepositoryError):
        repo.save_team(team, author)
    assert "Keep this" in (repo.root / "docs/index.md").read_text()


@pytest.mark.parametrize(
    "edit",
    [
        lambda data: data.update(extra="unsupported"),
        lambda data: data.update(accountable=None),
        lambda data: data.update(collaborators="not a list"),
        lambda data: data.update(reason=" "),
        lambda data: data.update(organisation_id="not-an-id"),
        lambda data: data["accountable"].update(appointment_id="bad"),
        lambda data: data["accountable"].update(email="not an email"),
        lambda data: data["collaborators"].append(data["accountable"]),
        lambda data: data.pop("members"),
        lambda data: data.update(members="not a list"),
        # ADR 0016: a member's mitigations are delegations, never in the team record.
        lambda data: data["members"].append({**MEMBER, "mitigations": ["MIT-001"]}),
        lambda data: data["members"].append({**MEMBER, "appointment_id": str(uuid4())}),
        lambda data: data["members"].append({**MEMBER, "email": "not an email"}),
        lambda data: data["members"].append({**MEMBER, "tenure_id": "not-an-id"}),
        lambda data: data["members"].append({**MEMBER, "user_id": data["accountable"]["user_id"]}),
        lambda data: data["members"].append({**MEMBER, "email": data["accountable"]["email"]}),
        lambda data: data["members"].extend([MEMBER, MEMBER]),
    ],
)
def test_invalid_or_extended_team_data_is_rejected(
    team: FileTeam, edit: Callable[[dict[str, Any]], None]
) -> None:
    data = team.to_dict()
    edit(data)
    with pytest.raises(ValidationError):
        FileTeam.from_dict(data)


def test_transfer_and_ignored_team_fail_before_touching_any_file(
    repo: SafetyFileRepository, team: FileTeam, author: Author
) -> None:
    ignore = repo.root / ".git/info/exclude"
    ignore.write_text(".turva/team.yaml\n")
    with pytest.raises(ValidationError, match="ignores"):
        repo.save_team(team, author)
    assert repo.manifest.schema_version == 1
    assert repo.is_clean
    ignore.write_text("")
    repo.save_team(team, author)
    before = repo.head_sha
    with pytest.raises(ValidationError, match="transfer"):
        repo.save_team(replace(team, organisation_id=str(uuid4())), author)
    assert repo.head_sha == before


def test_failed_commit_is_not_rolled_back_or_presented_as_committed(
    repo: SafetyFileRepository, team: FileTeam, author: Author, monkeypatch: pytest.MonkeyPatch
) -> None:
    head = repo.head_sha

    def fail(*args: object, **kwargs: object) -> NoReturn:
        raise GitError(["commit"], 1, "fictional failure")

    monkeypatch.setattr(git, "commit_all", fail)
    with pytest.raises(GitError):
        repo.save_team(team, author)
    assert repo.head_sha == head
    assert not repo.is_clean
    with pytest.raises(DirtyRepositoryError), repo.snapshot():
        pass


def test_missing_v2_team_and_stray_v1_team_are_never_empty_legacy_grants(
    repo: SafetyFileRepository, team: FileTeam, author: Author
) -> None:
    path = repo.root / ".turva/team.yaml"
    path.write_text(yaml.safe_dump(team.to_dict()))
    git.commit_all(repo.root, "test: stray v1 record", author)
    with pytest.raises(ValidationError, match="version-1"), repo.snapshot():
        pass
    path.unlink()
    git.commit_all(repo.root, "test: inspect and remove stray record", author)
    repo.save_team(team, author)
    path.unlink()
    git.commit_all(repo.root, "test: missing v2 team", author)
    with pytest.raises(ValidationError, match="requires"), repo.snapshot():
        pass


def test_members_round_trip_through_the_team_record(
    repo: SafetyFileRepository, team: FileTeam, mitigation: Mitigation, author: Author
) -> None:
    """ADR 0015: a member survives export and index loss."""
    repo.save_mitigation(mitigation, author)
    member = TeamMember.from_dict(MEMBER)
    with_member = replace(team, members=(member,))

    repo.save_team(with_member, author)

    assert repo.team() == with_member
    recorded = yaml.safe_load(repo.version_at(repo.head_sha, ".turva/team.yaml"))
    assert recorded["members"] == [MEMBER]


def test_a_team_with_no_members_records_an_empty_list(
    repo: SafetyFileRepository, team: FileTeam, author: Author
) -> None:
    repo.save_team(team, author)

    recorded = yaml.safe_load(repo.version_at(repo.head_sha, ".turva/team.yaml"))

    assert recorded["members"] == []


def test_a_team_save_that_drops_a_member_with_active_access_is_refused(
    repo: SafetyFileRepository, team: FileTeam, mitigation: Mitigation, author: Author
) -> None:
    """ADR 0016: access is removed before a member leaves the team record."""
    repo.save_mitigation(mitigation, author)
    member = TeamMember.from_dict(MEMBER)
    person = DelegatedPerson.from_dict(MEMBER)
    by = Actor(user_id=team.accountable.user_id, name="Fictional Anita Patel", email=author.email)
    held = Delegation(
        id=str(uuid4()),
        mitigation_id="MIT-001",
        person=person,
        ask="Check the alert.",
        delegated_by=by,
        delegated_at="2026-12-21T10:00:00+00:00",
    )
    repo.save_team(team, author)
    repo.save_delegations(
        Delegations((held,)), author, message="delegate", team=replace(team, members=(member,))
    )
    before = repo.head_sha

    with pytest.raises(ValidationError, match="not among the team's members"):
        repo.save_team(team, author)

    assert repo.head_sha == before
    assert repo.is_clean
