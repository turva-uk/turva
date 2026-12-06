"""TH-010: supplier sources through the API, and who may reach the original.

Rejected case 4 from `specifications/supplier-input-storage.md`: administration
is not evidence authority. The documents are the fictional ones the storage
layer's tests use.
"""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from django.core.files.storage import storages
from django.core.files.uploadedfile import InMemoryUploadedFile, SimpleUploadedFile
from django.test import Client
from django.urls import reverse

import safety_file as storage_layer
from app.api.tests.test_organisations import adopt, appoint
from app.api.tests.test_organisations import team_context as team_context
from app.safetyfiles.models import Visibility
from safety_file import git
from safety_file.repository import SafetyFileRepository

pytestmark = pytest.mark.django_db

FIXTURES = Path(storage_layer.__file__).resolve().parent / "tests" / "fixtures" / "supplier"
WORD = (FIXTURES / "example-dcb0129.docx").read_bytes()
PDF = (FIXTURES / "example-dcb0129.pdf").read_bytes()


def url(name, context, **extra):
    return reverse(f"v1:{name}", kwargs={"slug": context["file"].slug, **extra})


def head(context):
    return context["file"].repository().head_sha


def upload(client, context, data=WORD, **changes):
    values = {
        "expected_head": head(context),
        "file": SimpleUploadedFile("EXR CSCR v3.1 FINAL.docx", data),
        "title": "ExampleRecord clinical safety case report",
        "supplier": "Example Supplier Ltd (fictional)",
        "supplier_reference": "EXR-CSCR-0042",
        "supplier_version": "3.1",
        "supplier_date": "2026-05-01",
        "reason": "Supplier's DCB0129 for the release being deployed.",
        "no_patient_data": "true",
        **changes,
    }
    return client.post(url("source-list", context), values)


@pytest.fixture
def adopted(team_context):
    adopt(team_context)
    return team_context


@pytest.fixture
def owner_client(adopted):
    client = Client()
    client.force_login(adopted["owner"])
    return client


@pytest.fixture
def uploaded(adopted, owner_client):
    response = upload(owner_client, adopted)
    assert response.status_code == 201, response.content
    return response.json()


def download(client, context, source_id="SRC-001", version=None):
    return client.get(
        url("source-original", context, source_id=source_id),
        {"version": version or head(context)},
    )


class TestUpload:
    def test_the_first_upload_enables_sources_and_commits_only_the_record(
        self, adopted, owner_client
    ):
        before = head(adopted)
        response = upload(owner_client, adopted)

        assert response.status_code == 201, response.content
        source = response.json()["source"]
        assert source["id"] == "SRC-001"
        assert source["original"]["media_type"].endswith("wordprocessingml.document")
        repository = adopted["file"].repository()
        assert repository.manifest.schema_version == 3
        changed = git.run(["diff", "--name-only", before, "HEAD"], cwd=repository.root).split()
        assert sorted(changed) == [".turva/manifest.yaml", "sources/SRC-001/source.yaml"]
        assert repository.history()[0].author_email == adopted["owner"].email
        assert storages["supplier_originals"].exists(
            f"{source['original']['sha256'][:2]}/{source['original']['sha256']}"
        )
        assert response.json()["head_sha"] == repository.head_sha

    def test_the_no_patient_data_confirmation_is_required(self, adopted, owner_client):
        before = head(adopted)
        response = upload(owner_client, adopted, no_patient_data="false")
        assert response.status_code == 400
        assert "no patient data" in str(response.json())
        assert head(adopted) == before

    def test_an_unacceptable_document_is_refused_with_its_reason(self, adopted, owner_client):
        legacy = (FIXTURES / "renamed-legacy.docx").read_bytes()
        response = upload(owner_client, adopted, legacy)
        assert response.status_code == 400
        assert response.json()["refused_because"] == "legacy-format"

    def test_a_duplicate_names_the_existing_source(self, adopted, owner_client, uploaded):
        response = upload(owner_client, adopted, supplier_version="9")
        assert response.status_code == 409
        assert response.json()["existing"] == ["SRC-001"]

    def test_a_supplier_clash_asks_for_confirmation(self, adopted, owner_client, uploaded):
        response = upload(owner_client, adopted, PDF)
        assert response.status_code == 409
        assert response.json()["existing"] == ["SRC-001"]
        assert "confirm_clash" in response.json()
        confirmed = upload(owner_client, adopted, PDF, confirm_clash="true")
        assert confirmed.status_code == 201, confirmed.content

    def test_rejected_case_6_an_upload_against_an_older_version_is_refused(
        self, adopted, owner_client, uploaded
    ):
        response = upload(
            owner_client, adopted, PDF, supplier_version="3.2", expected_head="a" * 40
        )
        assert response.status_code == 409

    def test_a_file_without_a_team_is_refused(self, team_context):
        client = Client()
        client.force_login(team_context["owner"])
        response = upload(client, team_context)
        assert response.status_code == 400
        assert "file team" in str(response.json())

    def test_unknown_fields_are_refused(self, adopted, owner_client):
        response = upload(owner_client, adopted, media_type="application/pdf")
        assert response.status_code == 400

    def test_the_size_limit_is_set_per_installation(self, adopted, owner_client, settings):
        settings.SUPPLIER_UPLOAD_MAX_BYTES = len(WORD) - 1
        response = upload(owner_client, adopted)
        assert response.status_code == 400
        assert response.json()["refused_because"] == "too-large"

    def test_a_failed_commit_never_shows_a_source(self, adopted, owner_client, monkeypatch):
        def fail(*args, **kwargs):
            raise git.GitError(["commit"], 1, "fictional failure")

        repository = adopted["file"].repository()
        repository.enable_supplier_sources(git.Author("Fictional", "f@example.org"))
        monkeypatch.setattr(git, "commit_all", fail)
        assert upload(owner_client, adopted).status_code == 503
        monkeypatch.undo()

        # The dirty tree blocks reading: `visible_to` cannot establish access
        # on it, so the file is not found rather than shown without its source.
        listing = owner_client.get(url("source-list", adopted))
        assert listing.status_code == 404
        assert "SRC-001" not in listing.content.decode()


