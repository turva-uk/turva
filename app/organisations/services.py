"""Conservative organisation provisioning and verified-email membership flows.

All organisation changes and evidence writes lock the organisation row before
the Git lock. Never lock these in the opposite order (ADR 0006).
"""

from __future__ import annotations

import hashlib
import secrets
import unicodedata
import uuid
from collections.abc import Callable
from datetime import timedelta
from typing import Literal
from urllib.parse import urlsplit

from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.validators import validate_email
from django.db import connection, transaction
from django.utils import timezone

from app.accounts.models import User
from app.emails.send import send_rendered
from app.organisations.models import (
    STANDARDS,
    Invitation,
    Membership,
    Organisation,
    OrganisationEvent,
)
from app.safetyfiles.blocks import INVISIBLE_CHARACTERS
from app.safetyfiles.delegation_index import index_delegations
from app.safetyfiles.teams import (
    LeavingFailed,
    leaving_candidates,
    lock_leaving_files,
    remove_delegations_on_leaving,
)
from safety_file.errors import SafetyFileError
from safety_file.words import one_line_problem


class OrganisationConflict(Exception):
    """A stale membership form or invitation cooldown; no changes were applied."""


def verified_actor(actor, *, lock=False):
    if not actor.is_authenticated:
        raise PermissionDenied("A verified, active account is required.")
    users = User.objects.select_for_update() if lock else User.objects.all()
    current = users.get(pk=actor.pk)
    if not current.is_active or not current.is_verified:
        raise PermissionDenied("A verified, active account is required.")
    return current


def administrator(organisation, actor, *, lock=False):
    actor = verified_actor(actor, lock=lock)
    member = Membership.objects.filter(
        organisation=organisation, user=actor, active=True, is_administrator=True
    ).first()
    if member is None:
        raise PermissionDenied("Only an administrator of this organisation may manage it.")
    return member


def record_event(organisation, actor, action, subject, **detail):
    OrganisationEvent.objects.create(
        organisation=organisation, actor=actor, action=action, subject=str(subject), detail=detail
    )


#: The permission that makes an account the operator. It is Django's own add
#: permission for organisations, granted only by the `set_operator` command.
OPERATOR_PERMISSION = "organisations.add_organisation"

#: The longest name an organisation can have, as `Organisation.name` allows.
MAX_NAME_LENGTH = 200

#: The key of the PostgreSQL advisory lock taken before an organisation's name
#: is checked and saved, so two saves at once cannot both pass the check.
NAMES_LOCK = 0x7475727661_01


def is_operator(user: User | None) -> bool:
    """Whether *user* is the operator, who adds organisations.

    The one rule for who the operator is: an active, verified account holding
    `OPERATOR_PERMISSION`. An active superuser holds every permission, so is
    an operator too. `is_staff` plays no part: it means Django admin access.

    Args:
        user: The account to check, or None or an anonymous user.

    Returns:
        True only for an active, verified account with the permission.
    """
    if user is None or not user.is_authenticated:
        return False

    return bool(user.is_active and user.is_verified and user.has_perm(OPERATOR_PERMISSION))


def _name_key(name: str) -> str:
    """A name as two names are compared, so look-alikes count as the same.

    Without case, with any run of spaces counted as one, and in Unicode's
    compatibility form, so an accent typed as one character or two, or a
    full-width letter, does not make a second name that looks the same.
    """
    return unicodedata.normalize("NFKC", " ".join(name.split())).casefold()


def lock_organisation_names() -> None:
    """Make other name checks wait until this transaction ends.

    Taken last, after any row locks, so it can never wait in a cycle with
    them. Name changes are rare, so waiting for each other costs nothing.
    """
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(%s)", [NAMES_LOCK])


