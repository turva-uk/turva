"""One evidence policy for services, API, interim views and download cache hits.

The organisation FK only narrows listing candidates. Named authority is read
from committed Git and intersected with current appointment/membership state.
"""

from __future__ import annotations

from collections.abc import Collection, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from typing import TYPE_CHECKING
from uuid import UUID

from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.db.models import Q
from django.http import Http404

from app.accounts.models import User
from app.organisations.models import Membership, Organisation
from app.safetyfiles.models import SafetyFile, Visibility
from safety_file.delegation import Delegations
from safety_file.errors import SafetyFileError, StaleVersionError, ValidationError
from safety_file.git import Commit
from safety_file.repository import committed_organisation_id
from safety_file.team import FileTeam, TeamPerson

if TYPE_CHECKING:
    from safety_file import SafetyFileRepository


def current_actor(actor):
    if not actor.is_authenticated:
        return None
    return User.objects.filter(pk=actor.pk, is_active=True, is_verified=True).first()


def creation_organisations(actor) -> list[Organisation]:
    """The organisations a person may create a safety file in, by name.

    Each is one where the person is a current account with an active
    membership and a current CSO appointment (`Membership.eligible_cso`).
    It is the one rule for who may create a safety file, and where: the
    service, the API and the session all use it, so they cannot drift.
    Nothing typed, such as a profile's organisation, counts.
    """
    current = current_actor(actor)
    if current is None:
        return []

    members = Membership.objects.filter(
        user=current, active=True, cso_appointment__isnull=False
    ).select_related("organisation", "user")
    organisations = [member.organisation for member in members if member.eligible_cso]

    return sorted(organisations, key=lambda organisation: (organisation.name, str(organisation.pk)))


def identity_for(member: Membership) -> TeamPerson:
    """How a CSO's membership is named in a file's team record."""
    return TeamPerson(
        user_id=str(member.user_id),
        membership_id=str(member.pk),
        appointment_id=str(member.cso_appointment),
        name=member.user.get_full_name() or member.user.email,
        email=member.user.email,
    )


def checked_csos(
    organisation: Organisation,
    identifiers: Sequence[str],
    expected_appointments: Mapping[str, object],
) -> dict[str, Membership]:
    """The memberships a team decision names, each checked as a current CSO.

    The one set of checks for naming CSOs on a file, whether a team is saved
    or a new file is created with its team (ADR 0006): each person is named
    once, each membership is active in `organisation` with a current CSO
    appointment, and each appointment is still the one the form opened with.
    Call it with the organisation's row locked, so an appointment cannot be
    withdrawn between the check and the commit.

    Args:
        organisation: The organisation the file is, or will be, in.
        identifiers: The membership ids named, the accountable CSO first.
        expected_appointments: Each membership id mapped to the appointment
            the form showed for it.

    Returns:
        Each named membership, by its id.

    Raises:
        ValidationError: A person is named twice, or a membership is not a
            current CSO appointment in the organisation.
        StaleVersionError: An appointment changed after the form opened.
    """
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

    return members


def named_membership(team, actor):
    current = current_actor(actor)
    if current is None:
        return None
    person = next(
        (
            person
            for person in (team.accountable, *team.collaborators)
            if person.user_id == str(current.pk)
        ),
        None,
    )
    if person is None:
        return None
    member = (
        Membership.objects.select_related("user")
        .filter(
            pk=person.membership_id,
            organisation_id=team.organisation_id,
            user=current,
            active=True,
            cso_appointment=person.appointment_id,
        )
        .first()
    )
    return member if member and member.eligible_cso else None


def member_mitigations(team: FileTeam | None, delegations: Delegations, actor) -> frozenset[str]:
    """The mitigation IDs a current member may read on this file (ADRs 0015 and 0016).

    A separate path from `named_membership`, which reads only the CSOs, so
    a member can never reach a whole-file check. Each mitigation needs an
    active delegation of it to the actor, who must be listed under the
    team's `members`, and the delegation's membership and tenure must still
    be the actor's, active, in the file's organisation. Rejoining starts a
    new tenure, which an old delegation never matches, so old access never
    comes back. A removed delegation gives nothing.

    Args:
        team: The file's recorded team, or None for a file without one.
        delegations: The file's recorded delegations.
        actor: The signed-in account, or an anonymous one.

    Returns:
        The IDs the actor may read, or none.
    """
    current = current_actor(actor)
    if team is None or current is None:
        return frozenset()
    if not any(value.user_id == str(current.pk) for value in team.members):
        return frozenset()

    held = [value for value in delegations.active if value.person.user_id == str(current.pk)]
    live = {
        (str(pk), str(tenure))
        for pk, tenure in Membership.objects.filter(
            organisation_id=team.organisation_id, user=current, active=True
        ).values_list("pk", "tenure")
    }

    return frozenset(
        value.mitigation_id
        for value in held
        if (value.person.membership_id, value.person.tenure_id) in live
    )


