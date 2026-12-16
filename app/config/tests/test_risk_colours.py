"""The `RISK_COLOURS` setting: which set of risk colours the screen draws.

A wrong value must stop Django at start-up. Quietly falling back would show a
set of colours nobody chose, and nobody would know the setting was ignored.
"""

from __future__ import annotations

import pytest
from django.conf import settings

from app.config.settings import RISK_COLOUR_SETS, ConfigurationError, env_choice


def risk_colours() -> str:
    """Read `RISK_COLOURS` exactly as settings.py does."""
    return env_choice("RISK_COLOURS", RISK_COLOUR_SETS, "colour-blind")


def test_the_two_sets_are_colour_blind_and_nhs() -> None:
    assert RISK_COLOUR_SETS == ("colour-blind", "nhs")


def test_colour_blind_is_the_default(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("RISK_COLOURS", raising=False)

    assert risk_colours() == "colour-blind"


def test_an_empty_value_is_the_default(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RISK_COLOURS", "  ")

    assert risk_colours() == "colour-blind"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("colour-blind", "colour-blind"),
        ("nhs", "nhs"),
        (" NHS ", "nhs"),
        ("Colour-Blind", "colour-blind"),
    ],
)
def test_each_accepted_value_is_read_trimmed_and_lower_cased(
    monkeypatch: pytest.MonkeyPatch, raw: str, expected: str
) -> None:
    monkeypatch.setenv("RISK_COLOURS", raw)

    assert risk_colours() == expected


@pytest.mark.parametrize("raw", ["color-blind", "colourblind", "nhs-exact", "true"])
def test_an_unknown_value_stops_start_up(monkeypatch: pytest.MonkeyPatch, raw: str) -> None:
    monkeypatch.setenv("RISK_COLOURS", raw)

    with pytest.raises(ConfigurationError) as raised:
        risk_colours()

    message = str(raised.value)
    assert "RISK_COLOURS" in message
    assert repr(raw) in message
    assert "colour-blind, nhs" in message


def test_the_running_settings_hold_an_accepted_value() -> None:
    assert settings.RISK_COLOURS in RISK_COLOUR_SETS