def checked_organisation_name(name: object, *, excluding: Organisation | None = None) -> str:
    """Check a name for an organisation, and return it as it is saved.

    Every organisation name is checked here, so each one can be written into
    a safety file and none is mistaken for another. Call it inside a
    transaction after `lock_organisation_names()`, so the check still holds
    when the name is saved.

    Args:
        name: The name given.
        excluding: The organisation being renamed, whose own name is no clash.

    Returns:
        The name with the spaces around it taken off.

    Raises:
        ValidationError: The name is empty, too long, not one line, holds a
            character nobody can see, or another organisation already has it.
    """
    if not isinstance(name, str) or not name.strip():
        raise ValidationError("Give the organisation a name.")

    name = name.strip()
    if len(name) > MAX_NAME_LENGTH:
        raise ValidationError(
            f"Give the organisation a name of at most {MAX_NAME_LENGTH} characters."
        )

    if problem := one_line_problem(name):
        raise ValidationError(f"The name holds {problem}. Keep it to one line of text.")

    hidden = [label for character, label in INVISIBLE_CHARACTERS.items() if character in name]
    if hidden:
        raise ValidationError(f"The name holds a character nobody can see: {', '.join(hidden)}.")

    others = Organisation.objects.all()
    if excluding is not None:
        others = others.exclude(pk=excluding.pk)

    key = _name_key(name)
    for existing in others.values_list("name", flat=True):
        if _name_key(existing) == key:
            raise ValidationError(f"Another organisation is already called {existing}.")

    return name


def provision_organisation(name: str, initial_administrator: User):
    """Add an organisation with an existing account as its administrator.

    Operator-only: the server command, which makes an existing verified
    account administrator at once, so the organisation is activated. The
    operator's page invites one instead, through `add_organisation()`.
    Never a self-service action.

    Raises:
        PermissionDenied: The account is not active and verified.
        ValidationError: `checked_organisation_name()` refuses the name.
    """
    with transaction.atomic():
        actor = verified_actor(initial_administrator, lock=True)
        lock_organisation_names()
        name = checked_organisation_name(name)
        organisation = Organisation.objects.create(name=name, activated_at=timezone.now())
        Membership.objects.create(organisation=organisation, user=actor, is_administrator=True)
        record_event(
            organisation,
            actor,
            "organisation.provisioned",
            actor.email,
            name=organisation.name,
            via="command",
        )

    return organisation


def update_standards(
    organisation, actor, *, expected: list[str], standards: list[str]
) -> Organisation:
    """Choose the standards an organisation works to.

    Only an administrator may. The setting chooses which guides its members
    see: it grants no access to a safety file and changes no file's own
    standard. *expected* is what the administrator's form showed, so a
    change saved by someone else since is refused rather than overwritten.

    Args:
        organisation: The organisation to change.
        actor: The person saving, who must administer it.
        expected: The standards the form was opened with.
        standards: The standards to use from now on, at least one.

    Returns:
        The organisation, with its standards saved in Turva's order.

    Raises:
        PermissionDenied: The actor does not administer the organisation.
        ValidationError: A standard is unknown, repeated or none is chosen.
        OrganisationConflict: The standards changed after the form opened.
    """
    if not isinstance(standards, list) or not all(isinstance(value, str) for value in standards):
        raise ValidationError("Choose the standards as a list.")
    if unknown := sorted(set(standards) - set(STANDARDS)):
        raise ValidationError(f"Turva does not know the standard {', '.join(unknown)}.")
    if len(set(standards)) != len(standards):
        raise ValidationError("Choose each standard once.")
    if not standards:
        raise ValidationError("Choose at least one standard.")

    chosen = [value for value in STANDARDS if value in standards]

    with transaction.atomic():
        # The organisation row before the acting user's, as every change
        # here locks them (ADR 0006).
        organisation = Organisation.objects.select_for_update().get(pk=organisation.pk)
        administrator(organisation, actor, lock=True)
        previous = list(organisation.standards)
        if not isinstance(expected, list) or sorted(expected) != sorted(previous):
            raise OrganisationConflict(
                "This organisation's standards changed after you opened them. "
                "Reload before choosing again."
            )
        if chosen == previous:
            # Nothing changed, so there is nothing to record.
            return organisation

        organisation.standards = chosen
        organisation.save(update_fields=["standards"])
        record_event(
            organisation,
            actor,
            "organisation.standards_changed",
            organisation.name,
            standards=chosen,
            previous=previous,
        )

    return organisation


