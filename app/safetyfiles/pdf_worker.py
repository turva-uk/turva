"""Bounded Zensical/WeasyPrint worker. No Django settings or repository access.

Adaptation of the RCPCH rendered-article/print-CSS approach, not a generic HTML
renderer. See pdf-export-notice.md for upstream provenance and licence.
"""

from __future__ import annotations

import html
import json
import re
import resource
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import unquote, urlsplit

import markdown
import yaml
from bs4 import BeautifulSoup, Tag
from weasyprint import CSS, HTML

from app.safetyfiles.pdf_contract import (
    MARK_EXTENSION_CONFIGS,
    PDF_PAGES,
    PLAIN_EXTENSIONS,
    STRICT_EXTENSIONS,
    PDFExportError,
)

# This proof deliberately supports textual safety evidence. External/local
# resource loading is denied, not silently replaced by a missing image.
SAFE_TAGS = {
    "a",
    "p",
    "div",
    "span",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "strong",
    "em",
    "b",
    "i",
    "s",
    "del",
    "ins",
    "br",
    "hr",
    "pre",
    "code",
    "blockquote",
    "ul",
    "ol",
    "li",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    "caption",
    "details",
    "summary",
    "sup",
    "sub",
    "dl",
    "dt",
    "dd",
    "abbr",
}
SAFE_ATTRIBUTES = {
    "id",
    "class",
    "href",
    "title",
    "colspan",
    "rowspan",
    "align",
    "open",
    "tabindex",
    "rel",
    "target",
}
SAFE_CLASSES = {
    "admonition",
    "admonition-title",
    "note",
    "info",
    "warning",
    "danger",
    "success",
    "tip",
    "caution",
    "attention",
    "important",
    "highlight",
    "language-text",
    "language-python",
    "md-typeset__scrollwrap",
    "md-typeset__table",
}


def built_path(source: str) -> str:
    path = Path(source)
    return (
        (path.parent / "index.html").as_posix()
        if path.name == "index.md"
        else (path.with_suffix("") / "index.html").as_posix()
    )


class UnsupportedHTML(PDFExportError):
    """Built HTML holds something outside the PDF's allowlist."""


def article_html(site: Path, source: str, index: int) -> str:
    path = site / built_path(source)
    if not path.is_file():
        raise PDFExportError("A required built page is missing. No partial PDF was produced.")
    soup = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
    article = soup.find("article", class_="md-content__inner")
    if article is None:
        raise PDFExportError("A required page has no content article. No partial PDF was produced.")
    for control in article.select("a.headerlink, a.md-content__button"):
        control.decompose()
    checked_html(article, prefix=f"page-{index}-", where=f"The page docs/{source}")
    return article.decode_contents()


def checked_html(root: Tag, *, prefix: str, where: str) -> None:
    """Hold *root* to the PDF's allowlist, in place: one walk for every page and narrative.

    Args:
        root: The built HTML to check.
        prefix: Put before every `id` and in-page link, so ids from
            different pages and narratives never clash.
        where: What the HTML is, such as "The page docs/index.md", for the
            error.

    Raises:
        UnsupportedHTML: A tag, attribute or link scheme outside the
            allowlist.
    """
    for tag in root.find_all(True):
        if tag.name not in SAFE_TAGS or set(tag.attrs) - SAFE_ATTRIBUTES:
            raise UnsupportedHTML(
                f"{where} contains unsupported HTML ({tag.name}; attributes: {', '.join(sorted(set(tag.attrs) - SAFE_ATTRIBUTES)) or 'none'}). The PDF proof supports text, tables and ordinary links only; no partial download was produced."
            )
        # Only trusted print classes can affect layout. Unrecognised classes
        # are formatting, not evidence; their text remains in the document.
        if "class" in tag.attrs:
            tag["class"] = [item for item in tag["class"] if item in SAFE_CLASSES]
        if tag.name == "details":
            tag["open"] = ""
        if "id" in tag.attrs:
            tag["id"] = f"{prefix}{tag['id']}"
        if tag.name == "a" and "href" in tag.attrs:
            # WeasyPrint recognises rel=attachment as an instruction to fetch
            # and embed a file. Links in this proof are references only.
            tag.attrs.pop("rel", None)
            href = str(tag["href"])
            parsed = urlsplit(href)
            if parsed.scheme and parsed.scheme not in {"http", "https", "mailto"}:
                raise UnsupportedHTML(
                    "A source link uses an unsupported URL scheme. No PDF was produced."
                )
            if href.startswith("#"):
                tag["href"] = f"#{prefix}{unquote(href[1:])}"
            elif not parsed.scheme:
                # Relative document/attachment links are source references,
                # not file:// links into a temporary build directory.
                tag.attrs.pop("href")
                tag.append(f" [source reference: {href}; not embedded]")


