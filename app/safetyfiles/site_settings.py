"""Moving an older safety file onto the site settings a new one is made with.

A safety file made since 21 December 2026 names no callout extension in its
`mkdocs.yml`, so its website, Turva's pages, its PDF and the editor all show
`!!! note` as the words typed. An older file's website still draws a callout
as a box, where Turva shows it as raw text. `planned_update()` works out the
new settings for an older file and every part whose output would change, and
`update_site_settings()` commits them, with the hazard log rewritten to
match, under a person who may edit the file.

Each update is a commit to the file's history, so it is made only when a
person asks, never on its own.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

import yaml

from app.accounts.models import User
from app.safetyfiles.access import edit_evidence
from app.safetyfiles.blocks import OpenBlock, open_blocks
from app.safetyfiles.documents import (
    BY_KEY,
    MAX_SOURCE_BYTES,
    PLAIN_MARKED_SITE,
    SiteReading,
    _SettingsLoader,
    site_reading_of,
)
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.narratives import stored_narrative
from app.safetyfiles.services import author_for
from safety_file import SafetyFileRepository
from safety_file.errors import SafetyFileError, UnreadableSourceError, ValidationError
from safety_file.render import render_hazard_log

#: The settings every new safety file is made with.
TEMPLATE_SETTINGS = (
    Path(__file__).resolve().parents[2]
    / "safety-file-templates"
    / "dcb0160-deployment"
    / "mkdocs.yml"
)

#: The commit message of an update.
MESSAGE = "feat(site): show every document as Turva does, with no callout boxes"

#: The hazard log, which Turva writes from the hazards and never opens to edit.
GENERATED = frozenset({"hazard-log"})

_KEY = re.compile(r"^markdown_extensions\s*:")


class SettingsNotChanged(SafetyFileError):
    """The file's settings cannot be moved onto the new ones safely. Nothing was written."""


@dataclass(frozen=True)
class PartChange:
    """One part whose output changes with the new settings.

    Attributes:
        path: The page, from the repository's root.
        part: The part's number on the page, from 1.
        before: How Turva shows it now: "raw text" or "drawn".
        after: How Turva will show it, and the website with it.
        first_line: The part's first line, so a person can find it.
    """

    path: str
    part: int
    before: str
    after: str
    first_line: str


@dataclass(frozen=True)
class SettingsUpdate:
    """What an update would commit, and what it would change.

    Attributes:
        previous: The text of `mkdocs.yml` now, or None when it has none.
        settings: The new text of `mkdocs.yml`.
        changes: Each part whose output changes, in page order.
        whole_pages: Pages Turva cannot open in parts, shown whole as raw
            text before or after, which a person should read through.
        log_changes: Whether the hazard log's warnings change form.
    """

    previous: str | None
    settings: str
    changes: tuple[PartChange, ...]
    whole_pages: tuple[str, ...]
    log_changes: bool


def new_settings(settings: str | None, template: str) -> str:
    """An older file's settings with the new file's extensions in place of its own.

    Everything else in the file, such as its name, theme and navigation, is
    kept as written, comments and all. Only the `markdown_extensions` block,
    and the comment lines just above it, are replaced by the template's.

    Args:
        settings: The text of the older file's `mkdocs.yml`, or None when it
            has none.
        template: The text of the template's `mkdocs.yml`.

    Returns:
        The new text.

    Raises:
        SettingsNotChanged: The result would change anything else, or would
            not read as a new file's settings.
    """
    block = _extensions_block(template.splitlines())
    if block is None:
        raise SettingsNotChanged("The template names no extensions.")

    lines = (settings or "").splitlines()
    found = _extensions_block(lines)
    if found is None and "markdown_extensions" in _parsed(settings):
        raise SettingsNotChanged("Turva could not find the extensions in the file's settings.")
    if found is None:
        kept = [*lines, ""] if lines and lines[-1].strip() else lines
        result = [*kept, *template.splitlines()[block[0] : block[1]]]
    else:
        result = [
            *lines[: found[0]],
            *template.splitlines()[block[0] : block[1]],
            *lines[found[1] :],
        ]

    text = "\n".join(result) + "\n"
    _check(settings, text)

    return text


def _extensions_block(lines: list[str]) -> tuple[int, int] | None:
    """Where the `markdown_extensions` block starts and ends, with its comments above."""
    start = next((index for index, line in enumerate(lines) if _KEY.match(line)), None)
    if start is None:
        return None

    end = start + 1
    while end < len(lines) and (
        not lines[end].strip() or lines[end][0] in " \t" or lines[end].startswith("-")
    ):
        end += 1
    # Blank lines before the next key separate the blocks: keep them.
    while end > start + 1 and not lines[end - 1].strip():
        end -= 1

    while start > 0 and lines[start - 1].startswith("#"):
        start -= 1

    return start, end


def _check(before: str | None, after: str) -> None:
    """Refuse a result that changes more than the extensions, or reads otherwise."""
    if site_reading_of(after) != PLAIN_MARKED_SITE:
        raise SettingsNotChanged("The new settings would not read as a new safety file's.")

    if _without_extensions(before) != _without_extensions(after):
        raise SettingsNotChanged(
            "Turva could not change the extensions without changing the rest of the settings."
        )