def update_membership(
    organisation,
    actor,
    member_id,
    *,
    expected_revision: int,
    active: bool,
    is_administrator: bool,
    is_cso: bool,
):
    """Change one membership's roles, or end it.

    Ending a membership removes the person's active delegations in every
    safety file, as commits by the administrator (ADR 0016), so rejoining
    never brings them back. If a file cannot be written, the membership
    stays and the administrator is told which file and why.
    """
    # Which files to lock is found before any lock is taken, and checked
    # again once they are held.
    leaving = Membership.objects.filter(pk=member_id, organisation=organisation).first()
    candidates = (
        leaving_candidates(organisation, leaving) if leaving is not None and active is False else []
    )

    try:
        return _update_membership(
            organisation,
            actor,
            member_id,
            candidates,
            expected_revision=expected_revision,
            active=active,
            is_administrator=is_administrator,
            is_cso=is_cso,
        )
    except LeavingFailed as failure:
        # The transaction has rolled back the index with the membership, but
        # Git keeps what was written, so the index is rebuilt from it.
        for current in failure.written:
            try:
                index_delegations(current, current.repository().delegations())
            except SafetyFileError:
                # The index grants nothing, and `reindex_safety_files`
                # rebuilds it; the administrator's message matters more.
                continue
        raise ValidationError(str(failure)) from failure


def _update_membership(
    organisation,
    actor,
    member_id,
    candidates: list[int],
    *,
    expected_revision: int,
    active: bool,
    is_administrator: bool,
    is_cso: bool,
):
    with transaction.atomic():
        # File rows first, as every safety file write locks them (ADR 0006).
        files = lock_leaving_files(candidates)
        organisation = Organisation.objects.select_for_update().get(pk=organisation.pk)
        administrator(organisation, actor, lock=True)
        member = Membership.objects.select_related("user").get(
            pk=member_id, organisation=organisation
        )
        if type(expected_revision) is not int or member.revision != expected_revision:
            raise OrganisationConflict(
                "This membership changed after you opened it. Reload before making a new decision."
            )
        if not all(type(value) is bool for value in (active, is_administrator, is_cso)):
            raise ValidationError("Membership roles must be explicit booleans.")
        if not active and (is_administrator or is_cso):
            raise ValidationError("A removed member cannot hold organisation roles.")
        if not member.active and active:
            raise ValidationError(
                "Invite a removed member again; roles cannot reactivate membership."
            )
        if member.is_administrator and (not active or not is_administrator):
            remaining = Membership.objects.filter(
                organisation=organisation,
                active=True,
                is_administrator=True,
                user__is_active=True,
                user__is_verified=True,
            ).exclude(pk=member.pk)
            if not remaining.exists():
                raise ValidationError(
                    "Appoint another active administrator before removing the last one."
                )
            Invitation.objects.filter(
                issuer=member, accepted_at__isnull=True, revoked_at__isnull=True
            ).update(revoked_at=timezone.now())
        if is_cso:
            user = member.user
            if not (
                user.is_active
                and user.is_verified
                and user.is_cso
                and user.cso_declared_at
                and user.has_professional_registration
            ):
                raise ValidationError(
                    "A CSO must first confirm their email and complete their CSO profile declaration. Appointment does not verify competence or registration."
                )
            if not member.eligible_cso:
                member.cso_appointment = uuid.uuid4()
                member.cso_declaration = user.cso_declared_at
        else:
            member.cso_appointment = None
            member.cso_declaration = None
        if member.active and not active:
            if set(leaving_candidates(organisation, member)) - set(candidates):
                raise OrganisationConflict(
                    "This member was delegated a mitigation while you were removing them. "
                    "Try again."
                )
            remove_delegations_on_leaving(files, organisation, actor, member)
        member.active = active
        member.is_administrator = is_administrator
        member.revision += 1
        member.save()
        record_event(
            organisation,
            actor,
            "membership.changed",
            member.user.email,
            active=active,
            is_administrator=is_administrator,
            appointment=str(member.cso_appointment) if member.cso_appointment else None,
        )
        return member


#: How long an invitation's link works.
INVITATION_LIFETIME = timedelta(days=7)

#: How long an address waits before an organisation may invite it again.
INVITATION_COOLDOWN = timedelta(minutes=10)


