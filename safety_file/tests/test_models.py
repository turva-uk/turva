"""Tests for safety artefact validation.

These encode the rules in `specifications/safety-file-layout.md`. Each test
names the rule it protects, so a failure points at the decision rather than just
at the line.
"""

from __future__ import annotations

import re
from datetime import date

import pytest

from safety_file.errors import InvalidRiskScore, ValidationError
from safety_file.models import Assessment, Hazard, Manifest, Mitigation
from safety_file.render import GENERATED_BANNER, WordWriting, render_hazard_log


class TestAssessment:
    def test_risk_level_is_derived(self) -> None:
        assert Assessment(severity=4, likelihood=3).risk_level == 3

    def test_risk_level_is_not_serialised(self) -> None:
        """Rule: risk level is derived, never stored."""
        assert Assessment(severity=4, likelihood=3).to_dict() == {
            "severity": 4,
            "likelihood": 3,
        }

    def test_stored_risk_level_is_rejected_on_read(self) -> None:
        """A file containing risk_level is a file that can contradict itself."""
        with pytest.raises(ValidationError, match="risk_level"):
            Assessment.from_dict({"severity": 4, "likelihood": 3, "risk_level": 1}, "initial")

    def test_missing_fields_are_named(self) -> None:
        with pytest.raises(ValidationError, match="likelihood"):
            Assessment.from_dict({"severity": 4}, "initial")

    def test_invalid_score_is_rejected_at_construction(self) -> None:
        """An invalid Assessment cannot exist, even briefly."""
        with pytest.raises(InvalidRiskScore):
            Assessment(severity=9, likelihood=1)


class TestHazardIdentity:
    @pytest.mark.parametrize("bad_id", ["HAZ-1", "haz-001", "HAZ-0001", "H-001", "MIT-001", ""])
    def test_malformed_identifiers_are_rejected(self, bad_id: str, hazard: Hazard) -> None:
        with pytest.raises(ValidationError, match="hazard id"):
            Hazard(
                id=bad_id,
                title=hazard.title,
                status="open",
                owner=hazard.owner,
                created=hazard.created,
                updated=hazard.updated,
                initial=hazard.initial,
                residual=hazard.residual,
            )

    def test_empty_title_is_rejected(self, hazard: Hazard) -> None:
        with pytest.raises(ValidationError, match="title"):
            Hazard(
                id="HAZ-001",
                title="   ",
                status="open",
                owner=hazard.owner,
                created=hazard.created,
                updated=hazard.updated,
                initial=hazard.initial,
                residual=hazard.residual,
            )

    def test_unknown_status_is_rejected(self, hazard: Hazard) -> None:
        with pytest.raises(ValidationError, match="status"):
            Hazard(
                id="HAZ-001",
                title=hazard.title,
                status="mitigated",  # not a real status
                owner=hazard.owner,
                created=hazard.created,
                updated=hazard.updated,
                initial=hazard.initial,
                residual=hazard.residual,
            )


class TestResidualAboveInitialNeedsJustification:
    """Layout rule 6.

    The realistic failure is transposition - typing the initial and residual
    figures the wrong way round - which would record a mitigation as having made
    things worse, or worse, record a reduction that never happened. But a
    control can genuinely make a hazard worse, and that is the CSO's judgement,
    so a higher residual is allowed when a justification says why.
    """

    def test_residual_severity_above_initial_without_justification_is_rejected(
        self, hazard: Hazard
    ) -> None:
        with pytest.raises(ValidationError, match=r"residual severity \(4, initial 2\)"):
            Hazard(
                id="HAZ-001",
                title=hazard.title,
                status="open",
                owner=hazard.owner,
                created=hazard.created,
                updated=hazard.updated,
                initial=Assessment(severity=2, likelihood=3),
                residual=Assessment(severity=4, likelihood=3),
            )

    def test_residual_likelihood_above_initial_without_justification_is_rejected(
        self, hazard: Hazard
    ) -> None:
        with pytest.raises(ValidationError, match=r"residual likelihood \(4, initial 2\)"):
            Hazard(
                id="HAZ-001",
                title=hazard.title,
                status="open",
                owner=hazard.owner,
                created=hazard.created,
                updated=hazard.updated,
                initial=Assessment(severity=4, likelihood=2),
                residual=Assessment(severity=4, likelihood=4),
            )

    def test_a_blank_justification_does_not_count(self, hazard: Hazard) -> None:
        with pytest.raises(ValidationError, match="severity .* and likelihood .* are higher"):
            Hazard(
                id="HAZ-001",
                title=hazard.title,
                status="open",
                owner=hazard.owner,
                created=hazard.created,
                updated=hazard.updated,
                initial=Assessment(severity=2, likelihood=2),
                residual=Assessment(severity=3, likelihood=3),
                justification="   ",
            )

    def test_residual_above_initial_with_a_justification_is_allowed(self, hazard: Hazard) -> None:
        """A control can make a hazard worse; the CSO records why."""
        raised = Hazard(
            id="HAZ-001",
            title=hazard.title,
            status="open",
            owner=hazard.owner,
            created=hazard.created,
            updated=hazard.updated,
            initial=Assessment(severity=3, likelihood=2),
            residual=Assessment(severity=3, likelihood=4),
            justification="The new alert adds to alert fatigue on the ward.",
        )

        assert raised.residual_above_initial

    def test_equal_assessments_are_allowed(self, hazard: Hazard) -> None:
        """A hazard may be recorded before any mitigation exists."""
        Hazard(
            id="HAZ-001",
            title=hazard.title,
            status="open",
            owner=hazard.owner,
            created=hazard.created,
            updated=hazard.updated,
            initial=Assessment(severity=3, likelihood=3),
            residual=Assessment(severity=3, likelihood=3),
        )