#: Printed above a narrative Turva cannot show formatted, over its source.
NARRATIVE_AS_WRITTEN = (
    "Turva cannot show this narrative's formatting faithfully, so its recorded text is "
    "shown as written. Review its markup before relying on it."
)

#: Printed above minutes Turva cannot show formatted, over their source.
MINUTES_AS_WRITTEN = (
    "Turva cannot show these minutes' formatting faithfully, so their recorded text is "
    "shown as written. Review their markup before relying on them."
)


def narrative_html(record: dict, job: dict, *, as_written: str = NARRATIVE_AS_WRITTEN) -> str:
    """A hazard's or mitigation's narrative, formatted as its page shows it, or as written.

    The page's own reader reads it, with every part an editor would lock
    already written as raw text, and the result is held to the same
    allowlist as every page. Its headings are lowered two levels, so its
    `##` sits beneath the record's own heading. A narrative the page could
    not draw faithfully, or holding anything outside the allowlist, is
    printed whole as its source under a warning: never partly formatted,
    and nothing in it is run or fetched.

    Args:
        record: The hazard or mitigation, with its `body` and `narrative`.
        job: The export, with the page reader's `narrative_reader`.
        as_written: The warning printed above a narrative shown as written.

    Returns:
        The narrative's HTML.
    """
    narrative = record.get("narrative") or {}
    if not (record.get("body") or "").strip():
        return "<p>Not recorded.</p>"

    if narrative.get("formatted") is True:
        reader = job["narrative_reader"]
        built = markdown.markdown(
            narrative["source"],
            extensions=reader["extensions"],
            extension_configs=reader["configs"],
            output_format="html",
        )
        soup = BeautifulSoup(f"<div>{built}</div>", "html.parser")
        root = soup.div
        try:
            checked_html(
                root, prefix=f"narrative-{record['id']}-", where=f"The narrative of {record['id']}"
            )
        except UnsupportedHTML:
            pass
        else:
            for heading in root.find_all(re.compile(r"^h[1-6]$")):
                heading.name = f"h{min(int(heading.name[1]) + 2, 6)}"
            return f'<div class="narrative">{root.decode_contents()}</div>'

    return f'<p class="warning">{as_written}</p>' + recorded(record["body"])


def recorded(value: str) -> str:
    return f'<pre class="recorded">{html.escape(value or "Not recorded.")}</pre>'


def appendices(job: dict) -> str:
    sections = ['<section class="page"><h1>Additional hazard narratives</h1>']
    sections.append("<p>Structured assessments are in the hazard log.</p>")
    if not job["hazards"]:
        sections.append("<p>No hazards recorded. This is not evidence of safety.</p>")
    for hazard in job["hazards"]:
        sections.append(f"<h2>{html.escape(hazard['id'])}: {html.escape(hazard['title'])}</h2>")
        sections.append(narrative_html(hazard, job))
    sections.append('</section><section class="page"><h1>Mitigation evidence and narratives</h1>')
    if not job["mitigations"]:
        sections.append("<p>No mitigations recorded.</p>")
    for mitigation in job["mitigations"]:
        sections.append(
            f"<h2>{html.escape(mitigation['id'])}: {html.escape(mitigation['title'])}</h2>"
        )
        fields = ("status", "control_type", "owner", "created", "updated")
        sections.extend(
            f"<p><strong>{field.replace('_', ' ').capitalize()}:</strong> {html.escape(str(mitigation[field]))}</p>"
            for field in fields
        )
        sections.append(
            f"<p><strong>Hazards:</strong> {html.escape(', '.join(mitigation.get('hazards', [])) or 'None recorded')}</p>"
        )
        sections.append(
            "<h3>Implementation evidence</h3>" + recorded(mitigation.get("evidence", ""))
        )
        sections.append("<h3>Recorded narrative</h3>" + narrative_html(mitigation, job))
    sections.append("</section>")
    sections.append(workshops_html(job))
    sections.append(provenance(job.get("sources", [])))
    return "".join(sections)


