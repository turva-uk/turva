"""R10: save a safety document part by part, or refuse loudly (TH-001, TH-003, TH-004, TH-005).

Every test runs the real path: the API, the shared service, the checks,
and a real Git repository. A save that is refused must leave the
repository exactly as it was, so each refusal checks that no commit was
made.
"""

from __future__ import annotations

import hashlib

import pytest
import yaml
from django.test import Client
from django.urls import reverse

from app.api.tests.parts import kept, written
from app.api.tests.test_organisations import adopt, appoint
from app.api.tests.test_organisations import team_context as team_context
from app.api.tests.test_safety_documents import commit_change
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.safetyfiles import blocks, services
from app.safetyfiles.documents import structure_of
from app.safetyfiles.models import Visibility
from app.safetyfiles.normal_form import normalised
from app.safetyfiles.pdf_contract import STRICT_EXTENSIONS
from safety_file import git
from safety_file.errors import DocumentIntegrityError, DocumentReadBackError

pytestmark = pytest.mark.django_db


@pytest.fixture
def owner():
    return make_user("cso@riverbank.example.nhs.uk", first="Fictional", last="Officer")


@pytest.fixture
def file(owner):
    return a_safety_file(owner)


def url(file, key="overview"):
    return reverse("v1:safety-document", kwargs={"slug": file.slug, "key": key})


def opened(client, file, key="overview") -> dict:
    response = client.get(url(file, key))
    assert response.status_code == 200, response.content

    return response.json()


def markdown(text: str) -> dict:
    return {"text": text, "markdown": True}


def save(client, file, entries, *, key="overview", head=None, headers=None, **extra):
    return client.put(
        url(file, key),
        {"entries": entries, "expected_head": head or file.repository().head_sha, **extra},
        content_type="application/json",
        headers=headers or {},
    )


def stored(file, path="docs/index.md") -> bytes:
    return git.blob_bytes(
        file.repository_path,
        git.run(["rev-parse", f"HEAD:{path}"], cwd=file.repository_path).strip(),
    )


def with_document(file, text: str | bytes, path="docs/index.md") -> str:
    """Commit a document of the test's own, and return the new version."""
    return commit_change(file, path, text)


def with_older_site(file) -> str:
    """Give the file the website settings an older safety file has.

    They name no Markdown extensions, so the site reads with Zensical's
    defaults, which turn "1/2" into a fraction and hide attribute lists.
    """
    settings = yaml.safe_load(stored(file, "mkdocs.yml"))
    settings.pop("markdown_extensions")

    return commit_change(file, "mkdocs.yml", yaml.safe_dump(settings, sort_keys=False))


def with_strict_site(file) -> str:
    """Give the file the website settings a safety file made before 18 December 2026 has.

    They name the strict extensions alone, so the site shows no underline or
    strikethrough, and neither does Turva.
    """
    settings = yaml.safe_load(stored(file, "mkdocs.yml"))
    settings["markdown_extensions"] = list(STRICT_EXTENSIONS)

    return commit_change(file, "mkdocs.yml", yaml.safe_dump(settings, sort_keys=False))


def marked(text: str) -> dict:
    """A changed part an editor showed with underline and strikethrough."""
    return {"text": text, "structure": normalised(structure_of(text, marks=True))}


def assert_refused(response, file, before: str, *, status=422, entries=None, says=None):
    assert response.status_code == status, response.content
    assert file.repository().head_sha == before
    assert file.repository().is_clean
    if status == 422:
        assert response.json()["detail"].startswith("Nothing was saved")
        if entries is not None:
            assert response.json()["entries"] == entries
        if says is not None:
            assert says in response.json()["detail"]


