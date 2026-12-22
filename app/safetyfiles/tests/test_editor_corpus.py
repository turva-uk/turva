"""Tests for what the safety file's website reads, and for the corpus that pins it.

`structure_of()` reduces a document to the plain tree of what a reader of the
safety file's site sees. The corpus in the frontend's fixtures folder holds one
sample for each thing the editor writes, the template documents and the demo's
documents, each beside the reading recorded for it. Both test suites read that
one copy: this one proves the record is what the site reads, and the frontend's
proves the editor agrees with it.

A sample that fails here is fixed in the editor's output or locked. The recorded
reading is never changed to make a test pass.
"""

from __future__ import annotations

import hashlib
import importlib
import json
import re
from datetime import date
from pathlib import Path

import markdown
import pytest
from bs4 import BeautifulSoup
from hypothesis import given, settings

from app.accounts.models import User
from app.safetyfiles import blocks
from app.safetyfiles.blocks import (
    INVISIBLE_CHARACTERS,
    BlockKind,
    Kept,
    OpenBlock,
    Split,
    Written,
    open_blocks,
    place,
    same_reading,
    split_blocks,
)
from app.safetyfiles.documents import (
    DEFAULT_SITE,
    MARKDOWN_EXTENSIONS,
    READER_EXTENSION_CONFIGS,
    SITE_EXTENSIONS,
    STRICT_SITE,
    site_structure_of,
    structure_of,
)
from app.safetyfiles.narratives import stored_narrative
from app.safetyfiles.normal_form import normalised
from app.safetyfiles.services import SafetyFileDetails, template_values
from app.safetyfiles.tests.test_blocks import stored_files
from demo.build import build
from safety_file import SafetyFileRepository
from safety_file.errors import DocumentIntegrityError, DocumentTooLargeError
from safety_file.git import SYSTEM_AUTHOR

REPO_ROOT = Path(__file__).resolve().parents[3]
CORPUS = REPO_ROOT / "frontend" / "src" / "components" / "markdown-editor" / "fixtures"
TEMPLATES = REPO_ROOT / "safety-file-templates" / "dcb0160-deployment" / "docs"

#: The documents a person edits. The hazard log is generated, and read-only.
EDITED_DOCUMENTS = (
    "index.md",
    "clinical-risk-management-plan.md",
    "clinical-safety-case-report.md",
)

SAMPLES = sorted(
    path for folder in ("samples", "templates", "demo") for path in (CORPUS / folder).glob("*.md")
)

#: Every example from the CommonMark specification, and from the extension
#: sections of GitHub's. Test data only, under their own licence: see
#: `LICENCE.md` beside them.
DIALECT = CORPUS / "dialect"
DIALECT_SETS = ("commonmark", "gfm")


def sample_id(path: Path) -> str:
    return f"{path.parent.name}/{path.stem}"


def text(nodes: list[dict]) -> str:
    """The words of a reading, for a test that only needs to find some."""
    return json.dumps(nodes, ensure_ascii=False)


def as_recorded(block: OpenBlock) -> dict:
    """A block as the corpus records it, and as a browser is given it.

    It leaves out the byte offsets, which no browser needs or sends back,
    and the site's reading, which the server has already compared.
    """
    return {
        "id": block.id,
        "kind": str(block.kind),
        "text": block.text,
        "sha256": block.sha256,
        "structure": block.structure,
        "editable": block.editable,
    }


def dialect_reading(markdown: str) -> dict:
    """What the server makes of one dialect example: its reading, and its blocks.

    Either is None where the server refuses, which is an answer worth
    recording too.
    """
    try:
        structure = structure_of(markdown)
    except DocumentIntegrityError:
        structure = None
    try:
        opened = [as_recorded(block) for block in open_blocks(markdown.encode("utf-8"))]
    except DocumentIntegrityError:
        opened = None

    return {"structure": structure, "blocks": opened}


def site_reading(markdown: str) -> list[dict] | None:
    """What the file's own site makes of one dialect example, or None where it refuses.

    A hazard or mitigation narrative is shown by that site, and not by
    Turva's own reader, so this is the reading a narrative is held to.
    """
    try:
        return site_structure_of(markdown)
    except DocumentIntegrityError:
        return None


def demo_narratives(repository: SafetyFileRepository) -> list[dict]:
    """Each hazard's and mitigation's narrative in the demo, with the parts it opens as.

    The parts are the blocks the server gives for the narrative as Turva
    writes it, as for a document, so the browser's tests classify what the
    server really sends.
    """
    records = [*repository.hazards(), *repository.mitigations()]

    return [
        {
            "id": record.id,
            "body": record.body,
            "blocks": [
                as_recorded(block)
                for block in open_blocks(stored_narrative(record.body).encode("utf-8"))
            ],
        }
        for record in records
    ]


@pytest.fixture(scope="module")
def demo(tmp_path_factory: pytest.TempPathFactory) -> SafetyFileRepository:
    """The demo safety file, built once for this module."""
    return build(tmp_path_factory.mktemp("demo") / "safety-file", force=True)


