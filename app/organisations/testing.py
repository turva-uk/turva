"""Test set-up for organisations, shared by the suites that create safety files.

Creating a safety file needs a current CSO appointment in the organisation it
is created in, so every test that creates one first appoints its creator.
"""

from __future__ import annotations

from uuid import uuid4

from app.accounts.models import Regulator, User
from app.organisations.models import Membership, Organisation

#: The fictional organisation tests create safety files in, unless they name one.
ORGANISATION = "Riverbank Health Federation"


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
        organisation = Organisation.objects.create(name=name)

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
