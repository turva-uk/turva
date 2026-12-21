"""Named file-team decisions use Git, with live organisation authorisation."""

from collections.abc import Iterable
from dataclasses import replace
from datetime import UTC, datetime
from uuid import uuid4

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
from app.safetyfiles.delegation_index import index_delegations
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.services import author_for
from safety_file.delegation import Actor, DelegatedPerson, Delegation, Delegations, Removal
from safety_file.errors import StaleVersionError, ValidationError
from safety_file.team import FileTeam, TeamMember, TeamPerson

#: The removal recorded when a member is named as a CSO on the file.
NAMED_AS_CSO = "Named as a CSO on this file."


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

    Changing the CSOs never drops a member. A person just named as a CSO on
    the file loses their member entry in the same commit, because the whole
    file now covers their mitigations, and their active delegations are
    removed with it (`removed_for_csos`).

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


def removed_for_csos(
    delegations: Delegations, csos: Iterable[Membership], actor: User
) -> Delegations:
    """The delegations with access removed from anyone being named as a CSO (ADR 0016).

    A CSO named on the file reaches every mitigation, so their delegations
    would grant nothing more. Removing them keeps the record true when they
    leave `members` in the same commit.
    """
    named = {str(member.user_id) for member in csos}
    removal = Removal(by=actor_identity(actor), at=now(), reason=NAMED_AS_CSO)

    return Delegations(
        tuple(
            replace(value, removed=removal)
            if value.active and value.person.user_id in named
            else value
            for value in delegations.delegations
        )
    )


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
        delegations = repository.delegations()
        kept = removed_for_csos(delegations, members.values(), actor)
        if kept == delegations:
            repository.save_team(team, author_for(actor))
        else:
            repository.save_delegations(
                kept,
                author_for(actor),
                message="feat(team): record named CSOs and accountability",
                team=team,
            )
            index_delegations(current, kept)
        # Git first. If indexing fails, Git's team still controls all reads and
        # writes; an old legacy owner never bypasses the new recorded team.
        current.team_managed = True
        current.organisation_unit = organisation
        current.organisation = team.organisation_name
        current.save(
            update_fields=["team_managed", "organisation_unit", "organisation", "updated_at"]
        )
        return team, repository.head_sha


def now() -> str:
    """The time a delegation changes, from the server's clock, to the second."""
    return datetime.now(UTC).isoformat(timespec="seconds")


def actor_identity(actor: User) -> Actor:
    """Who delegated or removed access, as the delegation records them."""
    return Actor(
        user_id=str(actor.pk), name=actor.get_full_name() or actor.email, email=actor.email
    )


def _member_identity(membership: Membership) -> TeamMember:
    return TeamMember(
        user_id=str(membership.user_id),
        membership_id=str(membership.pk),
        tenure_id=str(membership.tenure),
        name=membership.user.get_full_name() or membership.user.email,
        email=membership.user.email,
    )


def _delegated_person(membership: Membership) -> DelegatedPerson:
    return DelegatedPerson(
        user_id=str(membership.user_id),
        membership_id=str(membership.pk),
        tenure_id=str(membership.tenure),
        name=membership.user.get_full_name() or membership.user.email,
        email=membership.user.email,
    )