@pytest.fixture(scope="module")
def demo_documents(demo: SafetyFileRepository) -> Path:
    """The demo safety file's documents folder."""
    return demo.root / "docs"


def test_the_corpus_holds_every_kind_of_document() -> None:
    folders = {path.parent.name for path in SAMPLES}

    assert folders == {"samples", "templates", "demo"}
    assert len(SAMPLES) >= 19


@pytest.mark.parametrize("sample", SAMPLES, ids=sample_id)
def test_the_site_reads_each_sample_as_recorded(sample: Path) -> None:
    recorded = json.loads(sample.with_suffix(".json").read_text(encoding="utf-8"))

    assert structure_of(sample.read_bytes().decode("utf-8")) == recorded


@pytest.mark.parametrize("sample", SAMPLES, ids=sample_id)
def test_each_sample_opens_as_the_blocks_recorded(sample: Path) -> None:
    # The browser's tests classify and save these recorded blocks, so they
    # must be the blocks the server really gives.
    recorded = json.loads(sample.with_suffix(".blocks.json").read_text(encoding="utf-8"))

    assert [as_recorded(block) for block in open_blocks(sample.read_bytes())] == recorded


def test_the_demo_narratives_are_the_ones_the_demo_builds(demo: SafetyFileRepository) -> None:
    recorded = json.loads((CORPUS / "demo" / "narratives.json").read_text(encoding="utf-8"))

    assert demo_narratives(demo) == recorded
    assert len(recorded) >= 10


@pytest.mark.parametrize("name", DIALECT_SETS)
def test_the_server_reads_each_dialect_example_as_recorded(name: str) -> None:
    examples = json.loads((DIALECT / f"{name}.json").read_text(encoding="utf-8"))
    recorded = json.loads((DIALECT / f"{name}.server.json").read_text(encoding="utf-8"))

    assert [record["example"] for record in recorded] == [each["example"] for each in examples]

    for example, record in zip(examples, recorded, strict=True):
        reading = {"example": example["example"], **dialect_reading(example["markdown"])}

        assert reading == record, f"{name} example {example['example']}"


@pytest.mark.parametrize("name", DIALECT_SETS)
def test_the_site_reads_each_dialect_example_as_recorded(name: str) -> None:
    examples = json.loads((DIALECT / f"{name}.json").read_text(encoding="utf-8"))
    recorded = json.loads((DIALECT / f"{name}.site.json").read_text(encoding="utf-8"))

    assert [record["example"] for record in recorded] == [each["example"] for each in examples]

    for example, record in zip(examples, recorded, strict=True):
        reading = {"example": example["example"], "structure": site_reading(example["markdown"])}

        assert reading == record, f"{name} example {example['example']}"


def test_the_dialect_corpus_is_whole() -> None:
    # A truncated download would still pass every other test here.
    counts = {
        name: len(json.loads((DIALECT / f"{name}.json").read_text(encoding="utf-8")))
        for name in DIALECT_SETS
    }

    assert counts == {"commonmark": 652, "gfm": 24}
    assert "Attribution-ShareAlike 4.0" in (DIALECT / "LICENCE.md").read_text(encoding="utf-8")


@pytest.mark.parametrize("name", EDITED_DOCUMENTS)
def test_a_template_copy_matches_its_template(name: str) -> None:
    assert (CORPUS / "templates" / name).read_bytes() == (TEMPLATES / name).read_bytes()


@pytest.mark.parametrize("name", EDITED_DOCUMENTS)
def test_a_demo_copy_matches_what_the_demo_builds(name: str, demo_documents: Path) -> None:
    assert (CORPUS / "demo" / name).read_bytes() == (demo_documents / name).read_bytes()


def test_every_document_a_person_edits_has_a_copy() -> None:
    for folder in ("templates", "demo"):
        copies = {path.name for path in (CORPUS / folder).glob("*.md")}

        assert copies == set(EDITED_DOCUMENTS)


@pytest.mark.parametrize("sample", SAMPLES, ids=sample_id)
def test_every_corpus_document_opens_for_editing(sample: Path) -> None:
    data = sample.read_bytes()
    opened = open_blocks(data)
    shares = [node for block in opened for node in block.structure]

    assert shares == structure_of(data.decode("utf-8"))
    assert all(data[block.start : block.end].decode("utf-8") == block.text for block in opened)


@pytest.mark.parametrize("name", EDITED_DOCUMENTS)
def test_every_block_of_a_template_document_is_editable(name: str) -> None:
    opened = open_blocks((CORPUS / "templates" / name).read_bytes())

    assert [block.id for block in opened if not block.editable] == []


