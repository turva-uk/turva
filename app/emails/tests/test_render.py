"""Rendering a styled email: app/emails/render.py and its base layout."""

import re

import pytest
from jinja2 import DictLoader, Environment, UndefinedError

from app.emails.render import RenderedEmail, font_link, make_environment, render_email
from app.emails.theme import TURVA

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
        assert re.search(r">\s*Turva\s*</td>", html)

    def test_sets_the_name_in_the_header_in_the_wordmark_font(self, env: Environment) -> None:
        html = _render(env)["html_body"]

        assert re.search(r'style="font-family: Finlandica,[^"]*"\s*>\s*Turva\s*</td>', html)

    def test_loads_the_fonts_from_one_stylesheet(self) -> None:
        assert font_link(TURVA) == (
            "https://fonts.googleapis.com/css2?"
            "family=Atkinson+Hyperlegible+Next:wght@400;700"
            "&family=Finlandica:wght@700&display=swap"
        )


class TestLayout:
    def test_puts_the_preheader_in_a_hidden_block(self, env: Environment) -> None:
        html = _render(env)["html_body"]

        assert "display: none" in html
        assert "A line for the inbox" in html
        assert "<title>Hello Sam</title>" in html

    def test_footer_says_why_it_was_sent(self, env: Environment) -> None:
        assert "You asked for this." in _render(env)["html_body"]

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

        assert sources == ["https://assets.example/email/turva-logo.png"]

    def test_an_empty_base_gives_paths_from_the_site_root(self, env: Environment) -> None:
        html = _render(env, asset_base_url="")["html_body"]

        assert re.findall(r'src="([^"]+)"', html) == ["/email/turva-logo.png"]

    def test_text_part_is_plain(self, env: Environment) -> None:
        assert _render(env)["text_body"] == "Dear Sam,\n\nGo to https://turva.example/go"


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
