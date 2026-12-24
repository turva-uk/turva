"""Real document-pipeline proof and controlled HTML/resource boundaries."""

from __future__ import annotations

import json
import subprocess
from dataclasses import replace
from datetime import date
from io import BytesIO
from uuid import uuid4

import pytest
import yaml
from pypdf import PdfReader

from app.safetyfiles import pdf_worker
from app.safetyfiles.pdf_contract import (
    MARK_EXTENSION_CONFIGS,
    PDF_PAGES,
    PLAIN_EXTENSIONS,
    STRICT_EXTENSIONS,
    PDFExportError,
)
from app.safetyfiles.pdf_export import _site_shows_marks, run_pdf_worker, safety_file_pdf
from app.safetyfiles.pdf_worker import (
    FAVICON,
    MADE_WITH,
    MINUTES_AS_WRITTEN,
    NARRATIVE_AS_WRITTEN,
    article_html,
    build,
    built_path,
    deny_resources,
    document_html,
)
from demo.build import build as build_demo
from safety_file import Author, git
from safety_file.delegation import Actor, DelegatedPerson, Delegation, Delegations, Removal
from safety_file.errors import StaleVersionError
from safety_file.evidence import Decision, EvidenceRecord, Submission
from safety_file.team import FileTeam, TeamMember, TeamPerson
from safety_file.workshops import Workshop


def assert_every_page_has_a_draft_footer(reader):
    """ADR 0005: a detached page must retain its draft status (TH-001/007)."""
    for number, page in enumerate(reader.pages, 1):
        footer = " ".join(page.extract_text().strip().splitlines()[-3:])
        assert "DRAFT - not approval to deploy" in footer, (
            f"Page {number} has no explicit draft footer: {footer!r}"
        )


def test_real_demo_build_preserves_all_hazards_mitigation_evidence_and_source_version(settings):
    """TH-001/007: exercise the shipped Zensical -> WeasyPrint pipeline."""
    repository = build_demo(settings.SAFETY_FILE_ROOT / "demo")
    # An invalid repository build config must not be read or executed by export.
    # Its extensions are kept, since they say how the hazard log is written.
    settings_path = repository.root / "mkdocs.yml"
    settings_path.write_text(
        settings_path.read_text(encoding="utf-8") + "hooks: [does-not-exist.py]\n"
    )
    git.commit_all(
        repository.root,
        "test: repository config must not run",
        Author("Fictional tester", "tester@example.org"),
    )
    head = repository.head_sha
    result = safety_file_pdf(repository, expected_head=head)
    assert result.cached is False
    assert result.path.stat().st_mode & 0o777 == 0o600
    reader = PdfReader(BytesIO(result.path.read_bytes()))
    text = "\n".join(page.extract_text() for page in reader.pages)
    assert len(reader.pages) >= 7
    assert head in text.replace("\n", "")
    assert_every_page_has_a_draft_footer(reader)
    assert "Controlled contents" in text
    for hazard in repository.hazards():
        assert hazard.id in text
    for mitigation in repository.mitigations():
        assert mitigation.id in text
    assert "Mitigation evidence and narratives" in text
    assert text.count("Implementation evidence") == 7
    assert "Clinical safety workshops" in text
    assert "No workshop has been recorded." in text
    assert head in str(reader.metadata.title)
    assert reader.trailer["/Root"]["/MarkInfo"]["/Marked"]
    assert repository.head_sha == head
    assert repository.is_clean
    assert safety_file_pdf(repository, expected_head=head).cached is True


def test_the_cover_leads_with_the_system_and_every_footer_names_turva_quietly(settings):
    """The export reads as the deploying organisation's document: its cover
    leads with the system's name, and Turva's logo and wordmark sit small in
    every page's footer, the wordmark in Finlandica, installed in the image.
    The quiet branding must not replace the per-page draft warning."""
    repository = build_demo(settings.SAFETY_FILE_ROOT / "demo")

    result = safety_file_pdf(repository, expected_head=repository.head_sha)
    reader = PdfReader(BytesIO(result.path.read_bytes()))
    cover = reader.pages[0]
    first_line = cover.extract_text().strip().splitlines()[0]
    fonts = [str(font.get_object()["/BaseFont"]) for font in cover["/Resources"]["/Font"].values()]

    assert first_line.startswith(repository.manifest.name.split()[0])
    assert any("Finlandica" in name for name in fonts), fonts
    for page in reader.pages:
        footer = page.extract_text().strip().splitlines()
        assert any(line.strip().startswith("Turva") for line in footer[-3:]), footer[-3:]
    assert_every_page_has_a_draft_footer(reader)


def test_the_footer_logo_is_the_sites_own_rounded_favicon():
    """The footer draws the favicon inline, rounded corners and all, hidden from
    a screen reader beside the wordmark that names it."""
    assert 'rx="70.3"' in FAVICON.read_text(encoding="utf-8")
    assert 'rx="70.3"' in MADE_WITH
    assert 'aria-hidden="true"' in MADE_WITH
    assert "aria-label" not in MADE_WITH


