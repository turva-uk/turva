"""Who works on a mitigation, and who could, as the mitigation's page shows them (ADR 0015)."""

from __future__ import annotations

from app.organisations.models import Membership
from safety_file.team import FileTeam, TeamMember


def is_current(team: FileTeam, member: TeamMember) -> bool:
    """Whether a recorded member still has the membership and tenure the grant names."""
    return Membership.objects.filter(
        pk=member.membership_id,
        tenure=member.tenure_id,
        organisation_id=team.organisation_id,
        active=True,
    ).exists()


def working_on(team: FileTeam | None, mitigation_id: str) -> list[dict[str, object]]:
    """The members given one mitigation, as its page shows them."""
    if team is None:
        return []

    return [
        {
            "membership_id": member.membership_id,
            "name": member.name,
            "email": member.email,
            "current": is_current(team, member),
        }
        for member in team.members
        if mitigation_id in member.mitigations
    ]


def member_choices(team: FileTeam, mitigation_id: str) -> list[dict[str, str]]:
    """Active members of the file's organisation who can be given this mitigation.

    Not the CSOs named on the file, who reach every mitigation already, and
    not anyone holding this one under their current tenure.
    """
    csos = {person.user_id for person in (team.accountable, *team.collaborators)}
    holding = {
        (member.membership_id, member.tenure_id)
        for member in team.members
        if mitigation_id in member.mitigations
    }
    memberships = Membership.objects.filter(
        organisation_id=team.organisation_id, active=True, user__is_active=True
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