@pytest.mark.parametrize(
    ("first_name", "last_name"),
    [("Anita", "Patel"), ("", "")],
    ids=["with a full name", "with no name"],
)
def test_a_new_safety_file_opens_with_every_block_editable(
    first_name: str, last_name: str, tmp_path: Path
) -> None:
    # The Clinical Safety Officer's details are filled in from the account. An
    # address written bare would lock their table, and with no full name the
    # address stands in for the name too.
    owner = User(
        email="a.patel@riverbank.example.nhs.uk", first_name=first_name, last_name=last_name
    )
    details = SafetyFileDetails(name="BP@Home", standard="DCB0160", intended_use="Monitoring.")
    repository = SafetyFileRepository.create(
        tmp_path / "safety-file",
        name=details.name,
        standard=details.standard,
        template_dir=TEMPLATES.parent,
        values=template_values(details, owner, "Riverbank"),
        author=SYSTEM_AUTHOR,
    )

    for name in EDITED_DOCUMENTS:
        opened = open_blocks((repository.root / "docs" / name).read_bytes())

        assert [block.id for block in opened if not block.editable] == [], name


#: Details typed with every mark a reader might take for formatting: quotes, a
#: star, a bar, an HTML tag, an ampersand, a backslash, an underscore, a
#: tilde, and lines that would open a heading, a numbered list and a box.
TYPED_DETAILS = SafetyFileDetails(
    name='BP "Home" *beta* | <div>',
    standard="DCB0160",
    intended_use="# Not a heading\r\n1. Not a list\r\n!!! not a box",
)

#: The organisation, named with the same marks as `TYPED_DETAILS`.
TYPED_ORGANISATION = "R&D \\ Unit_1 ~ North"

#: The creator, whose profile name holds a star too.
TYPED_OWNER = {
    "email": "a.patel@riverbank.example.nhs.uk",
    "first_name": "Ann",
    "last_name": "*Smith*",
}


@pytest.fixture
def typed_details(tmp_path: Path) -> SafetyFileRepository:
    """A new safety file made from `TYPED_DETAILS`, on a fixed date."""
    return SafetyFileRepository.create(
        tmp_path / "typed-details",
        name=TYPED_DETAILS.name,
        standard=TYPED_DETAILS.standard,
        template_dir=TEMPLATES.parent,
        values=template_values(TYPED_DETAILS, User(**TYPED_OWNER), TYPED_ORGANISATION),
        author=SYSTEM_AUTHOR,
        project_id="00000000-0000-4000-8000-000000000282",
        created=date(2026, 12, 21),
    )


def site_html(source: str) -> BeautifulSoup:
    """A document as a new safety file's own site reads it."""
    return BeautifulSoup(
        markdown.markdown(
            source, extensions=list(STRICT_SITE.extensions), extension_configs=STRICT_SITE.configs
        ),
        "html.parser",
    )


def test_a_safety_file_made_from_typed_marks_opens_with_every_block_editable(
    typed_details: SafetyFileRepository,
) -> None:
    for name in EDITED_DOCUMENTS:
        data = (typed_details.root / "docs" / name).read_bytes()

        for site in (STRICT_SITE, DEFAULT_SITE):
            opened = open_blocks(data, site=site)
            assert [block.id for block in opened if not block.editable] == [], (name, site)


def test_the_overview_reads_as_typed(typed_details: SafetyFileRepository) -> None:
    html = site_html((typed_details.root / "docs" / "index.md").read_text(encoding="utf-8"))
    cells = [cell.get_text() for cell in html.find_all("td")]

    assert html.find("h1").get_text() == TYPED_DETAILS.name
    assert html.find("strong").get_text() == TYPED_DETAILS.name
    assert cells[cells.index("Deploying organisation") + 1] == TYPED_ORGANISATION
    assert cells[cells.index("Clinical Safety Officer") + 1] == "Ann *Smith* (To be completed.)"
    assert html.find_all(["script", "div"]) == [], "typed HTML became HTML"

    intended_use = html.find("h2", string="Intended use").find_next_siblings("p", limit=3)
    assert [paragraph.get_text() for paragraph in intended_use] == [
        "# Not a heading",
        "1. Not a list",
        "!!! not a box",
    ]


@pytest.mark.parametrize(
    "name", ["clinical-risk-management-plan.md", "clinical-safety-case-report.md"]
)
def test_the_plan_and_the_report_name_the_system_as_typed(
    typed_details: SafetyFileRepository, name: str
) -> None:
    html = site_html((typed_details.root / "docs" / name).read_text(encoding="utf-8"))
    text = html.get_text()

    assert html.find("strong").get_text() == TYPED_DETAILS.name
    assert TYPED_ORGANISATION in text
    assert html.find_all(["script", "div"]) == []


def test_the_typed_details_sample_is_the_overview_a_new_file_gets(
    typed_details: SafetyFileRepository,
) -> None:
    # The browser's tests classify this sample's blocks, so it must be what
    # creating a safety file really writes.
    built = (typed_details.root / "docs" / "index.md").read_bytes()

    assert (CORPUS / "samples" / "typed-details.md").read_bytes() == built


def test_a_list_nested_by_two_spaces_is_not_nested_on_the_site() -> None:
    # The editor's own parser nests this. The site needs four spaces, so it
    # shows three items side by side. This is why structure is compared.
    two_spaces = structure_of("- Parent\n  - Child\n")
    four_spaces = structure_of("- Parent\n    - Child\n")

    assert len(two_spaces[0]["items"]) == 2
    assert len(four_spaces[0]["items"]) == 1
    assert four_spaces[0]["items"][0]["children"][1]["type"] == "list"