def _without_extensions(settings: str | None) -> dict[object, object]:
    return {key: value for key, value in _parsed(settings).items() if key != "markdown_extensions"}


def _parsed(settings: str | None) -> dict[object, object]:
    """The settings as a mapping, or a refusal when they are not one."""
    if settings is None:
        return {}
    try:
        data = yaml.load(settings, Loader=_SettingsLoader)  # noqa: S506  # nosec B506 - a safe loader that builds nothing from tags
    except yaml.YAMLError as error:
        raise SettingsNotChanged("Turva cannot read the file's site settings.") from error
    if data is None:
        return {}
    if not isinstance(data, dict):
        raise SettingsNotChanged("The file's site settings are not a mapping.")

    return data


def planned_update(repository: SafetyFileRepository, revision: str) -> SettingsUpdate | None:
    """The update an older file at *revision* needs, or None when it is on the new settings.

    Args:
        repository: The safety file's repository.
        revision: The version to plan from.

    Returns:
        The new settings and what they change, or None when there is
        nothing to do.

    Raises:
        SettingsNotChanged: Turva cannot read the file's settings, or
            cannot change them safely.
    """
    settings = repository.site_settings_at(revision)
    before = site_reading_of(settings)
    if before is None:
        raise SettingsNotChanged(
            "Turva cannot read this file's site settings, so it cannot change them. "
            "Ask an administrator to inspect mkdocs.yml."
        )
    if before == PLAIN_MARKED_SITE:
        return None

    text = new_settings(settings, TEMPLATE_SETTINGS.read_text(encoding="utf-8"))
    changes: list[PartChange] = []
    whole: list[str] = []

    for path, source in _pages(repository, revision):
        found = _changed_parts(path, source, before, PLAIN_MARKED_SITE)
        if found is None:
            whole.append(path)
        else:
            changes += found

    hazards, mitigations = repository.hazards(), repository.mitigations()
    name = repository.manifest.name
    log_changes = render_hazard_log(
        hazards=hazards, mitigations=mitigations, name=name, callouts=before.callouts
    ) != render_hazard_log(hazards=hazards, mitigations=mitigations, name=name, callouts=False)

    return SettingsUpdate(
        previous=settings,
        settings=text,
        changes=tuple(changes),
        whole_pages=tuple(whole),
        log_changes=log_changes,
    )


def _pages(repository: SafetyFileRepository, revision: str) -> list[tuple[str, str]]:
    """Every page Turva shows a person: the documents, and each record's narrative."""
    pages: list[tuple[str, str]] = []

    for document in BY_KEY.values():
        if document.key in GENERATED:
            continue
        path = f"docs/{document.path}"
        try:
            pages.append(
                (path, repository.committed_text(revision, path, max_bytes=MAX_SOURCE_BYTES))
            )
        except UnreadableSourceError:
            continue

    for record in [*repository.hazards(), *repository.mitigations()]:
        pages.append((str(repository.path_for(record)), stored_narrative(record.body)))

    return pages


def _changed_parts(
    path: str, source: str, before: SiteReading, after: SiteReading
) -> list[PartChange] | None:
    """Each part of a page Turva shows differently after.

    None when either reading cannot split the page, or the two split it
    into different parts, so a person must read the whole page.
    """
    data = source.encode("utf-8")

    try:
        old = open_blocks(data, site=before)
        new = open_blocks(data, site=after)
    except SafetyFileError:
        return None
    if len(old) != len(new):
        return None

    return [
        PartChange(
            path=path,
            part=index + 1,
            before=_shown(was),
            after=_shown(now, before=was),
            first_line=now.text.splitlines()[0] if now.text else "",
        )
        for index, (was, now) in enumerate(zip(old, new, strict=True))
        if (was.editable, was.structure) != (now.editable, now.structure)
    ]


def _shown(block: OpenBlock, *, before: OpenBlock | None = None) -> str:
    """How Turva shows a part: as raw text, drawn, or drawn differently from *before*."""
    if not block.editable:
        return "raw text"
    if before is not None and before.editable:
        return "drawn differently"

    return "drawn"


def update_site_settings(safety_file: SafetyFile, actor: User, *, expected_head: str) -> str | None:
    """Commit the new file's site settings to an older file, as *actor*.

    Inside one edit of the version the person planned from, which takes the
    shared locks and checks again that *actor* may edit the file, the
    update is planned again and committed with the hazard log rewritten.

    Args:
        safety_file: The file to update.
        actor: The person the commit is attributed to, who must be able to
            edit the file.
        expected_head: The version the update was planned from.

    Returns:
        The new commit, or None when the file is already on the new settings.

    Raises:
        PermissionDenied: The actor may not edit this file.
        StaleVersionError: The file changed after the update was planned.
        SettingsNotChanged: Turva cannot change the settings safely.
    """
    with edit_evidence(safety_file, actor, expected_head) as repository:
        update = planned_update(repository, expected_head)
        if update is None:
            return None

        try:
            return repository.save_site_settings(
                update.settings, author_for(actor), message=MESSAGE
            )
        except ValidationError as error:
            raise SettingsNotChanged(str(error)) from error