class TestClosedHazardsNeedJustification:
    """Layout rule 7, and the "never deleted, only closed" rule it supports."""

    def test_closing_without_justification_is_rejected(self, hazard: Hazard) -> None:
        with pytest.raises(ValidationError, match="justification"):
            Hazard(
                id="HAZ-001",
                title=hazard.title,
                status="closed",
                owner=hazard.owner,
                created=hazard.created,
                updated=hazard.updated,
                initial=hazard.initial,
                residual=hazard.residual,
            )

    def test_closing_with_justification_is_allowed(self, hazard: Hazard) -> None:
        Hazard(
            id="HAZ-001",
            title=hazard.title,
            status="closed",
            owner=hazard.owner,
            created=hazard.created,
            updated=hazard.updated,
            initial=hazard.initial,
            residual=hazard.residual,
            justification="Pathway withdrawn; system no longer deployed.",
        )


class TestHazardRoundTrip:
    def test_frontmatter_round_trips(self, hazard: Hazard) -> None:
        restored = Hazard.from_frontmatter(hazard.to_frontmatter(), hazard.body)
        assert restored == hazard

    def test_dates_accept_iso_strings(self, hazard: Hazard) -> None:
        """YAML may give a date or a string depending on quoting."""
        data = hazard.to_frontmatter()
        data["created"] = "2026-02-11"
        assert Hazard.from_frontmatter(data).created == date(2026, 2, 11)

    def test_malformed_date_is_rejected(self, hazard: Hazard) -> None:
        data = hazard.to_frontmatter()
        data["created"] = "11/02/2026"
        with pytest.raises(ValidationError, match="ISO date"):
            Hazard.from_frontmatter(data)

    def test_missing_required_field_is_named(self, hazard: Hazard) -> None:
        data = hazard.to_frontmatter()
        del data["initial"]
        with pytest.raises(ValidationError, match="initial"):
            Hazard.from_frontmatter(data)

    def test_requires_elimination_reflects_residual_risk(self, hazard: Hazard) -> None:
        assert hazard.residual is not None
        assert hazard.residual.risk_level == 2
        assert hazard.requires_elimination is False

        blocking = Hazard.from_frontmatter(
            {
                **hazard.to_frontmatter(),
                "initial": {"severity": 4, "likelihood": 4},
                "residual": {"severity": 4, "likelihood": 4},
            }
        )
        assert blocking.requires_elimination is True


class TestMitigation:
    def test_control_type_must_be_in_the_hierarchy(self, mitigation: Mitigation) -> None:
        with pytest.raises(ValidationError, match="control_type"):
            Mitigation(
                id="MIT-001",
                title=mitigation.title,
                status="implemented",
                owner=mitigation.owner,
                created=mitigation.created,
                updated=mitigation.updated,
                control_type="wishful",
            )

    def test_control_strength_orders_strongest_first(self) -> None:
        def strength(control_type: str) -> int:
            return Mitigation(
                id="MIT-001",
                title="x",
                status="proposed",
                owner="a@b.example",
                created=date(2026, 1, 1),
                updated=date(2026, 1, 1),
                control_type=control_type,
            ).control_strength

        assert (
            strength("elimination")
            < strength("technical")
            < strength("warning")
            < strength("procedural")
        )

    def test_round_trips(self, mitigation: Mitigation) -> None:
        assert (
            Mitigation.from_frontmatter(mitigation.to_frontmatter(), mitigation.body) == mitigation
        )

    def test_bad_hazard_reference_is_rejected(self, mitigation: Mitigation) -> None:
        with pytest.raises(ValidationError, match="invalid reference"):
            Mitigation(
                id="MIT-001",
                title=mitigation.title,
                status="implemented",
                owner=mitigation.owner,
                created=mitigation.created,
                updated=mitigation.updated,
                control_type="technical",
                hazards=["HAZARD-1"],
            )


