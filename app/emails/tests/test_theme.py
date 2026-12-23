"""Turva's email theme matches the React theme, and every text is readable.

The theme writes each colour out as hex, because a mail client cannot read
CSS variables. These tests are what keep those hex values the shades of
``frontend/src/theme.ts`` they say they are, and keep every pairing of text
and background at WCAG 2.2 AA.
"""

import re

import pytest

from app.config.tests.test_palette import AA_NORMAL_TEXT, THEME, contrast, theme_scale
from app.emails.theme import TURVA


def dark_surface(name: str) -> str:
    """One of the React theme's dark surfaces, by its key in ``DARK_SURFACES``."""
    source = THEME.read_text(encoding="utf-8")
    start = source.index("export const DARK_SURFACES = {")
    block = source[start : source.index("}", start)]
    match = re.search(rf'{name}: "(#[0-9a-fA-F]{{6}})"', block)

    assert match is not None, f"DARK_SURFACES has no {name}"

    return match[1]


class TestShadesOfTheReactTheme:
    def test_the_header_is_the_app_ribbon_colour(self) -> None:
        # The ribbon is --brand-primary in light mode and the page colour
        # in dark mode, as frontend/src/theme.ts sets --ribbon-bg.
        assert TURVA.header == theme_scale("primaryScale")[6]
        assert TURVA.dark.header == dark_surface("body")

    def test_the_header_rule_is_the_logo_yellow(self) -> None:
        assert TURVA.header_rule == theme_scale("secondaryScale")[6]

    def test_text_and_headings_are_the_app_text_colour(self) -> None:
        text = theme_scale("primaryScale")[9]

        assert TURVA.heading == text
        assert TURVA.text == text

    def test_links_are_the_app_link_colours(self) -> None:
        assert TURVA.link == theme_scale("primaryScale")[7]
        assert TURVA.dark.link == theme_scale("primaryScale")[1]

    def test_the_button_is_the_logo_purple(self) -> None:
        assert TURVA.button_background == theme_scale("primaryScale")[6]

    def test_the_wash_is_purple_shade_zero(self) -> None:
        assert TURVA.background == theme_scale("primaryScale")[0]

    def test_the_footer_is_the_header_band(self) -> None:
        assert TURVA.footer_background == TURVA.header
        assert TURVA.footer_rule == TURVA.header
        assert TURVA.footer_text == TURVA.header_text
        assert TURVA.dark.footer == TURVA.dark.header

    def test_dark_mode_uses_the_app_dark_surfaces(self) -> None:
        assert TURVA.dark.background == dark_surface("body")
        assert TURVA.dark.card == dark_surface("card")
        assert TURVA.dark.border == dark_surface("input")


PAIRINGS: list[tuple[str, str, str]] = [
    ("body text on the card", TURVA.text, TURVA.card),
    ("a heading on the card", TURVA.heading, TURVA.card),
    ("a link on the card", TURVA.link, TURVA.card),
    ("the name on the header band", TURVA.header_text, TURVA.header),
    ("a button's label on its fill", TURVA.button_text, TURVA.button_background),
    ("footer text on the footer", TURVA.footer_text, TURVA.footer_background),
    ("dark mode text on the card", TURVA.dark.text, TURVA.dark.card),
    ("dark mode text on the footer", TURVA.dark.text, TURVA.dark.footer),
    ("a dark mode link on the card", TURVA.dark.link, TURVA.dark.card),
    ("a link a mail client adds to the footer", TURVA.footer_text, TURVA.footer_background),
    ("a dark mode link on the footer", TURVA.dark.text, TURVA.dark.footer),
]


@pytest.mark.parametrize(("description", "foreground", "background"), PAIRINGS)
def test_every_pairing_meets_aa(description: str, foreground: str, background: str) -> None:
    ratio = contrast(foreground, background)

    assert ratio >= AA_NORMAL_TEXT, (
        f"{description}: {foreground} on {background} is {ratio:.2f}:1, needs {AA_NORMAL_TEXT}:1"
    )


def test_every_colour_is_six_digit_hex() -> None:
    colours = [
        value
        for theme in (TURVA, TURVA.dark)
        for value in vars(theme).values()
        if isinstance(value, str) and value.startswith("#")
    ]

    assert colours
    for colour in colours:
        assert re.fullmatch(r"#[0-9a-f]{6}", colour), colour
