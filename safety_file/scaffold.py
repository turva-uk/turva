"""Creating a new safety file from a template.

Templates are rendered once, at creation, and the result is committed as
ordinary Markdown. Turva does not keep templates live and re-render on read -
see `specifications/safety-file-layout.md`. A safety case is a historical
record, and a document whose wording changes because a template changed later is
not evidence of what was decided.
"""

from __future__ import annotations

import shutil
import unicodedata
from pathlib import Path
from typing import Any

import yaml
from jinja2 import Environment, StrictUndefined, TemplateError

from .errors import ValidationError
from .models import Manifest
from .words import Markdown, Words, as_markdown

#: Files rendered through Jinja2. Everything else is copied verbatim, so binary
#: assets and Markdown that happens to contain braces are left alone.
RENDERED_SUFFIXES = {".md", ".yml", ".yaml"}

#: Files whose placeholders sit inside YAML double-quoted strings.
YAML_SUFFIXES = {".yml", ".yaml"}


def _inside_yaml_quotes(value: object) -> str:
    """*value* written as the inside of a YAML double-quoted string.

    A typed `"` or `\\` would otherwise end the string or start an escape,
    and the file would not load. Every control character, and the line and
    paragraph separators, are written as `\\u` escapes too: YAML refuses
    some as unprintable and reads others as line breaks, which would change
    the value without a word of warning.

    Raises:
        ValidationError: *value* is Markdown, which has no meaning in YAML.
    """
    if isinstance(value, Markdown):
        raise ValidationError(
            "a value written as Markdown was placed in a YAML file, where it would "
            "be read as its marks"
        )

    text = value.text if isinstance(value, Words) else str(value)
    written: list[str] = []

    for character in text:
        category = unicodedata.category(character)
        if character in {'"', "\\"}:
            written.append(f"\\{character}")
        elif (category.startswith("C") and category != "Co") or category in {"Zl", "Zp"}:
            code = ord(character)
            written.append(f"\\u{code:04X}" if code <= 0xFFFF else f"\\U{code:08X}")
        else:
            written.append(character)

    return "".join(written)


class _SettingsCheck(yaml.SafeLoader):
    """Loads a rendered YAML file only to see that it loads.

    A tag such as `!ENV` is read as nothing, since a template may name one
    and nothing here acts on it.
    """


_SettingsCheck.add_multi_constructor("!", lambda loader, suffix, node: None)


def _environment(*, yaml_quoted: bool = False) -> Environment:
    """Jinja2 configured to fail on anything undefined.

    `StrictUndefined` matters: a missing value in a safety document would
    otherwise render as an empty string, producing a plausible-looking document
    with a silently blank Clinical Safety Officer or intended-use statement.
    Better to refuse to create the file.

    Every value is written for the file it lands in. In Markdown that is as
    words, so a typed `*` or `<div>` reads as typed, unless the value is
    marked as `Markdown` already: see `safety_file/words.py`.

    Args:
        yaml_quoted: Write every value for the inside of a YAML
            double-quoted string, as the YAML templates place them.
    """
    # Autoescape is off because this renders Markdown and YAML, not HTML.
    return Environment(  # nosec B701
        undefined=StrictUndefined,
        keep_trailing_newline=True,
        autoescape=False,  # noqa: S701 - rendering Markdown and YAML, not HTML
        finalize=_inside_yaml_quotes if yaml_quoted else as_markdown,
    )


def scaffold(
    *,
    root: Path,
    template_dir: Path,
    values: dict[str, Any],
    manifest: Manifest,
) -> None:
    """Copy `template_dir` into `root`, rendering templated files.

    The manifest is written from the `Manifest` object rather than rendered from
    the template, so its structure is owned by code that validates it.
    """
    template_dir = Path(template_dir)
    if not template_dir.is_dir():
        raise ValidationError(f"template directory {template_dir} does not exist")

    environments = {"markdown": _environment(), "yaml": _environment(yaml_quoted=True)}

    for source in sorted(template_dir.rglob("*")):
        relative = source.relative_to(template_dir)

        # The manifest is written separately, below.
        if relative == Path(".turva") / "manifest.yaml":
            continue

        destination = root / relative
        if source.is_dir():
            destination.mkdir(parents=True, exist_ok=True)
            continue

        destination.parent.mkdir(parents=True, exist_ok=True)

        suffix = source.suffix.lower()
        if suffix in RENDERED_SUFFIXES:
            environment = environments["yaml" if suffix in YAML_SUFFIXES else "markdown"]
            try:
                rendered = environment.from_string(source.read_text(encoding="utf-8")).render(
                    **values
                )
            except TemplateError as exc:
                raise ValidationError(
                    f"could not render {relative}: {exc}. Every placeholder in a "
                    "template must be supplied; a blank safety document is worse "
                    "than a missing one."
                ) from exc

            if suffix in YAML_SUFFIXES:
                _check_loads(rendered, relative)

            destination.write_text(rendered, encoding="utf-8")
        else:
            shutil.copy2(source, destination)

    manifest_path = root / ".turva" / "manifest.yaml"
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(
        yaml.dump(manifest.to_dict(), sort_keys=False, allow_unicode=True),
        encoding="utf-8",
    )

    # Keep otherwise-empty directories in Git, so a fresh safety file has the
    # structure the layout specification describes rather than materialising
    # directories only once something is put in them.
    for directory in ("docs/assets", "docs/mitigations"):
        placeholder = root / directory / ".gitkeep"
        if placeholder.parent.is_dir() and not any(child for child in placeholder.parent.iterdir()):
            placeholder.write_text("", encoding="utf-8")


def _check_loads(rendered: str, relative: Path) -> None:
    """Refuse a rendered YAML file that does not load.

    A safety file whose `mkdocs.yml` does not load cannot have any document
    saved, since Turva cannot tell how its site reads Markdown. Refusing here,
    before the first commit, is better than creating one. This is what catches
    a template that puts a placeholder outside double quotes.
    """
    try:
        yaml.load(rendered, Loader=_SettingsCheck)  # noqa: S506  # nosec B506 - a safe loader that builds nothing from tags
    except yaml.YAMLError as exc:
        raise ValidationError(
            f"{relative} would not load once the typed details were written into it: {exc}"
        ) from exc