@pytest.mark.parametrize("reference", [None, "HAZ-001", [True], ["HAZ-001", "HAZ-001"]])
def test_malformed_or_duplicate_link_lists_are_not_coerced(
    mitigation: Mitigation, reference: object
) -> None:
    with pytest.raises(ValidationError):
        Mitigation.from_frontmatter({**mitigation.to_frontmatter(), "hazards": reference})


@pytest.mark.parametrize("field", ["review", "future_content"])
def test_extended_v1_hazards_fail_instead_of_silently_losing_evidence(
    hazard: Hazard, field: str
) -> None:
    """TH-003/TH-010: Quill provenance requires an explicit schema upgrade."""
    with pytest.raises(ValidationError, match="unsupported fields"):
        Hazard.from_frontmatter({**hazard.to_frontmatter(), field: "unrecognised evidence"})


@pytest.mark.parametrize(
    "value",
    [
        "unrecognised evidence",
        {"document": "Supplier safety case", "section": "4.2"},
        [{"document": "Supplier safety case"}],
        [{"ref": "SRC-001/EXT-001/C-001", "section": "4.2"}],
        [{"ref": "SRC-001/C-001"}],
    ],
)
def test_a_source_not_in_the_version_3_shape_is_refused(hazard: Hazard, value: object) -> None:
    """TH-003/TH-010: `source` is now a list of supplier references, and only that.

    Any other shape, including the extended version-1 provenance this field
    used to stand for, is refused rather than read and silently re-saved.
    """
    with pytest.raises(ValidationError, match="source"):
        Hazard.from_frontmatter({**hazard.to_frontmatter(), "source": value})


def test_unknown_mitigation_and_assessment_fields_cannot_be_dropped(mitigation: Mitigation) -> None:
    with pytest.raises(ValidationError, match="unsupported fields"):
        Mitigation.from_frontmatter({**mitigation.to_frontmatter(), "future_evidence": "keep me"})
    with pytest.raises(ValidationError, match="unsupported fields"):
        Assessment.from_dict(
            {"severity": 4, "likelihood": 1, "future_evidence": "keep me"}, "initial"
        )


class TestManifest:
    def test_round_trips(self) -> None:
        manifest = Manifest(
            schema_version=1,
            project_id="0b9f4e2a-5c7d-4c1e-9a3f-2d8e6b1a4c70",
            name="BP@Home",
            standard="DCB0160",
            template="dcb0160-deployment",
            template_version=1,
            created=date(2026, 2, 10),
        )
        assert Manifest.from_dict(manifest.to_dict()) == manifest

    def test_unknown_standard_is_rejected(self) -> None:
        with pytest.raises(ValidationError, match="standard"):
            Manifest(
                schema_version=1,
                project_id="x",
                name="y",
                standard="ISO14971",
                template="t",
                template_version=1,
                created=date(2026, 2, 10),
            )


class TestTheLogFlagsAHigherResidual:
    """A residual above the initial is the CSO's judgement, so a reader sees it."""

    def test_the_log_flags_a_residual_above_the_initial(self, hazard: Hazard) -> None:
        hazard.residual = Assessment(severity=5, likelihood=1)
        hazard.justification = "The workaround delays the ward round."

        log = render_hazard_log(hazards=[hazard], mitigations=[], name="Fictional file")

        assert re.search(r"S5 L1 → \*\*\d\*\* \(higher than initial\)", log)
        assert '!!! warning "Residual risk higher than initial"' in log

    def test_the_log_says_nothing_when_the_residual_is_lower(self, hazard: Hazard) -> None:
        log = render_hazard_log(hazards=[hazard], mitigations=[], name="Fictional file")

        assert "higher than initial" not in log


