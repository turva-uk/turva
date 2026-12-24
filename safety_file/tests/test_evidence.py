"""ADR 0018: members' evidence and CSOs' decisions are recorded in `.turva/evidence.yaml`."""

from dataclasses import replace
from typing import Any
from uuid import uuid4

import pytest
import yaml

from safety_file import Author, SafetyFileRepository, git
from safety_file.delegation import Actor, DelegatedPerson, Delegation, Delegations
from safety_file.errors import ValidationError
from safety_file.evidence import Decision, EvidenceRecord, Submission
from safety_file.models import Hazard, Mitigation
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
DELEGATION = Delegation(
    id=str(uuid4()),
    mitigation_id="MIT-001",
    person=SAM,
    ask="Check the threshold alert reaches the duty clinician.",
    delegated_by=PATEL,
    delegated_at="2026-12-21T10:15:00+00:00",
)
SENT = "2026-12-22T09:00:00+00:00"
DECIDED = "2026-12-22T11:00:00+00:00"


def submission(head: str, **changes: Any) -> Submission:
    values: dict[str, Any] = {
        "id": str(uuid4()),
        "delegation_id": DELEGATION.id,
        "mitigation_id": "MIT-001",
        "person": SAM,
        "statement": "The alert reached the duty clinician in three test runs.",
        "references": ("Test log TL-42", "https://example.com/runs/42"),
        "based_on": head,
        "submitted_at": SENT,
    }
    return Submission(**{**values, **changes})


def verified(value: Submission) -> Submission:
    return replace(value, decision=Decision(by=PATEL, at=DECIDED, outcome="verified"))


def returned(value: Submission) -> Submission:
    return replace(
        value,
        decision=Decision(by=PATEL, at=DECIDED, outcome="returned", reason="Name the test date."),
    )


@pytest.fixture
def delegated(
    repo: SafetyFileRepository, hazard: Hazard, mitigation: Mitigation, author: Author
) -> SafetyFileRepository:
    """A file with a team, HAZ-001 controlled by MIT-001, and MIT-001 delegated to Sam."""
    repo.save_mitigation(mitigation, author)
    repo.save_hazard(replace(hazard, mitigations=["MIT-001"]), author)
    team = FileTeam(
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
        members=(
            TeamMember(
                user_id=SAM.user_id,
                membership_id=SAM.membership_id,
                tenure_id=SAM.tenure_id,
                name=SAM.name,
                email=SAM.email,
            ),
        ),
        reason="Review and provide mitigations.",
    )
    repo.save_team(team, author)
    repo.save_delegations(Delegations((DELEGATION,)), author, message="delegate MIT-001")
    return repo


def changed_files(repo: SafetyFileRepository) -> set[str]:
    listed = git.run(["show", "--name-only", "--format=", repo.head_sha], cwd=repo.root)
    return {line for line in listed.splitlines() if line}


def test_a_file_with_no_submissions_has_an_empty_record(
    delegated: SafetyFileRepository,
) -> None:
    assert delegated.evidence() == EvidenceRecord()
    assert not (delegated.root / ".turva" / "evidence.yaml").exists()


def test_a_submission_is_one_commit_by_its_author_touching_only_the_record(
    delegated: SafetyFileRepository, other_author: Author
) -> None:
    sent = submission(delegated.head_sha)
    before = len(delegated.history())

    delegated.save_evidence(
        EvidenceRecord((sent,)), other_author, message="feat(evidence): submit MIT-001"
    )

    assert len(delegated.history()) == before + 1
    assert changed_files(delegated) == {".turva/evidence.yaml"}
    assert delegated.history()[0].author_email == other_author.email
    assert delegated.evidence() == EvidenceRecord((sent,))
    assert delegated.is_clean


def test_the_record_is_written_as_the_layout_describes(
    delegated: SafetyFileRepository, author: Author
) -> None:
    sent = returned(submission(delegated.head_sha))
    delegated.save_evidence(EvidenceRecord((sent,)), author, message="submit")

    recorded = yaml.safe_load(delegated.version_at(delegated.head_sha, ".turva/evidence.yaml"))

    assert recorded == {
        "submissions": [
            {
                "id": sent.id,
                "delegation_id": DELEGATION.id,
                "mitigation_id": "MIT-001",
                "person": SAM.to_dict(),
                "statement": sent.statement,
                "references": ["Test log TL-42", "https://example.com/runs/42"],
                "based_on": sent.based_on,
                "submitted_at": SENT,
                "decision": {
                    "by": PATEL.to_dict(),
                    "at": DECIDED,
                    "outcome": "returned",
                    "reason": "Name the test date.",
                },
                "replaced_by": None,
            }
        ]
    }
    assert EvidenceRecord.from_dict(recorded) == EvidenceRecord((sent,))


