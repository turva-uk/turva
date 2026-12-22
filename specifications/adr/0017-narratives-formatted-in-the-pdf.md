# ADR 0017: Narratives are formatted in the PDF, as on their pages

- **Status**: Accepted; implemented, 2026-12-22
- **Date**: 2026-12-22
- **Decision-maker**: Mark, as Clinical Safety Officer, in [the plan for #279](../../plans/2026-12-14-recorded-text-as-typed-plan.md)
- **Revises**: the narrative sentences of [ADR 0005](0005-controlled-pdf-exports.md), which said the appendices show the exact recorded Markdown as escaped text
- **Related**: [ADR 0014](0014-documents-edited-as-formatted-text.md), [#279](https://github.com/turva-uk/turva/issues/279), [#260](https://github.com/turva-uk/turva/issues/260)

## Context

A hazard's or mitigation's narrative is edited as formatted text and shown formatted on its page ([ADR 0014](0014-documents-edited-as-formatted-text.md)). Since #260 the page draws it with the server's reader, the one its save is proven against, and shows every part an editor would lock, such as an image or HTML, as its raw text in place.

The PDF's appendices printed each narrative as its Markdown source in a box, as ADR 0005 decided when narratives were Markdown typed by hand. So a reader of the signed copy saw `## How this was identified` with its hashes, and `*first*` with its stars, while the app showed a heading and italics. The signed copy said the same words in a different form from the record a person reviewed, which is the failure TH-007 names.

## Decision

The PDF draws each narrative as its page does:

- **The same reader.** The export sends the worker the extensions and settings the page reads with, for the file's own site settings, and the narrative with each part an editor would lock already written as raw text, by the same `shown_source()` the page uses. So a locked part prints as its raw text in place, as on the page.
- **The same allowlist as every page.** The built HTML is held to the tags, attributes, classes and link schemes the PDF's pages are, by one walk both use, `checked_html()` in `app/safetyfiles/pdf_worker.py`. Raw HTML is never run and nothing is fetched.
- **Headings lowered two levels**, so a narrative's `##` sits beneath its hazard's or mitigation's own heading.
- **Formatted whole, or printed whole as written.** Where the page could not draw the narrative faithfully, because it is too complex or holds formatting Turva cannot show, or where the built HTML falls outside the allowlist, that one narrative is printed as its escaped source in a box, under a warning: "Turva cannot show this narrative's formatting faithfully, so its recorded text is shown as written. Review its markup before relying on it." The rest of the PDF is still produced. A narrative is never partly formatted.

The appendix no longer says "Recorded Markdown text, not interpreted HTML", and "Recorded narrative (Markdown)" is now "Recorded narrative". Implementation evidence is a plain field, so it still prints exactly as typed, with its line breaks.

## Alternatives

- **Keep printing the source.** Rejected: the signed copy would keep differing in form from the record, and a reader who does not know Markdown reads the marks as part of the text.
- **Stop the whole export when one narrative cannot be shown formatted.** Rejected by the Clinical Safety Officer on 15 December 2026: it blocks a whole file's export over one narrative, where printing that narrative as written, under a warning, keeps every word and says plainly what was not formatted.
- **Make narratives plain text.** Rejected on 15 December 2026: it would undo ADR 0014 and need every existing narrative's headings converted in a new commit to each safety file.

## Consequences

- The PDF and the page agree on a narrative's form as well as its words (TH-001, TH-007).
- A narrative printed as written is visible as such, so a reviewer knows to read its markup.
- `narratives.py` and `pdf_worker.py` are part of the export's fingerprint, so a change to either rebuilds cached PDFs.
- Tests in `app/safetyfiles/tests/test_pdf_export.py` export the demo with a narrative holding a heading, a list, emphasis and a link, and check no `##`, `*` or `[` is left in the extracted text; they check raw HTML is printed as written, never run, and an image or HTML shows as its raw text, as on the page.
