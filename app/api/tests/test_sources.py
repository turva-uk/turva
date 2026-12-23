"""TH-010: supplier sources through the API, and who may reach the original.

Rejected case 4 from `specifications/supplier-input-storage.md`: administration
is not evidence authority. The documents are the fictional ones the storage
layer's tests use.
"""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from django.core.files.uploadedfile import InMemoryUploadedFile, SimpleUploadedFile
from django.test import Client
from django.urls import reverse

import safety_file as storage_layer
from app.api.tests.test_organisations import adopt, appoint
from app.api.tests.test_organisations import team_context as team_context
from app.safetyfiles.models import Visibility
from safety_file import git
from safety_file.repository import SafetyFileRepository
from safety_file.tests.scanners import FakeScanner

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


def change_original(context, data: bytes | None) -> None:
    """Change or remove SRC-001's committed original outside Turva, as a commit."""
    repository = context["file"].repository()
    path = repository.root / "sources/SRC-001/original.docx"
    if data is None:
        path.unlink()
    else:
        path.write_bytes(data)
    git.commit_all(
        repository.root,
        "an original changed outside Turva",
        author=storage_layer.Author(name="Fictional Intruder", email="intruder@example.org"),
    )


def download(client, context, source_id="SRC-001", version=None):
    return client.get(
        url("source-original", context, source_id=source_id),
        {"version": version or head(context)},
    )