def test_a_note_is_a_callout_on_the_site_not_a_paragraph() -> None:
    # The editor's own parser reads "!!! note" as plain text.
    (note,) = structure_of('!!! note "Check the dose"\n    Before every clinic.\n')

    assert note["type"] == "admonition"
    assert note["kind"] == "note"
    assert note["title"] == [{"type": "text", "text": "Check the dose"}]
    assert note["children"] == [
        {"type": "paragraph", "children": [{"type": "text", "text": "Before every clinic."}]}
    ]


def test_a_list_always_starts_at_one_on_the_site() -> None:
    # Python-Markdown, as the site sets it up, ignores the number a list
    # starts with. The reading says so, so an editor that shows 3 disagrees.
    (numbered,) = structure_of("3. Third\n4. Fourth\n")

    assert numbered["start"] == 1


def test_white_space_in_text_is_folded_as_a_browser_folds_it() -> None:
    spaced = structure_of("Some   text\nover two lines,   with *emphasis* .\n")
    plain = structure_of("Some text over two lines, with *emphasis* .\n")

    assert spaced == plain


def test_white_space_inside_code_is_kept_exactly() -> None:
    one_space = structure_of("```\nif x:\n    return  1\n```\n")
    two_spaces = structure_of("```\nif x:\n    return 1\n```\n")

    assert one_space[0]["text"] == "if x:\n    return  1"
    assert one_space != two_spaces
    assert structure_of("`a  b`") != structure_of("`a b`")


def test_a_non_breaking_space_is_not_folded_into_an_ordinary_one() -> None:
    # A browser never folds one, and it keeps a dose beside its unit. Losing
    # it is a change, so the reading must show it.
    assert structure_of("Take 5\u00a0mg daily.") != structure_of("Take 5 mg daily.")
    assert structure_of("Thin\u2009space") != structure_of("Thin space")


def test_white_space_inside_raw_preformatted_html_is_kept_exactly() -> None:
    two_spaces = structure_of("<pre>\ndose:  5\n  unit: mg\n</pre>")
    one_space = structure_of("<pre>\ndose: 5\n unit: mg\n</pre>")

    assert two_spaces != one_space
    assert "dose:  5\\n  unit: mg" in text(two_spaces)


def test_a_space_at_the_inner_edge_of_a_link_or_of_strong_text_is_kept() -> None:
    # A browser draws that space, so "the plan today" and "the plantoday"
    # must never compare equal.
    assert structure_of("See [the plan ](https://example.org/plan)today.") != structure_of(
        "See [the plan](https://example.org/plan)today."
    )
    assert structure_of("See<strong> the plan</strong>.") != structure_of(
        "See<strong>the plan</strong>."
    )
    assert structure_of("See<span> the plan </span>today.") != structure_of(
        "See<span>the plan</span>today."
    )


def test_a_space_at_the_edge_of_a_block_is_still_dropped() -> None:
    assert structure_of("<div> Inside. </div>") == structure_of("<div>Inside.</div>")
    assert structure_of("| a   |\n| --- |\n|  1  |\n") == structure_of("| a |\n| - |\n| 1 |\n")


def test_a_space_beside_inline_content_is_kept() -> None:
    assert structure_of("*a* *b*") != structure_of("*a**b*")
    assert structure_of("a <span>b</span> c") != structure_of("a<span>b</span>c")


def test_a_comment_is_part_of_the_reading() -> None:
    reading = structure_of("<!-- Replace before sign-off. -->\n\nText <!-- inside --> here.\n")

    assert reading[0] == {"type": "comment", "text": " Replace before sign-off. "}
    assert {"type": "comment", "text": " inside "} in reading[1]["children"]


def test_a_changed_comment_is_a_changed_reading() -> None:
    assert structure_of("<!-- one -->") != structure_of("<!-- two -->")


def test_html_the_reading_has_no_plain_form_for_is_kept_whole() -> None:
    (element,) = structure_of('<div class="wide" data-step="2">\n\nInside.\n\n</div>\n')

    assert element["type"] == "element"
    assert element["tag"] == "div"
    assert element["attrs"] == {"class": ["wide"], "data-step": "2"}
    assert "Inside." in text(element["children"])


def test_an_attribute_on_a_plain_element_stops_it_reading_as_plain() -> None:
    # A struck-through or hidden paragraph must never compare equal to an
    # ordinary one, so its style is part of the reading.
    styled = structure_of('<p style="text-decoration: line-through">Approved.</p>')
    plain = structure_of("Approved.")

    assert styled != plain
    assert styled[0]["attrs"] == {"style": "text-decoration: line-through"}


def test_a_heading_carries_its_level_and_its_identifier() -> None:
    reading = structure_of("## Review\n\n### Review\n")

    assert [(node["level"], node["id"]) for node in reading] == [(2, "review"), (3, "review_1")]


