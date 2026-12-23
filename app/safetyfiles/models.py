"""The database index over safety file repositories.

**This model is an index, not the record.** The repository on disk is the system
of record; every row here is derivable from a repository's
`.turva/manifest.yaml`, and `manage.py reindex_safety_files` rebuilds the table
from disk to prove it. See `specifications/architecture-principles.md`.

So: nothing may live here that does not also live in the repository, with one
exception - legacy `owner`, `visibility` and the timestamps are *operational* state
about who may see a thing in this deployment, not safety evidence. They are
Turva's, not the safety file's, and a repository handed to another organisation
should not carry this instance's user table with it. Named CSO accountability
and file teams are recorded in version-2 Git repositories, not this owner
column. The organisation binding and team-managed marker are rebuildable
candidate-list indexes, never an access grant. Current memberships and CSO
appointments belong to the deployment and must not be recreated from Git.
`ScannerAlertState` and `SubmissionSeen` are operational state of the same
kind, about this deployment's scanner and what each person has opened, and
each says so.
"""

from __future__ import annotations

import uuid
from pathlib import Path

from django.conf import settings
from django.db import models
from django.urls import reverse
from django.utils.translation import gettext_lazy as _

from safety_file import SafetyFileRepository

#: Mirrors `Manifest.standard` in the storage layer.
STANDARD_CHOICES = [
    ("DCB0160", _("DCB0160 - deploying a system")),
    ("DCB0129", _("DCB0129 - manufacturing a system")),
]


class Visibility(models.TextChoices):
    PUBLIC = "public", _("Public")
    PRIVATE = "private", _("Private")


class SafetyFile(models.Model):
    """One Clinical Safety Management File, indexed for listing and permissions."""

    #: Matches `project_id` in the repository's manifest. Allocated here and
    #: written into the manifest at creation, so a relocated or restored
    #: repository still knows which row it belongs to - and a rebuilt index
    #: reconnects to the same identifier rather than inventing a new one.
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    #: The directory name under SAFETY_FILE_ROOT, and the URL segment.
    #:
    #: Allocated once at creation and never changed, even if the name is
    #: corrected afterwards. Renaming the directory would break any path a
    #: person has bookmarked, cloned or written into a backup script, and the
    #: name is not the identity - the UUID is.
    slug = models.SlugField(max_length=80, unique=True, editable=False)

    name = models.CharField(_("system name"), max_length=200)
    standard = models.CharField(max_length=10, choices=STANDARD_CHOICES, default="DCB0160")
    organisation = models.CharField(_("organisation"), max_length=200)
    organisation_unit = models.ForeignKey(
        "organisations.Organisation",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="safety_files",
        editable=False,
        help_text="A rebuildable candidate-list index, never an evidence access grant.",
    )
    team_managed = models.BooleanField(default=False, editable=False)

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="safety_files",
        help_text=_(
            "Legacy owner / operational custodian, not a managed file's accountable CSO. PROTECT rather than CASCADE: "
            "deleting a user must never delete safety evidence."
        ),
    )

    visibility = models.CharField(
        max_length=10,
        choices=Visibility.choices,
        default=Visibility.PRIVATE,
        help_text=_(
            "Transparency is the long-term goal, but visibility defaults to "
            "private because publishing is a governance decision and the safe "
            "default for an unreviewed draft is not to publish it."
        ),
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        verbose_name = _("safety file")
        verbose_name_plural = _("safety files")

    def __str__(self) -> str:
        return self.name

    def get_absolute_url(self) -> str:
        return reverse("safetyfiles:detail", kwargs={"slug": self.slug})

    @property
    def repository_path(self) -> Path:
        """Where this safety file lives on disk.

        Derived rather than stored. A stored path would be a second source of
        truth that could disagree with reality after a move, and would need
        rewriting if the deployment's storage root ever changed.
        """
        return Path(settings.SAFETY_FILE_ROOT) / self.slug

    @property
    def exists_on_disk(self) -> bool:
        return (self.repository_path / ".turva" / "manifest.yaml").is_file()

    def repository(self) -> SafetyFileRepository:
        """Open the underlying repository.

        A method rather than a cached property: it touches the filesystem and
        validates the schema version, and hiding that behind attribute access
        would make an expensive, failure-prone call look free.
        """
        return SafetyFileRepository(self.repository_path)


class IndexedDelegation(models.Model):
    """One delegation from a file's `.turva/delegation.yaml`, indexed for the inbox (ADR 0016).

    Rebuilt from the file whenever its delegations are saved, and by
    `reindex_safety_files`. It is never the authority and grants nothing:
    it only says which files may hold a person's delegations, and each one
    is confirmed against the file before it is shown.
    """

    safety_file = models.ForeignKey(
        SafetyFile, on_delete=models.CASCADE, related_name="indexed_delegations"
    )
    #: The delegation's own ID in the file.
    delegation_id = models.UUIDField()
    mitigation_id = models.CharField(max_length=20)
    #: The account the file names. Not a foreign key: the file is the record,
    #: and may name an account this installation no longer has.
    user_id = models.UUIDField()
    active = models.BooleanField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["safety_file", "delegation_id"], name="one_index_row_per_delegation"
            )
        ]
        indexes = [models.Index(fields=["user_id", "active"], name="delegations_for_a_person")]

    def __str__(self) -> str:
        return f"{self.mitigation_id} in {self.safety_file_id}"