def can_give_mitigation(team: FileTeam, actor) -> bool:
    """Any CSO named on the team, with a live appointment, gives a mitigation."""
    return named_membership(team, actor) is not None


def can_take_back_mitigation(team: FileTeam, actor) -> bool:
    """A CSO named on the team, or an administrator of its organisation.

    Taking back only narrows access, so an administrator may do it without
    clinical authority. An administrator never gives one (ADR 0015).
    """
    if can_give_mitigation(team, actor):
        return True

    current = current_actor(actor)
    if current is None:
        return False

    return Membership.objects.filter(
        organisation_id=team.organisation_id, user=current, active=True, is_administrator=True
    ).exists()


def can_edit(safety_file, actor, repository):
    team = repository.team()
    if team is None:
        return bool(
            not safety_file.team_managed
            and current_actor(actor)
            and safety_file.owner_id == actor.pk
        )
    return named_membership(team, actor) is not None


def accountable_person(safety_file: SafetyFile, repository: SafetyFileRepository) -> User | None:
    """The one person accountable for a file now: who workshop reminders go to (ADR 0019).

    For a file with a team, the person named `accountable` in its team
    record, while their CSO appointment on that record is still live. For a
    version-1 file, its owner, while they may still edit it. None when
    nobody passes, so nothing is sent: never an administrator, a
    collaborator or a past owner in their place.
    """
    team = repository.team()
    if team is None:
        owner = safety_file.owner
        if owner is not None and can_edit(safety_file, owner, repository):
            return owner
        return None

    accountable = User.objects.filter(pk=team.accountable.user_id).first()
    if accountable is None or named_membership(team, accountable) is None:
        return None

    return accountable


def can_record_workshop(safety_file: SafetyFile, actor, repository: SafetyFileRepository) -> bool:
    """Only the person workshop reminders go to records a workshop (ADR 0019)."""
    current = current_actor(actor)
    person = accountable_person(safety_file, repository)

    return current is not None and person is not None and person.pk == current.pk


def responsible_name(safety_file, email: str, repository) -> str | None:
    """The name of the account a hazard or mitigation records as responsible.

    The record holds only an email address, typed by whoever saved it, and
    it need not belong to anyone with an account. The name is given only
    when an account with exactly that address may edit this file, so an
    editor cannot learn who holds an account by typing addresses into the
    responsible field. Otherwise ``None``, and the address stands alone.
    The name is the account's current one; the record itself is unchanged.
    """
    if not email.strip():
        return None

    account = User.objects.filter(email__iexact=email.strip(), is_active=True).first()
    if account is None or not can_edit(safety_file, account, repository):
        return None

    return account.get_full_name() or None


@dataclass(frozen=True)
class ResponsiblePerson:
    """Somebody a hazard or mitigation may name as responsible.

    `name` is the account's current name, empty when the account has none.
    `email` is the account's address, which is what the record stores.
    """

    name: str
    email: str


def responsible_people(
    safety_file: SafetyFile, repository: SafetyFileRepository
) -> list[ResponsiblePerson]:
    """The people this file's hazards and mitigations may name as responsible.

    These are the file's clinical safety team, read from Git and kept only
    while each person still holds the appointment the team named, as
    `can_edit` checks (ADR 0006). The accountable CSO comes first, then the
    collaborators by name. A file with no team yet offers its legacy owner
    alone, while their account is active and verified. Being named grants
    nothing: the list is who already has authority over the file.
    """
    team = repository.team()

    if team is None:
        owner = current_actor(safety_file.owner) if not safety_file.team_managed else None
        return [ResponsiblePerson(owner.get_full_name(), owner.email)] if owner else []

    people = (team.accountable, *team.collaborators)
    accounts = {
        str(user.pk): user for user in User.objects.filter(pk__in=[p.user_id for p in people])
    }
    current = [
        accounts[person.user_id]
        for person in people
        if person.user_id in accounts and named_membership(team, accounts[person.user_id])
    ]
    accountable = [user for user in current if str(user.pk) == team.accountable.user_id]
    collaborators = sorted(
        (user for user in current if str(user.pk) != team.accountable.user_id),
        key=lambda user: (user.get_full_name().casefold(), user.email.casefold()),
    )

    return [
        ResponsiblePerson(user.get_full_name(), user.email) for user in accountable + collaborators
    ]


#: Said for any owner a file may not name, so it never says which addresses hold accounts.
RESPONSIBLE_REFUSED = "Choose someone on this file's clinical safety team."


class ResponsiblePersonRefused(ValidationError):
    """A save names a responsible person this file may not name (#330)."""


