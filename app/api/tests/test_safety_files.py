"""Tests for the safety file endpoints.

The test that matters most is `test_create_writes_a_real_repository`. The whole
case for having an API at all rests on the HTTP layer calling the services
rather than the models, and a serializer that wrote an index row directly would
pass every other test in this file while producing a safety file that exists in
the database and nowhere on disk.
"""

from __future__ import annotations

import shutil

import pytest
import yaml
from django.urls import reverse

from app.accounts.models import User
from app.organisations.models import Membership, Organisation
from app.organisations.testing import ORGANISATION, appointed_organisation
from app.safetyfiles.access import creation_organisations
from app.safetyfiles.models import SafetyFile, Visibility
from app.safetyfiles.services import SafetyFileDetails, create_safety_file

pytestmark = pytest.mark.django_db

PASSWORD = "correct-horse-battery-7"  # nosec B105 - fictional account fixture.

PAYLOAD = {
    "name": "BP@Home remote blood pressure monitoring",
    "standard": "DCB0160",
    "intended_use": "Remote blood pressure monitoring for hypertension review.",
}


def make_user(email: str, *, verified: bool = True, first: str = "Anita", last: str = "Patel"):
    user = User.objects.create_user(
        email=email, password=PASSWORD, first_name=first, last_name=last
    )
    if verified:
        user.is_verified = True
        user.save(update_fields=["is_verified"])
    return user


@pytest.fixture
def cso(db):
    return make_user("a.patel@riverbank.example.nhs.uk")


@pytest.fixture
def other_cso(db):
    return make_user("j.okafor@riverbank.example.nhs.uk", first="Joseph", last="Okafor")


@pytest.fixture
def unverified(db):
    return make_user("s.whitlock@riverbank.example.nhs.uk", verified=False)


def a_safety_file(owner, organisation: Organisation | None = None, **overrides) -> SafetyFile:
    """A new safety file, created by `owner` in one of their organisations.

    Without an `organisation`, it is the first one the owner holds a current
    CSO appointment in, or a new appointment in the fictional default.
    """
    if organisation is None:
        choices = creation_organisations(owner)
        organisation = choices[0] if choices else appointed_organisation(owner)

    return create_safety_file(SafetyFileDetails(**{**PAYLOAD, **overrides}), owner, organisation)


def creating(user, organisation: str = ORGANISATION, **changes) -> dict[str, str]:
    """The create form's request: the payload, with `user` appointed in `organisation`."""
    chosen = appointed_organisation(user, organisation)

    return {**PAYLOAD, "organisation_id": str(chosen.pk), **changes}


class TestAccess:
    def test_listing_requires_sign_in(self, client):
        assert client.get(reverse("v1:safety-file-list")).status_code == 403

    def test_listing_requires_a_confirmed_email_address(self, client, unverified):
        """Attribution is the point, and an unconfirmed address cannot carry it.

        403 with a message rather than the template layer's redirect: an API
        client cannot be sent to a notice page.
        """
        client.force_login(unverified)
        response = client.get(reverse("v1:safety-file-list"))
        assert response.status_code == 403
        assert "Confirm your email address" in response.json()["detail"]

    def test_creating_requires_a_confirmed_email_address(self, client, unverified):
        client.force_login(unverified)
        response = client.post(
            reverse("v1:safety-file-list"), PAYLOAD, content_type="application/json"
        )
        assert response.status_code == 403
        assert SafetyFile.objects.count() == 0