def _refuse_during_cooldown(organisation: Organisation, email: str) -> None:
    """Refuse a second invitation to an address within the cooldown.

    An attempt counts even if its email was never delivered, so a failing
    mail server cannot be used to send an invitation over and over.
    """
    recent = Invitation.objects.filter(
        organisation=organisation,
        email=email,
        created_at__gt=timezone.now() - INVITATION_COOLDOWN,
    )
    if recent.exists():
        raise OrganisationConflict(
            "An invitation was attempted recently. Wait ten minutes before inviting this address again."
        )


def _new_invitation(
    organisation: Organisation, email: str, **sender: object
) -> tuple[Invitation, str]:
    """Store a new invitation, with only its token's hash, and return the token."""
    token = secrets.token_urlsafe(32)
    invitation = Invitation.objects.create(
        organisation=organisation,
        email=email,
        token_hash=hashlib.sha256(token.encode()).hexdigest(),
        expires_at=timezone.now() + INVITATION_LIFETIME,
        **sender,
    )

    return invitation, token


def _sender(invitation: Invitation) -> User:
    """Who sent an invitation: its administrator, or the operator."""
    if invitation.as_administrator:
        return invitation.operator

    return invitation.issuer.user


def _send_invitation(invitation: Invitation, token: str) -> bool:
    """Email an invitation's link, and say whether it was sent.

    Raises:
        ValidationError: `FRONTEND_BASE_URL` is not an absolute HTTP(S) URL.
    """
    origin = urlsplit(settings.FRONTEND_BASE_URL)
    if origin.scheme not in {"http", "https"} or not origin.netloc:
        raise ValidationError("FRONTEND_BASE_URL must be an absolute HTTP(S) URL.")

    # Fragment tokens stay out of request paths, proxy logs and Referer headers.
    link = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/organisations/invitations/{invitation.pk}#{token}"
    inviter = _sender(invitation)
    expires = timezone.localtime(invitation.expires_at)
    context = {
        "inviter": inviter.get_full_name() or inviter.email,
        "organisation": invitation.organisation.name,
        "email": invitation.email,
        "invitation_url": link,
        "expires": f"{expires.day} {expires:%B %Y}",
        "as_administrator": invitation.as_administrator,
    }

    try:
        send_rendered("organisation_invitation.html.j2", context, invitation.email)
    except OSError:
        return False

    return True


def invite_member(organisation, actor, email: str):
    """Issue a one-use token; retain an attempt even if mail delivery fails."""
    email = email.strip().lower()
    validate_email(email)
    with transaction.atomic():
        organisation = Organisation.objects.select_for_update().get(pk=organisation.pk)
        issuer = administrator(organisation, actor, lock=True)
        if Membership.objects.filter(
            organisation=organisation, user__email__iexact=email, active=True
        ).exists():
            raise ValidationError("That address is already an active member of this organisation.")
        _refuse_during_cooldown(organisation, email)
        Invitation.objects.filter(
            organisation=organisation,
            email=email,
            accepted_at__isnull=True,
            revoked_at__isnull=True,
        ).update(revoked_at=timezone.now())
        invitation, token = _new_invitation(organisation, email, issuer=issuer)
        record_event(organisation, actor, "invitation.issued", email)

    return invitation, _send_invitation(invitation, token)


def current_operator(actor: User, *, lock: bool = False) -> User:
    """The acting account, read again, when it is the operator.

    Raises:
        PermissionDenied: The account is not active and verified, or is not
            the operator.
    """
    current = verified_actor(actor, lock=lock)
    if not is_operator(current):
        raise PermissionDenied("Only the operator can add organisations.")

    return current


NOT_AN_OPERATORS_ORGANISATION = (
    "This organisation is activated, so its administrators invite people now."
)


def _operators_organisation(organisation: Organisation, actor: User) -> tuple[Organisation, User]:
    """Lock an organisation that is not activated, then the operator acting on it.

    Locks the organisation's row before the acting user's, as every change to
    an organisation does (ADR 0006).

    Raises:
        PermissionDenied: The actor is not the operator.
        OrganisationConflict: The organisation is activated.
    """
    organisation = Organisation.objects.select_for_update().get(pk=organisation.pk)
    operator = current_operator(actor, lock=True)
    if organisation.activated:
        raise OrganisationConflict(NOT_AN_OPERATORS_ORGANISATION)

    return organisation, operator