def test_real_managed_file_pdf_includes_the_committed_team_not_live_roles(settings):
    """TH-004/007/009: personnel and its historical limits survive the export."""
    repository = build_demo(settings.SAFETY_FILE_ROOT / "managed-demo")
    person = TeamPerson(
        user_id=str(uuid4()),
        membership_id=str(uuid4()),
        appointment_id=str(uuid4()),
        name="Fictional replacement CSO",
        email="replacement@riverbank.example.nhs.uk",
    )
    team = FileTeam(
        organisation_id=str(uuid4()),
        organisation_name="Fictional replacement organisation",
        accountable=person,
        collaborators=(),
        members=(),
        reason="Fictional appointment change. <script>not active</script>",
    )
    repository.save_team(team, Author("Fictional administrator", "admin@example.org"))
    head = repository.head_sha
    result = safety_file_pdf(repository, expected_head=head)
    reader = PdfReader(BytesIO(result.path.read_bytes()))
    text = "\n".join(page.extract_text() for page in reader.pages)
    assert_every_page_has_a_draft_footer(reader)
    assert "Clinical safety team at this source version" in text
    assert "Fictional replacement CSO" in text
    assert "replacement@riverbank.example.nhs.uk" in text
    assert "not a check of current" in text
    assert "Narrative pages may retain earlier personnel" in text
    assert "<script>not active</script>" in text
    assert repository.head_sha == head
    assert repository.is_clean


def test_the_pdf_names_mitigation_members_and_everyone_who_saved_to_the_file(settings):
    """TH-006, ADRs 0015 and 0016: every delegation, removed ones included, and
    every contributor are in front of a reviewer."""
    repository = build_demo(settings.SAFETY_FILE_ROOT / "members-demo")
    cso = TeamPerson(
        user_id=str(uuid4()),
        membership_id=str(uuid4()),
        appointment_id=str(uuid4()),
        name="Fictional accountable CSO",
        email="accountable@riverbank.example.nhs.uk",
    )
    identity = {
        "user_id": str(uuid4()),
        "membership_id": str(uuid4()),
        "tenure_id": str(uuid4()),
        "name": "Fictional supplier engineer",
        "email": "engineer@supplier.example.com",
    }
    member = TeamMember(**identity)
    by = Actor(user_id=cso.user_id, name=cso.name, email=cso.email)
    mitigation_id = repository.mitigations()[0].id
    removed = Delegation(
        id=str(uuid4()),
        mitigation_id=mitigation_id,
        person=DelegatedPerson(**identity),
        ask="Fictional: check the first threshold.",
        delegated_by=by,
        delegated_at="2026-12-20T09:00:00+00:00",
        removed=Removal(by=by, at="2026-12-21T09:00:00+00:00", reason="Fictional: done."),
    )
    active = Delegation(
        id=str(uuid4()),
        mitigation_id=mitigation_id,
        person=DelegatedPerson(**identity),
        ask="Fictional: check the alert thresholds.",
        delegated_by=by,
        delegated_at="2026-12-21T10:00:00+00:00",
    )
    team = FileTeam(
        organisation_id=str(uuid4()),
        organisation_name="Fictional organisation",
        accountable=cso,
        collaborators=(),
        members=(),
        reason="Fictional: the engineer checks the alert thresholds.",
    )
    author = Author("Fictional former administrator", "former@example.org")
    repository.save_team(team, author)
    repository.save_delegations(
        Delegations((removed, active)),
        author,
        message="feat(delegation): delegate a mitigation",
        team=replace(team, members=(member,)),
    )

    result = safety_file_pdf(repository, expected_head=repository.head_sha)
    text = "\n".join(
        page.extract_text() for page in PdfReader(BytesIO(result.path.read_bytes())).pages
    )

    assert "Mitigation members" in text
    assert "Fictional supplier engineer" in text
    # The PDF wraps long lines, so the delegations are read with the breaks folded.
    flat = " ".join(text.split())
    assert "Delegations" in flat
    assert "Ask: Fictional: check the alert thresholds. Access recorded as active." in flat
    assert "Ask: Fictional: check the first threshold. Access removed" in flat
    assert "by Fictional accountable CSO: Fictional: done." in flat
    assert "Evidence from members" in flat
    assert "Everyone who has saved to this file" in text
    assert "Fictional former administrator" in text
    assert "not who may change it now" in text


