"""ADR 0016: delegations are recorded in `.turva/delegation.yaml`, beside the team."""

from dataclasses import replace
from typing import Any
from uuid import uuid4

import pytest
import yaml

from safety_file import Author, SafetyFileRepository, git
from safety_file.delegation import Actor, DelegatedPerson, Delegation, Delegations, Removal
from safety_file.errors import ValidationError
from safety_file.models import Mitigation
from safety_file.team import FileTeam, TeamMember, TeamPerson

SAM = DelegatedPerson(
    user_id=str(uuid4()),
    membership_id=str(uuid4()),
    tenure_id=str(uuid4()),
    name="Fictional Sam Whitlock",
    email="sam@supplier.example.com",
)
PATEL = Actor(
    user_id=str(uuid4()), name="Fictional Anita Patel", email="anita@riverbank.example.nhs.uk"
)
WHEN = "2026-12-21T10:15:00+00:00"


def as_member(person: DelegatedPerson) -> TeamMember:
    return TeamMember(
        user_id=person.user_id,
        membership_id=person.membership_id,
        tenure_id=person.tenure_id,
        name=person.name,
        email=person.email,
        mitigations=("MIT-001",),
    )


def delegation(**changes: Any) -> Delegation:
    values: dict[str, Any] = {
        "id": str(uuid4()),
        "mitigation_id": "MIT-001",
        "person": SAM,
        "ask": "Check the threshold alert reaches the duty clinician.",
        "delegated_by": PATEL,
        "delegated_at": WHEN,
    }
    return Delegation(**{**values, **changes})


def removed(value: Delegation) -> Delegation:
    return replace(
        value, removed=Removal(by=PATEL, at="2026-12-22T09:00:00+00:00", reason="Work finished.")
    )


@pytest.fixture
def team() -> FileTeam:
    return FileTeam(
        organisation_id=str(uuid4()),
        organisation_name="Fictional Riverbank Federation",
        accountable=TeamPerson(
            user_id=PATEL.user_id,
            membership_id=str(uuid4()),
            appointment_id=str(uuid4()),
            name=PATEL.name,
            email=PATEL.email,
        ),
        collaborators=(),
        members=(),
        reason="Review and provide mitigations.",
    )


@pytest.fixture
def adopted(
    repo: SafetyFileRepository, team: FileTeam, mitigation: Mitigation, author: Author
) -> SafetyFileRepository:
    repo.save_mitigation(mitigation, author)
    repo.save_team(team, author)
    return repo


def changed_files(repo: SafetyFileRepository) -> set[str]:
    listed = git.run(["show", "--name-only", "--format=", repo.head_sha], cwd=repo.root)
    return {line for line in listed.splitlines() if line}


def test_a_file_that_never_delegated_has_no_delegations(adopted: SafetyFileRepository) -> None:
    assert adopted.delegations() == Delegations()
    assert not (adopted.root / ".turva" / "delegation.yaml").exists()


def test_a_first_delegation_adds_the_member_and_the_delegation_in_one_commit(
    adopted: SafetyFileRepository, team: FileTeam, author: Author
) -> None:
    given = Delegations((delegation(),))
    with_sam = replace(team, members=(as_member(SAM),))
    before = len(adopted.history())

    adopted.save_delegations(
        given, author, message="feat(delegation): delegate MIT-001", team=with_sam
    )

    assert len(adopted.history()) == before + 1
    assert changed_files(adopted) == {".turva/delegation.yaml", ".turva/team.yaml"}
    assert adopted.delegations() == given
    assert adopted.team() == with_sam
    assert adopted.history()[0].author_email == author.email
    assert adopted.is_clean


def test_delegating_again_leaves_the_team_record_and_its_reason_alone(
    adopted: SafetyFileRepository, team: FileTeam, author: Author
) -> None:
    """The walk through found each delegation overwriting the team's reason."""
    with_sam = replace(team, members=(as_member(SAM),))
    first = delegation()
    adopted.save_delegations(Delegations((first,)), author, message="delegate", team=with_sam)
    team_before = (adopted.root / ".turva" / "team.yaml").read_bytes()

    adopted.save_delegations(Delegations((removed(first),)), author, message="remove access")

    assert changed_files(adopted) == {".turva/delegation.yaml"}
    assert (adopted.root / ".turva" / "team.yaml").read_bytes() == team_before
    recorded = adopted.team()
    assert recorded is not None
    assert recorded.reason == "Review and provide mitigations."


def test_a_removed_delegation_is_kept_and_a_new_one_can_follow_it(
    adopted: SafetyFileRepository, team: FileTeam, author: Author
) -> None:
    with_sam = replace(team, members=(as_member(SAM),))
    first = delegation()
    again = delegation(ask="Recheck after the threshold change.")

    adopted.save_delegations(
        Delegations((removed(first), again)), author, message="delegate again", team=with_sam
    )

    recorded = adopted.delegations()
    assert [value.id for value in recorded.delegations] == [first.id, again.id]
    assert recorded.active == (again,)
    assert recorded.delegations[0].removed is not None
    assert recorded.delegations[0].removed.reason == "Work finished."