class TestListing:
    def test_lists_the_users_own_files(self, client, cso):
        a_safety_file(cso)
        client.force_login(cso)
        body = client.get(reverse("v1:safety-file-list")).json()
        assert [f["name"] for f in body] == [PAYLOAD["name"]]

    def test_does_not_list_another_users_private_file(self, client, cso, other_cso):
        a_safety_file(other_cso, name="Confidential deployment")
        client.force_login(cso)
        assert client.get(reverse("v1:safety-file-list")).json() == []

    def test_lists_another_users_published_file(self, client, cso, other_cso):
        published = a_safety_file(other_cso, name="A published system")
        published.visibility = Visibility.PUBLIC
        published.save(update_fields=["visibility"])

        client.force_login(cso)
        body = client.get(reverse("v1:safety-file-list")).json()
        assert [f["name"] for f in body] == ["A published system"]

    def test_the_api_and_the_template_view_agree_on_who_sees_what(self, client, cso, other_cso):
        """Both call `visible_to`, which is why this can be asserted at all.

        It is checked rather than assumed because a permission rule expressed
        in two places is one that will eventually disagree with itself, and the
        disagreement would be silent.
        """
        a_safety_file(cso, name="Mine")
        a_safety_file(other_cso, name="Theirs")

        client.force_login(cso)
        from_api = {f["slug"] for f in client.get(reverse("v1:safety-file-list")).json()}
        html = client.get(reverse("safetyfiles:list")).content.decode()

        assert from_api == {"mine"}
        assert "Theirs" not in html


class TestCreating:
    def test_create_writes_a_real_repository(self, client, cso):
        """The API must call the service, not the model.

        `create_safety_file()` writes the Git repository *before* the index
        row. A serializer that created the row directly would leave an index
        entry for a safety file that was never written - which is the exact
        inversion of "Git is the system of record", and would look like working
        code. See ADR 0003.
        """
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"), creating(cso), content_type="application/json"
        )
        assert response.status_code == 201

        safety_file = SafetyFile.objects.get()
        assert safety_file.exists_on_disk, "the row exists but no repository was written"
        assert (safety_file.repository_path / ".turva" / "manifest.yaml").is_file()

    def test_the_repository_and_the_row_agree_on_identity(self, client, cso):
        client.force_login(cso)
        client.post(reverse("v1:safety-file-list"), creating(cso), content_type="application/json")

        safety_file = SafetyFile.objects.get()
        assert safety_file.repository().manifest.project_id == str(safety_file.id)

    def test_the_first_commit_is_attributed_to_the_creator(self, client, cso):
        client.force_login(cso)
        client.post(reverse("v1:safety-file-list"), creating(cso), content_type="application/json")

        commit = SafetyFile.objects.get().repository().history()[0]
        assert commit.author_name == "Anita Patel"
        assert commit.author_email == cso.email

    def test_ownership_comes_from_the_session_not_the_payload(self, client, cso, other_cso):
        client.force_login(cso)
        client.post(
            reverse("v1:safety-file-list"),
            creating(cso, owner=str(other_cso.pk)),
            content_type="application/json",
        )
        assert SafetyFile.objects.get().owner == cso

    def test_visibility_cannot_be_set_on_creation(self, client, cso):
        """Publishing is a governance decision, and the safe default for an
        unreviewed draft is not to publish it."""
        client.force_login(cso)
        client.post(
            reverse("v1:safety-file-list"),
            creating(cso, visibility="public"),
            content_type="application/json",
        )
        assert SafetyFile.objects.get().visibility == Visibility.PRIVATE

    def test_an_incomplete_payload_creates_nothing(self, client, cso):
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"),
            creating(cso, name=""),
            content_type="application/json",
        )
        assert response.status_code == 400
        assert SafetyFile.objects.count() == 0

    @pytest.mark.parametrize(
        ("name", "organisation"),
        [
            ('BP "Home" app', 'R&D "North"'),
            ("BP\\Home", "R&D \\ Unit_1"),
            ("BP: Home # draft", "Riverbank: North # east"),
        ],
    )
    def test_typed_details_reach_the_site_settings_as_typed(self, client, cso, name, organisation):
        """A `"` or `\\` in the name once left `mkdocs.yml` unable to load.

        The organisation is chosen now, not typed, but its name is still
        written as words, so one an operator gave such characters is too.
        """
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"),
            creating(cso, organisation, name=name),
            content_type="application/json",
        )
        assert response.status_code == 201

        settings_file = SafetyFile.objects.get().repository_path / "mkdocs.yml"
        settings_read = yaml.safe_load(settings_file.read_text(encoding="utf-8"))
        assert settings_read["site_name"] == f"{name} - Clinical Safety"
        assert settings_read["copyright"] == organisation

    @pytest.mark.parametrize("field", ["name"])
    @pytest.mark.parametrize(
        ("character", "named"),
        [
            ("\n", "a line break"),
            ("\r", "a line break"),
            ("\x85", "a next-line character (U+0085)"),
            ("\u2028", "a line separator (U+2028)"),
            ("\u2029", "a paragraph separator (U+2029)"),
            ("\t", "a tab"),
        ],
    )
    def test_a_line_break_in_a_one_line_detail_is_refused(
        self, client, cso, field, character, named
    ):
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"),
            creating(cso, **{field: f"Riverbank{character}North"}),
            content_type="application/json",
        )

        assert response.status_code == 400
        message = response.json()[field][0]
        assert "must be on one line" in message
        assert named in message
        assert SafetyFile.objects.count() == 0
        assert not any(settings_root_entries())

    @pytest.mark.parametrize("field", ["name", "intended_use"])
    def test_a_character_nobody_can_see_is_refused_and_named(self, client, cso, field):
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"),
            creating(cso, **{field: "Riverbank\u200bNorth"}),
            content_type="application/json",
        )

        assert response.status_code == 400
        assert "zero-width space (U+200B)" in response.json()[field][0]
        assert SafetyFile.objects.count() == 0

    def test_intended_use_keeps_its_line_breaks_and_tabs(self, client, cso):
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"),
            creating(cso, intended_use="Used by nurses.\r\nNot for children.\n\tAt home."),
            content_type="application/json",
        )

        assert response.status_code == 201

    def test_intended_use_refuses_another_control_character(self, client, cso):
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"),
            creating(cso, intended_use="Used by nurses.\x07"),
            content_type="application/json",
        )

        assert response.status_code == 400
        message = response.json()["intended_use"][0]
        assert "a control character (U+0007)" in message
        assert SafetyFile.objects.count() == 0

    def test_a_storage_failure_is_reported_rather_than_raised(self, client, cso, monkeypatch):
        from app.api import views
        from safety_file.errors import GitError

        def explode(*args, **kwargs):
            raise GitError(["commit"], 1, "disk full")

        monkeypatch.setattr(views, "create_safety_file", explode)
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"), creating(cso), content_type="application/json"
        )

        assert response.status_code == 503
        assert "could not create the safety file" in response.json()["detail"]
        assert SafetyFile.objects.count() == 0


