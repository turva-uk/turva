"""Recording when a workshop was held, by the safety file's accountable CSO (ADR 0018).

The storage layer keeps the dates in Git; this module adds who may record
one, through the shared access services, and writes under the same row locks
and opened-version check as every other evidence write.
"""

from __future__ import annotations

from datetime import date

from django.core.exceptions import PermissionDenied
from django.utils import timezone

from app.accounts.models import User
from app.safetyfiles.access import can_record_workshop, edit_evidence
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.services import author_for
from safety_file.delegation import Actor
from safety_file.errors import ValidationError
from safety_file.workshops import Workshop, Workshops


def record_workshop(
    safety_file: SafetyFile,
    actor: User,
    *,
    held_on: date,
    next_due_by: date | None,
    expected_head: str,
) -> tuple[Workshops, str]:
    """Record one workshop. Returns every workshop recorded, and the new version.

    Raises:
        PermissionDenied: The actor is not the file's accountable CSO, or for
            a file without a team its owner.
        ValidationError: The workshop is dated after today, in the UK, or
            the next one is due on or before it.
    """
    with edit_evidence(safety_file, actor, expected_head) as repository:
        if not can_record_workshop(safety_file, actor, repository):
            raise PermissionDenied("Only the safety file's accountable CSO may record a workshop.")
        if held_on > timezone.localdate():
            raise ValidationError("A workshop can only be recorded once it has been held.")

        author = author_for(actor)
        workshop = Workshop(
            held_on=held_on,
            next_due_by=next_due_by,
            recorded_by=Actor(user_id=str(actor.pk), name=author.name, email=author.email),
            recorded_at=timezone.now().isoformat(),
        )
        repository.record_workshop(workshop, author)

        return repository.workshops(), repository.head_sha
