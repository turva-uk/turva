"""#260: a page draws a narrative with the reader its save was proven against.

`checked_save()` refuses a narrative Turva's reader cannot display, so the
hazard and mitigation pages draw the narrative with that same reader,
`render_document()`, rather than a second one in the browser (TH-001,
TH-003). Every test runs the real API and a real Git repository.
"""

from __future__ import annotations

import pytest

from app.api.tests.parts import kept, written
from app.api.tests.test_narrative_saves import HAZARD, MITIGATION, opened, patch, url
from app.api.tests.test_narrative_saves import file as file
from app.api.tests.test_narrative_saves import owner as owner
from app.api.tests.test_safety_documents import commit_change
from app.api.tests.test_safety_files import make_user
from app.safetyfiles import document_saves
from app.safetyfiles.documents import render_document
from app.safetyfiles.models import Visibility
from app.safetyfiles.narratives import stored_narrative

pytestmark = pytest.mark.django_db

#: A part with a list, a link to another of the file's documents and a callout.
LINKED = "See the [plan](../clinical-risk-management-plan.md) before release."
CALLOUT = '!!! warning "Fictional check"\n    Check each reading twice.'


def raw_texts(nodes: list[dict]) -> list[str]:
    """The text of every code sample, which is how a page shows a locked part."""
    return [
        "".join(child.get("text", "") for child in node.get("children") or [])
        for node in nodes_of_type(nodes, "element")
        if node["tag"] == "code"
    ]


def nodes_of_type(nodes: list[dict], kind: str) -> list[dict]:
    """Every node of one type, at any depth."""
    found = []
    for node in nodes:
        if node.get("type") == kind:
            found.append(node)
        found += nodes_of_type(node.get("children") or [], kind)

    return found


def draw_callouts(file) -> None:
    """Give the file the settings of a site made before 21 December 2026, which draw callouts."""
    path = file.repository_path / "mkdocs.yml"
    settings = path.read_text(encoding="utf-8")
    commit_change(
        file,
        "mkdocs.yml",
        settings.replace(
            "markdown_extensions:\n", "markdown_extensions:\n  - admonition\n  - pymdownx.details\n"
        ),
    )


def words_of(nodes: list[dict]) -> str:
    """Every word of a reading, in order."""
    return "".join(node.get("text", "") + words_of(node.get("children") or []) for node in nodes)


def test_the_page_is_sent_the_reading_the_save_proved(client, owner, file, monkeypatch):
    draw_callouts(file)
    client.force_login(owner)
    first, second, third = opened(client, file)["narrative"]["blocks"]
    proved = []
    real = document_saves.render_document

    def spy(source: str, source_path: str, **settings: bool) -> dict:
        reading = real(source, source_path, **settings)
        proved.append(reading)

        return reading

    monkeypatch.setattr(document_saves, "render_document", spy)

    saved = patch(client, file, [kept(first), written(LINKED), kept(third), written(CALLOUT)])
    assert saved.status_code == 200, saved.content
    monkeypatch.undo()

    reading = opened(client, file)["narrative_reading"]

    assert reading == {"available": True, **proved[-1]}
    assert nodes_of_type(reading["blocks"], "document")[0]["document"] == "risk-management-plan"
    # Nobody can make a callout in the editor, so it is locked, and the page
    # shows it only as its raw text, never drawn.
    assert nodes_of_type(reading["blocks"], "admonition") == []
    assert CALLOUT in raw_texts(reading["blocks"])


def test_a_new_files_callout_is_the_words_typed(client, owner, file):
    # A new file's site draws no callout, so `!!! warning` is words, which
    # a person can edit, and the page draws them as words too.
    client.force_login(owner)
    first, second, third = opened(client, file)["narrative"]["blocks"]

    saved = patch(
        client, file, [kept(first), kept(second), kept(third), written(CALLOUT, callouts=False)]
    )
    assert saved.status_code == 200, saved.content

    detail = opened(client, file)
    reading = detail["narrative_reading"]

    assert detail["narrative"]["callouts"] is False
    assert detail["narrative"]["blocks"][-1]["editable"] is True
    assert raw_texts(reading["blocks"]) == []
    assert nodes_of_type(reading["blocks"], "admonition") == []
    # A browser folds the line break and indent into one space, as the site does.
    shown = " ".join(words_of(reading["blocks"]).split())
    assert '!!! warning "Fictional check" Check each reading twice.' in shown


def test_the_reading_resolves_links_from_the_records_own_page(client, owner, file):
    client.force_login(owner)
    repository = file.repository()
    hazard = repository.hazard("HAZ-001")
    path = str(repository.path_for(hazard)).removeprefix("docs/")

    reading = opened(client, file)["narrative_reading"]

    assert reading == {"available": True, **render_document(stored_narrative(hazard.body), path)}


def test_a_reader_who_cannot_edit_is_sent_the_reading_too(client, file):
    file.visibility = Visibility.PUBLIC
    file.save()
    client.force_login(make_user("reader@riverbank.example.nhs.uk"))

    detail = opened(client, file)

    assert detail["narrative"] is None
    assert detail["narrative_reading"]["available"] is True
    assert detail["narrative_reading"]["blocks"]


def test_a_mitigations_page_is_sent_its_reading(client, owner, file):
    client.force_login(owner)
    created = client.post(
        url(file, "mitigation"),
        {
            **MITIGATION,
            "expected_head": file.repository().head_sha,
            "narrative": [written(LINKED)],
        },
        content_type="application/json",
    )
    assert created.status_code == 201, created.content

    reading = opened(client, file, "mitigation", "MIT-001")["narrative_reading"]

    assert reading["available"] is True
    assert nodes_of_type(reading["blocks"], "document")[0]["document"] == "risk-management-plan"


def test_an_image_is_shown_as_its_raw_text_never_fetched(client, owner, file):
    repository = file.repository()
    path = repository.path_for(repository.hazard("HAZ-001"))
    source = (file.repository_path / path).read_text(encoding="utf-8")
    commit_change(file, path, source + "\n![A fictional chart](chart.png)\n")
    client.force_login(owner)

    reading = opened(client, file)["narrative_reading"]

    # Nobody can add an image in the editor, so its part is locked.
    assert reading["available"] is True
    assert "![A fictional chart](chart.png)" in raw_texts(reading["blocks"])
    assert reading["unsupported"] == 0


def test_formatting_the_reader_cannot_show_is_given_as_its_raw_text(client, owner, file):
    repository = file.repository()
    path = repository.path_for(repository.hazard("HAZ-001"))
    source = (file.repository_path / path).read_text(encoding="utf-8")
    commit_change(file, path, source + '\n<div style="color: red">Fictional kept text</div>\n')
    client.force_login(owner)

    reading = opened(client, file)["narrative_reading"]

    # The rest of the narrative is drawn; the raw HTML part, which nobody
    # can make in the editor, is shown only as its raw text.
    assert reading["available"] is True
    assert '<div style="color: red">Fictional kept text</div>' in raw_texts(reading["blocks"])
    assert not [
        node for node in nodes_of_type(reading["blocks"], "element") if node["tag"] == "div"
    ]


def test_a_hazard_with_no_narrative_is_sent_an_empty_reading(client, owner, file):
    client.force_login(owner)
    created = client.post(
        url(file),
        {**HAZARD, "expected_head": file.repository().head_sha},
        content_type="application/json",
    )
    assert created.status_code == 201, created.content

    reading = opened(client, file, identifier="HAZ-002")["narrative_reading"]

    assert reading == {"available": True, "blocks": [], "unsupported": 0}
