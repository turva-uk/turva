"""Sending a styled email: app/emails/send.py."""

import re
from collections.abc import Iterator

import pytest
from django.core import mail
from django.test import override_settings
from jinja2 import UndefinedError

from app.emails.send import send_rendered

_INVITATION = {
    "inviter": "Dr Anita Patel",
    "organisation": "Riverbank Health Federation",
    "email": "r.adeyemi@riverbank.example.nhs.uk",
    "invitation_url": "https://turva.example/organisations/invitations/abc#token",
    "expires": "30 December 2026",
    "as_administrator": False,
}


@pytest.fixture(autouse=True)
def _site() -> Iterator[None]:
    with override_settings(
        DEFAULT_FROM_EMAIL="noreply@turva.example", FRONTEND_BASE_URL="https://turva.example/"
    ):
        yield


@pytest.fixture
def sent() -> mail.EmailMultiAlternatives:
    send_rendered(
        "organisation_invitation.html.j2", _INVITATION, "r.adeyemi@riverbank.example.nhs.uk"
    )

    assert len(mail.outbox) == 1
    message = mail.outbox[0]
    assert isinstance(message, mail.EmailMultiAlternatives)

    return message


def test_sends_the_text_as_the_body_and_the_html_beside_it(
    sent: mail.EmailMultiAlternatives,
) -> None:
    assert (
        "Open your invitation: https://turva.example/organisations/invitations/abc#token"
        in sent.body
    )
    assert "<" not in sent.body
    assert len(sent.alternatives) == 1
    assert sent.alternatives[0].mimetype == "text/html"


def test_shows_turva_as_the_sender(sent: mail.EmailMultiAlternatives) -> None:
    assert sent.from_email == "Turva <noreply@turva.example>"


def test_a_name_in_the_setting_gives_way_to_turva() -> None:
    with override_settings(DEFAULT_FROM_EMAIL="Someone Else <noreply@turva.example>"):
        send_rendered("organisation_invitation.html.j2", _INVITATION, "a@example.org")

    assert mail.outbox[0].from_email == "Turva <noreply@turva.example>"


def test_goes_to_the_one_address_given(sent: mail.EmailMultiAlternatives) -> None:
    assert sent.to == ["r.adeyemi@riverbank.example.nhs.uk"]


def test_has_the_rendered_subject(sent: mail.EmailMultiAlternatives) -> None:
    assert sent.subject == "Dr Anita Patel invited you to join Riverbank Health Federation on Turva"


def test_images_load_from_the_frontend(sent: mail.EmailMultiAlternatives) -> None:
    html = str(sent.alternatives[0].content)

    assert re.findall(r'src="([^"]+)"', html) == [
        "https://turva.example/email/turva-logo.png",
        "https://turva.example/email/turva-name.png",
    ]


def test_a_missing_value_sends_nothing() -> None:
    with pytest.raises(UndefinedError):
        send_rendered("organisation_invitation.html.j2", {"inviter": "Sam"}, "a@example.org")

    assert mail.outbox == []
