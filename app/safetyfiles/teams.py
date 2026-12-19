"""Named file-team decisions use Git, with live organisation authorisation."""

from collections.abc import Iterable
from dataclasses import replace

from django.core.exceptions import PermissionDenied

from app.accounts.models import User
from app.organisations.models import Membership
from app.safetyfiles.access import (
    can_give_mitigation,
    can_manage_team,
    can_take_back_mitigation,
    current_actor,
    locked_file,
)
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.services import author_for
from safety_file.errors import StaleVersionError, ValidationError
from safety_file.team import FileTeam, TeamMember, TeamPerson


def identity_for(member):
    return TeamPerson(
        user_id=str(member.user_id),
        membership_id=str(member.pk),
        appointment_id=str(member.cso_appointment),
        name=member.user.get_full_name() or member.user.email,
        email=member.user.email,
    )


def kept_members(previous: FileTeam | None, csos: Iterable[Membership]) -> tuple[TeamMember, ...]:
    """The mitigation members a CSO team save carries across (ADR 0015).

    Changing the CSOs never drops a member's grant. A person just named as a
    CSO on the file loses their member entry in the same commit, because the
    whole file now covers their mitigations.

    Args:
        previous: The team as recorded before this save, if any.
        csos: The memberships being named as the file's CSOs.

    Returns:
        The members to record with the new CSOs.
    """
    if previous is None:
        return ()

    named = {str(member.user_id) for member in csos}

    return tuple(member for member in previous.members if member.user_id not in named)


def save_file_team(
    safety_file,
    actor,
    *,
    organisation_id,
    accountable_id,
    collaborator_ids,
    expected_appointments,
    reason,
    expected_head,
):
    if not isinstance(expected_head, str) or not expected_head:
        raise ValidationError("The version you opened is required before saving a team.")
    with (
        locked_file(safety_file, actor=actor, adoption_organisation=organisation_id) as (
            current,
            repository,
            organisation,
        ),
        repository.edit(expected_head=expected_head),
    ):
        if not can_manage_team(current, actor, repository):
            raise PermissionDenied(
                "Only the legacy owner, accountable CSO or organisation administrator may manage this file's clinical safety team."
            )
        previous = repository.team()
        if organisation is None or str(organisation.pk) != str(organisation_id):
            raise ValidationError(
                "A file cannot be transferred between organisations through team editing."
            )
        identifiers = [str(accountable_id), *(str(value) for value in collaborator_ids)]
        if len(identifiers) != len(set(identifiers)):
            raise ValidationError("Name each person only once, with exactly one accountable CSO.")
        members = {
            str(member.pk): member
            for member in Membership.objects.filter(
                organisation=organisation, pk__in=identifiers, active=True
            ).select_related("user")
        }
        if set(members) != set(identifiers) or not all(
            member.eligible_cso for member in members.values()
        ):
            raise ValidationError(
                "Every file CSO must have a current appointment in this organisation. Reload the team choices after any role change."
            )
        if set(expected_appointments) != set(identifiers) or any(
            str(expected_appointments[value]) != str(members[value].cso_appointment)
            for value in identifiers
        ):
            raise StaleVersionError(
                "A selected CSO appointment changed after this form opened. Nothing was saved. Keep your draft and reload the choices before a new team decision."
            )
        if previous is None and members[str(accountable_id)].user_id != current_actor(actor).pk:
            raise ValidationError(
                "Adoption must name the legacy owner as the first accountable CSO. Transfer accountability in a later explicit team save."
            )
        team = FileTeam(
            organisation_id=str(organisation.pk),
            organisation_name=organisation.name,
            accountable=identity_for(members[str(accountable_id)]),
            collaborators=tuple(identity_for(members[value]) for value in sorted(identifiers[1:])),
            members=kept_members(previous, members.values()),
            reason=reason,
        )
        repository.save_team(team, author_for(actor))
        # Git first. If indexing fails, Git's team still controls all reads and
        # writes; an old legacy owner never bypasses the new recorded team.
        current.team_managed = True
        current.organisation_unit = organisation
        current.organisation = team.organisation_name
        current.save(
            update_fields=["team_managed", "organisation_unit", "organisation", "updated_at"]
        )
        return team, repository.head_sha


def _member_identity(membership: Membership, mitigations: tuple[str, ...]) -> TeamMember:
    return TeamMember(
        user_id=str(membership.user_id),
        membership_id=str(membership.pk),
        tenure_id=str(membership.tenure),
        name=membership.user.get_full_name() or membership.user.email,
        email=membership.user.email,
        mitigations=mitigations,
    )


