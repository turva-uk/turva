"""TH-010: the CSO's decisions on supplier items, through the API.

Rejected cases 4, 6 and 9 from `specifications/supplier-input-storage.md`:
administration is not evidence authority, a decision on an older version is
refused, and a promotion never takes the supplier's scores. The document is
the fictional one the storage layer's tests use. Its reading holds C-001 and
C-002, which Turva read, and U-001, which it could not.
"""

from __future__ import annotations

import pytest
from django.test import Client

from app.api.tests.test_sources import adopted as adopted
from app.api.tests.test_sources import head, url
from app.api.tests.test_sources import owner_client as owner_client
from app.api.tests.test_sources import team_context as team_context
from app.api.tests.test_sources import uploaded as uploaded
from app.safetyfiles.models import Visibility

pytestmark = pytest.mark.django_db


@pytest.fixture
def read(adopted, owner_client, uploaded):
    """The document, read once with Turva's guessed column map."""
    proposed = owner_client.post(
        url("extraction-preview", adopted, source_id="SRC-001"), {}, content_type="application/json"
    ).json()["extraction"]["column_map"]
    response = owner_client.post(
        url("extraction-list", adopted, source_id="SRC-001"),
        {"expected_head": head(adopted), "column_map": proposed},
        content_type="application/json",
    )
    assert response.status_code == 201, response.content
    return adopted


def decide(client, context, expected_head=None, **body):
    return client.post(
        url("extraction-decisions", context, source_id="SRC-001", extraction_id="EXT-001"),
        {"expected_head": expected_head or head(context), **body},
        content_type="application/json",
    )


def detail(client, context):
    return client.get(
        url("extraction-detail", context, source_id="SRC-001", extraction_id="EXT-001")
    ).json()


def in_cso_words(context, **changes):
    return {
        "title": "Another patient's record is shown",
        "owner": context["owner"].email,
        "cause": "Two records share a surname and date of birth.",
        "effect": "The clinician reads the wrong patient's results.",
        "harm": "Treatment given on another patient's readings.",
        "initial": {"severity": 5, "likelihood": 2},
        "residual": {"severity": 5, "likelihood": 1},
        **changes,
    }