def test_a_submission_may_have_no_references_or_any_number(
    delegated: SafetyFileRepository,
) -> None:
    head = delegated.head_sha

    assert submission(head, references=()).references == ()
    assert len(submission(head, references=tuple(f"Ref {n}" for n in range(40))).references) == 40


@pytest.mark.parametrize(
    ("changes", "problem"),
    [
        ({"statement": "   "}, "evidence statement must be non-empty"),
        ({"references": ("",)}, "evidence reference must be non-empty"),
        ({"references": ("Two\nlines",)}, "must be one line"),
        ({"references": ["a list, not a tuple"]}, "references must be a list"),
        ({"based_on": "abc123"}, "full version"),
        ({"mitigation_id": "MIT-1"}, "MIT-001"),
        ({"submitted_at": "2026-12-22T09:00:00"}, "time zone"),
        ({"id": "not-a-uuid"}, "canonical UUID"),
    ],
    ids=[
        "blank statement",
        "blank reference",
        "reference over two lines",
        "references not a tuple",
        "short version",
        "mitigation id",
        "time with no zone",
        "id",
    ],
)
def test_a_malformed_submission_is_refused(
    delegated: SafetyFileRepository, changes: dict[str, Any], problem: str
) -> None:
    with pytest.raises(ValidationError, match=problem):
        submission(delegated.head_sha, **changes)


def test_returning_needs_a_reason_and_verifying_does_not() -> None:
    with pytest.raises(ValidationError, match="return reason"):
        Decision(by=PATEL, at=DECIDED, outcome="returned", reason=" ")
    with pytest.raises(ValidationError, match="verified, returned"):
        Decision(by=PATEL, at=DECIDED, outcome="accepted")  # type: ignore[arg-type]

    assert Decision(by=PATEL, at=DECIDED, outcome="verified").reason == ""


def test_a_delegation_has_at_most_one_waiting_submission(
    delegated: SafetyFileRepository,
) -> None:
    head = delegated.head_sha

    with pytest.raises(ValidationError, match="only one waiting submission"):
        EvidenceRecord((submission(head), submission(head)))

    first = submission(head)
    second = submission(head)
    record = EvidenceRecord((replace(first, replaced_by=second.id), second))
    assert record.waiting == (second,)


def test_a_replacement_must_name_a_later_submission_under_the_same_delegation(
    delegated: SafetyFileRepository,
) -> None:
    head = delegated.head_sha
    first = submission(head)
    other = submission(head, delegation_id=str(uuid4()))

    with pytest.raises(ValidationError, match="later submission under the same delegation"):
        EvidenceRecord((replace(first, replaced_by=str(uuid4())), submission(head)))
    with pytest.raises(ValidationError, match="later submission under the same delegation"):
        EvidenceRecord((replace(first, replaced_by=other.id), other))
    with pytest.raises(ValidationError, match="later submission under the same delegation"):
        second = submission(head)
        EvidenceRecord((second, replace(first, replaced_by=second.id)))
    with pytest.raises(ValidationError, match="cannot also be decided"):
        replace(verified(first), replaced_by=str(uuid4()))


@pytest.mark.parametrize(
    ("changes", "problem"),
    [
        ({"delegation_id": str(uuid4())}, "names a delegation this file does not have"),
        ({"mitigation_id": "MIT-002"}, "does not have: MIT-002"),
        (
            {"person": replace(SAM, membership_id=str(uuid4()))},
            "names a delegation to Fictional Sam Whitlock",
        ),
    ],
    ids=["unknown delegation", "another mitigation", "another person"],
)
def test_a_submission_that_does_not_match_its_delegation_is_refused_before_writing(
    delegated: SafetyFileRepository, author: Author, changes: dict[str, Any], problem: str
) -> None:
    before = delegated.head_sha

    with pytest.raises(ValidationError, match=problem):
        delegated.save_evidence(
            EvidenceRecord((submission(before, **changes),)), author, message="submit"
        )

    assert delegated.head_sha == before
    assert delegated.is_clean
    assert not (delegated.root / ".turva" / "evidence.yaml").exists()