def give_mitigation(
    safety_file: SafetyFile,
    actor: User,
    *,
    membership_id: str,
    mitigation_id: str,
    reason: str,
    expected_head: str,
) -> tuple[FileTeam, str]:
    """Give one of the file's mitigations to a member of its organisation (ADR 0015).

    Any CSO named on the team gives it. The person must already be an active
    member: giving a mitigation never invites anyone. A CSO named on the
    file already reaches every mitigation, so is refused. An entry recorded
    under an older tenure of the same person, from before they left and
    rejoined, is replaced, never added to, so that grant does not come back. The change is
    one commit to the team record, attributed to the acting CSO.

    Args:
        safety_file: The file whose mitigation is given.
        actor: The CSO giving it.
        membership_id: The member's current membership.
        mitigation_id: The mitigation, such as `MIT-001`.
        reason: Why, recorded with the team.
        expected_head: The version the CSO opened.

    Returns:
        The team as recorded, and the new version.

    Raises:
        PermissionDenied: The actor is not a CSO named on the team.
        ValidationError: The file has no team, the mitigation or member is
            unknown, or the member already holds it.
    """
    if not isinstance(expected_head, str) or not expected_head:
        raise ValidationError("The version you opened is required before giving a mitigation.")

    with (
        locked_file(safety_file, actor=actor) as (_, repository, organisation),
        repository.edit(expected_head=expected_head),
    ):
        team = repository.team()
        if team is None or organisation is None:
            raise ValidationError(
                "This file needs a clinical safety team before a mitigation can be given."
            )
        if not can_give_mitigation(team, actor):
            raise PermissionDenied(
                "Only a CSO named on this file's clinical safety team may give a mitigation."
            )

        repository.mitigation(mitigation_id)
        membership = (
            Membership.objects.select_related("user")
            .filter(pk=membership_id, organisation=organisation, active=True)
            .first()
        )
        if membership is None:
            raise ValidationError(
                "Only an active member of this file's organisation can be given a mitigation."
            )
        if str(membership.user_id) in {
            person.user_id for person in (team.accountable, *team.collaborators)
        }:
            raise ValidationError(
                "This person is a CSO on this file and already reaches every mitigation."
            )

        others = tuple(value for value in team.members if value.user_id != str(membership.user_id))
        entry = next(
            (
                value
                for value in team.members
                if value.membership_id == str(membership.pk)
                and value.tenure_id == str(membership.tenure)
            ),
            None,
        )
        held = entry.mitigations if entry else ()
        if mitigation_id in held:
            raise ValidationError(f"This member already holds {mitigation_id}.")

        given = replace(
            team,
            members=(*others, _member_identity(membership, (*held, mitigation_id))),
            reason=reason,
        )
        repository.save_team(
            given, author_for(actor), message=f"feat(team): give {mitigation_id} to a member"
        )

        return given, repository.head_sha


def take_back_mitigation(
    safety_file: SafetyFile,
    actor: User,
    *,
    membership_id: str,
    mitigation_id: str,
    reason: str,
    expected_head: str,
) -> tuple[FileTeam, str]:
    """Take one mitigation back from a member (ADR 0015).

    Any CSO named on the team, or an administrator of its organisation, may
    take one back, since it only narrows access. The member is found by the
    membership the team records, so a grant can be taken back after the
    member has left. A member left holding nothing is removed. The member's
    next request is refused.

    Args:
        safety_file: The file whose mitigation is taken back.
        actor: The CSO or administrator taking it back.
        membership_id: The membership recorded with the grant.
        mitigation_id: The mitigation, such as `MIT-001`.
        reason: Why, recorded with the team.
        expected_head: The version the person opened.

    Returns:
        The team as recorded, and the new version.

    Raises:
        PermissionDenied: The actor is neither a CSO on the team nor an
            administrator of its organisation.
        ValidationError: The file has no team, or that member does not
            hold that mitigation.
    """
    if not isinstance(expected_head, str) or not expected_head:
        raise ValidationError("The version you opened is required before taking a mitigation back.")

    with (
        locked_file(safety_file, actor=actor) as (_, repository, _organisation),
        repository.edit(expected_head=expected_head),
    ):
        team = repository.team()
        if team is None:
            raise ValidationError("This file has no clinical safety team, so no members.")
        if not can_take_back_mitigation(team, actor):
            raise PermissionDenied(
                "Only a CSO named on this file's clinical safety team, or an administrator of its organisation, may take a mitigation back."
            )

        entry = next(
            (value for value in team.members if value.membership_id == str(membership_id)), None
        )
        if entry is None or mitigation_id not in entry.mitigations:
            raise ValidationError(f"This member does not hold {mitigation_id}.")

        left = tuple(value for value in entry.mitigations if value != mitigation_id)
        members = tuple(
            replace(value, mitigations=left) if value is entry else value
            for value in team.members
            if value is not entry or left
        )
        taken = replace(team, members=members, reason=reason)
        repository.save_team(
            taken, author_for(actor), message=f"feat(team): take {mitigation_id} back from a member"
        )

        return taken, repository.head_sha