def recorded_time(value: str) -> str:
    """When a workshop was recorded, as a reader reads it: "24 December 2026, 08:26 UTC".

    The stored value is an ISO 8601 date and time with its zone; it is
    shown in UTC, to the minute. A value that does not read as one, or has
    no zone, is printed as stored, so an odd entry never stops the export.

    Args:
        value: The stored time.

    Returns:
        The time to print.
    """
    try:
        moment = datetime.fromisoformat(value)
    except ValueError:
        return value
    if moment.tzinfo is None:
        return value

    moment = moment.astimezone(UTC)

    return f"{moment.day} {moment:%B %Y, %H:%M} UTC"


def workshops_html(job: dict) -> str:
    """The clinical safety workshops at this version, newest held first, with their minutes.

    Each shows the day held, the next due by, its title and attendees, who
    recorded it and when, then its minutes, drawn as a narrative is (ADR
    0017). A detail not given reads "-", as on the Workshops page, and
    when it was recorded reads as a day and a time in UTC. A day is
    a CSO's claim that a workshop happened, never evidence that the hazard
    log was reviewed (TH-011).
    """
    sections = ['<section class="page"><h1>Clinical safety workshops</h1>']
    sections.append(
        "<p>Each workshop recorded at this source version, newest held first, as the "
        "accountable CSO recorded it. A recorded workshop is a claim that it was held, "
        "not evidence that the hazard log was reviewed.</p>"
    )
    workshops = job.get("workshops", [])
    if not workshops:
        sections.append("<p>No workshop has been recorded.</p>")

    for workshop in workshops:
        title = workshop.get("title")
        heading = f"Held on {workshop['held_on']}" + (f": {title}" if title else "")
        details = (
            ("Next due by", workshop.get("next_due_by") or "-"),
            ("Attendees", ", ".join(workshop.get("attendees", [])) or "-"),
            ("Recorded by", workshop["recorded_by"]),
            ("Recorded at", recorded_time(workshop["recorded_at"])),
        )
        sections.append(f"<h2>{html.escape(heading)}</h2>")
        sections.extend(
            f"<p><strong>{label}:</strong> {html.escape(value)}</p>" for label, value in details
        )
        sections.append(
            "<h3>Minutes</h3>" + narrative_html(workshop, job, as_written=MINUTES_AS_WRITTEN)
        )

    sections.append("</section>")

    return "".join(sections)


def provenance(sources: list[dict]) -> str:
    """Which supplier documents the file relied on, by checksum. No supplier text."""
    if not sources:
        return ""

    rows = "".join(
        "<tr>"
        + "".join(
            f"<td>{html.escape(str(source[field]) or 'Not stated')}</td>"
            for field in (
                "id",
                "status",
                "supplier",
                "supplier_reference",
                "supplier_version",
                "supplier_date",
            )
        )
        + f'<td class="commit">{html.escape(source["sha256"])}</td></tr>'
        for source in sources
    )

    return (
        '<section class="page"><h1>Supplier source provenance</h1>'
        "<p>Each supplier document this safety file relied on, identified by the SHA-256 checksum of its exact bytes. "
        "The reference, version and date are what the document states about itself, not verified by Turva. "
        "The documents themselves and their text are not part of this export.</p>"
        "<table><thead><tr><th>Source</th><th>Status</th><th>Supplier</th><th>Stated reference</th>"
        "<th>Stated version</th><th>Stated date</th><th>SHA-256</th></tr></thead>"
        f"<tbody>{rows}</tbody></table></section>"
    )


#: Turva's logo, from the site's own favicon, with its rounded corners. It is
#: read from disk and drawn inline, so the PDF build fetches nothing; its own
#: size and accessible name give way to the footer's.
FAVICON = Path(__file__).resolve().parents[1] / "static" / "favicon.svg"


def logo_svg() -> str:
    """The favicon's SVG, sized by the footer and hidden from a screen reader."""
    svg = FAVICON.read_text(encoding="utf-8").strip()
    svg = re.sub(r'\s(width|height|role|aria-label)="[^"]*"', "", svg, count=4)

    return svg.replace("<svg ", '<svg class="made-with-logo" aria-hidden="true" ', 1)


#: Every page's footer: a small logo and wordmark, saying which tool made the
#: export without competing with the deploying organisation's own title. The
#: print stylesheet separately marks every page as draft, as ADR 0005 requires.
MADE_WITH = f'<div class="made-with">{logo_svg()}<span class="wordmark">Turva</span></div>'