class TestTheOrganisationIsChosen:
    """Every new file is in one of its creator's organisations (#268)."""

    def test_the_chosen_organisation_is_named_in_the_documents(self, client, cso):
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"), creating(cso), content_type="application/json"
        )
        assert response.status_code == 201

        safety_file = SafetyFile.objects.get()
        root = safety_file.repository_path
        settings_read = yaml.safe_load((root / "mkdocs.yml").read_text(encoding="utf-8"))
        report = (root / "docs" / "clinical-safety-case-report.md").read_text(encoding="utf-8")
        assert settings_read["copyright"] == ORGANISATION
        assert f"deployed by {ORGANISATION}" in report
        assert safety_file.organisation == ORGANISATION

    def test_the_name_is_the_one_turva_records_not_one_sent(self, client, cso):
        client.force_login(cso)
        client.post(
            reverse("v1:safety-file-list"),
            {**creating(cso), "organisation": "Typed Elsewhere Trust"},
            content_type="application/json",
        )

        assert SafetyFile.objects.get().organisation == ORGANISATION

    def test_a_typed_organisation_is_not_accepted(self, client, cso):
        appointed_organisation(cso)
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"),
            {**PAYLOAD, "organisation": ORGANISATION},
            content_type="application/json",
        )

        assert response.status_code == 400
        assert "organisation_id" in response.json()
        assert SafetyFile.objects.count() == 0

    def test_a_person_with_no_appointment_is_refused(self, client, cso):
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"),
            {**PAYLOAD, "organisation_id": str(Organisation.objects.create(name="Any").pk)},
            content_type="application/json",
        )

        assert response.status_code == 403
        assert "needs a current CSO appointment" in response.json()["detail"]
        assert SafetyFile.objects.count() == 0
        assert not any(settings_root_entries())

    @pytest.mark.parametrize(
        "membership",
        [
            pytest.param(None, id="not a member"),
            pytest.param({"is_administrator": True}, id="administrator without an appointment"),
            pytest.param({"active": False}, id="membership ended"),
            pytest.param({"cso_appointment": None}, id="appointment withdrawn"),
        ],
    )
    def test_an_organisation_without_a_current_appointment_is_refused(
        self, client, cso, membership
    ):
        appointed_organisation(cso)
        elsewhere = appointed_organisation(cso, "Hillside Fictional Practice")
        Membership.objects.filter(organisation=elsewhere, user=cso).delete()
        if membership is not None:
            Membership.objects.create(
                organisation=elsewhere,
                user=cso,
                cso_declaration=cso.cso_declared_at,
                **{"cso_appointment": None, **membership},
            )

        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"),
            {**PAYLOAD, "organisation_id": str(elsewhere.pk)},
            content_type="application/json",
        )

        assert response.status_code == 400
        assert "do not hold a current CSO appointment" in response.json()["organisation_id"][0]
        assert SafetyFile.objects.count() == 0
        assert not any(settings_root_entries())

    def test_the_service_refuses_an_organisation_before_writing_anything(self, cso):
        from django.core.exceptions import PermissionDenied

        other = Organisation.objects.create(name="Hillside Fictional Practice")
        details = SafetyFileDetails(**PAYLOAD)

        with pytest.raises(PermissionDenied):
            create_safety_file(details, cso, other)

        assert SafetyFile.objects.count() == 0
        assert not any(settings_root_entries())

    @pytest.mark.parametrize("name", ["Riverbank\nNorth", "Riverbank\u200bNorth"])
    def test_an_organisation_name_that_cannot_be_stored_writes_nothing(self, client, cso, name):
        client.force_login(cso)
        response = client.post(
            reverse("v1:safety-file-list"),
            creating(cso, name),
            content_type="application/json",
        )

        assert response.status_code == 503
        assert SafetyFile.objects.count() == 0
        assert not any(settings_root_entries())

    def test_the_session_says_whether_the_person_may_create(self, client, cso):
        client.force_login(cso)
        session = reverse("v1:session")
        assert client.get(session).json()["user"]["can_create_safety_file"] is False

        organisation = appointed_organisation(cso)
        assert client.get(session).json()["user"]["can_create_safety_file"] is True

        Membership.objects.filter(organisation=organisation, user=cso).update(cso_appointment=None)
        assert client.get(session).json()["user"]["can_create_safety_file"] is False


