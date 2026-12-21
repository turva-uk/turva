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
from typing import Literal

from .models import Hazard, Mitigation
from .risk import LIKELIHOOD_LABELS, SEVERITY_LABELS, risk_level_label
from .words import as_words

#: How the log writes what a person typed: the safety file's name, and each
#: hazard's and mitigation's title and owner. `"words"` writes them so every
#: reader shows the characters typed. `"legacy"` is how logs were written
#: before that, only for checking a log committed then.
WordWriting = Literal["words", "legacy"]

#: Every way of writing words that a committed log may have been written.
WORD_WRITINGS: tuple[WordWriting, ...] = ("words", "legacy")

GENERATED_BANNER = """<!-- GENERATED FILE - do not edit by hand.
     Produced from the individual hazard files in this directory.
     Edits here will be overwritten the next time a hazard is saved. -->"""


def _legacy_cell(text: str) -> str:
    """How a table cell was written before words were escaped: a bar only."""
    return text.replace("|", "\\|").replace("\n", " ").strip()


def _writers(words: WordWriting) -> tuple[Callable[[str], str], Callable[[str], str]]:
    """How to write a typed value inline, and in a table cell or on its own.

    The two differ only for a log written the legacy way, which left the
    name and an owner in the detail as they were typed.
    """
    if words == "words":
        return as_words, as_words

    return (lambda text: text), _legacy_cell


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
) -> str:
    """Render `docs/hazards/index.md`.

    Args:
        hazards: Every hazard in the safety file.
        mitigations: Every mitigation in the safety file.
        name: The safety file's name.
        words: How to write what a person typed. A save always writes
            `"words"`. `"legacy"` is only for recognising a log committed
            before words were escaped: risk levels and counts come from the
            same derivation either way, so a stale one fails both.

    Returns:
        The hazard log's Markdown.
    """
    inline, cell = _writers(words)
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
        lines += [
            f'!!! danger "Residual risk requires elimination before go-live: {identifiers}"',
            "",
            f"    {' '.join(reasons)} The clinical risk management plan does not "
            "permit go-live while they remain open.",
            "",
        ]
    else:
        lines += [
            '!!! success "No open hazard has a residual risk level requiring elimination"',
            "",
        ]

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
                lines += [f"**{label}**", "", value.strip(), ""]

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
            lines += [
                '!!! warning "Residual risk higher than initial"',
                "",
                "    The residual assessment scores this hazard higher than the initial "
                "one. The justification below records why.",
                "",
            ]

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
            lines += ["**Justification of residual risk**", "", hazard.justification.strip(), ""]

    return "\n".join(lines)


def is_current_hazard_log(
    text: str,
    *,
    hazards: list[Hazard],
    mitigations: list[Mitigation],
    name: str,
) -> bool:
    """Whether a committed hazard log says what the hazards say now.

    Turva shows a log, and builds a PDF from it, only when it is exactly what
    `render_hazard_log()` writes from today's hazards, so a stale risk level
    is never shown (TH-008). A log committed before words were escaped is
    accepted in the form it was written then, from the same derivation, so
    it is not withheld just for its writing. The next save rewrites it.

    Args:
        text: The committed log.
        hazards: Every hazard in the safety file, as committed.
        mitigations: Every mitigation in the safety file, as committed.
        name: The safety file's name.

    Returns:
        True when *text* is today's log, written either way.
    """
    committed = text.rstrip()

    return any(
        committed
        == render_hazard_log(
            hazards=hazards, mitigations=mitigations, name=name, words=words
        ).rstrip()
        for words in WORD_WRITINGS
    )