def test_the_record_is_written_as_the_layout_describes(
    adopted: SafetyFileRepository, team: FileTeam, author: Author
) -> None:
    value = delegation()
    adopted.save_delegations(
        Delegations((value,)),
        author,
        message="delegate",
        team=replace(team, members=(as_member(SAM),)),
    )

    recorded = yaml.safe_load(adopted.version_at(adopted.head_sha, ".turva/delegation.yaml"))

    assert recorded == {
        "delegations": [
            {
                "id": value.id,
                "mitigation_id": "MIT-001",
                "person": SAM.to_dict(),
                "ask": value.ask,
                "delegated_by": PATEL.to_dict(),
                "delegated_at": WHEN,
                "removed": None,
            }
        ]
    }


@pytest.mark.parametrize(
    ("given", "problem"),
    [
        (Delegations((delegation(mitigation_id="MIT-002"),)), "MIT-002"),
        (Delegations((delegation(),)), "not among the team's members"),
    ],
    ids=["unknown mitigation", "active delegation for someone not a member"],
)
def test_a_delegation_that_does_not_fit_the_file_is_refused_before_writing(
    adopted: SafetyFileRepository, author: Author, given: Delegations, problem: str
) -> None:
    before = adopted.head_sha

    with pytest.raises(ValidationError, match=problem):
        adopted.save_delegations(given, author, message="delegate")

    assert adopted.head_sha == before
    assert adopted.is_clean
    assert not (adopted.root / ".turva" / "delegation.yaml").exists()


def test_a_removed_delegation_may_name_someone_no_longer_a_member(
    adopted: SafetyFileRepository, author: Author
) -> None:
    """History stays when a member later leaves the team record."""
    given = Delegations((removed(delegation()),))

    adopted.save_delegations(given, author, message="record history")

    assert adopted.delegations() == given
    assert adopted.validate() == []


def test_a_hand_edited_delegation_for_someone_not_a_member_fails_validation(
    adopted: SafetyFileRepository, author: Author
) -> None:
    path = adopted.root / ".turva" / "delegation.yaml"
    path.write_text(yaml.safe_dump(Delegations((delegation(),)).to_dict()), encoding="utf-8")
    git.commit_all(adopted.root, "chore: hand edit", author=author)

    assert any("not among the team's members" in problem for problem in adopted.validate())


def test_a_version_1_file_cannot_delegate(
    repo: SafetyFileRepository, mitigation: Mitigation, author: Author
) -> None:
    repo.save_mitigation(mitigation, author)
    before = repo.head_sha

    with pytest.raises(ValidationError, match="file team"):
        repo.save_delegations(Delegations(), author, message="delegate")

    assert repo.head_sha == before


def test_one_person_holds_one_active_delegation_of_a_mitigation() -> None:
    with pytest.raises(ValidationError, match="only one active delegation"):
        Delegations((delegation(), delegation()))

    Delegations((removed(delegation()), delegation()))


@pytest.mark.parametrize(
    "change",
    [
        {"extra": "field"},
        {"delegated_at": "2026-12-21T10:15:00"},
        {"delegated_at": "yesterday"},
        {"mitigation_id": "MIT-1"},
        {"ask": "   "},
        {"id": "not-a-uuid"},
    ],
    ids=["extra field", "no time zone", "not a time", "bad mitigation", "empty ask", "bad id"],
)
def test_invalid_delegation_data_is_rejected(change: dict[str, Any]) -> None:
    data = {**delegation().to_dict(), **change}

    with pytest.raises(ValidationError):
        Delegations.from_dict({"delegations": [data]})


def test_the_same_delegation_named_twice_is_rejected() -> None:
    value = delegation()

    with pytest.raises(ValidationError, match="only once"):
        Delegations((value, removed(value)))


@pytest.mark.parametrize(
    "rewrite",
    [
        lambda first: (),
        lambda first: (replace(first, ask="A different ask."),),
        lambda first: (replace(removed(first), removed=None),),
    ],
    ids=["delegation deleted", "ask rewritten", "removal undone"],
)
def test_a_save_never_deletes_or_rewrites_a_recorded_delegation(
    adopted: SafetyFileRepository, team: FileTeam, author: Author, rewrite: Any
) -> None:
    """Removing access fills in the removal; nothing else about a delegation changes."""
    with_sam = replace(team, members=(as_member(SAM),))
    first = delegation()
    adopted.save_delegations(Delegations((first,)), author, message="delegate", team=with_sam)
    adopted.save_delegations(Delegations((removed(first),)), author, message="remove")
    before = adopted.head_sha

    with pytest.raises(ValidationError, match="never deleted or changed"):
        adopted.save_delegations(Delegations(rewrite(removed(first))), author, message="rewrite")

    assert adopted.head_sha == before
    assert adopted.is_clean


def test_removing_access_changes_only_the_removal(
    adopted: SafetyFileRepository, team: FileTeam, author: Author
) -> None:
    with_sam = replace(team, members=(as_member(SAM),))
    first = delegation()
    adopted.save_delegations(Delegations((first,)), author, message="delegate", team=with_sam)

    with pytest.raises(ValidationError, match="never deleted or changed"):
        adopted.save_delegations(
            Delegations((replace(removed(first), ask="Changed while removing."),)),
            author,
            message="remove",
        )