class TestDetail:
    def test_hazards_and_history_come_from_the_repository(self, client, cso):
        """Not from the database, so the response cannot show a stale or
        invented figure."""
        from datetime import date

        from safety_file import Author
        from safety_file.models import Assessment, Hazard

        safety_file = a_safety_file(cso)
        safety_file.repository().save_hazard(
            Hazard(
                id="HAZ-001",
                title="Reading not escalated",
                status="open",
                owner=cso.email,
                created=date(2026, 2, 11),
                updated=date(2026, 2, 11),
                initial=Assessment(severity=4, likelihood=3),
                residual=Assessment(severity=4, likelihood=1),
            ),
            Author(name=cso.get_full_name(), email=cso.email),
        )

        client.force_login(cso)
        body = client.get(
            reverse("v1:safety-file-detail", kwargs={"slug": safety_file.slug})
        ).json()

        assert [h["id"] for h in body["hazards"]] == ["HAZ-001"]
        assert body["head_sha"]
        assert body["history"][0]["author_name"] == "Anita Patel"

    def test_risk_level_is_derived_and_sent_with_the_assessment(self, client, cso):
        """Severity and likelihood are captured; risk level is calculated.

        S4 L3 derives 4, S4 L1 derives 2. The client is never asked for a risk
        level and cannot send one.
        """
        from datetime import date

        from safety_file import Author
        from safety_file.models import Assessment, Hazard

        safety_file = a_safety_file(cso)
        safety_file.repository().save_hazard(
            Hazard(
                id="HAZ-001",
                title="Reading not escalated",
                status="open",
                owner=cso.email,
                created=date(2026, 2, 11),
                updated=date(2026, 2, 11),
                initial=Assessment(severity=4, likelihood=3),
                residual=Assessment(severity=4, likelihood=1),
            ),
            Author(name=cso.get_full_name(), email=cso.email),
        )

        client.force_login(cso)
        body = client.get(
            reverse("v1:safety-file-detail", kwargs={"slug": safety_file.slug})
        ).json()

        hazard = body["hazards"][0]
        assert hazard["initial"] == {
            "severity": 4,
            "likelihood": 3,
            "risk_level": 3,
            "risk_label": "Undesirable",
        }
        assert hazard["residual"] == {
            "severity": 4,
            "likelihood": 1,
            "risk_level": 2,
            "risk_label": "Acceptable if cost of reduction exceeds benefit",
        }

    def test_a_new_file_reports_no_hazards_without_erroring(self, client, cso):
        safety_file = a_safety_file(cso)
        client.force_login(cso)
        body = client.get(
            reverse("v1:safety-file-detail", kwargs={"slug": safety_file.slug})
        ).json()
        assert body["hazards"] == []
        assert body["problems"] == []

    def test_another_users_private_file_is_not_found(self, client, cso, other_cso):
        """404 rather than 403: a 403 confirms the thing exists."""
        hidden = a_safety_file(other_cso, name="Confidential deployment")
        client.force_login(cso)
        response = client.get(reverse("v1:safety-file-detail", kwargs={"slug": hidden.slug}))
        assert response.status_code == 404

    def test_a_missing_repository_is_explained_rather_than_crashing(self, client, cso):
        """The index knows about something that is not on disk.

        A restore that missed the volume would do this. It needs a person, so
        the response has to say so rather than 500.
        """
        safety_file = a_safety_file(cso)
        shutil.rmtree(safety_file.repository_path)

        client.force_login(cso)
        response = client.get(reverse("v1:safety-file-detail", kwargs={"slug": safety_file.slug}))

        assert response.status_code == 200
        body = response.json()
        assert body["repository_missing"] is True
        assert safety_file.slug in body["repository_path"]