def test_a_link_carries_its_address_and_its_title() -> None:
    (paragraph,) = structure_of('[the plan](https://example.org/plan "The plan")')

    assert paragraph["children"] == [
        {
            "type": "link",
            "href": "https://example.org/plan",
            "children": [{"type": "text", "text": "the plan"}],
            "title": "The plan",
        }
    ]


def test_a_table_carries_its_alignment_rows_and_columns() -> None:
    (table,) = structure_of("| a | b |\n| :-- | --: |\n| 1 | 2 |\n| 3 | 4 |\n")

    assert table["align"] == ["left", "right"]
    assert len(table["header"]) == 2
    assert [len(row) for row in table["rows"]] == [2, 2]


def test_a_document_nested_too_deeply_to_read_is_refused() -> None:
    with pytest.raises(DocumentIntegrityError, match="too large or too deeply nested"):
        structure_of("<div>" * 60 + "Deep." + "</div>" * 60)


def test_a_block_carries_its_text_its_hash_and_its_reading() -> None:
    data = b"# Scope\n\nThis plan covers one clinic.\n"
    heading, paragraph = open_blocks(data)

    assert (heading.id, heading.kind, heading.text) == (0, BlockKind.HEADING, "# Scope")
    assert paragraph.text == "This plan covers one clinic."
    assert paragraph.sha256 == hashlib.sha256(b"This plan covers one clinic.").hexdigest()
    assert paragraph.structure == structure_of("This plan covers one clinic.")
    assert heading.editable
    assert paragraph.editable


def test_a_blocks_reading_is_its_share_of_the_whole_document() -> None:
    # Read alone, the second heading would be "review". In the document it
    # is "review_1", and that is what the block carries.
    opened = open_blocks(b"## Review\n\nText.\n\n## Review\n")

    assert opened[2].structure[0]["id"] == "review_1"
    assert opened[2].editable


@pytest.mark.parametrize(
    ("source", "locked"),
    [
        pytest.param('<div class="wide">\n\nInside.\n\n</div>\n', 0, id="an HTML block"),
        pytest.param(
            "See [the plan][plan].\n\n[plan]: https://example.org\n", 1, id="a link definition"
        ),
        pytest.param(
            "See [the plan][plan].\n\n[plan]: https://example.org\n",
            0,
            id="a paragraph that reads differently without the rest of the document",
        ),
        pytest.param("A claim.[^1]\n\n[^1]: The source.\n", 1, id="a footnote definition"),
        pytest.param("*[CSO]: Clinical Safety Officer\n", 0, id="an abbreviation definition"),
        pytest.param('=== "First"\n    One.\n', 0, id="content tabs"),
        pytest.param('!!! note danger "Check"\n    Body.\n', 0, id="a callout of two types"),
        pytest.param('!!! note ""\n    Body.\n', 0, id="a callout with an empty title"),
        pytest.param("## Scope {: .wide }\n", 0, id="an attribute list"),
        pytest.param("Text {#anchor}\n", 0, id="a short attribute list"),
        pytest.param("Text with <span>raw HTML</span> in it.\n", 0, id="HTML inside a paragraph"),
        pytest.param("![A chart](chart.png)\n", 0, id="an image"),
        pytest.param("# Heading\nText straight under it.\n", 0, id="two elements in one block"),
        pytest.param("Text.\n\n    indented code\n", 0, id="a paragraph with code beneath it"),
    ],
)
def test_a_block_the_editor_cannot_be_trusted_with_is_locked(source: str, locked: int) -> None:
    assert not open_blocks(source.encode())[locked].editable


@pytest.mark.parametrize(
    "source",
    [
        pytest.param('!!! note "Check the dose"\n    Before every clinic.\n', id="an admonition"),
        pytest.param("??? warning\n    Hidden until opened.\n", id="a details block"),
        pytest.param('???+ tip "Open"\n    One.\n\n    - two\n', id="an open details block"),
        pytest.param("```\nnpm run check\n```\n", id="a fenced code sample"),
        pytest.param("    indented code\n", id="an indented code sample"),
        pytest.param(
            "<!-- To be completed at approval. -->\n", id="a note left as an HTML comment"
        ),
        pytest.param("Words <!-- and a note --> together.\n", id="a note inside a paragraph"),
        pytest.param("- One\n\n        code in a list\n", id="a code sample inside a list"),
    ],
)
def test_what_nobody_can_make_in_the_editor_opens_locked(source: str) -> None:
    # A person must be able to make what they edit: the editor has no way to
    # make a callout, a code sample or a note left as an HTML comment, so a
    # block holding one opens locked, however the readers agree on it.
    (block,) = open_blocks(source.encode())

    assert not block.editable


def test_the_server_and_the_browser_list_the_same_editor_types() -> None:
    # Each side decides on its own what opens as formatted text, so the two
    # lists must agree, or a block could open locked on one side only.
    source = (CORPUS.parent / "blocks.ts").read_text(encoding="utf-8")

    for name, server in (("EDITOR_TYPES", blocks.EDITOR_TYPES), ("MARK_TYPES", blocks.MARK_TYPES)):
        listed = re.search(rf"const {name} = new Set\(\[(.*?)\]\);", source, re.DOTALL)

        assert listed is not None, name
        assert set(re.findall(r'"([a-z_]+)"', listed.group(1))) == server, name