def test_a_waiting_submission_can_be_decided_or_replaced_once(
    delegated: SafetyFileRepository, author: Author
) -> None:
    first = submission(delegated.head_sha)
    delegated.save_evidence(EvidenceRecord((first,)), author, message="submit")
    second = submission(delegated.head_sha)
    delegated.save_evidence(
        EvidenceRecord((replace(first, replaced_by=second.id), second)), author, message="again"
    )

    delegated.save_evidence(
        EvidenceRecord((replace(first, replaced_by=second.id), returned(second))),
        author,
        message="return",
    )

    recorded = delegated.evidence()
    assert recorded.waiting == ()
    assert recorded.submissions[0].replaced_by == second.id
    decision = recorded.submissions[1].decision
    assert decision is not None
    assert decision.outcome == "returned"


@pytest.mark.parametrize(
    "rewrite",
    [
        lambda first, later: (later,),
        lambda first, later: (later, first),
        lambda first, later: (replace(first, statement="Changed afterwards."), later),
        lambda first, later: (verified(first), later),
    ],
    ids=["deleted", "moved", "changed", "decided again"],
)
def test_a_recorded_submission_is_never_deleted_moved_or_changed(
    delegated: SafetyFileRepository, author: Author, rewrite: Any
) -> None:
    first = returned(submission(delegated.head_sha))
    delegated.save_evidence(EvidenceRecord((first,)), author, message="returned")
    later = submission(delegated.head_sha)
    before = delegated.head_sha

    with pytest.raises(ValidationError, match="never deleted or changed"):
        delegated.save_evidence(EvidenceRecord(rewrite(first, later)), author, message="rewrite")

    assert delegated.head_sha == before
    assert delegated.is_clean


def test_verifying_writes_the_mitigation_and_the_decision_in_one_commit_and_no_hazard(
    delegated: SafetyFileRepository, author: Author
) -> None:
    sent = submission(delegated.head_sha)
    delegated.save_evidence(EvidenceRecord((sent,)), author, message="submit")
    hazard_before = (delegated.root / delegated.path_for(delegated.hazard("HAZ-001"))).read_bytes()
    mitigation = replace(
        delegated.mitigation("MIT-001"), status="verified", evidence="The alert reached them."
    )

    delegated.save_evidence(
        EvidenceRecord((verified(sent),)), author, message="verify", mitigation=mitigation
    )

    files = changed_files(delegated)
    assert ".turva/evidence.yaml" in files
    assert delegated.path_for(mitigation) in files
    assert not any(path.startswith("docs/hazards/HAZ-") for path in files)
    assert (
        delegated.root / delegated.path_for(delegated.hazard("HAZ-001"))
    ).read_bytes() == hazard_before
    assert delegated.mitigation("MIT-001").status == "verified"
    assert delegated.mitigation("MIT-001").evidence == "The alert reached them."
    assert delegated.is_clean


@pytest.mark.parametrize(
    ("changes", "problem"),
    [
        ({"hazards": []}, "never changes which hazards"),
        ({"evidence": ""}, "must record evidence"),
    ],
    ids=["unlinks a hazard", "verified with no evidence"],
)
def test_a_verification_that_would_change_a_hazard_or_lose_evidence_is_refused(
    delegated: SafetyFileRepository, author: Author, changes: dict[str, Any], problem: str
) -> None:
    sent = submission(delegated.head_sha)
    delegated.save_evidence(EvidenceRecord((sent,)), author, message="submit")
    mitigation = replace(delegated.mitigation("MIT-001"), status="verified", **changes)
    before = delegated.head_sha

    with pytest.raises(ValidationError, match=problem):
        delegated.save_evidence(
            EvidenceRecord((verified(sent),)), author, message="verify", mitigation=mitigation
        )

    assert delegated.head_sha == before
    assert delegated.is_clean


def test_validate_reports_a_record_that_names_an_unknown_delegation(
    delegated: SafetyFileRepository, author: Author
) -> None:
    stray = submission(delegated.head_sha, delegation_id=str(uuid4()))
    (delegated.root / ".turva" / "evidence.yaml").write_text(
        yaml.safe_dump(EvidenceRecord((stray,)).to_dict(), sort_keys=False), encoding="utf-8"
    )
    git.commit_all(delegated.root, "chore: written by hand", author=author)

    assert any("delegation this file does not have" in problem for problem in delegated.validate())
