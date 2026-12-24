"""What Turva has sent as a reminder, so it never sends the same one twice."""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils.translation import gettext_lazy as _

from app.safetyfiles.models import SafetyFile


class ReminderKind(models.TextChoices):
    """What a reminder is about. Only workshops so far; #62 names others for later."""

    WORKSHOP = "workshop", _("Workshop")


class ReminderSent(models.Model):
    """One reminder email, claimed before it is sent and marked once it has gone.

    Operational state about who was told, not safety evidence, so it lives
    only here, as `DelegationSeen` does, and `reindex_safety_files` leaves it
    alone. Losing it only means a reminder might be sent again.

    A reminder is one of a run that became due at `due_from`, numbered from 0
    for the first, then one a week. The unique constraint is what stops a
    duplicate: a send claims its row first, and a second run finds it.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reminders_sent"
    )
    safety_file = models.ForeignKey(
        SafetyFile, on_delete=models.CASCADE, related_name="reminders_sent"
    )
    kind = models.CharField(max_length=20, choices=ReminderKind.choices)
    #: When this run of reminders became due.
    due_from = models.DateTimeField()
    #: 0 for the first reminder of the run, then 1, 2 and so on, one a week.
    number = models.PositiveIntegerField()
    claimed_at = models.DateTimeField()
    #: Empty until the email has gone.
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "safety_file", "kind", "due_from", "number"],
                name="one_send_per_reminder",
            )
        ]

    def __str__(self) -> str:
        return f"{self.kind} reminder {self.number} for {self.safety_file_id} to {self.user_id}"