class TestUpload:
    def test_the_first_upload_enables_sources_and_commits_the_original_with_its_record(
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
        assert sorted(changed) == [
            ".turva/manifest.yaml",
            "sources/SRC-001/original.docx",
            "sources/SRC-001/source.yaml",
        ]
        assert repository.history()[0].author_email == adopted["owner"].email
        assert repository.original("SRC-001") == WORD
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

    def test_a_reason_for_the_upload_is_no_longer_taken(self, adopted, owner_client):
        response = upload(owner_client, adopted, reason="For the release being deployed.")

        assert response.status_code == 400
        assert response.json()["reason"] == ["This field cannot be set."]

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

        # The dirty tree blocks reading: the team cannot be checked on it, so
        # its CSO is told the file is unavailable (decided 22 December 2026),
        # rather than shown it without its source.
        listing = owner_client.get(url("source-list", adopted))
        assert listing.status_code == 503
        assert listing.json()["detail"].startswith("This safety file cannot be read")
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
        change_original(adopted, WORD + b"altered")
        response = download(owner_client, adopted)
        assert response.status_code == 503
        assert response.content != WORD

    def test_a_missing_original_is_reported_not_hidden(self, adopted, owner_client, uploaded):
        change_original(adopted, None)
        response = download(owner_client, adopted)
        assert response.status_code == 503
        assert "inspect the file" in response.json()["detail"]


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

        change_original(adopted, None)

        listing = owner_client.get(url("source-list", adopted)).json()
        assert listing["sources"][0]["original_available"] is False
        detail = owner_client.get(url("source-detail", adopted, source_id="SRC-001")).json()
        assert detail["source"]["original_available"] is False


class TestReading:
    """Phase 8: Turva proposes a column map, the CSO confirms it, and the run is recorded."""

    def preview(self, client, context, **body):
        return client.post(
            url("extraction-preview", context, source_id="SRC-001"),
            body,
            content_type="application/json",
        )

    def record(self, client, context, column_map, **body):
        return client.post(
            url("extraction-list", context, source_id="SRC-001"),
            {"expected_head": head(context), "column_map": column_map, **body},
            content_type="application/json",
        )

    def test_a_preview_proposes_a_map_and_saves_nothing(self, adopted, owner_client, uploaded):
        before = head(adopted)
        response = self.preview(owner_client, adopted)

        assert response.status_code == 200, response.content
        run = response.json()["extraction"]
        assert run["column_map"]["title"] == 1
        assert run["counts"] == {"rows_seen": 3, "candidates": 2, "unreadable": 1}
        assert head(adopted) == before

    def test_the_cso_s_map_is_recorded_from_a_fresh_reading(self, adopted, owner_client, uploaded):
        proposed = self.preview(owner_client, adopted).json()["extraction"]["column_map"]
        corrected = {**proposed, "cause": 3, "effect": 2}

        response = self.record(owner_client, adopted, corrected)

        assert response.status_code == 201, response.content
        run = response.json()["extraction"]
        assert run["id"] == "EXT-001"
        assert run["column_map"] == corrected
        repository = adopted["file"].repository()
        assert repository.history()[0].author_email == adopted["owner"].email
        assert [r.id for r in repository.extractions("SRC-001")] == ["EXT-001"]

    def test_the_browser_cannot_send_the_rows(self, adopted, owner_client, uploaded):
        # Only the map: the rows are read again from the original, never taken from the client.
        proposed = self.preview(owner_client, adopted).json()["extraction"]
        response = self.record(owner_client, adopted, proposed["column_map"], candidates=[])
        assert response.status_code == 400

    def test_a_map_naming_a_missing_column_is_refused(self, adopted, owner_client, uploaded):
        response = self.record(owner_client, adopted, {"title": 40})
        assert response.status_code == 400
        assert "does not have" in str(response.json())

    def test_runs_are_listed_and_read_back_whole(self, adopted, owner_client, uploaded):
        proposed = self.preview(owner_client, adopted).json()["extraction"]["column_map"]
        self.record(owner_client, adopted, proposed)

        listing = owner_client.get(url("extraction-list", adopted, source_id="SRC-001")).json()
        assert [run["id"] for run in listing["extractions"]] == ["EXT-001"]
        assert "candidates" not in listing["extractions"][0]

        # The document's own page lists the same runs, by their counts.
        source = owner_client.get(url("source-detail", adopted, source_id="SRC-001")).json()
        assert source["extractions"] == listing["extractions"]

        detail = owner_client.get(
            url("extraction-detail", adopted, source_id="SRC-001", extraction_id="EXT-001")
        ).json()
        assert [item["id"] for item in detail["extraction"]["unreadable"]] == ["U-001"]
        assert detail["safety_file"]["slug"] == adopted["file"].slug
        assert detail["extraction"]["candidates"][0]["cells"][0] == "H-01"

    def test_a_stale_recording_is_refused(self, adopted, owner_client, uploaded):
        proposed = self.preview(owner_client, adopted).json()["extraction"]["column_map"]
        response = self.record(owner_client, adopted, proposed, expected_head="a" * 40)
        assert response.status_code == 409

    def test_a_missing_original_cannot_be_read(self, adopted, owner_client, uploaded):
        change_original(adopted, None)
        response = self.preview(owner_client, adopted)
        assert response.status_code == 503
        assert "inspect the file" in response.json()["detail"]

    @pytest.mark.parametrize("who", ["admin", "unnamed"])
    def test_rejected_case_4_others_cannot_read_or_record(self, adopted, uploaded, who):
        client = Client()
        client.force_login(adopted[who])
        assert self.preview(client, adopted).status_code in {403, 404}
        assert self.record(client, adopted, {"title": 1}).status_code in {403, 404}

    def test_a_public_file_s_reader_sees_runs_but_cannot_read_the_original(
        self, adopted, owner_client, uploaded
    ):
        proposed = self.preview(owner_client, adopted).json()["extraction"]["column_map"]
        self.record(owner_client, adopted, proposed)
        adopted["file"].visibility = Visibility.PUBLIC
        adopted["file"].save(update_fields=["visibility"])
        reader = Client()
        reader.force_login(adopted["unnamed"])

        detail = reader.get(
            url("extraction-detail", adopted, source_id="SRC-001", extraction_id="EXT-001")
        )
        assert detail.status_code == 200
        assert detail.json()["can_edit"] is False
        assert self.preview(reader, adopted).status_code == 403


class TestPhase8ReviewFindings:
    """A source that does not exist is not found, on every route, as other records are."""

    @pytest.mark.parametrize(
        ("name", "body"),
        [
            ("extraction-list", None),
            ("extraction-preview", {}),
            ("extraction-list", {"column_map": {"title": 1}, "expected_head": "head"}),
            ("source-withdraw", {"reason": "Not there.", "expected_head": "head"}),
        ],
    )
    def test_an_unknown_source_is_not_found(self, adopted, owner_client, uploaded, name, body):
        path = url(name, adopted, source_id="SRC-009")

        if body is None:
            response = owner_client.get(path)
        else:
            if body.get("expected_head") == "head":
                body = {**body, "expected_head": head(adopted)}
            response = owner_client.post(path, body, content_type="application/json")

        assert response.status_code == 404, response.content


class TestPhase12Findings:
    """Found while retaking user story 9 from the real pages."""

    def test_a_refused_first_upload_leaves_the_file_unchanged(self, adopted, owner_client):
        # Rejected cases 2 and 3: nothing is written. The layout upgrade made by
        # the first upload is part of that upload, so it is refused with it.
        before = head(adopted)
        legacy = (FIXTURES / "renamed-legacy.docx").read_bytes()

        response = upload(owner_client, adopted, legacy)

        assert response.status_code == 400, response.content
        assert head(adopted) == before
        assert not adopted["file"].repository().supports_sources

    def test_a_first_upload_superseding_nothing_leaves_the_file_unchanged(
        self, adopted, owner_client
    ):
        # Found in the Phase 12 review: any refusal after the layout upgrade
        # left the upgrade committed, not only a refused document.
        before = head(adopted)

        response = upload(owner_client, adopted, supersedes="SRC-009")

        assert response.status_code in {400, 404}, response.content
        assert head(adopted) == before
        assert not adopted["file"].repository().supports_sources


class TestMalwareScan:
    """TH-012: every upload is scanned before it is stored, and refused unless clean."""

    @pytest.fixture
    def scanner(self, monkeypatch):
        """Scan with whatever the test sets on the returned list's first item."""
        from app.safetyfiles import scanners

        chosen = [FakeScanner()]
        monkeypatch.setattr(scanners, "configured_scanner", lambda: chosen[0])
        return chosen

    def assert_nothing_written(self, context, before):
        repository = context["file"].repository()
        assert repository.head_sha == before
        assert not repository.supports_sources or repository.sources() == []

    def test_an_infected_upload_is_refused_and_nothing_is_written(
        self, adopted, owner_client, scanner
    ):
        scanner[0] = FakeScanner(signature="Fictional.Test.Signature")
        before = head(adopted)

        response = upload(owner_client, adopted)

        assert response.status_code == 400
        assert response.json()["refused_because"] == "malware-found"
        assert "Fictional.Test.Signature" in response.json()["file"][0]
        self.assert_nothing_written(adopted, before)

    def test_an_upload_the_scanner_cannot_check_is_refused(self, adopted, owner_client, scanner):
        scanner[0] = FakeScanner(unavailable="clamd at clamav:3310 did not answer")
        before = head(adopted)

        response = upload(owner_client, adopted)

        assert response.status_code == 400
        assert response.json()["refused_because"] == "scan-unavailable"
        assert "did not answer" not in response.json()["file"][0]
        self.assert_nothing_written(adopted, before)

    def test_production_without_a_scanner_refuses_every_upload(
        self, adopted, owner_client, scanner
    ):
        from app.safetyfiles.scanners import NoScanner

        scanner[0] = NoScanner()

        response = upload(owner_client, adopted)

        assert response.json()["refused_because"] == "scan-unavailable"

    def test_the_stand_in_catches_the_eicar_test_string(self, adopted, owner_client):
        from app.safetyfiles.scanners import EICAR

        # The stand-in looks for the string anywhere. A real clamd matches the
        # EICAR file itself, alone or inside a package, as Phase 6's CI job
        # shows.
        document = PDF.replace(b"%%EOF", b"%" + EICAR + b"\n%%EOF", 1)

        response = upload(owner_client, adopted, document)

        assert response.json()["refused_because"] == "malware-found"

    def test_the_scan_runs_before_any_lock_is_taken(self, adopted, owner_client, scanner):
        import fcntl

        lock = adopted["file"].repository().root / ".git" / "turva.lock"
        seen: list[bool] = []

        class Watching(FakeScanner):
            def scan(self, data):
                with lock.open("a+") as handle:
                    try:
                        fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                    except BlockingIOError:
                        seen.append(True)
                    else:
                        fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
                        seen.append(False)
                return super().scan(data)

        scanner[0] = Watching()

        assert upload(owner_client, adopted).status_code == 201
        assert seen == [False]

    def test_someone_who_cannot_edit_the_file_is_refused_before_any_scan(self, adopted, scanner):
        client = Client()
        client.force_login(adopted["admin"])

        response = upload(client, adopted)

        assert response.status_code in {403, 404}
        assert scanner[0].scanned == []


class TestDownloadRescan:
    """TH-012: an original is rescanned with current signatures before every download."""

    @pytest.fixture
    def scanner(self, monkeypatch):
        from app.safetyfiles import scanners

        chosen = [FakeScanner()]
        monkeypatch.setattr(scanners, "configured_scanner", lambda: chosen[0])
        return chosen

    def test_a_clean_original_is_rescanned_then_downloaded(
        self, adopted, owner_client, uploaded, scanner
    ):
        response = download(owner_client, adopted)

        assert response.status_code == 200
        assert response.content == WORD
        assert scanner[0].scanned == [WORD]

    def test_an_original_found_infected_is_not_downloaded(
        self, adopted, owner_client, uploaded, scanner
    ):
        scanner[0] = FakeScanner(signature="Fictional.Test.Signature")

        response = download(owner_client, adopted)

        assert response.status_code == 409
        assert response.json()["refused_because"] == "malware-found"
        assert "Fictional.Test.Signature" in response.json()["detail"]
        assert "Tell your administrator" in response.json()["detail"]
        assert WORD not in response.content

    def test_nothing_is_downloaded_while_the_scanner_cannot_answer(
        self, adopted, owner_client, uploaded, scanner
    ):
        scanner[0] = FakeScanner(unavailable="clamd at clamav:3310 did not answer")

        response = download(owner_client, adopted)

        assert response.status_code == 503
        assert response.json()["refused_because"] == "scan-unavailable"
        assert "Try again later" in response.json()["detail"]
        assert "did not answer" not in response.json()["detail"]

    def test_nothing_is_downloaded_while_the_signatures_are_out_of_date(
        self, adopted, owner_client, uploaded, scanner
    ):
        scanner[0] = FakeScanner(unavailable="Signatures 8 days old", stale=True)

        response = download(owner_client, adopted)

        assert response.status_code == 503
        assert "signatures are out of date" in response.json()["detail"]

    def test_the_reading_pages_are_not_rescanned(self, adopted, owner_client, uploaded, scanner):
        response = owner_client.get(
            url("source-document", adopted, source_id="SRC-001"), {"version": head(adopted)}
        )

        assert response.status_code == 200
        assert scanner[0].scanned == []

    def test_someone_who_may_not_download_is_refused_before_any_scan(
        self, adopted, uploaded, scanner
    ):
        client = Client()
        client.force_login(adopted["admin"])

        response = download(client, adopted)

        assert response.status_code in {403, 404}
        assert scanner[0].scanned == []