def test_the_record_of_underline_and_strikethrough_readings_is_current() -> None:
    # `marks.test.ts` holds the browser to these readings, for a file whose
    # site shows underline and strikethrough.
    records = json.loads((CORPUS / "marks.json").read_text(encoding="utf-8"))

    assert records, "the record is empty"
    for record in records:
        reading = normalised(structure_of(record["source"], marks=record["marks"]))
        assert reading == record["reading"], record["source"]


def test_the_record_of_callout_readings_is_current() -> None:
    # `callouts.test.ts` holds the browser to these readings, for a file
    # whose site draws callouts and for one, made since 21 December 2026,
    # whose site does not.
    records = json.loads((CORPUS / "callouts.json").read_text(encoding="utf-8"))

    assert {record["callouts"] for record in records} == {True, False}
    for record in records:
        reading = normalised(
            structure_of(record["source"], marks=True, callouts=record["callouts"])
        )
        assert reading == record["reading"], record["source"]


def test_the_server_and_the_browser_name_underline_and_strike_alike() -> None:
    source = (CORPUS.parent / "structure.ts").read_text(encoding="utf-8")
    listed = re.search(r"const MARK_TAGS[^=]*= \{(.*?)\};", source, re.DOTALL)

    assert listed is not None
    assert dict(re.findall(r'(\w+): "(\w+)"', listed.group(1))) == blocks.MARK_TAGS


@pytest.mark.parametrize(
    "source",
    [
        pytest.param("The ~~old~~ dose.\n", id="struck-through text"),
        pytest.param("The ==agreed== dose.\n", id="marked text"),
        pytest.param("Give the 1st dose.\n", id="an ordinal"),
        pytest.param("Half a tablet is 1/2 a dose.\n", id="a fraction"),
        pytest.param("See https://example.org/plan for more.\n", id="a bare web address"),
        pytest.param("Write to someone@example.org.\n", id="an email address"),
        pytest.param("- [ ] Check the dose\n", id="a task list"),
        pytest.param("Dose\n:   5 mg daily\n", id="a definition list"),
        pytest.param("Press ++ctrl+s++ to save.\n", id="a key press"),
        pytest.param("Water is H~2~O.\n", id="subscript"),
    ],
)
def test_a_block_the_site_reads_differently_from_turva_is_locked(source: str) -> None:
    (block,) = open_blocks(source.encode())

    assert block.site_structure != block.structure
    assert not block.editable


def test_the_site_and_turva_read_plain_writing_the_same_way() -> None:
    source = (
        "A paragraph with *emphasis*, **strong text**, `code` and [a link](https://example.org)."
    )

    assert site_structure_of(source) == structure_of(source)


def test_a_document_with_footnotes_opens_with_every_block_locked() -> None:
    # The site gathers footnotes at the end of the page, so its reading
    # cannot be divided among the blocks, and nothing can be proven about
    # any one of them.
    opened = open_blocks(b"A claim.[^1]\n\n[^1]: The source.\n\nMore text.\n")

    assert len(opened) == 3
    assert all(block.site_structure is None for block in opened)
    assert not any(block.editable for block in opened)


def test_the_site_extensions_are_the_ones_the_site_builder_uses() -> None:
    # The list is a copy, so that the web process never loads the site
    # builder. This fails when the builder's defaults move on without it.
    config = importlib.import_module("zensical.config")
    always_added = {"toc", "tables"}

    assert set(SITE_EXTENSIONS) == set(config.DEFAULT_MARKDOWN_EXTENSIONS) | always_added


def test_a_template_placeholder_is_not_taken_for_an_attribute_list() -> None:
    (block,) = open_blocks(b"Deployed by {{ organisation }}.\n")

    assert block.editable


@pytest.mark.parametrize(
    "source",
    [
        pytest.param(
            b"Approved by the board \\{: .hidden }\n", id="escaped, as the editor writes it"
        ),
        pytest.param(b"## Scope \\{#scope}\n", id="escaped in a heading"),
        pytest.param(b"Use `{: .hidden }` to hide a line.\n", id="in code"),
    ],
)
def test_an_attribute_list_escaped_or_in_code_leaves_the_block_editable(source: bytes) -> None:
    (block,) = open_blocks(source)

    assert block.editable


@pytest.mark.parametrize(
    "source",
    [
        pytest.param(b"Approved by the board \\\\{: .hidden }\n", id="after an escaped backslash"),
        pytest.param(b"```{: .python }\nprint()\n```\n", id="on a code sample's fence"),
    ],
)
def test_an_attribute_list_that_only_looks_escaped_or_in_code_is_locked(source: bytes) -> None:
    (block,) = open_blocks(source)

    assert not block.editable