class TestSaving:
    def test_a_save_commits_the_spliced_bytes_under_the_acting_person(self, client, owner, file):
        with_document(file, "# Overview\r\n\r\nFirst.\r\n\r\nSecond, untouched.  \r\n")
        client.force_login(owner)
        document = opened(client, file)
        first_heading, paragraph, untouched = document["blocks"]

        response = save(
            client,
            file,
            [kept(first_heading), written("First, edited."), kept(untouched)],
            head=document["head_sha"],
        )

        assert response.status_code == 200, response.content
        assert stored(file) == b"# Overview\r\n\r\nFirst, edited.\r\n\r\nSecond, untouched.  \r\n"
        commit = file.repository().history("docs/index.md", limit=1)[0]
        assert commit.author_email == owner.email
        assert commit.author_name == "Fictional Officer"
        assert commit.subject.startswith("docs(overview): update ")
        assert response.json()["head_sha"] == file.repository().head_sha
        assert response.json()["blocks"][1]["text"] == "First, edited."

    def test_a_save_with_every_part_kept_commits_nothing(self, client, owner, file):
        client.force_login(owner)
        document = opened(client, file, "risk-management-plan")
        before = file.repository().head_sha

        response = save(
            client,
            file,
            [kept(block) for block in document["blocks"]],
            key="risk-management-plan",
        )

        assert response.status_code == 200
        assert file.repository().head_sha == before

    def test_a_new_part_and_a_deleted_part_are_both_saved(self, client, owner, file):
        with_document(file, "One.\n\nTwo.\n\nThree.\n")
        client.force_login(owner)
        one, _two, three = opened(client, file)["blocks"]

        response = save(client, file, [kept(one), kept(three), written("Four.")])

        assert response.status_code == 200, response.content
        assert stored(file) == b"One.\n\nThree.\n\nFour.\n"

    def test_a_part_written_as_markdown_is_saved_without_a_structure(self, client, owner, file):
        # Content tabs have no formatted form in the editor, so are locked.
        with_document(file, 'One.\n\n=== "Tab"\n    Old.\n')
        client.force_login(owner)
        one, note = opened(client, file)["blocks"]
        assert not note["editable"]

        response = save(client, file, [kept(one), markdown("!!! warning\n    New.")])

        assert response.status_code == 200, response.content
        assert stored(file) == b"One.\n\n!!! warning\n    New.\n"

    def test_a_part_kept_beside_a_byte_order_mark_and_no_final_line_ending_stays(
        self, client, owner, file
    ):
        with_document(file, "﻿One.\n\nTwo.".encode())
        client.force_login(owner)
        one, two = opened(client, file)["blocks"]

        response = save(client, file, [written("Uno."), kept(two)])

        assert response.status_code == 200, response.content
        assert stored(file) == "﻿Uno.\n\nTwo.".encode()

    def test_a_kept_invisible_character_already_held_is_saved(self, client, owner, file):
        with_document(file, "Joined​word.\n\nOther.\n")
        client.force_login(owner)
        joined, other = opened(client, file)["blocks"]

        response = save(client, file, [written("Joined​word, edited."), kept(other)])

        assert response.status_code == 200, response.content

    def test_every_part_a_template_opens_with_can_be_changed_and_saved(self, client, owner, file):
        """One change to each editable part of each template document, saved for real."""
        client.force_login(owner)

        for key in ("overview", "risk-management-plan", "safety-case-report"):
            document = opened(client, file, key)
            editable = [
                block
                for block in document["blocks"]
                if block["editable"] and block["kind"] in {"paragraph", "heading"}
            ]
            assert editable, key
            target = editable[-1]
            text = f"{target['text']} Edited."
            entries = [
                written(text) if block is target else kept(block) for block in document["blocks"]
            ]

            response = save(client, file, entries, key=key, head=document["head_sha"])

            assert response.status_code == 200, (key, response.content)


class TestKeptParts:
    def test_a_kept_part_with_the_wrong_hash_is_refused(self, client, owner, file):
        client.force_login(owner)
        blocks = opened(client, file)["blocks"]
        before = file.repository().head_sha
        entries = [kept(block) for block in blocks]
        entries[1]["hash"] = hashlib.sha256(b"something else").hexdigest()

        assert_refused(
            save(client, file, entries), file, before, entries=[1], says="not the part stored"
        )

    def test_a_kept_part_that_shows_something_else_is_refused(self, client, owner, file):
        """An edit the browser wrongly called kept would otherwise vanish without a word."""
        with_document(file, "Take 5 mg daily.\n\nOther.\n")
        client.force_login(owner)
        dose, other = opened(client, file)["blocks"]
        before = file.repository().head_sha
        edited = {**kept(dose), "structure": normalised(structure_of("Take 50 mg daily."))}

        assert_refused(
            save(client, file, [edited, kept(other)]),
            file,
            before,
            entries=[0],
            says="does not show what is stored",
        )

    @pytest.mark.parametrize(
        "ids",
        [
            pytest.param([0, 9], id="unknown"),
            pytest.param([0, 0], id="repeated"),
            pytest.param([1, 0], id="out of order"),
        ],
    )
    def test_kept_ids_must_exist_ascend_and_not_repeat(self, client, owner, file, ids):
        with_document(file, "One.\n\nTwo.\n")
        client.force_login(owner)
        blocks = opened(client, file)["blocks"]
        before = file.repository().head_sha
        entries = [
            {"kept": identifier, "hash": blocks[min(identifier, 1)]["sha256"]} for identifier in ids
        ]

        assert_refused(save(client, file, entries), file, before, entries=[1])