class TestWhatThePagesAreTold:
    """The safety file's page offers the upload straight away while there is
    nothing to list, and only to someone the upload would accept."""

    def detail(self, client, context):
        return client.get(reverse("v1:safety-file-detail", kwargs={"slug": context["file"].slug}))

    def test_a_team_file_with_no_documents_may_take_one(self, adopted, owner_client):
        assert self.detail(owner_client, adopted).json()["source_count"] == 0
        assert owner_client.get(url("source-list", adopted)).json()["can_upload"] is True

    def test_the_file_counts_its_documents(self, adopted, owner_client, uploaded):
        assert self.detail(owner_client, adopted).json()["source_count"] == 1

    def test_a_file_without_a_team_offers_no_upload(self, team_context):
        client = Client()
        client.force_login(team_context["owner"])

        listing = client.get(url("source-list", team_context)).json()

        assert listing["can_edit"] is True
        assert listing["can_upload"] is False
        assert self.detail(client, team_context).json()["source_count"] == 0

    def test_an_unreadable_record_leaves_the_count_unknown(
        self, adopted, owner_client, uploaded, monkeypatch
    ):
        """Never 0, which would offer an upload over a document that is there."""

        def unreadable(_repository):
            raise storage_layer.ValidationError("SRC-001 has no source.yaml")

        monkeypatch.setattr(SafetyFileRepository, "sources", unreadable)

        response = self.detail(owner_client, adopted)

        assert response.status_code == 200
        assert response.json()["source_count"] is None


class TestReadingAndWithdrawing:
    def test_the_list_and_detail_show_the_record(self, adopted, owner_client, uploaded):
        listing = owner_client.get(url("source-list", adopted)).json()
        assert [s["id"] for s in listing["sources"]] == ["SRC-001"]
        assert listing["can_edit"] is True
        detail = owner_client.get(url("source-detail", adopted, source_id="SRC-001")).json()
        assert detail["source"]["supplier_reference"] == "EXR-CSCR-0042"
        assert detail["history"][0]["author_email"] == adopted["owner"].email

    def test_a_file_without_sources_lists_none(self, adopted, owner_client):
        assert owner_client.get(url("source-list", adopted)).json()["sources"] == []

    @pytest.mark.parametrize("source_id", ["SRC-009", "SRC-1", "..", "SRC-001.yaml"])
    def test_an_unknown_source_is_not_found(self, adopted, owner_client, uploaded, source_id):
        response = owner_client.get(url("source-detail", adopted, source_id=source_id))
        assert response.status_code == 404

    def test_withdrawal_needs_a_reason_and_is_attributed(self, adopted, owner_client, uploaded):
        withdraw = url("source-withdraw", adopted, source_id="SRC-001")
        refused = owner_client.post(
            withdraw,
            {"expected_head": head(adopted), "reason": " "},
            content_type="application/json",
        )
        assert refused.status_code == 400
        response = owner_client.post(
            withdraw,
            {"expected_head": head(adopted), "reason": "Uploaded in error."},
            content_type="application/json",
        )
        assert response.status_code == 200, response.content
        assert response.json()["source"]["status"] == "withdrawn"