class SubmissionState(models.TextChoices):
    """Which list of the inbox an indexed submission may belong on."""

    #: Sent, and not yet decided or replaced: for a CSO on the file's team.
    WAITING = "waiting", _("Waiting for a CSO")
    #: Returned, with nothing sent since under the same delegation: for its member.
    RETURNED = "returned", _("Returned to its member")


class IndexedSubmission(models.Model):
    """One evidence submission from a file's `.turva/evidence.yaml`, indexed for the inbox (ADR 0018).

    Only the submissions the inbox may show are indexed: those waiting for
    a CSO, and those returned with no newer submission under the same
    delegation. Rebuilt from the file whenever its evidence is saved, and by
    `reindex_safety_files`. It is never the authority and grants nothing:
    it only says which files to open, and each one is confirmed against the
    file and the person's live appointment or delegation before it is shown.
    """

    safety_file = models.ForeignKey(
        SafetyFile, on_delete=models.CASCADE, related_name="indexed_submissions"
    )
    #: The submission's own ID in the file.
    submission_id = models.UUIDField()
    #: The delegation it was sent under.
    delegation_id = models.UUIDField()
    mitigation_id = models.CharField(max_length=20)
    #: The account that sent it. Not a foreign key: the file is the record,
    #: and may name an account this installation no longer has.
    user_id = models.UUIDField()
    state = models.CharField(max_length=10, choices=SubmissionState.choices)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["safety_file", "submission_id"], name="one_index_row_per_submission"
            )
        ]
        indexes = [
            models.Index(fields=["state"], name="submissions_by_state"),
            models.Index(fields=["user_id", "state"], name="submissions_for_a_person"),
        ]

    def __str__(self) -> str:
        return f"{self.mitigation_id} {self.state} in {self.safety_file_id}"


