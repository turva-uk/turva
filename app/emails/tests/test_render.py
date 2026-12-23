"""Rendering a styled email: app/emails/render.py and its base layout."""

import re
import struct
from pathlib import Path

import pytest
from jinja2 import DictLoader, Environment, UndefinedError

from app.emails.render import RenderedEmail, make_environment, render_email
from app.emails.theme import TURVA

#: The public folder the frontend serves, where the email images are.
_PUBLIC = Path(__file__).resolve().parents[3] / "frontend" / "public"

#: A child template written the way a real email is: extends the base,
#: uses the components, fills every block.
_SAMPLE = """\
{% extends "base.html.j2" %}
{% import "_components.html.j2" as c with context %}
{% block subject %}Hello {{ name }}{% endblock %}
{% block preheader %}A line for the inbox{% endblock %}
{% block body %}
{{ c.heading("Welcome, " ~ name) }}
{{ c.paragraph("Dear " ~ name ~ ",") }}
{% call c.paragraph() %}Some <strong>bold</strong> words.{% endcall %}
{{ c.button("Continue", url) }}
{{ c.subheading("Inside") }}
{{ c.note("The link lasts a while.") }}
{% endblock %}
{% block reason %}You asked for this.{% endblock %}
{% block text %}
Dear {{ name }},

Go to {{ url }}
{% endblock %}
"""


@pytest.fixture
def env() -> Environment:
    return make_environment(DictLoader({"sample.html.j2": _SAMPLE}))


def _render(
    env: Environment, asset_base_url: str = "https://turva.example", **context: str
) -> RenderedEmail:
    values = {"name": "Sam", "url": "https://turva.example/go"} | context

    return render_email("sample.html.j2", values, asset_base_url=asset_base_url, env=env)


class TestEscaping:
    def test_escapes_a_hostile_name_everywhere(self, env: Environment) -> None:
        rendered = _render(env, name='<script>alert("x")</script>')

        assert "<script>" not in rendered["html_body"]
        assert "&lt;script&gt;" in rendered["html_body"]

    def test_plain_parts_carry_the_characters_themselves(self, env: Environment) -> None:
        rendered = _render(env, name="Tom & Jerry")

        assert rendered["subject"] == "Hello Tom & Jerry"
        assert "Dear Tom & Jerry," in rendered["text_body"]
        assert "Tom &amp; Jerry" in rendered["html_body"]

    def test_a_missing_value_fails_rather_than_leaving_a_gap(self) -> None:
        with pytest.raises(UndefinedError):
            render_email(
                "organisation_invitation.html.j2",
                {"inviter": "Dr Anita Patel"},
                asset_base_url="",
            )


class TestTheme:
    def test_uses_turvas_purple_header_and_yellow_rule(self, env: Environment) -> None:
        html = _render(env)["html_body"]

        assert f"background-color: {TURVA.header}" in html
        assert f"4px solid {TURVA.header_rule}" in html
        assert "Atkinson Hyperlegible Next" in html

    def test_names_turva_as_the_sender(self, env: Environment) -> None:
        assert _render(env)["from_name"] == "Turva"

    def test_the_header_names_turva_beside_a_decorative_logo(self, env: Environment) -> None:
        html = _render(env)["html_body"]

        assert re.search(r'<img\s+src="[^"]*/email/turva-logo\.png"[^>]*alt=""', html)
        assert re.search(r'<img\s+src="[^"]*/email/turva-name\.png"[^>]*alt="Turva"', html)

    def test_the_name_image_is_three_times_its_display_size(self) -> None:
        # `just email-name` draws it at 3x, so it stays sharp on dense screens.
        name = TURVA.header_name
        header = (_PUBLIC / name.src.lstrip("/")).read_bytes()[:24]
        width, height = struct.unpack(">II", header[16:24])

        assert header[:8] == b"\x89PNG\r\n\x1a\n"
        assert (width, height) == (name.width * 3, name.height * 3)

    def test_the_name_image_is_drawn_in_the_header_text_colour(self) -> None:
        # The image is white; if the colour changes, `just email-name`
        # must draw it again in the new one.
        assert TURVA.header_text == "#ffffff"


