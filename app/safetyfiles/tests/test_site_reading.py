"""How a safety file's own website reads Markdown, from its `mkdocs.yml`.

A new safety file names the strict extensions and the two add-ons for
underline and strikethrough, so its website reads exactly as Turva's reader
and the PDF do for it. A file made before 18 December 2026 names the strict
extensions alone, and one older still names none, and reads with Zensical's
defaults. Any other settings are a reading Turva cannot check, and nothing
they name is loaded.
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from app.safetyfiles.blocks import open_blocks
from app.safetyfiles.documents import (
    DEFAULT_SITE,
    MARKED_SITE,
    STRICT_SITE,
    site_reading_of,
    site_structure_of,
    structure_of,
)
from app.safetyfiles.pdf_contract import MARK_EXTENSION_CONFIGS, STRICT_EXTENSIONS
from app.safetyfiles.tests.test_editor_corpus import SAMPLES

TEMPLATE_SETTINGS = (
    Path(__file__).resolve().parents[3]
    / "safety-file-templates"
    / "dcb0160-deployment"
    / "mkdocs.yml"
)

#: Text Zensical's defaults would change, and the strict reading leaves alone.
TYPED = [
    "Take 1/2 a tablet with the 1st dose.",
    "(c) 2026 Turva --> see page 3, dose +/- 1 mg, c/o the ward.",
    "==Marked==, ^^inserted^^, H~2~O and ++ctrl++.",
    "See https://example.org and :warning:.",
    "Approved by the board {: .hidden }",
    "Costs $5 to $10.",
]


def test_a_new_safety_file_names_the_extensions_the_pdf_is_built_with():
    settings = yaml.safe_load(TEMPLATE_SETTINGS.read_text(encoding="utf-8"))
    marks = [{name: setting} for name, setting in MARK_EXTENSION_CONFIGS.items()]

    assert settings["markdown_extensions"] == [*STRICT_EXTENSIONS, *marks]
    assert site_reading_of(TEMPLATE_SETTINGS.read_text(encoding="utf-8")) == MARKED_SITE


#: Underline and strikethrough, and text that only looks like them.
MARKED = [
    "^^Checked^^ and ~~withdrawn~~.",
    "^^~~Both~~^^ and ~~**bold struck**~~.",
    "A single ^ and ~ stay: 2^3, H~2~O and ^superscript^.",
    "\\^\\^Not underlined\\^\\^ and \\~\\~not struck\\~\\~.",
]


@pytest.mark.parametrize("typed", MARKED)
def test_a_site_that_shows_underline_and_strikethrough_reads_as_turva_does_for_it(typed):
    assert site_structure_of(typed, MARKED_SITE) == structure_of(typed, marks=True)


@pytest.mark.parametrize("typed", MARKED[:2])
def test_underline_and_strikethrough_are_read_only_where_the_site_shows_them(typed):
    tags = {"ins", "del"}

    assert tags <= set(_tags(structure_of(typed, marks=True)))
    assert not tags & set(_tags(structure_of(typed)))
    assert not tags & set(_tags(site_structure_of(typed, STRICT_SITE)))


def test_a_single_caret_or_tilde_is_never_raised_or_lowered():
    assert not {"sup", "sub"} & set(_tags(structure_of(MARKED[2], marks=True)))


def test_a_part_with_underline_and_strikethrough_opens_for_editing_where_the_site_shows_them():
    (block,) = open_blocks(b"^^Checked^^ and ~~withdrawn~~.\n", site=MARKED_SITE)

    assert block.editable
    assert {"ins", "del"} <= set(_tags(block.structure))


def test_it_is_locked_where_the_site_reads_them_and_turva_does_not():
    (block,) = open_blocks(b"^^Checked^^ and ~~withdrawn~~.\n", site=DEFAULT_SITE)

    assert not block.editable


def test_an_underlined_element_holding_anything_more_stays_locked():
    (block,) = open_blocks(b'<ins class="hidden">Checked</ins> later.\n', site=MARKED_SITE)

    assert not block.editable


def _tags(nodes: object) -> list[str]:
    if isinstance(nodes, list):
        return [tag for node in nodes for tag in _tags(node)]
    if isinstance(nodes, dict):
        own = [nodes["tag"]] if nodes.get("type") == "element" else []
        return own + [tag for value in nodes.values() for tag in _tags(value)]

    return []


@pytest.mark.parametrize("typed", TYPED)
def test_the_strict_reading_shows_text_as_typed(typed):
    assert site_structure_of(typed, STRICT_SITE) == structure_of(typed)


@pytest.mark.parametrize("typed", TYPED[:4])
def test_zensicals_defaults_change_the_same_text(typed):
    assert site_structure_of(typed, DEFAULT_SITE) != structure_of(typed)


@pytest.mark.parametrize("sample", SAMPLES, ids=lambda path: f"{path.parent.name}/{path.name}")
def test_the_strict_reading_agrees_with_turvas_on_every_corpus_document(sample):
    source = sample.read_text(encoding="utf-8")

    assert site_structure_of(source, STRICT_SITE) == structure_of(source)


@pytest.mark.parametrize(
    "site_settings",
    [
        pytest.param(None, id="no settings file"),
        pytest.param('site_name: "Older file"\n', id="no extensions named"),
        pytest.param(
            "site_name: x\ntheme:\n  icon: !!python/name:material.extensions.emoji.twemoji\n",
            id="a Python tag, which is never built",
        ),
        pytest.param("site_name: !ENV [SITE_NAME, x]\n", id="an environment tag"),
    ],
)
def test_settings_that_name_no_extensions_read_with_zensicals_defaults(site_settings):
    assert site_reading_of(site_settings) == DEFAULT_SITE


def test_the_strict_extensions_may_be_named_in_any_order_with_those_zensical_adds():
    named = ["tables", "toc", "pymdownx.superfences", "pymdownx.details", "admonition"]

    assert site_reading_of(yaml.safe_dump({"markdown_extensions": named})) == STRICT_SITE


def test_the_underline_and_strikethrough_add_ons_may_be_named_in_any_order():
    named = [
        {"pymdownx.tilde": {"subscript": False}},
        "tables",
        "pymdownx.superfences",
        {"pymdownx.caret": {"superscript": False}},
        "pymdownx.details",
        "admonition",
    ]

    assert site_reading_of(yaml.safe_dump({"markdown_extensions": named})) == MARKED_SITE


@pytest.mark.parametrize(
    "site_settings",
    [
        pytest.param("markdown_extensions: [admonition, pymdownx.smartsymbols]\n", id="one more"),
        pytest.param("markdown_extensions: [admonition]\n", id="fewer"),
        pytest.param("markdown_extensions: [os]\n", id="a module that is not an extension"),
        pytest.param(
            "markdown_extensions:\n  - admonition\n  - pymdownx.details\n  - pymdownx.superfences\n"
            "  - tables\n  - toc:\n      permalink: true\n",
            id="an option",
        ),
        pytest.param(
            "markdown_extensions: [admonition, pymdownx.details, pymdownx.superfences, tables,"
            " pymdownx.caret, pymdownx.tilde]\n",
            id="underline and strikethrough with superscript and subscript left on",
        ),
        pytest.param(
            "markdown_extensions:\n  - admonition\n  - pymdownx.details\n"
            "  - pymdownx.superfences\n  - tables\n  - pymdownx.caret:\n      superscript: false\n",
            id="underline without strikethrough",
        ),
        pytest.param(
            "markdown_extensions:\n  - admonition\n  - pymdownx.details\n"
            "  - pymdownx.superfences\n  - tables\n  - pymdownx.caret:\n      superscript: false\n"
            "      smart_insert: true\n  - pymdownx.tilde:\n      subscript: false\n",
            id="another setting",
        ),
        pytest.param(
            "markdown_extensions: [admonition, admonition, pymdownx.details,"
            " pymdownx.superfences, tables]\n",
            id="a name twice",
        ),
        pytest.param("markdown_extensions: admonition\n", id="not a list"),
        pytest.param("- just a list\n", id="not a mapping"),
        pytest.param("", id="empty"),
        pytest.param("site_name: [unclosed\n", id="not YAML"),
    ],
)
def test_any_other_settings_are_a_reading_turva_cannot_check(site_settings):
    assert site_reading_of(site_settings) is None