def _issue_administrator_invitation(
    organisation: Organisation, operator: User, email: str
) -> tuple[Invitation, str]:
    """Store an organisation's administrator invitation, withdrawing any other.

    Only one administrator invitation is ever usable, whatever its email, so
    an organisation cannot gain two first administrators. Call it with the
    organisation's row locked.
    """
    _refuse_during_cooldown(organisation, email)
    Invitation.objects.filter(
        organisation=organisation,
        as_administrator=True,
        accepted_at__isnull=True,
        revoked_at__isnull=True,
    ).update(revoked_at=timezone.now())
    invitation, token = _new_invitation(
        organisation, email, operator=operator, as_administrator=True
    )
    record_event(organisation, operator, "invitation.issued", email, as_administrator=True)

    return invitation, token


def _checked_email(email: object) -> str:
    """An email address as invitations store it, or a refusal."""
    if not isinstance(email, str):
        raise ValidationError("Enter a valid email address.")

    email = email.strip().lower()
    validate_email(email)

    return email


def add_organisation(
    operator: User, name: object, administrator_email: object
) -> tuple[Organisation, bool]:
    """Add an organisation and invite its first administrator.

    Only the operator may. The organisation is not activated until the person
    invited accepts, and the operator gains no membership of it. Accepting
    makes that person its administrator only, never a CSO, and gives no
    access to a safety file.

    Args:
        operator: The person adding it, who must be the operator.
        name: The organisation's name.
        administrator_email: Who to invite as its first administrator.

    Returns:
        The organisation, and whether the invitation email was sent.

    Raises:
        PermissionDenied: The person is not the operator.
        ValidationError: The name or the email address is refused.
    """
    with transaction.atomic():
        # The organisation row does not exist yet, so ADR 0006's order
        # starts at the acting user here, and the names lock comes last.
        # Someone who is not the operator is refused before anything they
        # sent is looked at.
        current = current_operator(operator, lock=True)
        email = _checked_email(administrator_email)
        lock_organisation_names()
        name = checked_organisation_name(name)
        organisation = Organisation.objects.create(name=name)
        record_event(
            organisation, current, "organisation.added", organisation.name, via="interface"
        )
        invitation, token = _issue_administrator_invitation(organisation, current, email)

    return organisation, _send_invitation(invitation, token)


def invite_administrator(
    organisation: Organisation, operator: User, email: object
) -> tuple[Invitation, bool]:
    """Send an organisation's administrator invitation again, to any email.

    Only the operator may, and only while the organisation is not activated.
    Any outstanding administrator invitation is withdrawn first.

    Returns:
        The invitation, and whether its email was sent.

    Raises:
        PermissionDenied: The person is not the operator.
        OrganisationConflict: The organisation is activated, or the address
            was invited within the cooldown.
        ValidationError: The email address is refused.
    """
    with transaction.atomic():
        organisation, current = _operators_organisation(organisation, operator)
        invitation, token = _issue_administrator_invitation(
            organisation, current, _checked_email(email)
        )

    return invitation, _send_invitation(invitation, token)


def withdraw_administrator_invitation(organisation: Organisation, operator: User) -> None:
    """Withdraw an organisation's outstanding administrator invitation.

    The organisation stays, not activated, so the operator can invite
    someone else.

    Raises:
        PermissionDenied: The person is not the operator.
        OrganisationConflict: The organisation is activated.
    """
    with transaction.atomic():
        organisation, current = _operators_organisation(organisation, operator)
        outstanding = Invitation.objects.filter(
            organisation=organisation,
            as_administrator=True,
            accepted_at__isnull=True,
            revoked_at__isnull=True,
        )
        for invitation in outstanding:
            invitation.revoked_at = timezone.now()
            invitation.save(update_fields=["revoked_at"])
            record_event(
                organisation, current, "invitation.revoked", invitation.email, as_administrator=True
            )


#: Why a rename was refused when the name changed after the form opened.
RENAMED_SINCE = "This organisation was renamed after you opened it. Reload before renaming it."


#: Why nobody may rename an activated organisation.
RENAME_ACTIVATED = "An organisation cannot be renamed once it is activated."

#: Why someone other than the operator may not rename one not activated yet.
RENAME_REFUSED = "Only the operator can rename an organisation, and only before it is activated."