def document_html(job: dict, site: Path) -> str:
    name = html.escape(job["name"])
    scope = "".join(f"<li>{label} (docs/{path})</li>" for path, label in PDF_PAGES)
    team = job.get("team")
    team_scope = "<li>Clinical safety team at this source version</li>" if team else ""
    if job.get("sources"):
        team_scope += (
            "<li>Supplier source provenance: identifiers and checksums, no supplier text</li>"
        )
    # ADR 0011: a file under an NDA says so on its cover, so a printed copy
    # carries the warning with it.
    nda = (
        '<p class="warning">Under a non-disclosure agreement (NDA): not to be shared outside '
        "the organisation named on its clinical safety team.</p>"
        if job.get("under_nda")
        else ""
    )
    cover = (
        f'<section class="cover"><h1 class="cover-title">{name}</h1>'
        "<h2>DCB0160 clinical safety management file</h2>"
        '<p class="warning">DRAFT - not approval to deploy. Pre-release export for review.</p>'
        f"{nda}"
        f'<p>Source version:</p><p class="commit">{html.escape(job["head"])}</p>'
        f"<p>Committed {html.escape(job['committed_at'])}</p>"
        f"<p>By {html.escape(job['author_name'])} &lt;{html.escape(job['author_email'])}&gt;</p>"
        "<p>This copy is fixed to that version, not a live view. Turva does not certify safety or regulatory compliance.</p>"
        f"<h3>Controlled contents</h3><ol>{scope}<li>Additional narratives for all recorded hazards</li><li>Evidence and narratives for all recorded mitigations</li><li>Clinical safety workshops and their minutes</li>{team_scope}</ol>"
        "<p>Attachments are references, not embedded. Embedded media/active HTML is unsupported and blocks export. Additional repository pages are outside this controlled text scope.</p></section>"
    )
    pages = "".join(
        f'<section class="page" id="source-{index}">{article_html(site, source, index)}</section>'
        for index, (source, _) in enumerate(PDF_PAGES)
    )
    governance = ""
    if team:

        def person_text(person):
            return f"{html.escape(person['name'])} &lt;{html.escape(person['email'])}&gt;"

        collaborators = "".join(
            f"<li>{person_text(person)}</li>" for person in team["collaborators"]
        )
        members = "".join(f"<li>{person_text(member)}</li>" for member in team.get("members", []))

        # Every delegation, removed ones included (ADR 0016), so anyone
        # reviewing the export sees who has or had access to each mitigation.
        def delegation_text(value):
            removed = value.get("removed")
            access = (
                f"Access removed {html.escape(removed['at'])} by "
                f"{html.escape(removed['by']['name'])}: {html.escape(removed['reason'])}"
                if removed
                else "Access recorded as active."
            )
            return (
                f"<li>{html.escape(value['mitigation_id'])} to {person_text(value['person'])}, "
                f"delegated {html.escape(value['delegated_at'])} by "
                f"{html.escape(value['delegated_by']['name'])}. "
                f"Ask: {html.escape(value['ask'])} {access}</li>"
            )

        delegations = "".join(delegation_text(value) for value in job.get("delegations", []))

        # Every submission, replaced ones included (ADR 0018), so anyone
        # reviewing the export sees what each member sent and what became of
        # it. A verification is a CSO's recorded judgement, not a check.
        def outcome_text(value):
            decision = value.get("decision")
            if decision is None:
                return (
                    "Replaced by a later submission before it was decided."
                    if value.get("replaced_by")
                    else "Waiting for a CSO to verify or return it."
                )
            verb = "Verified" if decision["outcome"] == "verified" else "Returned"
            reason = decision["reason"]
            because = f": {html.escape(reason)}" if reason else "."

            return f"{verb} {html.escape(decision['at'])} by {person_text(decision['by'])}{because}"

        def submission_text(value):
            references = "; ".join(html.escape(item) for item in value["references"])

            return (
                f"<li>{html.escape(value['mitigation_id'])} from {person_text(value['person'])}, "
                f"sent {html.escape(value['submitted_at'])}, on source version "
                f"{html.escape(value['based_on'])}."
                f"{recorded(value['statement'])}"
                f"<p>References: {references or 'None given.'}</p>"
                f"<p>{outcome_text(value)}</p></li>"
            )

        submissions = "".join(submission_text(value) for value in job.get("evidence", []))
        contributors = "".join(
            f"<li>{person_text(person)}</li>" for person in job.get("contributors", [])
        )
        governance = (
            '<section class="page"><h1>Clinical safety team at this source version</h1>'
            f"<p>Organisation: {html.escape(team['organisation_name'])}</p>"
            f"<p>Accountable CSO: {person_text(team['accountable'])}</p>"
            f"<h2>CSO collaborators</h2><ul>{collaborators or '<li>None named.</li>'}</ul>"
            "<h2>Mitigation members</h2>"
            "<p>Members work only on the mitigations delegated to them, with no CSO authority.</p>"
            f"<ul>{members or '<li>None named.</li>'}</ul>"
            "<h2>Delegations</h2>"
            "<p>Each mitigation delegated to a member, at this source version, with removed access kept.</p>"
            f"<ul>{delegations or '<li>None recorded.</li>'}</ul>"
            "<h2>Evidence from members</h2>"
            "<p>Each piece of evidence a member sent, and what became of it, at this source version. "
            "This is recorded history. A verification is a CSO's recorded judgement: Turva does not "
            "check that a control works.</p>"
            f"<ul>{submissions or '<li>None recorded.</li>'}</ul>"
            "<h2>Everyone who has saved to this file</h2>"
            "<p>Taken from the file's history up to this version: who made each change, not who may change it now.</p>"
            f"<ul>{contributors or '<li>None recorded.</li>'}</ul>"
            "<h2>Recorded reason</h2>"
            + recorded(team["reason"])
            + "<p>This is the recorded team at the cited source version, not a check of current employment, appointment, professional registration or competence. Appointment is not approval to deploy. Narrative pages may retain earlier personnel details and must be reviewed against this team record.</p></section>"
        )
    return f'<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>{name} - source {html.escape(job["head"])}</title></head><body>{MADE_WITH}{cover}{governance}{pages}{appendices(job)}</body></html>'