def test_the_pdf_records_every_member_submission_and_what_became_of_it(settings):
    """TH-006, ADR 0018: a reviewer sees every piece of member evidence, waiting,
    verified, returned or replaced, with who decided, when and why."""
    repository = build_demo(settings.SAFETY_FILE_ROOT / "evidence-demo")
    cso = TeamPerson(
        user_id=str(uuid4()),
        membership_id=str(uuid4()),
        appointment_id=str(uuid4()),
        name="Fictional accountable CSO",
        email="accountable@riverbank.example.nhs.uk",
    )
    identity = {
        "user_id": str(uuid4()),
        "membership_id": str(uuid4()),
        "tenure_id": str(uuid4()),
        "name": "Fictional supplier engineer",
        "email": "engineer@supplier.example.com",
    }
    by = Actor(user_id=cso.user_id, name=cso.name, email=cso.email)
    mitigation_id = repository.mitigations()[0].id
    delegation = Delegation(
        id=str(uuid4()),
        mitigation_id=mitigation_id,
        person=DelegatedPerson(**identity),
        ask="Fictional: evidence the alert thresholds.",
        delegated_by=by,
        delegated_at="2026-12-20T09:00:00+00:00",
    )
    team = FileTeam(
        organisation_id=str(uuid4()),
        organisation_name="Fictional organisation",
        accountable=cso,
        collaborators=(),
        members=(TeamMember(**identity),),
        reason="Fictional: the engineer evidences the alert thresholds.",
    )
    author = Author("Fictional accountable CSO", "accountable@riverbank.example.nhs.uk")
    repository.save_team(replace(team, members=()), author)
    repository.save_delegations(
        Delegations((delegation,)), author, message="feat(delegation): delegate", team=team
    )
    based_on = repository.head_sha
    ids = [str(uuid4()) for _ in range(4)]

    def sent(index: int, statement: str, **changes) -> Submission:
        return Submission(
            id=ids[index],
            delegation_id=delegation.id,
            mitigation_id=mitigation_id,
            person=delegation.person,
            statement=statement,
            references=("Fictional test log TL-42",) if index == 0 else (),
            based_on=based_on,
            submitted_at=f"2026-12-2{index}T10:00:00+00:00",
            **changes,
        )

    record = EvidenceRecord(
        (
            sent(
                0,
                "Fictional: thresholds set.",
                decision=Decision(by=by, at="2026-12-20T12:00:00+00:00", outcome="verified"),
            ),
            sent(
                1,
                "Fictional: thresholds changed.",
                decision=Decision(
                    by=by,
                    at="2026-12-21T12:00:00+00:00",
                    outcome="returned",
                    reason="Fictional: name the test dates.",
                ),
            ),
            sent(2, "Fictional: first draft of the dates.", replaced_by=ids[3]),
            sent(3, "Fictional: tested on 1 December."),
        )
    )
    repository.save_evidence(record, author, message="feat(evidence): fictional history")

    result = safety_file_pdf(repository, expected_head=repository.head_sha)
    text = "\n".join(
        page.extract_text() for page in PdfReader(BytesIO(result.path.read_bytes())).pages
    )
    flat = " ".join(text.split())

    assert "Evidence from members" in flat
    assert "A verification is a CSO's recorded judgement" in flat
    assert f"{mitigation_id} from Fictional supplier engineer" in flat
    assert f"on source version {based_on}" in flat
    assert "References: Fictional test log TL-42" in flat
    assert "References: None given." in flat
    assert (
        "Verified 2026-12-20T12:00:00+00:00 by Fictional accountable CSO "
        "<accountable@riverbank.example.nhs.uk>." in flat
    )
    assert "Returned 2026-12-21T12:00:00+00:00 by Fictional accountable CSO" in flat
    assert ": Fictional: name the test dates." in flat
    assert "Replaced by a later submission before it was decided." in flat
    assert "Waiting for a CSO to verify or return it." in flat
    for statement in (
        "Fictional: thresholds set.",
        "Fictional: thresholds changed.",
        "Fictional: first draft of the dates.",
        "Fictional: tested on 1 December.",
    ):
        assert statement in flat


def test_an_unassessed_residual_reads_the_same_in_the_pdf(settings):
    """Layout rule 14: the export says "Not yet assessed", as the hazard log does."""
    from dataclasses import replace

    repository = build_demo(settings.SAFETY_FILE_ROOT / "unassessed-demo")
    open_hazard = next(hazard for hazard in repository.hazards() if hazard.status == "open")
    repository.save_hazard(
        replace(open_hazard, residual=None),
        Author("Fictional CSO", "cso@riverbank.example.nhs.uk"),
    )

    result = safety_file_pdf(repository, expected_head=repository.head_sha)
    text = "\n".join(
        page.extract_text() for page in PdfReader(BytesIO(result.path.read_bytes())).pages
    )

    assert "Not yet assessed" in text
    assert f"{open_hazard.id} has no residual assessment yet" in " ".join(text.split())