def check_responsible(
    safety_file: SafetyFile,
    repository: SafetyFileRepository,
    owner: str,
    recorded: str | None,
) -> str:
    """The address to store as responsible, or refuse it.

    Call it inside the repository lock, after the opened version is checked,
    so the team it reads is the one the save commits against. `recorded` is
    the address already saved, or `None` for a new record. An owner left
    unchanged is kept as recorded, even after they have left the team, so
    an edit to another field never clears them. Any other owner must be on
    `responsible_people`, and is stored as that account's address. A
    misspelt address and an address outside the team get the same refusal.
    """
    chosen = owner.strip().casefold()

    if recorded is not None and chosen == recorded.strip().casefold():
        return recorded

    for person in responsible_people(safety_file, repository):
        if person.email.casefold() == chosen:
            return person.email

    raise ResponsiblePersonRefused(RESPONSIBLE_REFUSED)


def name_from_history(email: str, history: list[Commit]) -> str | None:
    """The name in a record's own history beside its responsible address.

    For when `responsible_name` gives none, such as for someone with no
    account. Pass only the history the reader is also sent. It already
    shows this name with this address, so using it reveals nothing about
    who holds an account. The history is newest first, so the name is the
    latest one recorded with that address.
    """
    address = email.strip().casefold()
    if not address:
        return None

    for commit in history:
        if commit.author_email.casefold() == address:
            return commit.author_name or None

    return None


def is_public(safety_file, repository):
    """Public to anyone, unless its NDA setting is on (ADR 0011).

    The setting is read from Git, never from the index, so a file marked as
    under an NDA is private whatever its visibility says.
    """
    return safety_file.visibility == Visibility.PUBLIC and not repository.under_nda


def can_read(safety_file, actor, repository):
    return is_public(safety_file, repository) or can_edit(safety_file, actor, repository)


def can_set_confidentiality(safety_file, actor, repository):
    """Only a CSO named on the file's team, with a live appointment (ADR 0006, 0011).

    An organisation administrator with no named authority is refused, and a
    file without a team cannot be marked at all.
    """
    team = repository.team()

    return team is not None and named_membership(team, actor) is not None


def can_manage_team(safety_file, actor, repository):
    team = repository.team()
    if team is None:
        return can_edit(safety_file, actor, repository)
    current = current_actor(actor)
    if current is None:
        return False
    if Membership.objects.filter(
        organisation_id=team.organisation_id, user=current, active=True, is_administrator=True
    ).exists():
        return True
    return (
        team.accountable.user_id == str(current.pk) and named_membership(team, current) is not None
    )


def visible_to(actor):
    """Bounded phase-one listing; never derive grants from organisation text.

    We deliberately read the small candidate set's committed teams rather than
    allowing a failed Git-before-index update to retain an obsolete DB grant.
    """
    current = current_actor(actor)
    if current is None:
        return SafetyFile.objects.filter(
            pk__in=[
                safety_file.pk
                for safety_file in SafetyFile.objects.filter(visibility=Visibility.PUBLIC)
                if _public_on_disk(safety_file)
            ]
        )
    organisations = Membership.objects.filter(user=current, active=True).values("organisation_id")
    candidates = SafetyFile.objects.filter(
        Q(visibility=Visibility.PUBLIC)
        | Q(owner=current)
        | Q(organisation_unit_id__in=organisations)
    )
    allowed = []
    for safety_file in candidates:
        if safety_file.visibility == Visibility.PUBLIC and _public_on_disk(safety_file):
            allowed.append(safety_file.pk)
            continue
        if not safety_file.team_managed and safety_file.owner_id == current.pk:
            if (
                not safety_file.exists_on_disk
                or safety_file.repository().manifest.schema_version == 1
            ):
                allowed.append(safety_file.pk)
                continue
        try:
            repository = safety_file.repository()
            with repository.snapshot():
                if can_read(safety_file, current, repository):
                    allowed.append(safety_file.pk)
        except SafetyFileError, OSError:
            # Unreadable teams cannot establish access. An operator must inspect
            # the repository, not fabricate an empty team or owner fallback.
            continue
    return SafetyFile.objects.filter(pk__in=allowed)


def _appointed_organisation_ids(current: User) -> set[UUID]:
    """The organisations where `current` holds a current, eligible CSO appointment."""
    return {
        membership.organisation_id
        for membership in Membership.objects.filter(
            user=current, active=True, cso_appointment__isnull=False
        ).select_related("user")
        if membership.eligible_cso
    }


def _confirmed_unreadable(safety_file: SafetyFile) -> bool:
    """Whether a team-managed file cannot be read, in the organisation Git confirms.

    The index names the file's organisation, but the index alone is not
    enough to tell anyone the file exists. A Clinical Safety Officer decided
    on 22 December 2026 that its last committed team in Git must name the
    same organisation. When the repository is missing, or that team names
    another organisation, nothing confirms it, and the file is not found.
    """
    expected = str(safety_file.organisation_unit_id)
    if committed_organisation_id(safety_file.repository_path) != expected:
        return False

    try:
        repository = safety_file.repository()
        with repository.snapshot():
            repository.team()
    except SafetyFileError, OSError:
        return True

    return False


