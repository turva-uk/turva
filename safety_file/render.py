"""Generation of the hazard log page.

The hazard log is derived from the individual hazard files, so it is generated
rather than edited. It is nonetheless committed: a reader who clones the
repository should see the log without running a build step, and the Zensical
site needs it as an ordinary page.

Derived values - risk level, outstanding-risk counts - are computed here from
severity and likelihood. None of them is read from disk, because none of them
is stored.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

import yaml

from .models import Hazard, Mitigation
from .risk import LIKELIHOOD_LABELS, SEVERITY_LABELS, risk_level_label
from .words import as_paragraphs, as_words

#: How the log writes what a person typed: the safety file's name, each
#: hazard's title, owner, cause, effect, harm and justification, and each
#: mitigation's title. `"words"` writes all of them so every reader shows
#: the characters typed, an older safety file's own site included. The
#: other two are only for checking a log committed before that: `"lines"`
#: is how logs were written from 21 December 2026, with the name, titles
#: and owners as words for the newer readers and the rest as typed, and
#: `"legacy"` how they were written before then, with everything as typed.
WordWriting = Literal["words", "lines", "legacy"]

#: Every way of writing words that a committed log may have been written.
WORD_WRITINGS: tuple[WordWriting, ...] = ("words", "lines", "legacy")

GENERATED_BANNER = """<!-- GENERATED FILE - do not edit by hand.
     Produced from the individual hazard files in this directory.
     Edits here will be overwritten the next time a hazard is saved. -->"""


class _SettingsLoader(yaml.SafeLoader):
    """Reads `mkdocs.yml`, building nothing a tag in it names."""


def _ignore_tag(loader: yaml.SafeLoader, suffix: str, node: yaml.Node) -> None:
    return None


_SettingsLoader.add_multi_constructor("!", _ignore_tag)
_SettingsLoader.add_multi_constructor("tag:yaml.org,2002:python/", _ignore_tag)


def draws_callouts(settings: str | None) -> bool:
    """Whether a safety file's site, with these `mkdocs.yml` settings, draws a callout.

    A callout, such as `!!! danger "..."`, is drawn as a box only where the
    site reads it with the `admonition` extension: with Zensical's defaults,
    when the settings name no extensions, or where they name it. A safety
    file made since 21 December 2026 names neither, so its hazard log writes
    each warning as words. Settings that cannot be read count as drawing
    one, as the older files' do.

    Args:
        settings: The text of `mkdocs.yml`, or None when the file has none.

    Returns:
        True when the site draws a callout as a box.
    """
    if settings is None:
        return True

    try:
        data = yaml.load(settings, Loader=_SettingsLoader)  # noqa: S506  # nosec B506 - a safe loader that builds nothing from tags
    except yaml.YAMLError:
        return True

    if not isinstance(data, dict) or not isinstance(data.get("markdown_extensions"), list):
        return True

    for entry in data["markdown_extensions"]:
        if entry == "admonition" or (isinstance(entry, dict) and "admonition" in entry):
            return True

    return False


def _legacy_cell(text: str) -> str:
    """How a table cell was written before words were escaped: a bar only."""
    return text.replace("|", "\\|").replace("\n", " ").strip()


def log_words(text: str) -> str:
    """One line a person typed, such as a title, as the log writes it."""
    return as_words(text, every_site=True)


def log_paragraphs(text: str) -> str:
    """Text a person typed over lines, such as a cause, as the log writes it.

    Each line typed is its own paragraph, as on the hazard's own page.
    """
    return as_paragraphs(text, every_site=True)


def _as_typed(text: str) -> str:
    """How longer text was written before it was escaped: as typed, trimmed."""
    return text.strip()


@dataclass(frozen=True)
class _Writers:
    """How a log writes typed values: inline, in a table cell or bold, and as a block."""

    inline: Callable[[str], str]
    cell: Callable[[str], str]
    block: Callable[[str], str]


def _writers(words: WordWriting) -> _Writers:
    """How a log written one way writes each kind of typed value.

    The legacy way left the name and an owner in the detail as they were
    typed, and both older ways left longer text as typed.
    """
    if words == "words":
        return _Writers(log_words, log_words, log_paragraphs)
    if words == "lines":
        return _Writers(as_words, as_words, _as_typed)

    return _Writers(lambda text: text, _legacy_cell, _as_typed)


def _list(identifiers: list[str]) -> str:
    """Name hazards in a sentence: "HAZ-001", "HAZ-001 and HAZ-002", "HAZ-001, HAZ-002 and HAZ-003"."""
    if len(identifiers) == 1:
        return identifiers[0]

    return f"{', '.join(identifiers[:-1])} and {identifiers[-1]}"


def render_hazard_log(
    *,
    hazards: list[Hazard],
    mitigations: list[Mitigation],
    name: str,
    words: WordWriting = "words",
    callouts: bool = True,
) -> str:
    """Render `docs/hazards/index.md`.

    Args:
        hazards: Every hazard in the safety file.
        mitigations: Every mitigation in the safety file.
        name: The safety file's name.
        words: How to write what a person typed. A save always writes
            `"words"`. `"lines"` and `"legacy"` are only for recognising a
            log committed before typed text was escaped as it is now: risk
            levels and counts come from the same derivation every way, so a
            stale one fails all three.
        callouts: Whether the file's own site draws a callout as a box, from
            `draws_callouts()`. Where it does not, each warning is a
            paragraph whose first sentence is bold, so Turva, the PDF and
            the site all show the same words.

    Returns:
        The hazard log's Markdown.
    """
    writers = _writers(words)
    inline, cell = writers.inline, writers.cell
    lines = [
        GENERATED_BANNER,
        "",
        "# Hazard log",
        "",
        f"Clinical safety hazards for **{inline(name)}**.",
        "",
    ]

    if not hazards:
        lines += [
            "No hazards have been recorded yet.",
            "",
            "An empty hazard log is not evidence of a safe system. It means the "
            "hazard identification described in the clinical risk management plan "
            "has not yet been done.",
            "",
        ]
        return "\n".join(lines)

    open_hazards = [hazard for hazard in hazards if hazard.status == "open"]
    blocking = [
        hazard for hazard in hazards if hazard.status == "open" and hazard.requires_elimination
    ]

    lines += [
        "## Summary",
        "",
        f"- Hazards recorded: **{len(hazards)}**",
        f"- Open: **{len(open_hazards)}**",
        f"- Closed: **{len([h for h in hazards if h.status == 'closed'])}**",
        f"- Transferred: **{len([h for h in hazards if h.status == 'transferred'])}**",
        f"- Mitigations: **{len(mitigations)}**",
        "",
    ]

    if blocking:
        identifiers = ", ".join(hazard.id for hazard in blocking)
        scored = [hazard.id for hazard in blocking if not hazard.residual_unassessed]
        unassessed = [hazard.id for hazard in blocking if hazard.residual_unassessed]
        reasons = []
        if scored:
            reasons.append(
                f"{_list(scored)} {'has' if len(scored) == 1 else 'have'} a derived "
                "residual risk level of 4 or 5."
            )
        if unassessed:
            reasons.append(
                f"{_list(unassessed)} {'has' if len(unassessed) == 1 else 'have'} no "
                "residual assessment yet, so "
                f"{'it counts' if len(unassessed) == 1 else 'they count'} as the highest risk."
            )
        lines += _warning(
            "danger",
            f"Residual risk requires elimination before go-live: {identifiers}",
            f"{' '.join(reasons)} The clinical risk management plan does not "
            "permit go-live while they remain open.",
            callouts=callouts,
        )
    else:
        lines += _warning(
            "success",
            "No open hazard has a residual risk level requiring elimination",
            None,
            callouts=callouts,
        )

    lines += [
        "## Hazards",
        "",
        "Risk level is derived from severity and likelihood; it is not recorded "
        "separately and cannot be set by hand.",
        "",
        "| ID | Hazard | Status | Initial | Residual | Mitigations | Owner |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]

    for hazard in hazards:
        link = f"[{hazard.id}](#{hazard.id.lower()})"
        initial = f"S{hazard.initial.severity} L{hazard.initial.likelihood} → **{hazard.initial.risk_level}**"
        assessed = hazard.residual
        residual = (
            f"S{assessed.severity} L{assessed.likelihood} → **{assessed.risk_level}**"
            if assessed is not None
            else "Not yet assessed"
        )
        if hazard.residual_above_initial:
            residual += " (higher than initial)"
        mitigation_refs = ", ".join(hazard.mitigations) or "-"
        lines.append(
            f"| {link} | {cell(hazard.title)} | {hazard.status} | {initial} "
            f"| {residual} | {mitigation_refs} | {cell(hazard.owner)} |"
        )

    lines += ["", "## Detail", ""]

    by_id = {mitigation.id: mitigation for mitigation in mitigations}

    for hazard in hazards:
        lines += [
            f"### {hazard.id}",
            "",
            f"**{cell(hazard.title)}**",
            "",
            f"- Status: {hazard.status}",
            f"- Owner: {inline(hazard.owner)}",
            f"- Last updated: {hazard.updated.isoformat()}",
            "",
        ]
        for label, value in (
            ("Cause", hazard.cause),
            ("Effect", hazard.effect),
            ("Potential harm", hazard.harm),
        ):
            if value:
                lines += [f"**{label}**", "", writers.block(value), ""]

        assessed = hazard.residual
        lines += [
            "| Assessment | Severity | Likelihood | Derived risk level |",
            "| --- | --- | --- | --- |",
            f"| Initial | {hazard.initial.severity} ({SEVERITY_LABELS[hazard.initial.severity]}) "
            f"| {hazard.initial.likelihood} ({LIKELIHOOD_LABELS[hazard.initial.likelihood]}) "
            f"| {hazard.initial.risk_level} - {risk_level_label(hazard.initial.risk_level)} |",
            (
                f"| Residual | {assessed.severity} ({SEVERITY_LABELS[assessed.severity]}) "
                f"| {assessed.likelihood} ({LIKELIHOOD_LABELS[assessed.likelihood]}) "
                f"| {assessed.risk_level} - {risk_level_label(assessed.risk_level)} |"
                if assessed is not None
                else "| Residual | Not yet assessed | Not yet assessed | Not yet assessed |"
            ),
            "",
        ]

        if hazard.residual_above_initial:
            lines += _warning(
                "warning",
                "Residual risk higher than initial",
                "The residual assessment scores this hazard higher than the initial "
                "one. The justification below records why.",
                callouts=callouts,
            )

        if hazard.mitigations:
            lines += ["**Mitigations**", ""]
            for mitigation_id in hazard.mitigations:
                mitigation = by_id.get(mitigation_id)
                if mitigation is None:
                    lines.append(f"- {mitigation_id} - *missing*")
                else:
                    lines.append(
                        f"- **{mitigation_id}** ({mitigation.control_type}, "
                        f"{mitigation.status}) - {cell(mitigation.title)}"
                    )
            lines.append("")

        if hazard.justification:
            lines += [
                "**Justification of residual risk**",
                "",
                writers.block(hazard.justification),
                "",
            ]

    return "\n".join(lines)


def is_current_hazard_log(
    text: str,
    *,
    hazards: list[Hazard],
    mitigations: list[Mitigation],
    name: str,
    callouts: bool,
) -> bool:
    """Whether a committed hazard log says what the hazards say now.

    Turva shows a log, and builds a PDF from it, only when it is exactly what
    `render_hazard_log()` writes from today's hazards, so a stale risk level
    is never shown (TH-008). A log committed before typed text was escaped
    as it is now is accepted in the form it was written then, from the same
    derivation, so it is not withheld just for its writing. The next save
    rewrites it.

    Args:
        text: The committed log.
        hazards: Every hazard in the safety file, as committed.
        mitigations: Every mitigation in the safety file, as committed.
        name: The safety file's name.
        callouts: Whether the file's own site draws a callout as a box, from
            `draws_callouts()`.

    Returns:
        True when *text* is today's log, written any of the ways in
        `WORD_WRITINGS`.
    """
    committed = text.rstrip()

    return any(
        committed
        == render_hazard_log(
            hazards=hazards, mitigations=mitigations, name=name, words=words, callouts=callouts
        ).rstrip()
        for words in WORD_WRITINGS
    )


def _warning(kind: str, title: str, body: str | None, *, callouts: bool) -> list[str]:
    """A warning in the hazard log: a callout box, or a paragraph opening in bold.

    Args:
        kind: The callout's type, such as "danger".
        title: Its title, a sentence with no full stop.
        body: What follows the title, or None.
        callouts: Whether the file's own site draws a callout as a box.

    Returns:
        The warning's lines, each followed by a blank line.
    """
    if callouts:
        lines = [f'!!! {kind} "{title}"', ""]
        if body is not None:
            lines += [f"    {body}", ""]
        return lines

    words = f"**{title}.**" if body is None else f"**{title}.** {body}"

    return [words, ""]