def deny_resources(url, *args, **kwargs):
    raise PDFExportError("PDF resources cannot be fetched from the network or local filesystem.")


def build(job: dict, directory: Path, output: Path) -> None:
    docs = directory / "docs"
    docs.mkdir()
    for source, _ in PDF_PAGES:
        path = docs / source
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(job["pages"][source], encoding="utf-8")
    config = {
        "site_name": job["name"],
        "docs_dir": "docs",
        "site_dir": "site",
        "theme": {"variant": "classic", "font": False},
        "plugins": [],
        "nav": [{label: path} for path, label in PDF_PAGES],
        "markdown_extensions": [
            # Callouts only where the file's own site draws them. A job
            # that does not say reads them, as every download did before.
            *(PLAIN_EXTENSIONS if job.get("callouts") is False else STRICT_EXTENSIONS),
            # Underline and strikethrough, only where the file's own site
            # shows them, so the download reads each page as the site does.
            *(
                [{name: setting} for name, setting in MARK_EXTENSION_CONFIGS.items()]
                if job.get("marks") is True
                else []
            ),
        ],
    }
    config_path = directory / "mkdocs.yml"
    config_path.write_text(yaml.safe_dump(config), encoding="utf-8")
    try:
        subprocess.run(  # noqa: S603 - trusted config, fixed command, captured output  # nosec B603
            [sys.executable, "-m", "zensical", "build", "--config-file", str(config_path)],
            cwd=directory,
            check=True,
            capture_output=True,
            timeout=30,
        )
    except subprocess.CalledProcessError, subprocess.TimeoutExpired:
        raise PDFExportError(
            "The documentation build failed or timed out. No PDF was produced."
        ) from None
    document = document_html(job, directory / "site")
    css = Path(__file__).with_name("pdf-print.css").read_text(encoding="utf-8")
    blocked = False

    def reject_fetch(url, *args, **kwargs):
        nonlocal blocked
        blocked = True
        return deny_resources(url, *args, **kwargs)

    HTML(string=document, url_fetcher=reject_fetch).write_pdf(
        output, stylesheets=[CSS(string=css, url_fetcher=reject_fetch)], pdf_tags=True
    )
    # WeasyPrint can log a failed fetch and continue. A blocked resource must
    # not become an apparently complete download missing evidence.
    if blocked:
        raise PDFExportError(
            "A resource could not be included safely. No partial PDF was produced."
        )


def main() -> None:
    # Native rendering and layout are not allowed to occupy an unbounded web
    # worker. The parent also imposes a 90-second wall-clock limit. This is
    # resource containment, not a general-purpose untrusted-code sandbox.
    resource.setrlimit(resource.RLIMIT_CPU, (60, 60))
    resource.setrlimit(resource.RLIMIT_AS, (2 * 1024**3, 2 * 1024**3))
    input_path, output = map(Path, sys.argv[1:])
    try:
        build(json.loads(input_path.read_text(encoding="utf-8")), input_path.parent, output)
    except PDFExportError as exc:
        print(json.dumps({"detail": str(exc)}))
        raise SystemExit(2) from None


if __name__ == "__main__":
    main()