class DelegationSeen(models.Model):
    """When a person first opened a delegation made to them, for their inbox (ADR 0016).

    Operational state about one person's reading, not safety evidence: it
    says nothing about the safety case, so it lives only here, and
    `reindex_safety_files` leaves it alone. Losing it only makes each
    delegation show as new again.

    It has no link to `IndexedDelegation`, which is deleted and rebuilt
    whenever a file's delegations are saved and would take every mark with
    it. It is keyed on the delegation's own ID instead, so a delegation made
    again after access was removed is a new delegation, and new again.

    Nothing writes or reads it any more (ADR 0018): a delegation's row is
    to do until its member sends evidence, whatever they open. The table
    stays, since dropping one is not undone.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="seen_delegations"
    )
    safety_file = models.ForeignKey(
        SafetyFile, on_delete=models.CASCADE, related_name="seen_delegations"
    )
    #: The delegation's own ID in the file's `.turva/delegation.yaml`.
    delegation_id = models.UUIDField()
    seen_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "safety_file", "delegation_id"],
                name="one_seen_mark_per_person_and_delegation",
            )
        ]

    def __str__(self) -> str:
        return f"{self.delegation_id} seen by {self.user_id}"


class ScannerCondition(models.TextChoices):
    FINE = "fine", _("Fine")
    STALE = "stale", _("Signatures getting old")
    UNREACHABLE = "unreachable", _("Cannot be reached")


class ScannerAlertState(models.Model):
    """What the scanner watch last found, and which alert it last sent (ADR 0013).

    Operational state about this deployment's malware scanner, not safety
    evidence, so it has no place in a safety file and the index stays
    rebuildable from Git without it. One row, made on first use.
    """

    condition = models.CharField(
        max_length=20, choices=ScannerCondition.choices, default=ScannerCondition.FINE
    )
    #: When the current condition was first seen.
    since = models.DateTimeField(null=True, blank=True)
    #: When the last alert about the current condition was sent.
    last_alert_at = models.DateTimeField(null=True, blank=True)
    #: An alert about a problem was sent and its all-clear has not been yet.
    alert_open = models.BooleanField(default=False)

    class Meta:
        verbose_name = _("scanner alert state")


class SubmissionSeen(models.Model):
    """When a member first opened a CSO's decision on their evidence, for their inbox (ADR 0018).

    A member opens it on their own page, and its "Evidence verified" row is
    done from then. Operational state about one person's reading, not
    safety evidence: it lives only here, `reindex_safety_files` leaves it
    alone, and losing it only shows each such row as to do again. Opening
    a task marks nothing, since a task is done only when the file says so.

    Keyed on the submission's own ID, so each decision is marked on its
    own.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="seen_submissions"
    )
    safety_file = models.ForeignKey(
        SafetyFile, on_delete=models.CASCADE, related_name="seen_submissions"
    )
    #: The submission's own ID in the file's `.turva/evidence.yaml`.
    submission_id = models.UUIDField()
    seen_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "safety_file", "submission_id"],
                name="one_seen_mark_per_person_and_submission",
            )
        ]

    def __str__(self) -> str:
        return f"{self.submission_id} seen by {self.user_id}"


class InboxRowKind(models.TextChoices):
    """What an inbox row is about, which decides how it is read from the file."""

    #: A mitigation delegated to its member: the member's row.
    DELEGATION = "delegation", _("A mitigation delegated to its member")
    #: A member's evidence on a mitigation: a row for each CSO on the team.
    SUBMISSION = "submission", _("A member's evidence, for a CSO on the team")


class InboxRow(models.Model):
    """That a row was once in a person's inbox, so it stays after their access ends (ADR 0018).

    Nothing leaves the inbox. While the person's access is live, a row is
    worked out from the file, as ever; once it ends, this entry keeps the
    row in their list, drawn "Access removed", and opening it reaches
    nothing. An entry is written when its delegation or evidence is saved,
    or the first time the row appears, and never deleted.

    A row is one mitigation and member: a member's own row for a
    mitigation, however often it is given to them, or a CSO's row for one
    member's evidence on it, however often they send it. Each step shows
    against the same row.

    Operational state about one person's list, not safety evidence: it
    grants nothing, holds only IDs, and `reindex_safety_files` leaves it
    alone. Losing it only drops rows whose access has already ended.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="inbox_rows"
    )
    safety_file = models.ForeignKey(SafetyFile, on_delete=models.CASCADE, related_name="inbox_rows")
    kind = models.CharField(max_length=10, choices=InboxRowKind.choices)
    #: The mitigation the row is about, such as `MIT-001`.
    mitigation_id = models.CharField(max_length=20)
    #: The account of the member the row is about: the person themselves,
    #: for a member's own row. Not a foreign key: the file is the record,
    #: and may name an account this installation no longer has.
    member_id = models.UUIDField()
    first_shown_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "safety_file", "kind", "mitigation_id", "member_id"],
                name="one_inbox_row_per_person_mitigation_and_member",
            )
        ]

    def __str__(self) -> str:
        return f"{self.kind} {self.mitigation_id} for {self.member_id} in {self.user_id}'s inbox"
