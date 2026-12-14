"""TH-010: pictures of the supplier's PDF pages, for the reading pages' frame.

Only someone who may download the original may see them, since they are the
same document. Each page is drawn as a fresh PNG in a sealed worker, so the
PDF itself never reaches the browser this way, and a failing worker says so
without passing on its output.
"""

from __future__ import annotations

import io
import subprocess
from pathlib import Path

import pytest
from django.test import Client
from PIL import Image

from app.api.tests.test_organisations import appoint
from app.api.tests.test_organisations import team_context as team_context
from app.api.tests.test_sources import PDF, adopted, head, upload, url
from app.api.tests.test_sources import owner_client as owner_client
from app.api.tests.test_sources import uploaded as uploaded
from app.safetyfiles import sources as services
from app.safetyfiles.models import Visibility

pytestmark = pytest.mark.django_db

__all__ = ["adopted", "owner_client", "team_context", "uploaded"]


def pages(client, context, version=None):
    return client.get(
        url("source-document-pages", context, source_id="SRC-001"),
        {"version": head(context) if version is None else version},
    )


def page(client, context, number, version=None):
    return client.get(
        url("source-document-page", context, source_id="SRC-001", number=number),
        {"version": head(context) if version is None else version},
    )


@pytest.fixture
def a_pdf(adopted, owner_client):
    response = upload(owner_client, adopted, PDF)
    assert response.status_code == 201, response.content
    return response.json()


class TestThePages:
    def test_a_team_member_sees_each_page_s_size(self, adopted, owner_client, a_pdf):
        response = pages(owner_client, adopted)

        assert response.status_code == 200, response.content
        assert response["Cache-Control"] == "private, no-store"
        assert response.json() == {"pages": [{"number": 1, "width": 842.0, "height": 595.0}]}

    def test_a_page_is_drawn_as_a_png_and_never_shown_inline_as_a_page(
        self, adopted, owner_client, a_pdf
    ):
        response = page(owner_client, adopted, 1)

        assert response.status_code == 200
        assert response["Content-Type"] == "image/png"
        assert response["X-Content-Type-Options"] == "nosniff"
        assert response["Content-Security-Policy"] == "default-src 'none'; sandbox"
        assert response["Cache-Control"] == "private, no-store"
        assert Image.open(io.BytesIO(response.content)).format == "PNG"

    def test_a_page_the_document_does_not_have_is_not_found(self, adopted, owner_client, a_pdf):
        response = page(owner_client, adopted, 2)
        assert response.status_code == 404
        assert response.json()["detail"] == "The document has no such page."

    def test_a_word_document_is_not_drawn_as_pages(self, adopted, owner_client, uploaded):
        response = pages(owner_client, adopted)
        assert response.status_code == 400
        assert "PDF only" in str(response.json())

    def test_a_version_must_be_a_full_recorded_commit(self, adopted, owner_client, a_pdf):
        assert pages(owner_client, adopted, version="abc").status_code == 400


RUN = subprocess.run


def on_the_worker(monkeypatch, fake):
    """Replace the page worker's run with `fake`, leaving every other command, such as Git's."""

    def run(command, **options):
        if "app.safetyfiles.page_worker" in command:
            return fake(command, **options)
        return RUN(command, **options)

    monkeypatch.setattr(services.subprocess, "run", run)


class TestTheWorker:
    """The worker runs sealed, and its failures are Turva's own messages."""

    def test_nothing_of_the_app_s_is_passed_to_the_worker(
        self, adopted, owner_client, a_pdf, monkeypatch
    ):
        seen = {}

        def watch(command, **options):
            seen.update(options["env"])
            return RUN(command, **options)

        on_the_worker(monkeypatch, watch)
        monkeypatch.setenv("DJANGO_SECRET_KEY", "a fictional secret")
        monkeypatch.setenv("DATABASE_URL", "postgres://fictional")

        assert page(owner_client, adopted, 1).status_code == 200
        assert set(seen) == {"PATH", "HOME", "LANG"}

    def test_a_worker_that_runs_out_of_time_is_reported_not_passed_on(
        self, adopted, owner_client, a_pdf, monkeypatch
    ):
        def too_slow(command, **options):
            raise subprocess.TimeoutExpired(command, options["timeout"])

        on_the_worker(monkeypatch, too_slow)

        response = page(owner_client, adopted, 1)

        assert response.status_code == 503
        assert response.json() == {"detail": "Drawing this page of the PDF took too long."}

    def test_a_worker_that_dies_is_reported_without_its_output(
        self, adopted, owner_client, a_pdf, monkeypatch
    ):
        def dies(command, **options):
            raise subprocess.CalledProcessError(
                -9, command, output="", stderr="Traceback: private detail"
            )

        on_the_worker(monkeypatch, dies)

        response = pages(owner_client, adopted)

        assert response.status_code == 503
        assert b"private detail" not in response.content

    def test_a_refusal_carries_the_worker_s_reason(self, adopted, owner_client, a_pdf, monkeypatch):
        def refuses(command, **options):
            raise subprocess.CalledProcessError(
                2, command, output='{"detail": "The PDF could not be read."}'
            )

        on_the_worker(monkeypatch, refuses)

        response = page(owner_client, adopted, 1)

        assert response.status_code == 400
        assert "The PDF could not be read." in str(response.json())

    def test_page_sizes_the_worker_garbled_are_not_passed_on(
        self, adopted, owner_client, a_pdf, monkeypatch
    ):
        def garbles(command, **options):
            output = command[command.index("app.safetyfiles.page_worker") + 2]
            Path(output).write_text('[{"number": 1, "width": "<script>"}]', encoding="utf-8")
            return subprocess.CompletedProcess(command, 0, "", "")

        on_the_worker(monkeypatch, garbles)

        response = pages(owner_client, adopted)

        assert response.status_code == 503
        assert b"script" not in response.content


class TestWhoMaySeeThem:
    """The same rule as downloading the original: a current member of the file's team."""

    @pytest.fixture(params=["admin", "unnamed", "ended"])
    def refused(self, request, adopted, a_pdf):
        if request.param == "ended":
            colleague = adopted["members"][1]
            appoint(adopted["organisation"], adopted["admin"], colleague, is_cso=False)
            user = adopted["colleague"]
        else:
            user = adopted[request.param]
        client = Client()
        client.force_login(user)
        return client

    def test_they_cannot_see_the_pages(self, adopted, refused):
        assert pages(refused, adopted).status_code in {403, 404}

    def test_they_cannot_see_a_page(self, adopted, refused):
        response = page(refused, adopted, 1)
        assert response.status_code in {403, 404}
        assert not response.content.startswith(b"\x89PNG")

    def test_a_public_file_s_readers_never_see_them(self, adopted, a_pdf):
        adopted["file"].visibility = Visibility.PUBLIC
        adopted["file"].save(update_fields=["visibility"])
        reader = Client()
        reader.force_login(adopted["unnamed"])

        assert pages(reader, adopted).status_code == 403
        assert page(reader, adopted, 1).status_code == 403

    def test_someone_signed_out_never_sees_them(self, adopted, a_pdf):
        assert page(Client(), adopted, 1).status_code in {401, 403, 404}