class TestLayout:
    def test_puts_the_preheader_in_a_hidden_block(self, env: Environment) -> None:
        html = _render(env)["html_body"]

        assert "display: none" in html
        assert "A line for the inbox" in html
        assert "<title>Hello Sam</title>" in html

    def test_footer_says_why_it_was_sent(self, env: Environment) -> None:
        assert "You asked for this." in _render(env)["html_body"]

    def test_a_link_a_mail_client_adds_to_the_footer_takes_its_text_colour(
        self, env: Environment
    ) -> None:
        # Mail clients link an email address themselves, in their own blue,
        # which is 1.4:1 on the footer's purple.
        html = _render(env)["html_body"]

        for selector in (
            ".em-footer a,",
            ".em-footer a[x-apple-data-detectors],",
            "u + .body .em-footer a,",
            "#MessageViewBody .em-footer a {",
        ):
            assert selector in html
        assert '<body\n    class="body em-bg"' in html

    def test_is_british_english(self, env: Environment) -> None:
        assert '<html lang="en-GB"' in _render(env)["html_body"]

    def test_no_text_is_below_19px(self, env: Environment) -> None:
        html = _render(env)["html_body"]
        # The preheader is hidden, and its 1px keeps it from taking space.
        visible = html.replace("font-size: 1px; line-height: 1px", "")
        sizes = [int(size) for size in re.findall(r"font-size: (\d+)px", visible)]

        assert sizes
        assert min(sizes) >= 19

    def test_headings_shrink_on_a_phone(self, env: Environment) -> None:
        html = _render(env)["html_body"]
        phone = re.search(r"@media \(max-width: 480px\) \{(.*?)\n      \}", html, re.S)

        assert phone is not None
        assert re.search(r"\.em-h1 \{\s*font-size: 28px !important", phone[1])
        assert re.search(r"\.em-h2 \{\s*font-size: 22px !important", phone[1])
        # The rule only bites if the headings carry the classes, and the
        # desktop size stays inline for clients that drop the stylesheet.
        assert re.search(r'<h1 class="em-h1" style="[^"]*font-size: 32px', html)
        assert re.search(r'<h2 class="em-h2" style="[^"]*font-size: 24px', html)

    def test_gives_classic_outlook_its_fixed_width(self, env: Environment) -> None:
        html = _render(env)["html_body"]

        assert "<!--[if mso]>" in html
        assert "max-width: 900px" in html

    def test_has_dark_mode_colours(self, env: Environment) -> None:
        html = _render(env)["html_body"]

        assert "@media (prefers-color-scheme: dark)" in html
        assert TURVA.dark.card in html

    def test_images_come_from_the_given_site(self, env: Environment) -> None:
        html = _render(env, asset_base_url="https://assets.example/")["html_body"]
        sources = re.findall(r'src="([^"]+)"', html)

        assert sources == [
            "https://assets.example/email/turva-logo.png",
            "https://assets.example/email/turva-name.png",
        ]

    def test_an_empty_base_gives_paths_from_the_site_root(self, env: Environment) -> None:
        html = _render(env, asset_base_url="")["html_body"]

        assert re.findall(r'src="([^"]+)"', html) == [
            "/email/turva-logo.png",
            "/email/turva-name.png",
        ]

    def test_text_part_is_plain(self, env: Environment) -> None:
        assert _render(env)["text_body"] == "Dear Sam,\n\nGo to https://turva.example/go"


class TestEmailConfirmation:
    @pytest.fixture
    def rendered(self) -> RenderedEmail:
        return render_email(
            "verify.html.j2",
            {
                "first_name": "Rotimi",
                "email": "r.adeyemi@riverbank.example.nhs.uk",
                "verification_url": "https://turva.example/accounts/verify/1/abc/",
            },
            asset_base_url="https://turva.example",
        )

    def test_subject_asks_them_to_confirm(self, rendered: RenderedEmail) -> None:
        assert rendered["subject"] == "Confirm your email address for Turva"

    def test_greets_them_by_first_name(self, rendered: RenderedEmail) -> None:
        for part in (rendered["html_body"], rendered["text_body"]):
            assert "Hello Rotimi," in part

    def test_has_a_button_and_the_link_written_out(self, rendered: RenderedEmail) -> None:
        links = re.findall(r'<a href="([^"]+)"[^>]*>([^<]+)</a>', rendered["html_body"])

        assert links == [
            ("https://turva.example/accounts/verify/1/abc/", "Confirm your email address"),
            (
                "https://turva.example/accounts/verify/1/abc/",
                "https://turva.example/accounts/verify/1/abc/",
            ),
        ]
        assert "https://turva.example/accounts/verify/1/abc/" in rendered["text_body"]

    def test_says_how_long_it_lasts_and_what_to_do_if_unexpected(
        self, rendered: RenderedEmail
    ) -> None:
        for part in (rendered["html_body"], rendered["text_body"]):
            assert "The link is valid for eight hours and can be used once." in part
            assert "If you did not create a Turva account, you can ignore this email" in part

    def test_escapes_a_hostile_first_name(self) -> None:
        rendered = render_email(
            "verify.html.j2",
            {"first_name": "<b>Sam</b>", "email": "a@example.org", "verification_url": "https://x"},
            asset_base_url="",
        )

        assert "<b>Sam</b>" not in rendered["html_body"]
        assert "Hello <b>Sam</b>," in rendered["text_body"]