class TestDeciding:
    def test_a_promotion_records_the_cso_s_hazard_with_its_source(self, read, owner_client):
        response = decide(
            owner_client, read, item="C-001", decision="promoted", new_hazard=in_cso_words(read)
        )

        assert response.status_code == 201, response.content
        body = response.json()
        promoted = body["hazard"]["id"]
        assert body["hazard"]["title"] == "Another patient's record is shown"
        assert body["decision"]["hazards"] == [promoted]
        hazard = read["file"].repository().hazard(promoted)
        assert [r.ref for r in hazard.source] == ["SRC-001/EXT-001/C-001"]
        assert (hazard.initial.severity, hazard.initial.likelihood) == (5, 2)
        commit = read["file"].repository().history()[0]
        assert commit.author_email == read["owner"].email

    def test_the_promoted_hazard_names_its_source_wherever_it_is_read(self, read, owner_client):
        promoted = decide(
            owner_client,
            read,
            item="C-001",
            decision="promoted",
            new_hazard=in_cso_words(read, status="open", justification=""),
        ).json()["hazard"]["id"]

        hazard = owner_client.get(url("hazard-detail", read, hazard_id=promoted)).json()["hazard"]

        assert hazard["source"] == [
            {"ref": "SRC-001/EXT-001/C-001", "supplier_id": hazard["source"][0]["supplier_id"]}
        ]
        assert hazard["source"][0]["supplier_id"]

    def test_rejected_case_9_a_promotion_without_the_cso_s_scores_is_refused(
        self, read, owner_client
    ):
        before = head(read)
        values = in_cso_words(read)
        del values["initial"]

        response = decide(owner_client, read, item="C-001", decision="promoted", new_hazard=values)

        assert response.status_code == 400
        assert "initial" in response.json()["new_hazard"]
        assert head(read) == before

    def test_a_promotion_may_leave_its_residual_for_later(self, read, owner_client):
        """Layout rule 14: the CSO's initial scores are needed, the residual may wait."""
        response = decide(
            owner_client,
            read,
            item="C-001",
            decision="promoted",
            new_hazard=in_cso_words(read, residual=None),
        )

        assert response.status_code == 201, response.content
        promoted = response.json()["hazard"]["id"]
        assert read["file"].repository().hazard(promoted).residual is None

    def test_a_promotion_names_someone_on_the_file_s_team(self, read, owner_client):
        """#330: the promoted hazard's owner is checked as a hazard form's is."""
        before = head(read)

        refused = decide(
            owner_client,
            read,
            item="C-001",
            decision="promoted",
            new_hazard=in_cso_words(read, owner="colaborator@riverbank.example.nhs.uk"),
        )
        assert refused.status_code == 400
        assert refused.json() == {
            "non_field_errors": ["Choose someone on this file's clinical safety team."]
        }
        assert head(read) == before

        accepted = decide(
            owner_client,
            read,
            item="C-001",
            decision="promoted",
            new_hazard=in_cso_words(read, owner=read["colleague"].email),
        )
        assert accepted.status_code == 201, accepted.content
        promoted = accepted.json()["hazard"]["id"]
        assert read["file"].repository().hazard(promoted).owner == read["colleague"].email

    def test_a_promotion_with_no_hazard_at_all_is_refused(self, read, owner_client):
        response = decide(owner_client, read, item="C-001", decision="promoted")
        assert response.status_code == 400
        assert "own words" in str(response.json())

    def test_a_promoted_hazard_cannot_set_its_own_identity_or_source(self, read, owner_client):
        for field, value in [("id", "HAZ-050"), ("source", []), ("mitigations", ["MIT-001"])]:
            response = decide(
                owner_client,
                read,
                item="C-001",
                decision="promoted",
                new_hazard=in_cso_words(read, **{field: value}),
            )
            assert response.status_code == 400, field

    def test_an_exclusion_needs_a_reason_for_either_kind_of_item(self, read, owner_client):
        for item in ("C-002", "U-001"):
            assert decide(owner_client, read, item=item, decision="excluded").status_code == 400
            response = decide(
                owner_client, read, item=item, decision="excluded", reason="Not a hazard."
            )
            assert response.status_code == 201, response.content

    def test_an_acknowledgement_is_no_longer_recorded(self, read, owner_client):
        response = decide(
            owner_client, read, item="U-001", decision="acknowledged", reason="Checked by hand."
        )

        assert response.status_code == 400
        assert "no longer recorded" in str(response.json())

    def test_an_unreadable_item_becomes_only_what_the_cso_wrote(self, read, owner_client):
        # Layout rule 15: Turva fills in nothing from U-001. The hazard holds
        # the CSO's words alone, and cites U-001 as its evidence.
        first = decide(
            owner_client, read, item="U-001", decision="promoted", new_hazard=in_cso_words(read)
        )
        second = decide(
            owner_client,
            read,
            item="U-001",
            decision="promoted",
            new_hazard=in_cso_words(read, title="Alerts are not shown"),
        )

        assert first.status_code == 201, first.content
        assert second.status_code == 201, second.content
        named = second.json()["decision"]["hazards"]
        assert len(named) == 2
        repository = read["file"].repository()
        for each, title in zip(
            named, ["Another patient's record is shown", "Alerts are not shown"], strict=True
        ):
            hazard = repository.hazard(each)
            assert hazard.title == title
            assert hazard.cause == "Two records share a surname and date of birth."
            assert [r.ref for r in hazard.source] == ["SRC-001/EXT-001/U-001"]

    def test_a_promotion_takes_no_field_turva_read_from_the_item(self, read, owner_client):
        for field, value in [("cells", ["H-03"]), ("excerpt", "H-03"), ("supplier_id", "H-03")]:
            response = decide(
                owner_client,
                read,
                item="U-001",
                decision="promoted",
                new_hazard=in_cso_words(read, **{field: value}),
            )
            assert response.status_code == 400, field

    def test_a_link_can_name_several_hazards(self, read, owner_client):
        made = [
            decide(
                owner_client,
                read,
                item=item,
                decision="promoted",
                new_hazard=in_cso_words(read),
            ).json()["hazard"]["id"]
            for item in ("C-001", "C-002")
        ]
        response = decide(owner_client, read, item="U-001", decision="linked", hazards=made)

        assert response.status_code == 201, response.content
        assert response.json()["decision"]["hazards"] == made

    def test_the_reading_shows_each_decision_and_where_review_stands(self, read, owner_client):
        decide(owner_client, read, item="C-002", decision="excluded", reason="Not enabled here.")

        body = detail(owner_client, read)

        assert body["decisions"]["standing"]["C-002"]["decision"] == "excluded"
        assert [entry["item"] for entry in body["decisions"]["entries"]] == ["C-002"]
        assert body["decisions"]["history"][0]["author_email"] == read["owner"].email
        assert body["review"] == {
            "extraction": "EXT-001",
            "outstanding": ["C-001", "U-001"],
            "complete": False,
        }

    def test_review_is_complete_only_once_every_item_is_decided(self, read, owner_client):
        decide(owner_client, read, item="C-001", decision="excluded", reason="Not enabled here.")
        decide(owner_client, read, item="C-002", decision="excluded", reason="Not enabled here.")
        decide(owner_client, read, item="U-001", decision="excluded", reason="Heading material.")

        source = owner_client.get(url("source-detail", read, source_id="SRC-001")).json()
        assert source["review"]["complete"] is True

    def test_revoking_keeps_the_hazard(self, read, owner_client):
        promoted = decide(
            owner_client, read, item="C-001", decision="promoted", new_hazard=in_cso_words(read)
        ).json()["hazard"]["id"]
        response = decide(
            owner_client, read, item="C-001", decision="revoked", reason="Wrong row promoted."
        )

        assert response.status_code == 201, response.content
        hazard = read["file"].repository().hazard(promoted)
        assert hazard.source == []
        assert detail(owner_client, read)["review"]["outstanding"][0] == "C-001"


