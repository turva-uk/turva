"""Test set-up for organisations, shared by the suites that create safety files.

Creating a safety file needs a current CSO appointment in the organisation it
is created in, so every test that creates one first appoints its creator.
"""

from __future__ import annotations

from typing import TYPE_CHECKING
from uuid import uuid4

from django.utils import timezone

from app.accounts.models import Regulator, User
from app.organisations.models import Membership, Organisation

if TYPE_CHECKING:
    from app.safetyfiles.models import SafetyFile
    from app.safetyfiles.services import SafetyFileDetails

#: The fictional organisation tests create safety files in, unless they name one.
ORGANISATION = "Riverbank Health Federation"

#: The reason tests give for a new file's team decision.
REASON = "The deploying organisation's CSO is accountable."


def appointed_organisation(user: User, name: str = ORGANISATION) -> Organisation:
    """Appoint `user` as a CSO in the organisation called `name`, and return it.

    The organisation is made if no organisation has that name. The person is
    made a declared CSO with a professional registration first, if they are
    not one already, because an appointment counts only for such a person
    (`Membership.eligible_cso`). A registration already recorded is kept.
    """
    if not user.has_professional_registration:
        user.professional_regulator = Regulator.GMC
        user.registration_number = "7654321"
    if not (user.is_cso and user.cso_declared_at):
        user.declare_cso(declared=True, was_declared=False)
    user.save()

    organisation = Organisation.objects.filter(name=name).first()
    if organisation is None:
        # Activated, as an organisation with members always is.
        organisation = Organisation.objects.create(name=name, activated_at=timezone.now())

    Membership.objects.update_or_create(
        organisation=organisation,
        user=user,
        defaults={
            "active": True,
            "cso_appointment": uuid4(),
            "cso_declaration": user.cso_declared_at,
        },
    )

    return organisation


def create_in(details: SafetyFileDetails, owner: User, organisation: Organisation) -> SafetyFile:
    """Create a safety file as the create form does, with the owner's appointment.

    The form sends the appointment it showed and a reason with the chosen
    organisation. This sends the owner's current appointment, or a made-up
    one when they hold none, so a test of a refusal still reaches the check.
    """
    from app.safetyfiles.services import create_safety_file

    membership = Membership.objects.filter(organisation=organisation, user=owner).first()
    appointment = membership.cso_appointment if membership else None

    return create_safety_file(
        details,
        owner,
        organisation,
        expected_appointment=appointment or uuid4(),
        reason=REASON,
    )


def owner_controlled_file(details: SafetyFileDetails, owner: User) -> SafetyFile:
    """An older safety file: owner-controlled, with no clinical safety team.

    Files created before 22 December 2026 have no team until their owner
    adopts them (ADR 0006), and Turva still reads and adopts them. New files
    cannot be created this way, so this writes one as Turva used to, through
    the storage layer, for the tests of those older files.
    """
    from django.conf import settings

    from app.safetyfiles.models import SafetyFile
    from app.safetyfiles.services import _template_for, allocate_slug, author_for, template_values
    from safety_file import SafetyFileRepository

    settings.SAFETY_FILE_ROOT.mkdir(parents=True, exist_ok=True)
    safety_file = SafetyFile(
        slug=allocate_slug(details.name),
        name=details.name,
        standard=details.standard,
        organisation=ORGANISATION,
        owner=owner,
    )
    SafetyFileRepository.create(
        safety_file.repository_path,
        name=details.name,
        standard=details.standard,
        template_dir=settings.SAFETY_FILE_TEMPLATE_ROOT / _template_for(details.standard),
        values=template_values(details, owner, ORGANISATION),
        author=author_for(owner),
        project_id=str(safety_file.id),
    )
    safety_file.save()

    return safety_file