def test_details_typed_with_marks_read_as_typed_in_the_pdf(settings):
    """TH-007: a typed `*`, `|` or `<div>` is the words typed, never formatting."""
    from app.accounts.models import User
    from app.safetyfiles.services import SafetyFileDetails, template_values
    from safety_file import SafetyFileRepository

    details = SafetyFileDetails(
        name='BP "Home" *beta* | <div>',
        standard="DCB0160",
        intended_use="# Not a heading\n1. Not a list",
    )
    owner = User(email="a.patel@riverbank.example.nhs.uk", first_name="Ann", last_name="*Smith*")
    repository = SafetyFileRepository.create(
        settings.SAFETY_FILE_ROOT / "typed-details",
        name=details.name,
        standard=details.standard,
        template_dir=settings.SAFETY_FILE_TEMPLATE_ROOT / "dcb0160-deployment",
        values=template_values(details, owner, "R&D \\ Unit_1 ~ North"),
        author=Author("Fictional CSO", "cso@riverbank.example.nhs.uk"),
    )

    result = safety_file_pdf(repository, expected_head=repository.head_sha)
    text = " ".join(
        "\n".join(
            page.extract_text() for page in PdfReader(BytesIO(result.path.read_bytes())).pages
        ).split()
    )

    for typed in (
        details.name,
        "R&D \\ Unit_1 ~ North",
        "Ann *Smith*",
        "# Not a heading",
        "1. Not a list",
    ):
        assert typed in text, typed


def _typed_hazard_log_file(settings, folder):
    """The demo, renamed and with a hazard title and owner that hold marks."""
    from dataclasses import replace

    repository = build_demo(settings.SAFETY_FILE_ROOT / folder)
    author = Author("Fictional CSO", "cso@riverbank.example.nhs.uk")
    first = repository.hazards()[0]
    repository.save_hazard(
        replace(first, title="Dose *must* be checked", owner="j_okafor@riverbank.example.nhs.uk"),
        author,
    )

    return repository, author


def _legacy_log(repository):
    from safety_file.render import draws_callouts, render_hazard_log

    return render_hazard_log(
        hazards=repository.hazards(),
        mitigations=repository.mitigations(),
        name=repository.manifest.name,
        words="legacy",
        callouts=draws_callouts(repository.site_settings_at(repository.head_sha)),
    )


def test_a_hazard_log_written_before_escaping_still_exports(settings):
    """TH-008: the older writing passes the check, from the same risk derivation."""
    repository, author = _typed_hazard_log_file(settings, "legacy-log-demo")
    (repository.root / "docs" / "hazards" / "index.md").write_text(
        _legacy_log(repository), encoding="utf-8"
    )
    git.commit_all(repository.root, "test: a log written before escaping", author)

    result = safety_file_pdf(repository, expected_head=repository.head_sha)
    text = " ".join(
        "\n".join(
            page.extract_text() for page in PdfReader(BytesIO(result.path.read_bytes())).pages
        ).split()
    )

    assert "Dose *must* be checked" in text
    assert "j_okafor@riverbank.example.nhs.uk" in text


@pytest.mark.parametrize("legacy", [False, True], ids=["as words", "before escaping"])
def test_a_stale_hazard_log_refuses_a_pdf_in_either_form(settings, legacy):
    repository, author = _typed_hazard_log_file(settings, f"stale-log-demo-{legacy}")
    log = repository.root / "docs" / "hazards" / "index.md"
    written = _legacy_log(repository) if legacy else log.read_text(encoding="utf-8")
    level = repository.hazards()[0].initial.risk_level
    shown = f"→ **{level}**"
    assert shown in written
    log.write_text(written.replace(shown, f"→ **{1 if level != 1 else 2}**", 1), encoding="utf-8")
    git.commit_all(repository.root, "test: a stale log", author)

    with pytest.raises(PDFExportError, match="does not match the current canonical"):
        safety_file_pdf(repository, expected_head=repository.head_sha)


@pytest.fixture
def site(tmp_path):
    for source, label in PDF_PAGES:
        path = tmp_path / built_path(source)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            f'<article class="md-content__inner"><h1 id="title">{label}</h1><p>Recorded evidence</p></article>'
        )
    return tmp_path


@pytest.mark.parametrize(
    "markup",
    [
        '<img src="https://untrusted.example.org/image.png">',
        '<img src="file:///etc/passwd">',
        "<style>p {display:none}</style>",
        "<script>ignored()</script>",
        '<p style="display:none">Hidden evidence</p>',
        '<iframe src="https://untrusted.example.org"></iframe>',
        '<a href="javascript:ignored()">Unsafe link</a>',
    ],
)
def test_unsupported_active_or_embedded_content_blocks_export(site, markup):
    (site / "index.html").write_text(f'<article class="md-content__inner">{markup}</article>')
    with pytest.raises(PDFExportError):
        article_html(site, "index.md", 0)


def test_underlined_and_struck_words_reach_the_download(site):
    (site / "index.html").write_text(
        '<article class="md-content__inner"><p><ins>Checked</ins> and <del>withdrawn</del></p></article>'
    )

    drawn = article_html(site, "index.md", 0)

    assert "<ins>Checked</ins>" in drawn
    assert "<del>withdrawn</del>" in drawn