class TestPasswordReset:
    @pytest.fixture
    def rendered(self) -> RenderedEmail:
        return render_email(
            "password_reset.html.j2",
            {
                "first_name": "Rotimi",
                "email": "r.adeyemi@riverbank.example.nhs.uk",
                "reset_url": "https://turva.example/accounts/password-reset/MQ/abc/",
            },
            asset_base_url="https://turva.example",
        )

    def test_subject_says_what_it_is(self, rendered: RenderedEmail) -> None:
        assert rendered["subject"] == "Reset your Turva password"

    def test_has_a_button_and_the_link_written_out(self, rendered: RenderedEmail) -> None:
        url = "https://turva.example/accounts/password-reset/MQ/abc/"
        links = re.findall(r'<a href="([^"]+)"[^>]*>([^<]+)</a>', rendered["html_body"])

        assert links == [(url, "Choose a new password"), (url, url)]
        assert url in rendered["text_body"]

    def test_says_what_to_do_if_they_did_not_ask(self, rendered: RenderedEmail) -> None:
        for part in (rendered["html_body"], rendered["text_body"]):
            assert "Hello Rotimi," in part
            assert "If you did not ask for this, you can ignore this email." in part
            assert "Your password will not change." in part


class TestOrganisationInvitation:
    @pytest.fixture
    def rendered(self) -> RenderedEmail:
        return render_email(
            "organisation_invitation.html.j2",
            {
                "inviter": "Dr Anita Patel",
                "organisation": "Riverbank Health Federation",
                "email": "r.adeyemi@riverbank.example.nhs.uk",
                "invitation_url": "https://turva.example/organisations/invitations/abc",
                "expires": "11 December 2026",
                "as_administrator": False,
            },
            asset_base_url="https://turva.example",
        )

    def test_subject_says_who_invited_them_and_to_what(self, rendered: RenderedEmail) -> None:
        assert rendered["subject"] == (
            "Dr Anita Patel invited you to join Riverbank Health Federation on Turva"
        )

    def test_has_one_button_to_open_the_invitation(self, rendered: RenderedEmail) -> None:
        links = re.findall(r'<a href="([^"]+)"[^>]*>([^<]+)</a>', rendered["html_body"])

        assert links == [
            ("https://turva.example/organisations/invitations/abc", "Open your invitation")
        ]

    def test_says_which_address_to_use_and_when_it_expires(self, rendered: RenderedEmail) -> None:
        for part in (rendered["html_body"], rendered["text_body"]):
            assert "r.adeyemi@riverbank.example.nhs.uk" in part
            assert "The invitation expires on 11 December 2026." in part
            assert "If you were not expecting it, you can ignore this email." in part

    def test_plain_text_carries_the_link(self, rendered: RenderedEmail) -> None:
        assert (
            "Open your invitation: https://turva.example/organisations/invitations/abc"
            in rendered["text_body"]
        )


class TestAdministratorInvitation:
    @pytest.fixture
    def rendered(self) -> RenderedEmail:
        return render_email(
            "organisation_invitation.html.j2",
            {
                "inviter": "Olu Adeyemi",
                "organisation": "Meadow Lane Fictional Surgery",
                "email": "a.patel@meadowlane.example.nhs.uk",
                "invitation_url": "https://turva.example/organisations/invitations/abc",
                "expires": "30 December 2026",
                "as_administrator": True,
            },
            asset_base_url="https://turva.example",
        )

    def test_subject_says_they_are_invited_to_be_its_administrator(
        self, rendered: RenderedEmail
    ) -> None:
        assert rendered["subject"] == (
            "Olu Adeyemi invited you to be the administrator of Meadow Lane Fictional Surgery on Turva"
        )

    def test_every_part_says_administrator_and_never_join(self, rendered: RenderedEmail) -> None:
        for part in (rendered["html_body"], rendered["text_body"]):
            assert (
                "Olu Adeyemi has invited you to be the administrator of "
                "Meadow Lane Fictional Surgery on Turva" in part
            )
            assert "to join" not in part

    def test_has_the_same_one_button(self, rendered: RenderedEmail) -> None:
        links = re.findall(r'<a href="([^"]+)"[^>]*>([^<]+)</a>', rendered["html_body"])

        assert links == [
            ("https://turva.example/organisations/invitations/abc", "Open your invitation")
        ]