def test_the_page_says_whether_the_site_shows_underline_and_strikethrough(client, owner, file):
    client.force_login(owner)

    assert opened(client, file)["document"]["marks"] is True

    with_strict_site(file)

    assert opened(client, file)["document"]["marks"] is False


class TestChangedParts:
    def test_a_part_that_would_not_read_as_shown_is_refused(self, client, owner, file):
        """Two spaces nest a list for the editor's dialect, never for Turva's readers."""
        with_document(file, "One.\n")
        client.force_login(owner)
        before = file.repository().head_sha

        response = save(client, file, [written("- a\n  - b", shown="- a\n    - b")])

        assert_refused(response, file, before, entries=[0], says="as you see it")

    def test_a_new_link_definition_that_retargets_a_kept_link_is_refused(self, client, owner, file):
        with_document(file, "See [the plan][plan].\n\n[plan]: https://example.org/plan\n")
        client.force_login(owner)
        link, definition = opened(client, file)["blocks"]
        before = file.repository().head_sha

        response = save(
            client,
            file,
            [kept(link), kept(definition), markdown("[plan]: https://example.org/elsewhere")],
        )

        assert_refused(
            response, file, before, entries=[0], says="alter how a part you did not edit reads"
        )

    @pytest.mark.parametrize(
        ("document", "text"),
        [
            pytest.param("One.\n\n- b\n", "- a", id="two lists"),
            pytest.param("One.\n\n> Two.\n", "> One.", id="two quotes"),
        ],
    )
    def test_a_changed_part_that_would_join_the_next_one_is_refused(
        self, client, owner, file, document, text
    ):
        with_document(file, document)
        client.force_login(owner)
        _one, second = opened(client, file)["blocks"]
        before = file.repository().head_sha

        response = save(client, file, [written(text), kept(second)])

        # The kept part is checked first: it no longer starts a block of its own.
        assert_refused(response, file, before, entries=[1], says="would join the part next to it")

    @pytest.mark.parametrize(
        ("text", "named"),
        [
            pytest.param('<script>alert("x")</script>', "HTML", id="a script"),
            pytest.param('<iframe src="https://example.org"></iframe>', "HTML", id="an iframe"),
            pytest.param('<p onclick="alert(1)">Click.</p>', "HTML", id="an event attribute"),
            pytest.param(
                "[Click](javascript:alert(1))",
                "an address Turva does not follow",
                id="a javascript link",
            ),
            pytest.param(
                "[Data](data:text/html,hi)", "an address Turva does not follow", id="a data link"
            ),
            pytest.param("![Chart](https://example.org/chart.png)", "an image", id="an image"),
        ],
    )
    def test_a_changed_part_holding_what_turva_does_not_show_is_refused(
        self, client, owner, file, text, named
    ):
        with_document(file, "One.\n")
        client.force_login(owner)
        before = file.repository().head_sha

        response = save(client, file, [markdown(text)])

        assert_refused(response, file, before, entries=[0])
        assert named in response.json()["detail"]

    def test_a_site_attribute_is_refused_where_the_files_website_reads_one(
        self, client, owner, file
    ):
        with_older_site(file)
        with_document(file, "One.\n")
        client.force_login(owner)
        before = file.repository().head_sha

        response = save(
            client, file, [markdown("[Plan](https://example.org/plan){: onclick=alert(1) }")]
        )

        assert_refused(response, file, before, entries=[0], says="HTML")

    @pytest.mark.parametrize(
        "typed",
        [
            "(c) 2026 Turva --> see page 3, dose +/- 1 mg",
            "Take 1/2 a tablet with the 1st dose.",
            "Costs $5 to $10, ==marked== and H~2~O, see https://example.org",
        ],
    )
    def test_text_a_strict_website_shows_as_typed_is_saved(self, client, owner, file, typed):
        """A new safety file's website reads as the PDF does, changing nothing typed."""
        with_document(file, "One.\n")
        client.force_login(owner)

        response = save(client, file, [written(typed)])

        assert response.status_code == 200, response.content
        assert stored(file) == f"{typed}\n".encode()

    def test_text_an_older_website_would_change_is_refused(self, client, owner, file):
        with_older_site(file)
        with_document(file, "One.\n")
        client.force_login(owner)
        before = file.repository().head_sha

        response = save(client, file, [written("Take 1/2 a tablet with the 1st dose.")])

        assert_refused(response, file, before, entries=[0], says="would not be shown everywhere")

    @pytest.mark.parametrize(
        "typed",
        [
            "Approved by the board\n\\{: .hidden }",
            "## Scope \\{#scope}",
            "Approved by the **board**\\{: .hidden }",
            "Dear \\{\\{ name }},",
        ],
    )
    def test_curly_brackets_the_editor_escapes_are_saved_on_an_older_website(
        self, client, owner, file, typed
    ):
        """The editor writes each `{` typed as `\\{`, which even the older settings show as typed."""
        with_older_site(file)
        with_document(file, "One.\n")
        client.force_login(owner)

        response = save(client, file, [written(typed)])

        assert response.status_code == 200, response.content
        assert stored(file) == f"{typed}\n".encode()

    @pytest.mark.parametrize("older_site", [False, True])
    def test_a_tilde_the_editor_writes_as_a_reference_is_saved(
        self, client, owner, file, older_site
    ):
        """The editor writes each `~` typed as `&#126;`, which every reader shows as a tilde."""
        if older_site:
            with_older_site(file)
        with_document(file, "One.\n")
        client.force_login(owner)

        typed = "&#126;small&#126; and Room 7&#126;8"
        response = save(client, file, [written(typed, shown="~small~ and Room 7~8")])

        assert response.status_code == 200, response.content
        assert stored(file) == f"{typed}\n".encode()

    def test_a_tilde_after_a_backslash_is_refused_where_the_site_shows_no_strikethrough(
        self, client, owner, file
    ):
        """Python-Markdown has no escape for `~`, so `\\~` keeps its backslash in Turva."""
        with_strict_site(file)
        with_document(file, "One.\n")
        client.force_login(owner)
        before = file.repository().head_sha

        response = save(client, file, [written("\\~small\\~", shown="~small~")])

        assert_refused(response, file, before, entries=[0], says="would not be shown everywhere")

    def test_a_tilde_after_a_backslash_is_saved_where_the_site_shows_strikethrough(
        self, client, owner, file
    ):
        """There the add-on reads `\\~` as a tilde, in Turva and on the site alike."""
        with_document(file, "One.\n")
        client.force_login(owner)

        response = save(client, file, [written("\\~\\~small\\~\\~", shown="~~small~~")])

        assert response.status_code == 200, response.content
        assert stored(file) == b"\\~\\~small\\~\\~\n"

    @pytest.mark.parametrize("typed", ["^^Checked^^ twice.", "~~Checked~~ twice."])
    def test_underline_and_strikethrough_are_saved_where_the_site_shows_them(
        self, client, owner, file, typed
    ):
        with_document(file, "One.\n")
        client.force_login(owner)

        response = save(client, file, [marked(typed)])

        assert response.status_code == 200, response.content
        assert stored(file) == f"{typed}\n".encode()

    @pytest.mark.parametrize("typed", ["^^Checked^^ twice.", "~~Checked~~ twice."])
    def test_underline_and_strikethrough_are_refused_where_the_site_shows_them_as_typed(
        self, client, owner, file, typed
    ):
        with_strict_site(file)
        with_document(file, "One.\n")
        client.force_login(owner)
        before = file.repository().head_sha

        response = save(client, file, [marked(typed)])

        assert_refused(response, file, before, entries=[0], says="would not be shown everywhere")

    def test_styling_in_curly_brackets_is_refused_where_an_older_website_hides_it(
        self, client, owner, file
    ):
        with_older_site(file)
        with_document(file, "One.\n")
        client.force_login(owner)
        before = file.repository().head_sha

        response = save(client, file, [markdown("Approved by the board\n{: .hidden }")])

        assert_refused(response, file, before, entries=[0])

    @pytest.mark.parametrize(
        "site_settings",
        [
            pytest.param(
                "site_name: x\nmarkdown_extensions: [pymdownx.smartsymbols]\n",
                id="another extension",
            ),
            pytest.param(
                "site_name: x\nmarkdown_extensions:\n  - admonition\n  - pymdownx.details\n"
                "  - pymdownx.superfences\n  - tables\n  - toc:\n      permalink: true\n",
                id="an option",
            ),
            pytest.param("site_name: [unclosed\n", id="settings that do not read"),
        ],
    )
    def test_a_file_whose_website_settings_turva_cannot_check_is_not_edited(
        self, client, owner, file, site_settings
    ):
        commit_change(file, "mkdocs.yml", site_settings)
        client.force_login(owner)
        document = opened(client, file)
        before = file.repository().head_sha

        assert document["blocks"] is None
        assert "safety file's settings" in document["editing_unavailable"]
        assert_refused(
            save(client, file, [written("New.")]),
            file,
            before,
            entries=[],
            says="safety file's settings",
        )

    def test_a_document_with_too_many_parts_is_too_large_to_open(
        self, client, owner, file, monkeypatch
    ):
        monkeypatch.setattr(blocks, "MAX_BLOCKS", 1)
        client.force_login(owner)

        document = opened(client, file)

        assert document["blocks"] is None
        assert document["editing_unavailable"] == (
            "This file is too large for Turva to open. Ask an administrator to look at the "
            "safety file."
        )

    def test_a_document_turva_cannot_divide_says_so_not_that_it_is_too_large(
        self, client, owner, file, monkeypatch
    ):
        def cannot_divide(*args: object, **kwargs: object) -> None:
            raise DocumentIntegrityError("The document's blocks leave a gap or overlap.")

        monkeypatch.setattr("app.safetyfiles.editing.open_blocks", cannot_divide)
        client.force_login(owner)

        document = opened(client, file)

        assert document["blocks"] is None
        assert document["editing_unavailable"].startswith(
            "Turva cannot divide this document into parts it can check"
        )
        assert "too large" not in document["editing_unavailable"]

    @pytest.mark.parametrize(
        "locked",
        [
            pytest.param('<script>alert("x")</script>', id="a script"),
            pytest.param("![Chart](https://example.org/chart.png)", id="an image"),
        ],
    )
    def test_what_turva_does_not_show_in_a_kept_locked_part_is_left_alone(
        self, client, owner, file, locked
    ):
        """It was stored before, and comes from Git, not from the browser."""
        with_document(file, f"One.\n\n{locked}\n")
        client.force_login(owner)
        _one, block = opened(client, file)["blocks"]
        assert not block["editable"]

        response = save(client, file, [written("Uno."), kept(block)])

        assert response.status_code == 200, response.content
        assert stored(file) == f"Uno.\n\n{locked}\n".encode()

    def test_relative_links_to_the_files_own_pages_are_saved(self, client, owner, file):
        client.force_login(owner)
        before = file.repository().head_sha

        response = save(client, file, [written("See [the hazard log](hazards/index.md).")])

        assert response.status_code == 200, response.content
        assert file.repository().head_sha != before

    @pytest.mark.parametrize(
        ("character", "named"),
        [
            pytest.param("\u200b", "zero-width space", id="zero-width space"),
            pytest.param("\u202e", "right-to-left override", id="text-direction override"),
        ],
    )
    def test_a_changed_part_that_gains_an_invisible_character_is_refused_and_named(
        self, client, owner, file, character, named
    ):
        with_document(file, "Take 5 mg daily.\n")
        client.force_login(owner)
        before = file.repository().head_sha

        response = save(client, file, [written(f"Take 5{character} mg daily.")])

        assert_refused(response, file, before, entries=[0])
        assert named in response.json()["detail"]

    @pytest.mark.parametrize(
        "entry",
        [
            pytest.param(markdown("Bad \x00 byte."), id="a NUL as Markdown"),
            pytest.param(written("Bad \x00 byte."), id="a NUL as formatted text"),
            pytest.param(markdown("   "), id="no text"),
        ],
    )
    def test_text_that_cannot_be_stored_is_refused(self, client, owner, file, entry):
        client.force_login(owner)
        before = file.repository().head_sha

        assert_refused(save(client, file, [entry]), file, before, entries=[0])

    def test_a_document_turva_could_not_display_is_refused(self, client, owner, file):
        """A part written as Markdown is still read the way Turva displays it."""
        client.force_login(owner)
        before = file.repository().head_sha

        response = save(client, file, [markdown("<custom-tag>Text.</custom-tag>")])

        assert_refused(response, file, before)

    def test_a_document_too_large_to_check_is_refused(self, client, owner, file):
        client.force_login(owner)
        before = file.repository().head_sha
        big = "Words. " * 40_000

        response = save(client, file, [markdown(big), markdown(big)])

        assert_refused(response, file, before)