@pytest.mark.parametrize("marks", [True, False], ids=["site shows them", "site does not"])
def test_the_download_reads_underline_and_strikethrough_only_where_the_site_does(
    tmp_path, monkeypatch, marks
):
    named: list = []

    def stop(command, **kwargs):
        settings = yaml.safe_load((tmp_path / "mkdocs.yml").read_text(encoding="utf-8"))
        named.extend(settings["markdown_extensions"])
        raise subprocess.CalledProcessError(1, command)

    monkeypatch.setattr(pdf_worker.subprocess, "run", stop)
    job = {"name": "Fictional", "pages": {source: "One.\n" for source, _ in PDF_PAGES}}

    with pytest.raises(PDFExportError):
        build({**job, "marks": marks}, tmp_path, tmp_path / "out.pdf")

    marked = [{name: setting} for name, setting in MARK_EXTENSION_CONFIGS.items()]
    assert named == [*STRICT_EXTENSIONS, *(marked if marks else [])]


@pytest.mark.parametrize("callouts", [True, False], ids=["site draws them", "site does not"])
def test_the_download_reads_callouts_only_where_the_site_does(tmp_path, monkeypatch, callouts):
    named: list = []

    def stop(command, **kwargs):
        settings = yaml.safe_load((tmp_path / "mkdocs.yml").read_text(encoding="utf-8"))
        named.extend(settings["markdown_extensions"])
        raise subprocess.CalledProcessError(1, command)

    monkeypatch.setattr(pdf_worker.subprocess, "run", stop)
    job = {"name": "Fictional", "pages": {source: "One.\n" for source, _ in PDF_PAGES}}

    with pytest.raises(PDFExportError):
        build({**job, "callouts": callouts}, tmp_path, tmp_path / "out.pdf")

    assert named == list(STRICT_EXTENSIONS if callouts else PLAIN_EXTENSIONS)
    assert ("admonition" in named) is callouts


def test_a_new_files_download_reads_underline_and_strikethrough_and_an_older_ones_does_not(
    settings,
):
    repository = build_demo(settings.SAFETY_FILE_ROOT / "demo")

    assert _site_shows_marks(repository, repository.head_sha) is True

    (repository.root / "mkdocs.yml").write_text('site_name: "Older file"\n')
    git.commit_all(
        repository.root,
        "test: an older file's settings",
        Author("Fictional tester", "tester@example.org"),
    )

    assert _site_shows_marks(repository, repository.head_sha) is False


def test_missing_articles_and_pages_are_not_silently_skipped(site):
    (site / "index.html").write_text("<p>No article</p>")
    with pytest.raises(PDFExportError, match="no content article"):
        article_html(site, "index.md", 0)
    (site / "index.html").unlink()
    with pytest.raises(PDFExportError, match="missing"):
        article_html(site, "index.md", 0)


def test_links_are_references_not_uncontrolled_file_fetches(site):
    (site / "index.html").write_text(
        '<article class="md-content__inner"><h1 id="scope">Scope</h1><a href="#scope">Here</a><a href="assets/evidence.pdf">Evidence attachment</a><a href="https://digital.nhs.uk/">NHSE</a></article>'
    )
    output = article_html(site, "index.md", 0)
    assert 'id="page-0-scope"' in output
    assert 'href="#page-0-scope"' in output
    assert "not embedded" in output
    assert 'href="assets/' not in output
    assert 'href="https://digital.nhs.uk/"' in output
    with pytest.raises(PDFExportError):
        deny_resources("file:///etc/passwd")
    with pytest.raises(PDFExportError):
        deny_resources("https://untrusted.example.org/secret")


#: The reader a hazard's page draws a narrative with, as the export sends it.
PAGE_READER = {
    "extensions": ["admonition", "pymdownx.details", "pymdownx.superfences", "tables", "toc"],
    "configs": {},
}


def narrative_job(hazard_body: str, *, formatted: bool, mitigation_body: str = "") -> dict:
    return {
        "name": "Fictional deployment",
        "head": "a" * 40,
        "committed_at": "2026-11-11",
        "author_name": "Fictional tester",
        "author_email": "tester@example.org",
        "narrative_reader": PAGE_READER,
        "hazards": [
            {
                "id": "HAZ-001",
                "title": "Fictional hazard",
                "body": hazard_body,
                "narrative": {"source": hazard_body, "formatted": formatted},
            }
        ],
        "mitigations": [
            {
                "id": "MIT-001",
                "title": "Fictional control",
                "owner": "tester@example.org",
                "status": "implemented",
                "control_type": "procedural",
                "created": "2026-11-11",
                "updated": "2026-11-11",
                "hazards": ["HAZ-001"],
                "evidence": "Fictional pilot report",
                "body": mitigation_body,
                "narrative": {"source": mitigation_body, "formatted": True},
            }
        ],
    }