def can_rename(organisation: Organisation, user: User | None) -> bool:
    """Whether *user* may rename *organisation* now.

    Only the operator, and only before it is activated. Until then it has no
    members and so no safety files, so its name is in no evidence yet.
    Afterwards nobody may, administrators and the operator alike.
    """
    if user is None or not user.is_authenticated or not user.is_active or not user.is_verified:
        return False

    return not organisation.activated and is_operator(user)


def rename_refusal(organisation: Organisation) -> str:
    """Why a rename of *organisation* was refused, for whoever asked."""
    return RENAME_ACTIVATED if organisation.activated else RENAME_REFUSED


def rename_organisation(
    organisation: Organisation, actor: User, *, expected: object, name: object
) -> Organisation:
    """Rename an organisation not activated yet, by the operator.

    Once it is activated nobody may: by then it may hold safety files, whose
    documents carry its name as plain text. Before then it has none, so a
    rename touches no evidence.

    Args:
        organisation: The organisation to rename.
        actor: The person renaming it.
        expected: The name the form showed, so a rename made since is never
            overwritten.
        name: The new name.

    Returns:
        The organisation as it now stands.

    Raises:
        PermissionDenied: The person may not rename it, or it is activated.
        OrganisationConflict: It was renamed after the form opened.
        ValidationError: `checked_organisation_name()` refuses the name.
    """
    with transaction.atomic():
        # The organisation's row before the acting user's (ADR 0006), and
        # the names lock last.
        organisation = Organisation.objects.select_for_update().get(pk=organisation.pk)
        current = verified_actor(actor, lock=True)
        if not can_rename(organisation, current):
            raise PermissionDenied(rename_refusal(organisation))

        if expected != organisation.name:
            raise OrganisationConflict(RENAMED_SINCE)

        lock_organisation_names()
        name = checked_organisation_name(name, excluding=organisation)
        if name == organisation.name:
            return organisation

        earlier = organisation.name
        organisation.name = name
        organisation.save(update_fields=["name"])
        record_event(
            organisation, current, "organisation.renamed", name, earlier=earlier, name=name
        )

    return organisation


INVALID_INVITATION = "This invitation is invalid, expired or no longer available."


def _invitation_open(invitation: Invitation) -> bool:
    """Whether an invitation could still be accepted, its secret aside.

    It must be unaccepted, unrevoked and unexpired. A member invitation's
    administrator must still be an active, verified administrator. An
    administrator invitation's operator must still be the operator, and its
    organisation not yet activated. The link's route adds the secret to this;
    acceptance by confirmed email relies on it alone.
    """
    if invitation.accepted_at or invitation.revoked_at or invitation.expires_at <= timezone.now():
        return False

    if invitation.as_administrator:
        return not invitation.organisation.activated and is_operator(invitation.operator)

    issuer = invitation.issuer

    return bool(
        issuer.active
        and issuer.is_administrator
        and issuer.user.is_active
        and issuer.user.is_verified
    )


def _invitation_usable(invitation: Invitation, token: object) -> bool:
    """Whether an invitation's link still works.

    The invitation must be open and the token must match. Shared by the
    preview and by acceptance, so a page never names the organisation of an
    invitation that could not be accepted.
    """
    return (
        _invitation_open(invitation)
        and isinstance(token, str)
        and secrets.compare_digest(
            invitation.token_hash, hashlib.sha256(token.encode()).hexdigest()
        )
    )


def preview_invitation(invitation_id: uuid.UUID, token: str) -> dict[str, object]:
    """Say what an invitation is for, so it is never accepted blind.

    Read only, and open to a signed-out visitor: whoever holds the token
    already has the email that names the organisation, so this tells them
    nothing new. Without the right token, or once the invitation is spent,
    the answer is the same as acceptance gives, so an invitation's id alone
    reveals no organisation.
    """
    invitation = (
        Invitation.objects.select_related("organisation", "issuer__user", "operator")
        .filter(pk=invitation_id)
        .first()
    )
    if invitation is None or not _invitation_usable(invitation, token):
        raise ValidationError(INVALID_INVITATION)

    inviter = _sender(invitation)

    return {
        "organisation_name": invitation.organisation.name,
        "inviter_name": inviter.get_full_name() or inviter.email,
        "email": invitation.email,
        "expires_at": invitation.expires_at,
        "as_administrator": invitation.as_administrator,
    }