def unreadable_in_own_organisation(actor, slug: str) -> bool:
    """Whether to tell `actor` the file at `slug` cannot be read, rather than not found.

    A team-managed file's access comes from its team in Git (ADR 0006), so
    when its team cannot be read, nobody's access can be checked and
    `visible_to()` leaves it out. A Clinical Safety Officer decided on 22
    December 2026 that a current CSO in the file's organisation is told it
    is unavailable instead, so the file does not seem to vanish. They learn
    only that it exists and cannot be read, which the organisation's page
    already lists, and nothing grants them access.

    Returns:
        True only when the actor holds a current CSO appointment in the
        organisation the index names for a team-managed file, its last
        committed team in Git names that organisation too, and its
        repository or team cannot be read now. False whenever the team can
        be read, so somebody left off a readable team is never told more,
        and False when the repository is missing, since nothing then
        confirms the organisation.
    """
    current = current_actor(actor)
    if current is None:
        return False

    safety_file = SafetyFile.objects.filter(
        slug=slug, team_managed=True, organisation_unit__isnull=False
    ).first()
    if safety_file is None:
        return False

    if safety_file.organisation_unit_id not in _appointed_organisation_ids(current):
        return False

    return _confirmed_unreadable(safety_file)


def unavailable_to(actor, *, listed: Collection[UUID] = ()) -> list[SafetyFile]:
    """The team-managed files `actor` is told are unavailable, for the safety files list.

    The same check `unreadable_in_own_organisation()` makes, for every
    team-managed file in an organisation where the actor holds a current CSO
    appointment, so the list and the file's own address always agree.

    Args:
        actor: The person the list is for.
        listed: The files already listed for them by `visible_to()`. Their
            teams were read, so they are skipped rather than read again.
    """
    current = current_actor(actor)
    if current is None:
        return []

    organisations = _appointed_organisation_ids(current)
    if not organisations:
        return []

    candidates = SafetyFile.objects.filter(
        team_managed=True, organisation_unit_id__in=organisations
    ).exclude(pk__in=listed)

    return [safety_file for safety_file in candidates if _confirmed_unreadable(safety_file)]


def _public_on_disk(safety_file):
    """Whether a public file is still public once its NDA setting is read from Git.

    A file whose repository cannot be read is not listed as public: an
    operator inspects it, rather than its visibility being trusted alone.
    """
    try:
        repository = safety_file.repository()
        with repository.snapshot():
            return is_public(safety_file, repository)
    except SafetyFileError, OSError:
        return False


@contextmanager
def read_evidence(safety_file, actor):
    repository = safety_file.repository()
    with repository.snapshot():
        # Re-read permission under the same snapshot as the response, not only
        # in a candidate query before acquiring the repository lock.
        safety_file.refresh_from_db()
        if not can_read(safety_file, actor, repository):
            raise Http404
        yield repository


@contextmanager
def locked_file(safety_file, *, actor, adoption_organisation=None):
    """Write order: file row, organisation row, acting user row, repository edit.

    The row serialises adoption against saves that began under legacy rules.
    The org row serialises appointment revocation against all its file writes.
    Read the actual organisation from Git, not a possibly stale index binding.
    """
    with transaction.atomic():
        current = SafetyFile.objects.select_for_update().get(pk=safety_file.pk)
        repository = current.repository()
        with repository.snapshot():
            team = repository.team()
        organisation_id = team.organisation_id if team else adoption_organisation
        organisation = None
        if organisation_id:
            organisation = (
                Organisation.objects.select_for_update().filter(pk=organisation_id).first()
            )
            if organisation is None:
                raise PermissionDenied(
                    "This file's organisation is not provisioned in this deployment."
                )
        if actor.is_authenticated:
            # Profile withdrawal and account deactivation use SQL UPDATE, which
            # takes this same row lock. They cannot overtake an authorised save
            # between its fresh permission check and attributable Git commit.
            User.objects.select_for_update().get(pk=actor.pk)
        yield current, repository, organisation


@contextmanager
def edit_evidence(safety_file, actor, expected_head):
    if not isinstance(expected_head, str) or not expected_head:
        raise ValidationError("The version you opened is required before saving evidence.")
    with (
        locked_file(safety_file, actor=actor) as (current, repository, _),
        repository.edit(expected_head=expected_head),
    ):
        if not can_edit(current, actor, repository):
            raise PermissionDenied(
                "Only a verified legacy owner or a currently appointed, named file CSO may edit this evidence."
            )
        yield repository