def test_appendices_include_recorded_narratives_without_interpreting_html(site):
    """Raw HTML a page cannot draw is never run: its source is printed under the warning."""
    job = narrative_job(
        "<script>recorded as text</script>",
        formatted=False,
        mitigation_body="Additional implementation detail",
    )

    output = document_html(job, site)

    assert "<script>" not in output
    assert (
        f'<p class="warning">{NARRATIVE_AS_WRITTEN}</p>'
        '<pre class="recorded">&lt;script&gt;recorded as text&lt;/script&gt;</pre>'
    ) in output
    assert output.count(NARRATIVE_AS_WRITTEN) == 1
    assert "Fictional pilot report" in output
    assert '<div class="narrative"><p>Additional implementation detail</p></div>' in output
    assert "Attachments are references, not embedded" in output
    assert "Recorded Markdown text, not interpreted HTML" not in output
    assert "<h3>Recorded narrative</h3>" in output


def test_a_narrative_is_formatted_with_its_headings_beneath_its_records():
    body = (
        "## How this was identified\n\n- *First* check\n- See [the report](https://example.org)\n"
    )

    output = pdf_worker.narrative_html(
        narrative_job(body, formatted=True)["hazards"][0], narrative_job(body, formatted=True)
    )

    assert output.startswith('<div class="narrative"><h4 id="narrative-HAZ-001-')
    assert ">How this was identified</h4>" in output
    assert "<li><em>First</em> check</li>" in output
    assert '<a href="https://example.org">the report</a>' in output
    assert "##" not in output


def test_a_narrative_outside_the_allowlist_is_printed_as_written():
    """Even where the page drew it, anything the PDF does not allow falls back whole."""
    body = 'Fictional text\n\n<div onclick="run()">Not run</div>\n'
    job = narrative_job(body, formatted=True)

    output = pdf_worker.narrative_html(job["hazards"][0], job)

    assert output.startswith(f'<p class="warning">{NARRATIVE_AS_WRITTEN}</p>')
    assert "onclick=" not in output.replace("onclick=&quot;", "")
    assert "&lt;div onclick=&quot;run()&quot;&gt;Not run&lt;/div&gt;" in output


def test_a_narrative_the_page_cannot_draw_is_sent_to_be_printed_as_written(settings, monkeypatch):
    from app.safetyfiles import pdf_export
    from app.safetyfiles.documents import unavailable

    repository = build_demo(settings.SAFETY_FILE_ROOT / "unshown-demo")
    hazard = repository.hazards()[0]
    monkeypatch.setattr(
        pdf_export, "shown_reading", lambda *args, **kwargs: unavailable("too-complex")
    )

    sent = pdf_export._narrative(repository, hazard, None)

    assert sent["formatted"] is False
    assert sent["source"]


def test_a_narrative_the_page_draws_whole_is_sent_to_be_formatted(settings):
    from app.safetyfiles import pdf_export
    from app.safetyfiles.documents import site_reading_at

    repository = build_demo(settings.SAFETY_FILE_ROOT / "shown-demo")
    hazard = repository.hazards()[0]

    sent = pdf_export._narrative(
        repository, hazard, site_reading_at(repository, repository.head_sha)
    )

    assert sent == {"source": hazard.body, "formatted": True}


def test_an_empty_narrative_says_so():
    job = narrative_job("", formatted=True)

    assert pdf_worker.narrative_html(job["hazards"][0], job) == "<p>Not recorded.</p>"


def test_the_export_formats_narratives_as_their_pages_do(settings):
    """Issue #279: no Markdown symbols in a formatted narrative; a locked part is its raw text.

    The page shows an image or HTML, which an editor would lock, as its raw
    text in place, so the download does too, with the rest formatted.
    """
    from dataclasses import replace

    repository = build_demo(settings.SAFETY_FILE_ROOT / "narrative-demo")
    author = Author("Fictional CSO", "cso@riverbank.example.nhs.uk")
    first, second, third = repository.hazards()[:3]
    repository.save_hazard(
        replace(
            first,
            body="## Fictional heading\n\n- *Stressed* item\n- [A link](https://example.org)\n",
        ),
        author,
    )
    repository.save_hazard(replace(second, body="![A fictional chart](chart.png)\n"), author)
    repository.save_hazard(replace(third, body='<span title="x">Fictional HTML</span>\n'), author)

    result = safety_file_pdf(repository, expected_head=repository.head_sha)
    text = "\n".join(
        page.extract_text() for page in PdfReader(BytesIO(result.path.read_bytes())).pages
    )
    appendix = text[
        text.index("Additional hazard narratives", text.index("Controlled contents") + 1) :
    ]

    assert "Fictional heading" in appendix
    assert "## Fictional heading" not in appendix
    assert "*Stressed*" not in appendix
    assert "[A link]" not in appendix
    assert "Turva cannot show this narrative's formatting faithfully" not in appendix
    assert "![A fictional chart](chart.png)" in appendix
    assert '<span title="x">Fictional HTML</span>' in appendix