def give_mitigation(
    safety_file: SafetyFile,
    actor: User,
    *,
    membership_id: str,
    mitigation_id: str,
    ask: str,
    expected_head: str,
) -> tuple[FileTeam, Delegations, str]:
    """Delegate one of the file's mitigations to a member of its organisation (ADR 0016).

    Any CSO named on the team delegates it. The person must already be an
    active member, with an active, email-verified account: delegating never
    invites anyone. A CSO named on the file
    already reaches every mitigation, so is refused. The delegation records
    the ask, who delegated it and when, in `.turva/delegation.yaml`. A first
    delegation adds the person to the team's `members` in the same commit;
    the team's reason is never changed. An active delegation of the same
    mitigation under an older tenure of the same person, from before they
    left and rejoined, gives nothing, so it is removed in the same commit and
    a new one recorded.

    Args:
        safety_file: The file whose mitigation is delegated.
        actor: The CSO delegating it.
        membership_id: The member's current membership.
        mitigation_id: The mitigation, such as `MIT-001`.
        ask: What the member is asked to do.
        expected_head: The version the CSO opened.

    Returns:
        The team and the delegations as recorded, and the new version.

    Raises:
        PermissionDenied: The actor is not a CSO named on the team.
        ValidationError: The file has no team, the mitigation or member is
            unknown, or the member already holds it.
    """
    if not isinstance(expected_head, str) or not expected_head:
        raise ValidationError("The version you opened is required before delegating a mitigation.")

    with (
        locked_file(safety_file, actor=actor) as (current, repository, organisation),
        repository.edit(expected_head=expected_head),
    ):
        team = repository.team()
        if team is None or organisation is None:
            raise ValidationError(
                "This file needs a clinical safety team before a mitigation can be delegated."
            )
        if not can_give_mitigation(team, actor):
            raise PermissionDenied(
                "Only a CSO named on this file's clinical safety team may delegate a mitigation."
            )

        repository.mitigation(mitigation_id)
        membership = (
            Membership.objects.select_related("user")
            .filter(pk=membership_id, organisation=organisation, active=True)
            .first()
        )
        if membership is None:
            raise ValidationError(
                "Only an active member of this file's organisation can be delegated a mitigation."
            )
        # Turva refuses an unverified or inactive account any access, so a
        # delegation to one would record a grant that gives nothing.
        if not membership.user.is_active or not membership.user.is_verified:
            raise ValidationError(
                "This member has not verified their email address, so cannot be delegated a mitigation yet."
            )
        if str(membership.user_id) in {
            person.user_id for person in (team.accountable, *team.collaborators)
        }:
            raise ValidationError(
                "This person is a CSO on this file and already reaches every mitigation."
            )

        person = _delegated_person(membership)
        delegations = repository.delegations()
        holding = [
            value
            for value in delegations.active
            if value.mitigation_id == mitigation_id and value.person.user_id == person.user_id
        ]
        if any(
            value.person.membership_id == person.membership_id
            and value.person.tenure_id == person.tenure_id
            for value in holding
        ):
            raise ValidationError(f"This member already holds {mitigation_id}.")

        by = actor_identity(actor)
        moment = now()
        stale = Removal(
            by=by, at=moment, reason="Delegated again after rejoining the organisation."
        )
        recorded = (
            *(
                replace(value, removed=stale) if value in holding else value
                for value in delegations.delegations
            ),
            Delegation(
                id=str(uuid4()),
                mitigation_id=mitigation_id,
                person=person,
                ask=ask,
                delegated_by=by,
                delegated_at=moment,
            ),
        )

        entry = _member_identity(membership)
        listed = any(value.user_id == entry.user_id for value in team.members)
        members = (
            tuple(entry if value.user_id == entry.user_id else value for value in team.members)
            if listed
            else (*team.members, entry)
        )
        changed = replace(team, members=members) if members != team.members else None

        repository.save_delegations(
            Delegations(recorded),
            author_for(actor),
            message=f"feat(delegation): delegate {mitigation_id} to a member",
            team=changed,
        )
        # Git first. If indexing fails, the file still decides access; the
        # inbox misses the delegation until the index is rebuilt.
        delegations = repository.delegations()
        index_delegations(current, delegations)

        return changed or team, delegations, repository.head_sha


def take_back_mitigation(
    safety_file: SafetyFile,
    actor: User,
    *,
    membership_id: str,
    mitigation_id: str,
    reason: str,
    expected_head: str,
) -> tuple[FileTeam, Delegations, str]:
    """Remove a member's access to one mitigation (ADR 0016).

    Any CSO named on the team, or an administrator of its organisation, may
    remove access, since it only narrows it. The active delegation is found
    by the membership it records, so access can be removed after the member
    has left. The delegation is kept, with who removed access, when and why,
    and the member stays in the team's `members`. The member's next request
    is refused.

    Args:
        safety_file: The file whose mitigation is taken back.
        actor: The CSO or administrator removing access.
        membership_id: The membership the delegation records.
        mitigation_id: The mitigation, such as `MIT-001`.
        reason: Why, recorded with the removal.
        expected_head: The version the person opened.

    Returns:
        The team and the delegations as recorded, and the new version.

    Raises:
        PermissionDenied: The actor is neither a CSO on the team nor an
            administrator of its organisation.
        ValidationError: The file has no team, or that member holds no
            active delegation of that mitigation.
    """
    if not isinstance(expected_head, str) or not expected_head:
        raise ValidationError("The version you opened is required before removing access.")

    with (
        locked_file(safety_file, actor=actor) as (current, repository, _organisation),
        repository.edit(expected_head=expected_head),
    ):
        team = repository.team()
        if team is None:
            raise ValidationError("This file has no clinical safety team, so no members.")
        if not can_take_back_mitigation(team, actor):
            raise PermissionDenied(
                "Only a CSO named on this file's clinical safety team, or an administrator of its organisation, may remove access to a mitigation."
            )

        delegations = repository.delegations()
        target = next(
            (
                value
                for value in delegations.active
                if value.mitigation_id == mitigation_id
                and value.person.membership_id == str(membership_id)
            ),
            None,
        )
        if target is None:
            raise ValidationError(f"This member does not hold {mitigation_id}.")

        removal = Removal(by=actor_identity(actor), at=now(), reason=reason)
        repository.save_delegations(
            Delegations(
                tuple(
                    replace(value, removed=removal) if value is target else value
                    for value in delegations.delegations
                )
            ),
            author_for(actor),
            message=f"feat(delegation): remove a member's access to {mitigation_id}",
        )
        delegations = repository.delegations()
        index_delegations(current, delegations)

        return team, delegations, repository.head_sha
