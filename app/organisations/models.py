"""Deployment membership, appointments and invitation state, not safety evidence."""

import uuid

from django.conf import settings
from django.db import models

from app.safetyfiles.models import STANDARD_CHOICES

#: Every standard Turva knows, in the order it shows them.
STANDARDS: tuple[str, ...] = tuple(value for value, _ in STANDARD_CHOICES)


def every_standard() -> list[str]:
    """An organisation uses every standard until an administrator says otherwise."""
    return list(STANDARDS)


class Organisation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    created_at = models.DateTimeField(auto_now_add=True)
    #: The standards it works to, a setting and never safety evidence. It
    #: chooses which guides its members see, and changes no safety file's
    #: own standard. Changed only through `update_standards()`.
    standards = models.JSONField(default=every_standard)
    #: When its first administrator joined. An organisation the operator adds
    #: is not activated until then, and only the operator sees it. Set once
    #: and never unset, so an organisation whose administrators all leave
    #: never goes back to the operator.
    activated_at = models.DateTimeField(null=True, blank=True, editable=False)

    class Meta:
        ordering = ["name", "id"]

    @property
    def activated(self) -> bool:
        """Whether its first administrator has joined."""
        return self.activated_at is not None

    def __str__(self):
        return self.name


class Membership(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organisation = models.ForeignKey(
        Organisation, on_delete=models.PROTECT, related_name="memberships"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="memberships"
    )
    active = models.BooleanField(default=True)
    is_administrator = models.BooleanField(default=False)
    # A new UUID on every appointment. Revocation/rejoining must not revive an
    # old named grant in Git. A renewed profile declaration needs reappointment.
    cso_appointment = models.UUIDField(null=True, blank=True, editable=False)
    cso_declaration = models.DateTimeField(null=True, blank=True, editable=False)
    revision = models.PositiveIntegerField(default=0)
    joined_at = models.DateTimeField(auto_now_add=True)
    # A new UUID each time the membership starts, as the appointment is for a
    # CSO. Rejoining reactivates this row, so a mitigation member's grant in
    # Git names the tenure, never the row alone, and an old grant cannot come
    # back (ADR 0015).
    tenure = models.UUIDField(default=uuid.uuid4, editable=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["organisation", "user"], name="unique_organisation_member"
            )
        ]
        ordering = ["user__email"]

    @property
    def eligible_cso(self):
        user = self.user
        return bool(
            self.active
            and self.cso_appointment
            and user.is_active
            and user.is_verified
            and user.is_cso
            and user.has_professional_registration
            and user.cso_declared_at
            and user.cso_declared_at == self.cso_declaration
        )


class Invitation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organisation = models.ForeignKey(
        Organisation, on_delete=models.PROTECT, related_name="invitations"
    )
    email = models.EmailField()
    #: The administrator who sent a member invitation.
    issuer = models.ForeignKey(Membership, on_delete=models.PROTECT, null=True, blank=True)
    #: The operator who sent an administrator invitation.
    operator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="operator_invitations",
    )
    #: Whether accepting makes the person the organisation's administrator,
    #: and activates it. Only the operator sends one, to an organisation that
    #: is not activated.
    as_administrator = models.BooleanField(default=False)
    token_hash = models.CharField(max_length=64, unique=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            # A member invitation comes from an administrator, an
            # administrator invitation from the operator, and never both.
            models.CheckConstraint(
                condition=(
                    models.Q(issuer__isnull=False, operator__isnull=True, as_administrator=False)
                    | models.Q(issuer__isnull=True, operator__isnull=False, as_administrator=True)
                ),
                name="invitation_from_an_administrator_or_the_operator",
            )
        ]


class OrganisationEvent(models.Model):
    """Append-only through the service API; an operator can still alter the DB."""

    organisation = models.ForeignKey(Organisation, on_delete=models.PROTECT, related_name="events")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    action = models.CharField(max_length=60)
    subject = models.CharField(max_length=254)
    detail = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