def test_worker_receives_no_application_secrets_and_rejects_incomplete_output(
    tmp_path, monkeypatch
):
    def incomplete(command, **kwargs):
        assert set(kwargs["env"]) == {"PATH", "HOME", "LANG", "RAYON_NUM_THREADS"}
        assert kwargs["timeout"] == 90
        (tmp_path / "document.pdf").write_bytes(b"%PDF-incomplete")

    monkeypatch.setattr(subprocess, "run", incomplete)
    with pytest.raises(PDFExportError, match="complete PDF"):
        run_pdf_worker({}, tmp_path)


@pytest.mark.parametrize("kind", ["timeout", "controlled-failure", "unexpected-failure"])
def test_worker_failures_never_return_a_download(tmp_path, monkeypatch, kind):
    def fail(command, **kwargs):
        if kind == "timeout":
            raise subprocess.TimeoutExpired(command, kwargs["timeout"])
        raise subprocess.CalledProcessError(
            2 if kind == "controlled-failure" else 1,
            command,
            output=json.dumps({"detail": "Unsupported source content. No PDF was produced."}),
            stderr="Private build diagnostics must not reach the client.",
        )

    monkeypatch.setattr(subprocess, "run", fail)
    with pytest.raises(PDFExportError) as error:
        run_pdf_worker({}, tmp_path)
    assert "Private build diagnostics" not in str(error.value)
    assert "No" in str(error.value)


def _captured_job(repository, monkeypatch) -> dict:
    """The job a download would build, captured before the build runs."""
    jobs: list[dict] = []

    def capture(job, directory):
        jobs.append(job)
        raise PDFExportError("Captured.")

    monkeypatch.setattr("app.safetyfiles.pdf_export.run_pdf_worker", capture)

    with pytest.raises(PDFExportError):
        safety_file_pdf(repository, expected_head=repository.head_sha)

    return jobs[0]


def _add_to_plan(repository, text: str) -> None:
    plan = repository.root / "docs" / "clinical-risk-management-plan.md"
    plan.write_text(plan.read_text(encoding="utf-8") + f"\n{text}\n", encoding="utf-8")
    git.commit_all(
        repository.root, "test: add to the plan", Author("Fictional tester", "tester@example.org")
    )


def test_the_download_shows_a_locked_part_as_its_raw_text(settings, monkeypatch):
    """Turva draws only what a person can edit: raw HTML is built as its raw text."""
    repository = build_demo(settings.SAFETY_FILE_ROOT / "demo")
    html = '<div class="fictional">Before every fictional clinic.</div>'
    _add_to_plan(repository, html)

    page = _captured_job(repository, monkeypatch)["pages"]["clinical-risk-management-plan.md"]

    assert f"```\n{html}\n```" in page
    assert page.count("<div") == 1


def test_a_new_files_download_shows_a_callout_as_the_words_typed(settings, monkeypatch):
    """A new file's site draws no callout, so neither does its download."""
    repository = build_demo(settings.SAFETY_FILE_ROOT / "demo")
    callout = '!!! note "Check the dose"\n    Before every fictional clinic.'
    _add_to_plan(repository, callout)

    job = _captured_job(repository, monkeypatch)

    assert job["callouts"] is False
    assert f"\n{callout}\n" in job["pages"]["clinical-risk-management-plan.md"]
    assert "```" not in job["pages"]["clinical-risk-management-plan.md"]


RECORDER = Actor(
    user_id=str(uuid4()), name="Fictional Anita Patel", email="anita@riverbank.example.nhs.uk"
)


def recorded_workshop(held_on: date, **details) -> Workshop:
    return Workshop(
        held_on=held_on,
        next_due_by=details.pop("next_due_by", None),
        recorded_by=RECORDER,
        recorded_at="2026-12-23T10:00:00+00:00",
        **details,
    )


def workshops_job(*workshops: dict) -> dict:
    return {**narrative_job("", formatted=True), "workshops": list(workshops)}


def workshop_entry(number: int, held_on: str, minutes: str = "", **details) -> dict:
    return {
        "id": f"workshop-{number}",
        "number": number,
        "held_on": held_on,
        "next_due_by": details.get("next_due_by"),
        "title": details.get("title"),
        "attendees": details.get("attendees", []),
        "recorded_by": "Fictional Anita Patel",
        "recorded_at": "2026-12-23T10:00:00+00:00",
        "body": minutes,
        "narrative": {"source": minutes, "formatted": details.get("formatted", True)},
    }


