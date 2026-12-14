"""#260: a hazard's or a mitigation's narrative is saved part by part, or refused loudly.

A narrative is proven on the server exactly as a safety document is
(TH-001, TH-003). Every test runs the real path: the API, the shared
service, `checked_save()` and a real Git repository. A refused save must
leave the repository exactly as it was, so each refusal checks no commit
was made.
"""

from __future__ import annotations

import pytest
from django.urls import reverse

from app.api.tests.test_safety_document_saves import kept, with_older_site, written
from app.api.tests.test_safety_documents import commit_change
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.api.tests.test_sources import adopted as adopted
from app.api.tests.test_sources import head as source_head
from app.api.tests.test_sources import owner_client as owner_client
from app.api.tests.test_sources import team_context as team_context
from app.api.tests.test_sources import uploaded as uploaded
from app.api.tests.test_supplier_decisions import decide, in_cso_words
from app.api.tests.test_supplier_decisions import read as read
from app.safetyfiles.models import Visibility
from app.safetyfiles.narratives import stored_narrative
from app.safetyfiles.services import save_hazard

pytestmark = pytest.mark.django_db

HAZARD = {
    "title": "Fictional reading not escalated",
    "owner": "responsible@riverbank.example.nhs.uk",
    "cause": "The daily review is missed.",
    "effect": "The review is delayed.",
    "harm": "Avoidable harm from delayed treatment.",
    "status": "open",
    "initial": {"severity": 4, "likelihood": 3},
    "residual": {"severity": 4, "likelihood": 1},
    "justification": "Fictional daily review and safety-netting.",
}

MITIGATION = {
    "title": "Fictional daily safety-netting",
    "owner": "responsible@riverbank.example.nhs.uk",
    "control_type": "procedural",
    "status": "proposed",
    "hazards": ["HAZ-001"],
    "evidence": "A fictional test report.\n",
}

NARRATIVE = "## Notes\n\nFictional test only.\n\n- First check\n- Second check\n"

#: A written part Turva refuses: a changed part may not hold an image.
REFUSED = "![A fictional chart](chart.png)"


@pytest.fixture
def owner():
    return make_user("owner@riverbank.example.nhs.uk")


@pytest.fixture
def file(owner):
    """A file holding HAZ-001, with a narrative of three parts."""
    file = a_safety_file(owner)
    save_hazard(
        file, owner, {**HAZARD, "body": NARRATIVE}, expected_head=file.repository().head_sha
    )

    return file


def url(file, kind="hazard", identifier=None):
    name = f"v1:{kind}-detail" if identifier else f"v1:{kind}-list"
    key = {f"{kind}_id": identifier} if identifier else {}

    return reverse(name, kwargs={"slug": file.slug, **key})


def opened(client, file, kind="hazard", identifier="HAZ-001") -> dict:
    response = client.get(url(file, kind, identifier))
    assert response.status_code == 200, response.content

    return response.json()


def patch(client, file, narrative, *, kind="hazard", identifier="HAZ-001", **values):
    return client.patch(
        url(file, kind, identifier),
        {"expected_head": file.repository().head_sha, "narrative": narrative, **values},
        content_type="application/json",
    )


def assert_refused(response, file, before: str, *, entries: list[int]):
    assert response.status_code == 422, response.content
    assert response.json()["detail"].startswith("Nothing was saved")
    assert response.json()["entries"] == entries
    assert file.repository().head_sha == before
    assert file.repository().is_clean


def test_an_editor_is_sent_the_narratives_parts(client, owner, file):
    client.force_login(owner)

    narrative = opened(client, file)["narrative"]

    assert narrative["unavailable"] is None
    assert [block["text"] for block in narrative["blocks"]] == [
        "## Notes",
        "Fictional test only.",
        "- First check\n- Second check",
    ]


def test_a_reader_is_sent_no_parts(client, file):
    file.visibility = Visibility.PUBLIC
    file.save()
    client.force_login(make_user("reader@riverbank.example.nhs.uk"))

    detail = opened(client, file)

    assert detail["can_edit"] is False
    assert detail["narrative"] is None


def test_a_changed_part_is_saved_and_the_parts_left_alone_come_from_git(client, owner, file):
    client.force_login(owner)
    first, _, third = opened(client, file)["narrative"]["blocks"]

    response = patch(client, file, [kept(first), written("Changed fictional note."), kept(third)])

    assert response.status_code == 200, response.content
    assert file.repository().hazard("HAZ-001").body == (
        "## Notes\n\nChanged fictional note.\n\n- First check\n- Second check\n"
    )
    assert file.repository().is_clean


def test_a_refused_hazard_narrative_saves_nothing(client, owner, file):
    client.force_login(owner)
    first, _, third = opened(client, file)["narrative"]["blocks"]
    before = file.repository().head_sha

    response = patch(client, file, [kept(first), written(REFUSED), kept(third)], title="Renamed")

    assert_refused(response, file, before, entries=[1])
    assert file.repository().hazard("HAZ-001").title == HAZARD["title"]