def test_a_document_whose_split_disagrees_with_the_site_does_not_open(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # A faulty splitter that cuts one list in two. Each half reads alone as
    # a list, but the site reads one list, not two.
    data = b"- One\n\n- Two\n"
    (whole,) = split_blocks(data).blocks
    halves = Split(
        preamble_end=0,
        blocks=(
            blocks.Block(id=0, kind=BlockKind.LIST, start=0, end=5, separator_end=7),
            blocks.Block(id=1, kind=BlockKind.LIST, start=7, end=whole.end, separator_end=12),
        ),
        tail_start=whole.end,
    )
    monkeypatch.setattr(blocks, "split_blocks", lambda _data: halves)

    with pytest.raises(DocumentIntegrityError, match="does not divide into its parts"):
        open_blocks(data)


def test_a_document_that_reads_as_more_than_its_blocks_does_not_open(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # A faulty splitter that hides a paragraph in the preamble.
    data = b"Hidden.\n\nShown.\n"
    hidden = Split(
        preamble_end=0,
        blocks=(blocks.Block(id=0, kind=BlockKind.PARAGRAPH, start=0, end=7, separator_end=7),),
        tail_start=7,
    )
    monkeypatch.setattr(blocks, "split_blocks", lambda _data: hidden)
    monkeypatch.setattr(blocks, "tiles", lambda _data, _split: None)

    with pytest.raises(DocumentIntegrityError, match="does not divide into its parts"):
        open_blocks(data)


def test_a_document_too_large_to_read_in_good_time_does_not_open() -> None:
    too_many_blocks = b"A.\n\n" * (blocks.MAX_BLOCKS + 1)
    too_many_bytes = b"A long line of text. " * 30_000

    with pytest.raises(DocumentTooLargeError, match="too many parts"):
        open_blocks(too_many_blocks)
    with pytest.raises(DocumentTooLargeError, match="too large"):
        open_blocks(too_many_bytes)


def test_front_matter_is_not_read_as_part_of_the_first_block() -> None:
    data = b"---\ntitle: Overview\n---\n\n# Overview\n\nText.\n"
    opened = open_blocks(data)

    assert [block.text for block in opened] == ["# Overview", "Text."]
    assert opened[0].structure[0]["id"] == "overview"


def changed(source: str, entries: list[Kept | Written]) -> list[int]:
    """The kept blocks that read differently once a save's entries are placed."""
    base = source.encode()
    spliced = place(base, split_blocks(base), entries)

    return same_reading(base, spliced.data, spliced.kept)


def test_a_change_to_one_block_leaves_the_others_reading_as_they_did() -> None:
    source = "# Scope\n\nOne clinic.\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- One\n- Two\n"

    assert changed(source, [Kept(0), Written("Two clinics."), Kept(2), Kept(3)]) == []


def test_a_deleted_or_added_block_leaves_the_others_reading_as_they_did() -> None:
    source = "# Scope\n\nOne clinic.\n\nLast.\n"

    assert changed(source, [Kept(0), Kept(2)]) == []
    assert changed(source, [Kept(0), Written("New."), Kept(1), Kept(2)]) == []


def test_a_second_link_definition_that_takes_over_a_kept_link_is_reported() -> None:
    # Python-Markdown lets the last definition of a label win, so the kept
    # paragraph keeps every byte and now points somewhere else.
    source = "See [the plan][plan].\n\n[plan]: https://example.org/old\n"

    assert changed(source, [Kept(0), Kept(1), Written("[plan]: https://example.org/new")]) == [0]


def test_a_definition_with_a_footnote_label_that_takes_over_is_reported() -> None:
    source = "A claim.[^1]\n\n[^1]: https://example.org/old\n"

    assert 0 in changed(source, [Kept(0), Kept(1), Written("[^1]: https://example.org/new")])


def test_an_abbreviation_defined_elsewhere_changes_a_kept_block_on_the_site_only() -> None:
    # Turva's reader shows the definition as text and leaves the paragraph
    # alone. The file's own site marks every "CSO" in the document with it.
    source = "The CSO signs the report.\n\nLast.\n"
    entries = [Kept(0), Kept(1), Written("*[CSO]: Clinical Safety Officer")]

    assert changed(source, entries) == [0]


def test_a_deleted_definition_a_kept_link_needs_is_reported() -> None:
    source = "See [the plan][plan].\n\n[plan]: https://example.org/plan\n"

    assert changed(source, [Kept(0)]) == [0]


def test_an_unchanged_document_the_site_reads_whole_reads_the_same() -> None:
    # Nothing can be proven about one block of such a reading, but the same
    # bytes are read the same way, so nothing is reported.
    data = b"[^1]: note\n\nText.\n"

    assert same_reading(data, data, {block.id: block.start for block in open_blocks(data)}) == []


def test_every_kept_block_is_reported_where_the_site_reading_cannot_be_divided() -> None:
    # Nothing can be proven about one block of a reading that cannot be
    # divided, so a missing reading is never taken as the same reading.
    # Here an abbreviation would mark the claim on the site, and only there.
    source = "A claim.[^1]\n\n[^1]: The source.\n\nOld.\n"
    entries = [Kept(0), Kept(1), Kept(2), Written("*[claim]: A word.")]

    assert changed(source, entries) == [0, 1, 2]


def test_a_renamed_heading_that_takes_a_kept_headings_identifier_is_reported() -> None:
    # Links to "#risks" used to reach the kept heading. Now they reach the
    # renamed one, and the kept heading has become "risks_1".
    source = "# Scope\n\nText.\n\n# Risks\n"

    assert changed(source, [Written("# Risks"), Kept(1), Kept(2)]) == [2]


def test_a_new_list_beside_a_kept_list_is_reported() -> None:
    # The site joins the two into one list, even where the markers differ.
    source = "- Kept item\n\nAfter.\n"

    assert changed(source, [Written("* New item"), Kept(0), Kept(1)]) == [0]


def test_text_set_directly_above_a_kept_rule_is_reported() -> None:
    # With no blank line between them, the rule turns the text into a heading.
    base = b"First.\n\n---\n\nLast.\n"
    result = b"First.\n\nNew text\n---\n\nLast.\n"
    kept = {0: 0, 1: result.index(b"---"), 2: result.index(b"Last.")}

    assert same_reading(base, result, kept) == [1]


def test_a_changed_block_that_ends_without_a_blank_line_is_reported() -> None:
    # The kept paragraph is drawn into the changed one above it.
    base = b"One.\n\nTwo.\n\nThree.\n"
    result = b"Changed\nTwo.\n\nThree.\n"
    kept = {1: result.index(b"Two."), 2: result.index(b"Three.")}

    assert same_reading(base, result, kept) == [1]


def test_a_kept_block_whose_bytes_changed_is_reported() -> None:
    base = b"One.\n\nTwo.\n"
    result = b"One.\n\nTwO.\n"

    assert same_reading(base, result, {0: 0, 1: 6}) == [1]


def test_a_change_inside_code_elsewhere_is_never_folded_away() -> None:
    # A looser comparison that folds all white space could miss a change in
    # code. A kept code block is compared exactly.
    base = b"Text.\n\n```\nreturn  1\n```\n"
    result = b"Text.\n\n```\nreturn 1\n```\n"

    assert same_reading(base, result, {0: 0, 1: 7}) == [1]


def test_a_result_the_site_and_the_splitter_disagree_on_reports_every_kept_block(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    base = b"One.\n\nTwo.\n"
    opened = open_blocks(base)

    def only_the_base_opens(data: bytes) -> tuple[blocks.OpenBlock, ...]:
        if data != base:
            raise DocumentIntegrityError("The result does not open.")

        return opened

    monkeypatch.setattr(blocks, "open_blocks", only_the_base_opens)

    assert same_reading(base, b"One.\n\nTwo.\n\nNew.\n", {0: 0, 1: 6}) == [0, 1]


def test_a_kept_id_the_document_does_not_hold_is_refused() -> None:
    with pytest.raises(DocumentIntegrityError, match="does not exist"):
        same_reading(b"One.\n", b"One.\n", {4: 0})


@settings(database=None, max_examples=300, deadline=None)
@given(stored_files())
def test_any_file_opens_with_shares_that_add_up_or_is_refused(data: bytes) -> None:
    # Whatever the bytes, there are two outcomes: the document opens and its
    # blocks' readings add up to the reading of the whole, or it is refused.
    # It never opens on a split the site disagrees with, and never fails in
    # some other way.
    split = split_blocks(data)

    try:
        opened = open_blocks(data)
    except DocumentIntegrityError:
        return

    shares = [node for block in opened for node in block.structure]

    assert shares == structure_of(data[split.preamble_end :].decode("utf-8"))
    assert same_reading(data, data, {block.id: block.start for block in opened}) == []


def test_the_escaped_characters_are_the_ones_every_reader_escapes() -> None:
    """The browser checks that its writer puts a backslash before none but these.

    Each is escaped by Turva's reader, which the PDF shares, and by both kinds
    of website settings. A character only some readers escape, such as `~`,
    would show its backslash in the others.
    """
    shared = json.loads((CORPUS / "escaped-characters.json").read_text(encoding="utf-8"))
    readers = [
        markdown.Markdown(
            extensions=list(MARKDOWN_EXTENSIONS), extension_configs=READER_EXTENSION_CONFIGS
        ),
        *(
            markdown.Markdown(extensions=list(site.extensions), extension_configs=site.configs)
            for site in (DEFAULT_SITE, STRICT_SITE)
        ),
    ]

    every_reader = [
        character
        for character in readers[0].ESCAPED_CHARS
        if all(character in reader.ESCAPED_CHARS for reader in readers)
    ]

    assert shared == every_reader


def test_the_invisible_characters_are_the_ones_the_browser_takes_out_of_a_paste() -> None:
    """The browser's copy of the list is checked against this file too."""
    shared = json.loads((CORPUS / "invisible-characters.json").read_text(encoding="utf-8"))

    assert list(shared.items()) == list(INVISIBLE_CHARACTERS.items())