def test_the_pdf_lists_each_workshop_with_its_details_and_minutes(site):
    """ADR 0019: the PDF carries every workshop, with "-" for a detail not given."""
    job = workshops_job(
        workshop_entry(
            2,
            "2026-12-14",
            "## Found\n\nTwo hazards found.\n",
            next_due_by="2027-06-01",
            title="Go-live hazard workshop",
            attendees=["Fictional Sam Okafor", "Fictional ward manager"],
        ),
        workshop_entry(1, "2026-06-10"),
    )

    output = document_html(job, site)

    assert "<li>Clinical safety workshops and their minutes</li>" in output
    workshops = output[output.index("<h1>Clinical safety workshops</h1>") :]
    assert workshops.index("Held on 2026-12-14: Go-live hazard workshop") < workshops.index(
        "Held on 2026-06-10"
    )
    assert "<p><strong>Next due by:</strong> 2027-06-01</p>" in workshops
    assert (
        "<p><strong>Attendees:</strong> Fictional Sam Okafor, Fictional ward manager</p>"
        in workshops
    )
    assert "<p><strong>Recorded by:</strong> Fictional Anita Patel</p>" in workshops
    assert ">Found</h4>" in workshops
    assert "<p>Two hazards found.</p>" in workshops
    assert "<p><strong>Next due by:</strong> -</p>" in workshops
    assert "<p><strong>Attendees:</strong> -</p>" in workshops
    assert "<h3>Minutes</h3><p>Not recorded.</p>" in workshops


def test_minutes_outside_the_allowlist_are_printed_as_written_under_a_warning(site):
    minutes = 'Fictional minutes\n\n<div onclick="run()">Not run</div>\n'

    output = document_html(workshops_job(workshop_entry(1, "2026-12-14", minutes)), site)

    assert f'<p class="warning">{MINUTES_AS_WRITTEN}</p>' in output
    assert "&lt;div onclick=&quot;run()&quot;&gt;Not run&lt;/div&gt;" in output
    assert '<div onclick="run()">' not in output


def test_a_file_with_no_workshops_says_none_has_been_recorded(site):
    output = document_html(workshops_job(), site)

    assert "<h1>Clinical safety workshops</h1>" in output
    assert "<p>No workshop has been recorded.</p>" in output


def test_the_export_sends_the_workshops_newest_held_first_with_their_minutes(settings, monkeypatch):
    repository = build_demo(settings.SAFETY_FILE_ROOT / "workshops-demo")
    author = Author(RECORDER.name, RECORDER.email)
    repository.record_workshop(recorded_workshop(date(2026, 6, 10)), author)
    repository.record_workshop(
        recorded_workshop(
            date(2026, 12, 14),
            next_due_by=date(2027, 6, 1),
            title="Go-live hazard workshop",
            attendees=("Fictional Sam Okafor",),
        ),
        author,
        minutes="Two hazards found.\n",
    )
    repository.record_workshop(recorded_workshop(date(2026, 11, 30)), author)

    sent = _captured_job(repository, monkeypatch)["workshops"]

    assert [workshop["held_on"] for workshop in sent] == ["2026-12-14", "2026-11-30", "2026-06-10"]
    assert sent[0]["title"] == "Go-live hazard workshop"
    assert sent[0]["attendees"] == ["Fictional Sam Okafor"]
    assert sent[0]["next_due_by"] == "2027-06-01"
    assert sent[0]["recorded_by"] == "Fictional Anita Patel"
    assert sent[0]["body"] == "Two hazards found.\n"
    assert sent[0]["narrative"] == {"source": "Two hazards found.\n", "formatted": True}
    assert sent[1]["body"] == ""


def test_minutes_saved_after_the_opened_version_are_never_exported_with_it(settings):
    """ADR 0005: a download is of the opened version, so later minutes are refused, not mixed in."""
    repository = build_demo(settings.SAFETY_FILE_ROOT / "minutes-demo")
    author = Author(RECORDER.name, RECORDER.email)
    repository.record_workshop(recorded_workshop(date(2026, 12, 14)), author)
    opened = repository.head_sha
    repository.save_workshop_minutes(1, "Written after the page opened.\n", author=author)

    with pytest.raises(StaleVersionError):
        safety_file_pdf(repository, expected_head=opened)


@pytest.mark.parametrize(
    ("stored", "shown"),
    [
        ("2026-12-24T08:26:03.709831+00:00", "24 December 2026, 08:26 UTC"),
        ("2026-06-10T10:00:00+01:00", "10 June 2026, 09:00 UTC"),
        ("2026-12-31T23:30:00-01:00", "1 January 2027, 00:30 UTC"),
        ("not a time", "not a time"),
        ("2026-12-24T08:26:03", "2026-12-24T08:26:03"),
    ],
)
def test_when_a_workshop_was_recorded_reads_as_a_day_and_a_time_in_utc(stored, shown):
    assert pdf_worker.recorded_time(stored) == shown


def test_the_pdf_prints_when_a_workshop_was_recorded_in_short(site):
    output = document_html(workshops_job(workshop_entry(1, "2026-12-14")), site)

    assert "<p><strong>Recorded at:</strong> 23 December 2026, 10:00 UTC</p>" in output
    assert "2026-12-23T10:00:00+00:00" not in output
