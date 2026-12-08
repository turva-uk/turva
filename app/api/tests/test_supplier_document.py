"""TH-010: the supplier's whole Word document, as Turva read it, for the reading pages.

Only someone who may download the original may see it, since it is the same
document. It comes as text in typed pieces, and each picture is redrawn as a
fresh PNG, so nothing of the supplier's file reaches the browser as it was.
"""

from __future__ import annotations

import io

import docx
import pytest
from django.test import Client
from PIL import Image

from app.api.tests.test_organisations import appoint
from app.api.tests.test_organisations import team_context as team_context
from app.api.tests.test_sources import PDF, adopted, change_original, head, upload, url
from app.api.tests.test_sources import owner_client as owner_client
from app.api.tests.test_sources import uploaded as uploaded
from app.safetyfiles.models import Visibility

pytestmark = pytest.mark.django_db

__all__ = ["adopted", "owner_client", "team_context", "uploaded"]


def walk(client, context, source_id="SRC-001", version=None):
    return client.get(
        url("source-document", context, source_id=source_id),
        {"version": head(context) if version is None else version},
    )


def picture(client, context, number, version=None):
    return client.get(
        url("source-document-picture", context, source_id="SRC-001", number=number),
        {"version": head(context) if version is None else version},
    )


def with_a_picture() -> bytes:
    document = docx.Document()
    document.add_heading("Hazard log", level=1)
    drawn = io.BytesIO()
    Image.new("RGB", (30, 20), "blue").save(drawn, format="JPEG")
    document.add_picture(io.BytesIO(drawn.getvalue()))
    table = document.add_table(rows=2, cols=2)
    for (row, column), text in {
        (0, 0): "Ref",
        (0, 1): "Hazard",
        (1, 0): "H-01",
        (1, 1): "Wrong patient record displayed",
    }.items():
        table.cell(row, column).text = text
    output = io.BytesIO()
    document.save(output)
    return output.getvalue()


@pytest.fixture
def pictured(adopted, owner_client):
    response = upload(owner_client, adopted, with_a_picture())
    assert response.status_code == 201, response.content
    return response.json()


class TestTheDocument:
    def test_a_team_member_sees_the_whole_document_as_typed_pieces(
        self, adopted, owner_client, uploaded
    ):
        response = walk(owner_client, adopted)

        assert response.status_code == 200, response.content
        assert response["Cache-Control"] == "private, no-store"
        document = response.json()["document"]
        assert document["walk_version"] == 1
        tables = [block for block in document["blocks"] if block["kind"] == "table"]
        assert tables[0]["number"] == 1
        first_cell = tables[0]["rows"][1]["cells"][0]["paragraphs"][0]["pieces"][0]
        assert first_cell == {"text": "H-01", "bold": False, "italic": False}

    def test_an_older_version_shows_the_document_it_recorded(self, adopted, owner_client, uploaded):
        opened = uploaded["head_sha"]
        assert upload(owner_client, adopted, PDF, supplier_version="3.2").status_code == 201
        assert walk(owner_client, adopted, version=opened).status_code == 200
        assert walk(owner_client, adopted, "SRC-002", version=opened).status_code == 400

    @pytest.mark.parametrize("version", ["", "HEAD", "a" * 39, "a" * 40])
    def test_a_version_must_be_a_full_recorded_commit(
        self, adopted, owner_client, uploaded, version
    ):
        assert walk(owner_client, adopted, version=version).status_code == 400

    def test_a_pdf_is_not_shown_this_way_yet(self, adopted, owner_client):
        assert upload(owner_client, adopted, PDF).status_code == 201
        response = walk(owner_client, adopted)
        assert response.status_code == 400
        assert "PDF" in response.json()["non_field_errors"][0]

    def test_rejected_case_7_a_changed_original_is_not_shown(self, adopted, owner_client, uploaded):
        change_original(adopted, b"altered")
        assert walk(owner_client, adopted).status_code == 503

    def test_an_unknown_source_is_not_found(self, adopted, owner_client, uploaded):
        assert walk(owner_client, adopted, "SRC-0001").status_code == 404


class TestPictures:
    def test_a_picture_is_redrawn_as_a_png_and_never_shown_inline_as_a_page(
        self, adopted, owner_client, pictured
    ):
        response = picture(owner_client, adopted, 1)

        assert response.status_code == 200
        assert response["Content-Type"] == "image/png"
        assert response.content.startswith(b"\x89PNG")
        assert response["X-Content-Type-Options"] == "nosniff"
        assert response["Content-Security-Policy"] == "default-src 'none'; sandbox"
        assert response["Cache-Control"] == "private, no-store"

    def test_the_walk_names_the_picture_with_its_size(self, adopted, owner_client, pictured):
        blocks = walk(owner_client, adopted).json()["document"]["blocks"]
        pieces = [
            piece for block in blocks if block["kind"] == "paragraph" for piece in block["pieces"]
        ]
        # Its size on the page: 30 by 20 pixels at the JPEG's 72 dots an inch.
        assert {"picture": 1, "width": 40, "height": 27} in pieces

    def test_a_picture_that_is_not_there_is_refused(self, adopted, owner_client, pictured):
        assert picture(owner_client, adopted, 2).status_code == 400


class TestWhoMaySeeIt:
    """The same rule as downloading the original: a current member of the file's team."""

    @pytest.fixture(params=["admin", "unnamed", "ended"])
    def refused(self, request, adopted, pictured):
        if request.param == "ended":
            colleague = adopted["members"][1]
            appoint(adopted["organisation"], adopted["admin"], colleague, is_cso=False)
            user = adopted["colleague"]
        else:
            user = adopted[request.param]
        client = Client()
        client.force_login(user)
        return client

    def test_they_cannot_see_the_document(self, adopted, refused):
        response = walk(refused, adopted)
        assert response.status_code in {403, 404}
        assert b"Hazard log" not in response.content

    def test_they_cannot_see_a_picture(self, adopted, refused):
        response = picture(refused, adopted, 1)
        assert response.status_code in {403, 404}
        assert not response.content.startswith(b"\x89PNG")

    def test_a_public_file_s_readers_never_see_it(self, adopted, pictured):
        adopted["file"].visibility = Visibility.PUBLIC
        adopted["file"].save(update_fields=["visibility"])
        reader = Client()
        reader.force_login(adopted["unnamed"])

        assert walk(reader, adopted).status_code == 403
        assert picture(reader, adopted, 1).status_code == 403

    def test_someone_signed_out_never_sees_it(self, adopted, pictured):
        assert walk(Client(), adopted).status_code in {401, 403, 404}