def test_a_part_sent_as_left_alone_must_show_what_is_stored(client, owner, file):
    """An edit wrongly sent as kept cannot vanish: what the editor showed is checked."""
    client.force_login(owner)
    first, second, third = opened(client, file)["narrative"]["blocks"]
    before = file.repository().head_sha
    claimed = {**kept(second), "structure": written("Something else entirely.")["structure"]}

    response = patch(client, file, [kept(first), claimed, kept(third)])

    assert_refused(response, file, before, entries=[1])


def test_a_save_that_leaves_the_narrative_out_keeps_it(client, owner, file):
    client.force_login(owner)

    response = client.patch(
        url(file, identifier="HAZ-001"),
        {"expected_head": file.repository().head_sha, "title": "Renamed fictional hazard"},
        content_type="application/json",
    )

    assert response.status_code == 200, response.content
    assert file.repository().hazard("HAZ-001").body == NARRATIVE


def test_the_narrative_is_sent_as_parts_or_as_text_never_both(client, owner, file):
    client.force_login(owner)
    before = file.repository().head_sha

    response = patch(client, file, [written("Fictional.")], body="Fictional.\n")

    assert response.status_code == 400
    assert "narrative" in response.json()
    assert file.repository().head_sha == before


def test_an_empty_list_empties_the_narrative(client, owner, file):
    client.force_login(owner)

    response = patch(client, file, [])

    assert response.status_code == 200, response.content
    assert file.repository().hazard("HAZ-001").body == ""


def test_a_new_hazards_narrative_is_proven(client, owner, file):
    client.force_login(owner)
    before = file.repository().head_sha

    refused = client.post(
        url(file),
        {**HAZARD, "expected_head": before, "narrative": [written(REFUSED)]},
        content_type="application/json",
    )
    assert_refused(refused, file, before, entries=[0])

    created = client.post(
        url(file),
        {**HAZARD, "expected_head": before, "narrative": [written("A fictional note.")]},
        content_type="application/json",
    )
    assert created.status_code == 201, created.content
    assert file.repository().hazard("HAZ-002").body == "A fictional note.\n"


def test_a_mitigations_narrative_is_proven(client, owner, file):
    client.force_login(owner)
    head = file.repository().head_sha
    created = client.post(
        url(file, "mitigation"),
        {**MITIGATION, "expected_head": head, "narrative": [written("First fictional note.")]},
        content_type="application/json",
    )
    assert created.status_code == 201, created.content
    (part,) = opened(client, file, "mitigation", "MIT-001")["narrative"]["blocks"]
    before = file.repository().head_sha

    refused = patch(
        client, file, [kept(part), written(REFUSED)], kind="mitigation", identifier="MIT-001"
    )
    assert_refused(refused, file, before, entries=[1])

    saved = patch(
        client,
        file,
        [kept(part), written("Second fictional note.")],
        kind="mitigation",
        identifier="MIT-001",
    )
    assert saved.status_code == 200, saved.content
    assert file.repository().mitigation("MIT-001").body == (
        "First fictional note.\n\nSecond fictional note.\n"
    )


def test_a_narrative_the_site_reads_whole_cannot_be_edited(client, owner, file):
    """A footnote in the middle stops the site's reading dividing into parts."""
    with_older_site(file)
    repository = file.repository()
    path = repository.path_for(repository.hazard("HAZ-001"))
    source = (file.repository_path / path).read_text(encoding="utf-8")
    commit_change(
        file, path, source + "\nA fictional claim.[^1]\n\n[^1]: A fictional footnote.\n\nMore.\n"
    )
    client.force_login(owner)

    narrative = opened(client, file)["narrative"]

    assert narrative["blocks"] is None
    assert narrative["unavailable"].startswith("This narrative is arranged as a whole")

    before = file.repository().head_sha
    response = patch(client, file, [written("A replacement.")])
    assert response.status_code == 422, response.content
    assert file.repository().head_sha == before


def test_blank_lines_at_a_narratives_edges_are_its_stored_form():
    assert stored_narrative("\n\nFictional.\n\n\n") == "Fictional.\n"
    assert stored_narrative("\n\n") == ""
    assert stored_narrative("") == ""


def test_a_promoted_hazards_narrative_is_proven(owner_client, read):
    before = source_head(read)

    refused = decide(
        owner_client,
        read,
        item="C-001",
        decision="promoted",
        new_hazard=in_cso_words(read, narrative=[written(REFUSED)]),
    )
    assert refused.status_code == 422, refused.content
    assert refused.json()["detail"].startswith("Nothing was saved")
    assert source_head(read) == before

    promoted = decide(
        owner_client,
        read,
        item="C-001",
        decision="promoted",
        new_hazard=in_cso_words(read, narrative=[written("The CSO's fictional note.")]),
    )
    assert promoted.status_code == 201, promoted.content
    hazard = read["file"].repository().hazard(promoted.json()["hazard"]["id"])
    assert hazard.body == "The CSO's fictional note.\n"