def waiting_invitations(actor: User) -> list[Invitation]:
    """The open invitations to a person's confirmed email address, oldest first.

    Confirming the address proved the person can read the mailbox the
    invitations were sent to, which is all the link's secret proves, so an
    unconfirmed account is refused rather than shown an empty list. An
    administrator invitation is never among them: it is accepted only
    through its link, whose page says what being the administrator means.

    Args:
        actor: The signed-in person.

    Returns:
        Each invitation that could still be accepted, with its organisation
        and the sender's account loaded.

    Raises:
        PermissionDenied: The account is not active and confirmed.
    """
    current = verified_actor(actor)
    found = (
        Invitation.objects.select_related("organisation", "issuer__user")
        .filter(email__iexact=current.email, as_administrator=False)
        .order_by("created_at", "id")
    )

    return [invitation for invitation in found if _invitation_open(invitation)]


def accept_invitation(invitation_id: uuid.UUID, actor: User, token: str) -> Membership:
    """Accept an invitation through its link, which carries the secret.

    A member invitation gives membership only. An administrator invitation
    makes the person the organisation's administrator, with no CSO
    appointment, and activates the organisation.
    """
    return _accept(
        invitation_id,
        actor,
        usable=lambda invitation: _invitation_usable(invitation, token),
        route="link",
    )


def accept_waiting_invitation(invitation_id: uuid.UUID, actor: User) -> Membership:
    """Accept an open invitation to the person's confirmed email, without its link.

    Every check the link's route makes still applies, except the secret: the
    confirmed address stands in for it. An invitation to another address, or
    one no longer open, is refused with the same words as a wrong secret. An
    administrator invitation is refused too: only its link accepts it.
    """
    return _accept(
        invitation_id,
        actor,
        usable=lambda invitation: not invitation.as_administrator and _invitation_open(invitation),
        route="confirmed_email",
    )


def _accept(
    invitation_id: uuid.UUID,
    actor: User,
    *,
    usable: Callable[[Invitation], bool],
    route: Literal["link", "confirmed_email"],
) -> Membership:
    verified_actor(actor)
    # Discover only the row to lock, then re-read everything under that lock.
    invitation = Invitation.objects.filter(pk=invitation_id).first()
    if invitation is None:
        raise ValidationError(INVALID_INVITATION)
    with transaction.atomic():
        organisation = Organisation.objects.select_for_update().get(pk=invitation.organisation_id)
        current = verified_actor(actor, lock=True)
        invitation.refresh_from_db()
        invitation.organisation = organisation
        if invitation.email != current.email.lower() or not usable(invitation):
            raise ValidationError(
                "This invitation is invalid, expired or no longer available for this verified account."
            )
        member, _ = Membership.objects.get_or_create(organisation=organisation, user=current)
        if not member.active:
            member.active = True
            member.tenure = uuid.uuid4()
            member.is_administrator = False
            member.cso_appointment = None
            member.cso_declaration = None
            member.revision += 1
            member.save()
        if invitation.as_administrator:
            member.is_administrator = True
            member.revision += 1
            member.save(update_fields=["is_administrator", "revision"])
            organisation.activated_at = timezone.now()
            organisation.save(update_fields=["activated_at"])
        invitation.accepted_at = timezone.now()
        invitation.save(update_fields=["accepted_at"])
        record_event(organisation, current, "invitation.accepted", current.email, route=route)
        if invitation.as_administrator:
            record_event(organisation, current, "organisation.activated", organisation.name)
        return member


def revoke_invitation(organisation, actor, invitation_id):
    with transaction.atomic():
        organisation = Organisation.objects.select_for_update().get(pk=organisation.pk)
        administrator(organisation, actor, lock=True)
        invitation = Invitation.objects.get(pk=invitation_id, organisation=organisation)
        if not invitation.accepted_at and not invitation.revoked_at:
            invitation.revoked_at = timezone.now()
            invitation.save(update_fields=["revoked_at"])
            record_event(organisation, actor, "invitation.revoked", invitation.email)