class TestDownload:
    def test_a_team_member_downloads_the_exact_bytes_as_an_attachment(
        self, adopted, owner_client, uploaded
    ):
        response = download(owner_client, adopted)
        assert response.status_code == 200, response.content
        assert response.content == WORD
        assert response["Content-Disposition"] == 'attachment; filename="SRC-001.docx"'
        assert response["X-Content-Type-Options"] == "nosniff"
        assert response["Cache-Control"] == "private, no-store"
        assert response["X-Turva-Original-SHA256"] == uploaded["source"]["original"]["sha256"]

    def test_the_collaborator_named_on_the_team_may_download(self, adopted, uploaded):
        client = Client()
        client.force_login(adopted["colleague"])
        assert download(client, adopted).status_code == 200

    def test_an_older_version_serves_the_original_it_recorded(
        self, adopted, owner_client, uploaded
    ):
        opened = uploaded["head_sha"]
        assert upload(owner_client, adopted, PDF, supplier_version="3.2").status_code == 201
        assert download(owner_client, adopted, version=opened).content == WORD
        assert download(owner_client, adopted, "SRC-002", version=opened).status_code == 400

    @pytest.mark.parametrize("version", ["", "HEAD", "a" * 39, "a" * 40])
    def test_a_version_must_be_a_full_recorded_commit(
        self, adopted, owner_client, uploaded, version
    ):
        response = owner_client.get(
            url("source-original", adopted, source_id="SRC-001"), {"version": version}
        )
        assert response.status_code == 400

    def test_rejected_case_7_a_changed_original_is_not_served(
        self, adopted, owner_client, uploaded
    ):
        sha = uploaded["source"]["original"]["sha256"]
        path = Path(storages["supplier_originals"].path(f"{sha[:2]}/{sha}"))
        path.write_bytes(WORD + b"altered")
        response = download(owner_client, adopted)
        assert response.status_code == 503
        assert response.content != WORD

    def test_a_missing_original_is_reported_not_hidden(self, adopted, owner_client, uploaded):
        sha = uploaded["source"]["original"]["sha256"]
        storages["supplier_originals"].delete(f"{sha[:2]}/{sha}")
        response = download(owner_client, adopted)
        assert response.status_code == 503
        assert "restore" in response.json()["detail"]


class TestRejectedCase4:
    """Administration, an unnamed appointment or an ended one is not evidence authority."""

    @pytest.fixture(params=["admin", "unnamed", "ended"])
    def refused(self, request, adopted, uploaded):
        if request.param == "ended":
            colleague = adopted["members"][1]
            appoint(adopted["organisation"], adopted["admin"], colleague, is_cso=False)
            user = adopted["colleague"]
        else:
            user = adopted[request.param]
        client = Client()
        client.force_login(user)
        return client

    def test_they_cannot_upload(self, adopted, refused):
        before = head(adopted)
        assert upload(refused, adopted, PDF, supplier_version="3.2").status_code in {403, 404}
        assert head(adopted) == before

    def test_they_cannot_withdraw(self, adopted, refused):
        response = refused.post(
            url("source-withdraw", adopted, source_id="SRC-001"),
            {"expected_head": head(adopted), "reason": "Not theirs to withdraw."},
            content_type="application/json",
        )
        assert response.status_code in {403, 404}
        assert adopted["file"].repository().source("SRC-001").status == "active"

    def test_they_cannot_download(self, adopted, refused):
        response = download(refused, adopted)
        assert response.status_code in {403, 404}
        assert response.content != WORD

    def test_a_public_file_shows_its_sources_but_never_the_original(self, adopted, uploaded):
        adopted["file"].visibility = Visibility.PUBLIC
        adopted["file"].save(update_fields=["visibility"])
        reader = Client()
        reader.force_login(adopted["unnamed"])
        assert reader.get(url("source-list", adopted)).json()["sources"][0]["id"] == "SRC-001"
        response = download(reader, adopted)
        assert response.status_code == 403
        assert response.content != WORD


class TestReviewFindings:
    """Found in the Phase 3 review."""

    def test_an_oversized_upload_is_refused_before_it_is_read(
        self, adopted, owner_client, settings, monkeypatch
    ):
        settings.SUPPLIER_UPLOAD_MAX_BYTES = len(WORD) - 1

        def never_read(self, *args, **kwargs):
            raise AssertionError("the whole upload was read before its size was checked")

        # The test client reads what it is given to build the request, so it
        # gets a plain stream; only the server's own upload object is watched.
        sent = io.BytesIO(WORD)
        sent.name = "EXR CSCR v3.1 FINAL.docx"
        monkeypatch.setattr(InMemoryUploadedFile, "read", never_read)
        response = upload(owner_client, adopted, file=sent)
        assert response.status_code == 400
        assert response.json()["refused_because"] == "too-large"

    def test_a_storage_failure_on_upload_is_not_called_a_missing_original(
        self, adopted, owner_client, monkeypatch
    ):
        def fail(*args, **kwargs):
            raise FileNotFoundError("fictional: the safety file folder is gone")

        monkeypatch.setattr("safety_file.repository.SafetyFileRepository.add_source", fail)
        response = upload(owner_client, adopted)
        assert response.status_code == 503
        assert "original" not in response.json()["detail"]
        assert "Do not assume" in response.json()["detail"]


class TestOriginalAvailability:
    def test_the_list_and_detail_say_whether_the_original_is_held(
        self, adopted, owner_client, uploaded
    ):
        listing = owner_client.get(url("source-list", adopted)).json()
        assert listing["sources"][0]["original_available"] is True

        sha = uploaded["source"]["original"]["sha256"]
        storages["supplier_originals"].delete(f"{sha[:2]}/{sha}")

        listing = owner_client.get(url("source-list", adopted)).json()
        assert listing["sources"][0]["original_available"] is False
        detail = owner_client.get(url("source-detail", adopted, source_id="SRC-001")).json()
        assert detail["source"]["original_available"] is False