class TestRequests:
    @pytest.mark.parametrize(
        "entry",
        [
            pytest.param({"kept": 0}, id="a kept part with no hash"),
            pytest.param({"kept": True, "hash": "0" * 64}, id="a true id"),
            pytest.param({"kept": "0", "hash": "0" * 64}, id="an id as text"),
            pytest.param({"kept": 0, "hash": "A" * 64}, id="an upper-case hash"),
            pytest.param({"text": "Text."}, id="a written part that shows nothing"),
            pytest.param({"text": "Text.", "markdown": False}, id="markdown false"),
            pytest.param({"text": "Text.", "structure": None}, id="a null structure"),
            pytest.param({"text": "Text.", "structure": [], "markdown": True}, id="both"),
            pytest.param({"text": "Text.", "structure": [], "extra": 1}, id="an unknown field"),
            pytest.param({"text": 5, "markdown": True}, id="text that is not text"),
            pytest.param({"text": "x" * (512 * 1024 + 1), "markdown": True}, id="oversize"),
            pytest.param("Text.", id="not an object"),
        ],
    )
    def test_a_malformed_part_is_refused(self, client, owner, file, entry):
        client.force_login(owner)
        before = file.repository().head_sha

        assert_refused(save(client, file, [entry]), file, before, status=400)

    def test_a_structure_deeper_than_turva_reads_is_refused(self, client, owner, file):
        client.force_login(owner)
        before = file.repository().head_sha
        deep: list = []
        for _ in range(200):
            deep = [{"type": "quote", "children": deep}]

        assert_refused(
            save(client, file, [{"text": "Text.", "structure": deep}]), file, before, status=400
        )

    def test_the_opened_version_and_the_parts_are_required(self, client, owner, file):
        client.force_login(owner)
        before = file.repository().head_sha
        response = client.put(url(file), {"entries": []}, content_type="application/json")

        assert_refused(response, file, before, status=400)
        assert_refused(
            client.put(url(file), {"expected_head": before}, content_type="application/json"),
            file,
            before,
            status=400,
        )
        assert_refused(save(client, file, [], extra="x"), file, before, status=400)

    def test_a_stale_version_is_refused(self, client, owner, file):
        client.force_login(owner)
        stale = opened(client, file)["head_sha"]
        with_document(file, "Someone else's change.\n")
        before = file.repository().head_sha

        response = save(client, file, [written("Mine.")], head=stale)

        assert_refused(response, file, before, status=409)

    def test_the_hazard_log_cannot_be_saved(self, client, owner, file):
        client.force_login(owner)
        before = file.repository().head_sha
        document = opened(client, file, "hazard-log")

        assert document["blocks"] is None
        assert "hazard log" in document["editing_unavailable"]
        assert_refused(
            save(client, file, [markdown("# Replaced")], key="hazard-log"),
            file,
            before,
            status=400,
        )

    def test_a_document_the_site_reads_whole_is_not_offered_for_editing(self, client, owner, file):
        """A footnote in the middle stops the site's reading dividing into parts."""
        with_older_site(file)
        with_document(file, "A claim.[^1]\n\n[^1]: The source.\n\nOld.\n")
        client.force_login(owner)
        document = opened(client, file)
        before = file.repository().head_sha

        assert document["blocks"] is None
        assert "arranged as a whole" in document["editing_unavailable"]
        assert_refused(
            save(client, file, [written("New.")]),
            file,
            before,
            entries=[],
            says="arranged as a whole",
        )

    def test_an_unknown_or_path_like_key_is_not_found(self, client, owner, file):
        client.force_login(owner)
        before = file.repository().head_sha

        assert_refused(save(client, file, [], key="mkdocs"), file, before, status=404)
        for path in ("..%2Fmkdocs.yml", "docs%2Findex.md", "index.md"):
            response = client.put(
                f"/api/v1/safety-files/{file.slug}/documents/{path}/",
                {"entries": [], "expected_head": before},
                content_type="application/json",
            )
            assert_refused(response, file, before, status=404)

    def test_a_save_needs_the_csrf_token(self, owner, file):
        strict = Client(enforce_csrf_checks=True)
        strict.force_login(owner)
        before = file.repository().head_sha

        assert_refused(save(strict, file, [written("Mine.")]), file, before, status=403)

        strict.get(reverse("v1:session"))
        response = save(
            strict,
            file,
            [written("Mine.")],
            headers={"X-CSRFToken": strict.cookies["csrftoken"].value},
        )
        assert response.status_code == 200, response.content

    def test_a_commit_that_reads_back_differently_says_a_version_was_saved(
        self, client, owner, file, monkeypatch
    ):
        client.force_login(owner)

        def read_back_wrongly(*args, **kwargs):
            raise DocumentReadBackError("Stored differently.", commit="a" * 40)

        monkeypatch.setattr(
            "safety_file.repository.SafetyFileRepository.save_document", read_back_wrongly
        )
        response = save(client, file, [written("Mine.")])

        assert response.status_code == 503
        assert response.json()["commit"] == "a" * 40
        assert "Nothing was saved" not in response.json()["detail"]
        assert "saved a new version" in response.json()["detail"]