class TestRefusals:
    def test_rejected_case_6_a_decision_on_an_older_version_is_refused(self, read, owner_client):
        opened = head(read)
        decide(owner_client, read, item="C-001", decision="excluded", reason="Not enabled here.")

        response = decide(
            owner_client,
            read,
            expected_head=opened,
            item="C-002",
            decision="excluded",
            reason="Opened before the other decision.",
        )

        assert response.status_code == 409
        assert "C-002" not in detail(owner_client, read)["decisions"]["standing"]

    @pytest.mark.parametrize(("extraction", "item"), [("EXT-009", "C-001"), ("EXT-001", "C-099")])
    def test_an_unknown_reading_or_item_is_not_found(self, read, owner_client, extraction, item):
        response = owner_client.post(
            url("extraction-decisions", read, source_id="SRC-001", extraction_id=extraction),
            {
                "expected_head": head(read),
                "item": item,
                "decision": "excluded",
                "reason": "Checked.",
            },
            content_type="application/json",
        )
        assert response.status_code == 404, response.content

    def test_unknown_fields_are_refused(self, read, owner_client):
        response = decide(
            owner_client, read, item="C-002", decision="excluded", reason="R.", risk_level=1
        )
        assert response.status_code == 400

    @pytest.mark.parametrize("who", ["admin", "unnamed"])
    def test_rejected_case_4_others_cannot_decide(self, read, who):
        before = head(read)
        client = Client()
        client.force_login(read[who])

        response = decide(client, read, item="C-002", decision="excluded", reason="Not theirs.")

        assert response.status_code in {403, 404}
        assert head(read) == before

    def test_a_public_file_s_reader_sees_decisions_but_cannot_decide(self, read, owner_client):
        decide(owner_client, read, item="C-002", decision="excluded", reason="Not enabled here.")
        read["file"].visibility = Visibility.PUBLIC
        read["file"].save(update_fields=["visibility"])
        reader = Client()
        reader.force_login(read["unnamed"])

        assert detail(reader, read)["decisions"]["standing"]["C-002"]["decision"] == "excluded"
        response = decide(reader, read, item="C-001", decision="excluded", reason="Not theirs.")
        assert response.status_code == 403
