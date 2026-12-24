"""Recording a workshop, by the safety file's accountable CSO, and its minutes (ADR 0019).

The storage layer keeps the workshops and their minutes in Git; this module
adds who may write them, through the shared access services, and writes
under the same row locks and opened-version check as every other evidence
write.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date

from django.core.exceptions import PermissionDenied
from django.utils import timezone

from app.accounts.models import User
from app.organisations.models import Membership
from app.safetyfiles.access import can_record_workshop, edit_evidence
from app.safetyfiles.document_saves import SITE_SETTINGS_UNKNOWN, Part, SaveRefused, checked_save
from app.safetyfiles.documents import shown_reading, site_reading_at
from app.safetyfiles.editing import editing_parts
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.services import author_for
from safety_file.delegation import Actor
from safety_file.errors import ValidationError
from safety_file.repository import SafetyFileRepository
from safety_file.workshops import Reason, Workshop, Workshops


def record_workshop(
    safety_file: SafetyFile,
    actor: User,
    *,
    held_on: date,
    next_due_by: date | None,
    expected_head: str,
    title: str | None = None,
    reason: Reason | None = None,
    reason_other: str | None = None,
    attendees: tuple[str, ...] = (),
    minutes: Sequence[Part] = (),
) -> tuple[Workshops, str]:
    """Record one workshop. Returns every workshop recorded, and the new version.

    The title, reason, attendees and minutes are each optional, so a
    workshop can be recorded with the day it was held alone. Minutes come
    as a document's save does, part by part, and are proven against the
    version the person opened, as `save_workshop_minutes` proves them, then
    written in the same commit as the workshop. Minutes that come to
    nothing are not written.

    Raises:
        PermissionDenied: The actor is not the file's accountable CSO, or for
            a file without a team its owner.
        ValidationError: The workshop is dated after today, in the UK, the
            next one is due on or before it, or a detail is refused by the
            storage layer.
        SaveRefused: The minutes could not be proven. Nothing was saved.
    """
    with edit_evidence(safety_file, actor, expected_head) as repository:
        if not can_record_workshop(safety_file, actor, repository):
            raise PermissionDenied("Only the safety file's accountable CSO may record a workshop.")
        if held_on > timezone.localdate():
            raise ValidationError("A workshop can only be recorded once it has been held.")

        written = _proven_new_minutes(repository, minutes, expected_head)

        author = author_for(actor)
        workshop = Workshop(
            held_on=held_on,
            next_due_by=next_due_by,
            recorded_by=Actor(user_id=str(actor.pk), name=author.name, email=author.email),
            recorded_at=timezone.now().isoformat(),
            title=title,
            reason=reason,
            reason_other=reason_other,
            attendees=attendees,
        )
        repository.record_workshop(workshop, author, written)

        return repository.workshops(), repository.head_sha


def _proven_new_minutes(
    repository: SafetyFileRepository, minutes: Sequence[Part], version: str
) -> str | None:
    """A new workshop's minutes, proven from empty, or None when they come to nothing.

    Raises:
        SaveRefused: The minutes could not be proven. Nothing was saved.
    """
    if not minutes:
        return None

    site = site_reading_at(repository, version)
    if site is None:
        raise SaveRefused(
            f"Nothing was saved. {SITE_SETTINGS_UNKNOWN}, so these minutes cannot be written here."
        )
    written = checked_save(b"", minutes, source_path=MINUTES_SOURCE_PATH, site=site)

    return written.decode("utf-8") if written.strip() else None


#: Where minutes are read as if they sat, so their links resolve as from the
#: file's front page. They are kept outside the site, in `.turva/`.
MINUTES_SOURCE_PATH = "index.md"


def minutes_reading(repository: SafetyFileRepository, number: int) -> dict | None:
    """One workshop's minutes as its page draws them, or None when none are written.

    Read by the reader a save is proven with, as a document is, so the page
    never shows what a save did not prove.
    """
    minutes = repository.workshop_minutes(number)
    if minutes is None:
        return None

    return shown_reading(
        minutes, MINUTES_SOURCE_PATH, site=site_reading_at(repository, repository.head_sha)
    )


def editing_minutes(repository: SafetyFileRepository, number: int) -> dict:
    """The parts of one workshop's minutes an editor works on, or why they cannot be edited.

    Give them only to someone who may edit, because a part holds the
    source. Minutes not yet written open as an empty document.
    """
    return _editing(repository, repository.workshop_minutes(number) or "")


def new_minutes_editing(repository: SafetyFileRepository) -> dict:
    """The parts a workshop not yet recorded opens its minutes on: none, as an empty document."""
    return _editing(repository, "")


def _editing(repository: SafetyFileRepository, minutes: str) -> dict:
    """Minutes as the parts an editor works on, with how the file's own site reads them."""
    site = site_reading_at(repository, repository.head_sha)
    blocks, unavailable = editing_parts(minutes, site, what="document")

    return {
        "blocks": blocks,
        "unavailable": unavailable,
        "marks": site is not None and site.marks,
        "callouts": site is None or site.callouts,
    }


def save_workshop_minutes(
    safety_file: SafetyFile,
    actor: User,
    *,
    number: int,
    entries: Sequence[Part],
    expected_head: str,
) -> str:
    """Write one workshop's minutes, for anyone who may edit the file. Returns the new version.

    Minutes are a document, so anyone `can_edit` allows writes them, as
    they write the file's documents: not only the accountable CSO. They are
    saved as a document is, part by part: each part left alone comes from
    Git, and the result is proven against the version the person opened
    before anything is written.

    Raises:
        PermissionDenied: The actor may not edit the file.
        ValidationError: No workshop has that number, or the minutes are
            empty or too long.
        SaveRefused: The save could not be proven. Nothing was saved.
        StaleVersionError: Somebody saved the file after the actor opened it.
    """
    with edit_evidence(safety_file, actor, expected_head) as repository:
        if not 1 <= number <= len(repository.workshops().workshops):
            raise ValidationError(f"No workshop {number} is recorded in this file")
        site = site_reading_at(repository, expected_head)
        if site is None:
            raise SaveRefused(
                f"Nothing was saved. {SITE_SETTINGS_UNKNOWN}, so these minutes cannot be "
                "changed here."
            )
        stored = (repository.workshop_minutes(number) or "").encode("utf-8")
        minutes = checked_save(stored, entries, source_path=MINUTES_SOURCE_PATH, site=site)

        repository.save_workshop_minutes(number, minutes.decode("utf-8"), author_for(actor))

        return repository.head_sha


def attendee_names(repository: SafetyFileRepository) -> list[str]:
    """Names the attendee field offers: the active members of the file's organisation.

    Names only, sorted, for the person recording to pick from. A member
    with no name given is left out, never shown by email address. A file
    without a team has no organisation, so it offers none, and names are
    typed instead. The caller decides who may see them.
    """
    team = repository.team()
    if team is None:
        return []

    memberships = Membership.objects.filter(
        organisation_id=team.organisation_id,
        active=True,
        user__is_active=True,
        user__is_verified=True,
    ).select_related("user")

    # Names only, as the attendee list keeps them: a member with no name
    # given is typed instead, so no email address is offered.
    names = {membership.user.get_full_name().strip() for membership in memberships}

    return sorted((name for name in names if name), key=str.casefold)