class TestAHazardCanWaitForItsResidualAssessment:
    """Layout rule 14: an open hazard may be saved before its residual risk is assessed.

    A residual assessment records the risk left after the mitigations, so it
    is never invented. Until there is one, the hazard counts as the worst risk.
    """

    def test_an_open_hazard_without_a_residual_round_trips(self, hazard: Hazard) -> None:
        hazard.residual = None

        data = hazard.to_frontmatter()
        read = Hazard.from_frontmatter(data, body=hazard.body)

        assert "residual" not in data
        assert read.residual is None
        assert read.residual_unassessed
        assert read == hazard

    @pytest.mark.parametrize("status", ["closed", "transferred"])
    def test_a_closed_or_transferred_hazard_needs_one(self, hazard: Hazard, status: str) -> None:
        data = {**hazard.to_frontmatter(), "status": status, "justification": "Fictional."}
        del data["residual"]

        with pytest.raises(ValidationError, match=f"a {status} hazard must have a residual"):
            Hazard.from_frontmatter(data)

    def test_it_counts_as_the_worst_risk_whatever_its_initial_one(self, hazard: Hazard) -> None:
        hazard.initial = Assessment(severity=1, likelihood=1)
        hazard.residual = None

        assert hazard.requires_elimination
        assert not hazard.residual_above_initial

    def test_a_null_residual_in_the_file_is_refused_not_read_as_missing(
        self, hazard: Hazard
    ) -> None:
        with pytest.raises(ValidationError, match="residual"):
            Hazard.from_frontmatter({**hazard.to_frontmatter(), "residual": None})

    def test_the_log_says_not_yet_assessed_and_blocks_go_live(self, hazard: Hazard) -> None:
        hazard.initial = Assessment(severity=1, likelihood=1)
        hazard.residual = None

        log = render_hazard_log(hazards=[hazard], mitigations=[], name="Fictional file")

        assert "Not yet assessed" in log
        assert "Residual risk requires elimination before go-live: HAZ-001" in log
        assert "HAZ-001 has no residual assessment yet, so it counts as the highest risk." in log
        assert "| Residual | Not yet assessed | Not yet assessed | Not yet assessed |" in log
        assert "No open hazard has a residual risk level requiring elimination" not in log

    def test_the_log_names_scored_and_unassessed_hazards_apart(self, hazard: Hazard) -> None:
        scored = Hazard.from_frontmatter(
            {
                **hazard.to_frontmatter(),
                "id": "HAZ-002",
                "initial": {"severity": 4, "likelihood": 4},
                "residual": {"severity": 4, "likelihood": 4},
            }
        )
        hazard.residual = None

        log = render_hazard_log(hazards=[hazard, scored], mitigations=[], name="Fictional file")

        assert "HAZ-002 has a derived residual risk level of 4 or 5." in log
        assert "HAZ-001 has no residual assessment yet" in log


class TestAnEmptyLog:
    @pytest.mark.parametrize("words", ["words", "legacy"])
    def test_it_says_only_that_no_hazards_are_recorded(self, words: WordWriting) -> None:
        expected = "\n".join(
            [
                GENERATED_BANNER,
                "",
                "# Hazard log",
                "",
                "Clinical safety hazards for **Fictional file**.",
                "",
                "No hazards have been recorded yet.",
                "",
            ]
        )

        log = render_hazard_log(hazards=[], mitigations=[], name="Fictional file", words=words)

        assert log == expected


class TestTheLogWritesItsWarningsAsTheSiteShowsThem:
    """A site that draws no callout gets each warning as words, the same everywhere.

    Turva shows a callout only as its raw text, so a safety file made since
    21 December 2026 names no callout extension, and its hazard log writes
    each warning as a paragraph whose first sentence is bold.
    """

    def test_a_go_live_block_is_bold_words(self, hazard: Hazard) -> None:
        hazard.residual = None

        log = render_hazard_log(
            hazards=[hazard], mitigations=[], name="Fictional file", callouts=False
        )

        assert "!!!" not in log
        assert (
            "**Residual risk requires elimination before go-live: HAZ-001.** HAZ-001 has no "
            "residual assessment yet, so it counts as the highest risk." in log
        )

    def test_no_go_live_block_is_bold_words(self, hazard: Hazard) -> None:
        hazard.residual = Assessment(severity=1, likelihood=1)

        log = render_hazard_log(
            hazards=[hazard], mitigations=[], name="Fictional file", callouts=False
        )

        assert "\n**No open hazard has a residual risk level requiring elimination.**\n" in log
        assert "!!!" not in log

    def test_a_higher_residual_is_bold_words(self, hazard: Hazard) -> None:
        hazard.residual = Assessment(severity=5, likelihood=1)
        hazard.justification = "The workaround delays the ward round."

        log = render_hazard_log(
            hazards=[hazard], mitigations=[], name="Fictional file", callouts=False
        )

        assert (
            "**Residual risk higher than initial.** The residual assessment scores this "
            "hazard higher than the initial one." in log
        )

    def test_a_site_that_draws_callouts_keeps_its_boxes(self, hazard: Hazard) -> None:
        hazard.residual = None

        log = render_hazard_log(hazards=[hazard], mitigations=[], name="Fictional file")

        assert '!!! danger "Residual risk requires elimination before go-live: HAZ-001"' in log
        assert "**Residual risk requires" not in log
