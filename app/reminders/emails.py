"""The workshop reminder email.

It names the safety file and links to its page, and holds no hazard or
mitigation text. It asks the person to arrange a workshop, says Turva does
not hold one, and never says one is overdue by any standard or that anything
has been checked (TH-011).
"""

from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import quote

from django.conf import settings

from app.accounts.models import User
from app.safetyfiles.models import SafetyFile

SUBJECT = "Time to arrange a clinical safety workshop"


@dataclass(frozen=True)
class Email:
    subject: str
    body: str


def file_page(safety_file: SafetyFile) -> str:
    """The absolute address of the safety file's page, where a workshop is recorded."""
    return f"{settings.FRONTEND_BASE_URL.rstrip('/')}/safety-files/{quote(safety_file.slug)}"


def workshop_reminder(safety_file: SafetyFile, person: User) -> Email:
    """The reminder to arrange a workshop for one safety file."""
    body = (
        f"Hello {person.get_short_name() or person.get_full_name()},\n\n"
        f"It is time to arrange a clinical safety workshop for {safety_file.name}.\n\n"
        "Turva does not hold workshops: arrange it in the way you usually meet. "
        "Add the hazards it finds to the safety file's hazard log.\n\n"
        "When the workshop has been held, record its date on the safety file's page, "
        "and these reminders stop:\n"
        f"{file_page(safety_file)}\n\n"
        "You are sent this because you are accountable for this safety file in Turva."
    )

    return Email(subject=SUBJECT, body=body)
