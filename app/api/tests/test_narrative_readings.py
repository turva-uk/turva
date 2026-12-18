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


def nodes_of_type(nodes: list[dict], kind: str) -> list[dict]:
    """Every node of one type, at any depth."""
    found = []
    for node in nodes:
        if node.get("type") == kind:
            found.append(node)
        found += nodes_of_type(node.get("children") or [], kind)

    return found


def test_the_page_is_sent_the_reading_the_save_proved(client, owner, file, monkeypatch):
    client.force_login(owner)
    first, second, third = opened(client, file)["narrative"]["blocks"]
    proved = []
    real = document_saves.render_document

    def spy(source: str, source_path: str, *, marks: bool = False) -> dict:
        reading = real(source, source_path, marks=marks)
        proved.append(reading)

        return reading

    monkeypatch.setattr(document_saves, "render_document", spy)

    saved = patch(client, file, [kept(first), written(LINKED), kept(third), written(CALLOUT)])
    assert saved.status_code == 200, saved.content
    monkeypatch.undo()

    reading = opened(client, file)["narrative_reading"]

    assert reading == {"available": True, **proved[-1]}
    assert nodes_of_type(reading["blocks"], "document")[0]["document"] == "risk-management-plan"
    assert nodes_of_type(reading["blocks"], "admonition")[0]["title"] == "Fictional check"
    assert nodes_of_type(reading["blocks"], "element")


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


def test_what_the_reader_leaves_out_is_counted(client, owner, file):
    repository = file.repository()
    path = repository.path_for(repository.hazard("HAZ-001"))
    source = (file.repository_path / path).read_text(encoding="utf-8")
    commit_change(file, path, source + "\n![A fictional chart](chart.png)\n")
    client.force_login(owner)

    reading = opened(client, file)["narrative_reading"]

    assert reading["available"] is True
    assert reading["unsupported"] == 1


def test_formatting_the_reader_cannot_show_is_given_as_text_in_a_narratives_words(
    client, owner, file
):
    repository = file.repository()
    path = repository.path_for(repository.hazard("HAZ-001"))
    source = (file.repository_path / path).read_text(encoding="utf-8")
    commit_change(file, path, source + '\n<div style="color: red">Fictional kept text</div>\n')
    client.force_login(owner)
    stored = stored_narrative(file.repository().hazard("HAZ-001").body)

    reading = opened(client, file)["narrative_reading"]

    assert reading["available"] is False
    assert reading["reason"] == "unsupported-formatting"
    assert reading["message"].startswith("Turva cannot faithfully display this narrative's")
    assert reading["source"] == stored
    assert reading["blocks"] == []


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
