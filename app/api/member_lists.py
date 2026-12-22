"""Who works on a mitigation, and who could, as the mitigation's page shows them (ADR 0016)."""

from __future__ import annotations

from typing import Literal, Protocol

from app.organisations.models import Membership
from app.safetyfiles.teams import LEFT_ORGANISATION, NAMED_AS_CSO
from safety_file.delegation import Delegation, Delegations
from safety_file.team import FileTeam

#: Whether a delegation gives access: active, removed by someone, ended
#: because the person left the organisation, as recorded when they were
#: removed from it or as their membership shows, or removed because they
#: were named a CSO on the file, who reaches every mitigation anyway.
Access = Literal["active", "removed", "left", "promoted"]

#: The access a recorded removal reason stands for, where it is not "removed".
BY_REASON: dict[str, Access] = {LEFT_ORGANISATION: "left", NAMED_AS_CSO: "promoted"}


class Recorded(Protocol):
    """A recorded person: a team member or a delegated person."""

    membership_id: str
    tenure_id: str


def is_current(team: FileTeam, person: Recorded) -> bool:
    """Whether a recorded person still has the membership and tenure recorded."""
    return Membership.objects.filter(
        pk=person.membership_id,
        tenure=person.tenure_id,
        organisation_id=team.organisation_id,
        active=True,
    ).exists()


def access_of(team: FileTeam, delegation: Delegation) -> Access:
    """What a delegation gives now: the record and the live membership together."""
    if delegation.removed is not None:
        return BY_REASON.get(delegation.removed.reason, "removed")
    listed = any(member.user_id == delegation.person.user_id for member in team.members)

    return "active" if listed and is_current(team, delegation.person) else "left"


def delegations_of(
    team: FileTeam | None, delegations: Delegations, mitigation_id: str
) -> list[dict[str, object]]:
    """Each person's latest delegation of one mitigation, newest first.

    The mitigation's page shows who has or had access, for governance, so a
    removed delegation stays listed. Someone removed and then delegated it
    again appears once, with the newest; `delegation.yaml` and the PDF keep
    every one.
    """
    if team is None:
        return []

    shown: list[dict[str, object]] = []
    seen: set[str] = set()

    for value in reversed(delegations.delegations):
        if value.mitigation_id != mitigation_id or value.person.user_id in seen:
            continue

        seen.add(value.person.user_id)
        shown.append(
            {
                "id": value.id,
                "membership_id": value.person.membership_id,
                "name": value.person.name,
                "email": value.person.email,
                "ask": value.ask,
                "access": access_of(team, value),
            }
        )

    return shown


def member_choices(
    team: FileTeam, delegations: Delegations, mitigation_id: str
) -> list[dict[str, str]]:
    """Active members of the file's organisation who can be delegated this mitigation.

    Only accounts that are active and email-verified, since Turva refuses
    any other access. Not the CSOs named on the file, who reach every
    mitigation already, and not anyone holding an active delegation of it
    under their current tenure.
    """
    csos = {person.user_id for person in (team.accountable, *team.collaborators)}
    holding = {
        (value.person.membership_id, value.person.tenure_id)
        for value in delegations.active
        if value.mitigation_id == mitigation_id
    }
    memberships = Membership.objects.filter(
        organisation_id=team.organisation_id,
        active=True,
        user__is_active=True,
        user__is_verified=True,
    ).select_related("user")

    return [
        {
            "membership_id": str(membership.pk),
            "name": membership.user.get_full_name() or membership.user.email,
            "email": membership.user.email,
        }
        for membership in memberships
        if str(membership.user_id) not in csos
        and (str(membership.pk), str(membership.tenure)) not in holding
    ]