class TestHazardDetail:
    @pytest.fixture
    def hazard_file(self, cso):
        from datetime import date

        from app.safetyfiles.services import author_for
        from safety_file.models import Assessment, Hazard, Mitigation

        file = a_safety_file(cso)
        repository = file.repository()
        hazard = Hazard(
            id="HAZ-001",
            title="Reading not escalated",
            status="open",
            owner=cso.email,
            created=date(2026, 2, 11),
            updated=date(2026, 2, 11),
            initial=Assessment(4, 3),
            residual=Assessment(4, 1),
            cause="Batch review",
            effect="Delayed review",
            harm="Avoidable stroke",
            justification="Daily safety-netting",
            body="A recorded narrative.",
        )
        repository.save_hazard(hazard, author_for(cso))
        repository.save_mitigation(
            Mitigation(
                id="MIT-001",
                title="Daily review",
                status="implemented",
                owner=cso.email,
                created=date(2026, 2, 11),
                updated=date(2026, 2, 11),
                control_type="procedural",
                hazards=[hazard.id],
                evidence="A fictional pilot report.",
            ),
            author_for(cso),
        )
        hazard.mitigations = ["MIT-001"]
        repository.save_hazard(hazard, author_for(cso))
        return file

    def url(self, file, hazard_id="HAZ-001"):
        return reverse("v1:hazard-detail", kwargs={"slug": file.slug, "hazard_id": hazard_id})

    def test_reads_the_hazard_evidence_and_its_own_history(self, client, cso, hazard_file):
        client.force_login(cso)
        body = client.get(self.url(hazard_file)).json()
        assert body["hazard"]["cause"] == "Batch review"
        assert body["hazard"]["harm"] == "Avoidable stroke"
        assert body["hazard"]["body"].strip() == "A recorded narrative."
        assert body["hazard"]["residual"]["risk_level"] == 2
        assert body["mitigations"][0]["evidence"] == "A fictional pilot report."
        assert len(body["history"]) == 2
        assert all(commit["author_email"] == cso.email for commit in body["history"])
        assert body["problems"] == []

    def test_names_the_responsible_person_when_they_may_edit_the_file(
        self, client, cso, hazard_file
    ):
        client.force_login(cso)
        body = client.get(self.url(hazard_file)).json()
        assert body["hazard"]["owner"] == cso.email
        assert body["owner_name"] == "Anita Patel"

    def test_gives_no_name_for_an_address_with_no_account(self, client, cso, hazard_file):
        self._set_owner(hazard_file, cso, "nobody@riverbank.example.nhs.uk")
        client.force_login(cso)
        body = client.get(self.url(hazard_file)).json()
        assert body["hazard"]["owner"] == "nobody@riverbank.example.nhs.uk"
        assert body["owner_name"] is None

    def test_gives_no_name_for_an_account_that_may_not_edit_the_file(
        self, client, cso, other_cso, hazard_file
    ):
        """Typing an address must not reveal who holds an account."""
        self._set_owner(hazard_file, cso, other_cso.email)
        client.force_login(cso)
        assert client.get(self.url(hazard_file)).json()["owner_name"] is None

    @staticmethod
    def _set_owner(file, cso, email):
        from app.safetyfiles.services import author_for

        repository = file.repository()
        hazard = repository.hazard("HAZ-001")
        hazard.owner = email
        repository.save_hazard(hazard, author_for(cso))

    def test_private_hazards_are_not_disclosed(self, client, other_cso, hazard_file):
        client.force_login(other_cso)
        assert client.get(self.url(hazard_file)).status_code == 404

    def test_unverified_accounts_cannot_read_hazards(self, client, unverified, hazard_file):
        client.force_login(unverified)
        assert client.get(self.url(hazard_file)).status_code == 403

    def test_missing_hazard_is_not_found(self, client, cso, hazard_file):
        client.force_login(cso)
        assert client.get(self.url(hazard_file, "HAZ-999")).status_code == 404

    @pytest.mark.parametrize("page", ["hazard", "file"])
    def test_broken_evidence_is_not_reported_as_empty(self, client, cso, hazard_file, page):
        """TH-001: failure to read must not look like no hazards exist."""
        repository = hazard_file.repository()
        path = repository.root / repository.path_for(repository.hazard("HAZ-001"))
        path.write_text("not valid frontmatter", encoding="utf-8")
        client.force_login(cso)
        url = (
            self.url(hazard_file)
            if page == "hazard"
            else reverse("v1:safety-file-detail", kwargs={"slug": hazard_file.slug})
        )
        response = client.get(url)
        assert response.status_code == 503
        assert "could not read the safety evidence" in response.json()["detail"]
        assert "hazards" not in response.json()

    def test_a_missing_repository_is_unavailable_not_a_missing_hazard(
        self, client, cso, hazard_file
    ):
        shutil.rmtree(hazard_file.repository_path)
        client.force_login(cso)
        assert client.get(self.url(hazard_file)).status_code == 503

    def test_the_endpoint_is_read_only(self, client, cso, hazard_file):
        client.force_login(cso)
        before = hazard_file.repository().head_sha
        assert client.post(self.url(hazard_file), {"risk_level": 1}).status_code == 405
        assert hazard_file.repository().head_sha == before


def settings_root_entries():
    """What the safety file root holds, so a refused create can be seen to write nothing."""
    from django.conf import settings

    root = settings.SAFETY_FILE_ROOT
    return list(root.iterdir()) if root.is_dir() else []