class TestWhoMaySave:
    def test_only_an_editor_is_given_the_parts(self, client, owner, file):
        file.visibility = Visibility.PUBLIC
        file.save()
        client.force_login(owner)
        mine = opened(client, file)
        reader = make_user("reader@riverbank.example.nhs.uk")
        client.force_login(reader)
        theirs = opened(client, file)

        assert mine["can_edit"] is True
        assert mine["blocks"] and mine["editing_unavailable"] is None
        assert theirs["can_edit"] is False
        assert theirs["blocks"] is None and theirs["editing_unavailable"] is None

    def test_a_reader_of_a_public_file_cannot_save(self, client, owner, file):
        file.visibility = Visibility.PUBLIC
        file.save()
        client.force_login(make_user("reader@riverbank.example.nhs.uk"))
        before = file.repository().head_sha

        assert_refused(save(client, file, [written("Mine.")]), file, before, status=403)

    def test_a_signed_out_or_unconfirmed_person_cannot_save(self, client, file):
        before = file.repository().head_sha

        assert_refused(save(client, file, [written("Mine.")]), file, before, status=403)
        client.force_login(make_user("unconfirmed@riverbank.example.nhs.uk", verified=False))
        assert_refused(save(client, file, [written("Mine.")]), file, before, status=403)

    def test_an_organisation_administrator_off_the_file_team_cannot_save(
        self, client, team_context
    ):
        adopt(team_context)
        file = team_context["file"]
        client.force_login(team_context["admin"])
        before = file.repository().head_sha

        response = save(client, file, [written("Mine.")])

        assert_refused(response, file, before, status=404)

    def test_an_appointment_withdrawn_before_the_save_stops_it(self, client, team_context):
        """Access follows the appointment, so the file is no longer even visible."""
        adopt(team_context)
        file, colleague = team_context["file"], team_context["colleague"]
        client.force_login(colleague)
        document = opened(client, file)
        appoint(
            team_context["organisation"],
            team_context["admin"],
            team_context["members"][1],
            is_cso=False,
        )
        before = file.repository().head_sha

        response = save(client, file, [written("Mine.")], head=document["head_sha"])

        assert_refused(response, file, before, status=404)

    def test_an_appointment_withdrawn_during_the_save_stops_it_under_the_lock(
        self, client, team_context, monkeypatch
    ):
        """The service checks again once it holds the lock, so a race cannot slip through."""
        adopt(team_context)
        file, colleague = team_context["file"], team_context["colleague"]
        client.force_login(colleague)
        document = opened(client, file)
        original = services.edit_evidence

        def withdraw_then_edit(*args, **kwargs):
            appoint(
                team_context["organisation"],
                team_context["admin"],
                team_context["members"][1],
                is_cso=False,
            )
            return original(*args, **kwargs)

        monkeypatch.setattr(services, "edit_evidence", withdraw_then_edit)
        before = file.repository().head_sha

        response = save(client, file, [written("Mine.")], head=document["head_sha"])

        assert_refused(response, file, before, status=403)
