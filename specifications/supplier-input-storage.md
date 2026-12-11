# Supplier Input and Provenance Storage

<!-- cspell:ignore openxmlformats officedocument wordprocessingml OOXML nosniff -->

> **Status: Accepted by Mark Bailey on 4 December 2026** ([#223](https://github.com/turva-uk/turva/issues/223)), amended on 6 December 2026 by [ADR 0009](adr/0009-supplier-originals-outside-git.md), and on 8 December 2026 by [ADR 0011](adr/0011-supplier-documents-in-git-and-the-nda-setting.md), which supersedes it ([#233](https://github.com/turva-uk/turva/issues/233)): the supplier's original is committed beside its record, and a safety file gains an NDA (non-disclosure agreement) setting. [ADR 0010](adr/0010-supplier-scores-shown-for-comparison.md) ([#248](https://github.com/turva-uk/turva/issues/248)) shows the supplier's scores for comparison. The layout, the hazard `source` field and validation rules 9 to 13 are implemented in the storage layer, as `schema_version: 3`, with adding, superseding and withdrawing a source, which the API's `/api/v1/safety-files/{slug}/sources/` routes call. Reading a document's hazard table, and the CSO's decision on each row, are built too ([#274](https://github.com/turva-uk/turva/pull/274)). The layout may still be revisited before go-live, while no deployment stores real supplier evidence in it; how documents are read can change at any time, since each extraction run is its own versioned record. [safety-file-layout.md](safety-file-layout.md) is the contract in force, and now includes this layout. It is the basis for supplier upload and extraction work ([#121](https://github.com/turva-uk/turva/issues/121), [#57](https://github.com/turva-uk/turva/issues/57), [#58](https://github.com/turva-uk/turva/issues/58)); it is not that work.

This proposal defines how a supplier's DCB0129 safety case, the hazard candidates read from it, the content that could not be read, and the CSO's review decisions would be stored in a safety file's Git repository. It applies the existing invariants rather than adding new ones: Git is the system of record, risk is derived, writes are attributable and append-only, saves use the opened version, and the storage layer imports no web framework.

The governing hazard is TH-010 in [SAFETY.md](../SAFETY.md): an extraction that silently drops or garbles a supplier hazard produces a deployment safety case that looks complete and is not. Every rule below exists so that a reviewer can trace each local hazard back to a supplier original proven byte-identical by its checksum, and can see what was never turned into a hazard and why.

## Principles

1. **The original is evidence, identified by its checksum, and is committed beside its record.** Turva commits the uploaded bytes, unchanged, as `original.docx` or `original.pdf` in the source's folder, and records their SHA-256 in `source.yaml` ([ADR 0011](adr/0011-supplier-documents-in-git-and-the-nda-setting.md)). Suppliers' documents are often confidential, and Git keeps one for good, so a file holding one under a non-disclosure agreement has its NDA setting on, and is never made public.
2. **An extraction is a proposal, not a decision.** Candidates are recorded with their exact source location and verbatim cells, and stay candidates until a CSO decides.
3. **Nothing is silently passed over.** Content that could not be read is recorded as unreadable, counted, and must have a decision before the source can be reported as reviewed.
4. **Supplier assessment and local assessment are different records.** The supplier's stated severity and likelihood stay in the extraction record. Local `initial` and `residual` scores are entered by the CSO on the hazard and are never copied from the supplier.
5. **The extracted rows are the supplier's own words, and are published with a public safety file.** They stay in Git as evidence, word for word with their locations. If a safety file is made public, its extracted rows are published with it; this is accepted, as a much smaller exposure than the whole document.
6. **Decisions are attributable.** Upload, extraction and each review decision are separate commits attributed to the acting user. Dates and actors come from Git, not client-supplied metadata.

## Layout

Sources live in a top-level `sources/` directory, **outside** `docs/`, so the Zensical site never publishes them and the controlled PDF export cannot pick them up by accident ([ADR 0005](adr/0005-controlled-pdf-exports.md)). A source directory holds `source.yaml`, `extractions/`, `reviews/` and exactly one original, named by its media type; the storage layer refuses anything else in it.

```text
<repository root>/
├── .turva/manifest.yaml           # schema_version: 3 (see Schema version)
├── sources/
│   └── SRC-001/
│       ├── original.docx          # The supplier's document, unchanged (or original.pdf)
│       ├── source.yaml            # Identity, checksum, supplier-stated metadata, status
│       ├── extractions/
│       │   └── EXT-001.yaml       # One extraction run: candidates and unreadable items
│       └── reviews/
│           └── EXT-001.yaml       # Append-only CSO decisions about EXT-001
└── docs/
    └── hazards/
        └── HAZ-004-<slug>.md      # A promoted hazard carries a `source` reference
```

### Identifiers

- `SRC-001`: one per uploaded original, sequential per safety file, zero-padded to three digits, never reused. A new supplier version is a new `SRC`.
- `EXT-001`: one per extraction run, sequential within its source, never reused. Re-running extraction with a different column map or extractor version creates a new run; the old one is retained.
- `C-001` (candidate) and `U-001` (unreadable item): sequential within one extraction run.
- A fully qualified reference is `SRC-001/EXT-001/C-003`. It is the only form used outside the source directory.

The original is committed as `original.docx` or `original.pdf`, named by its media type; the uploaded filename is retained as information only, so a hostile or unwieldy name never becomes a path.

## `source.yaml`

```yaml
id: SRC-001
kind: supplier-dcb0129 # the only kind in phase one
status: active # active | superseded | withdrawn
title: ExampleRecord clinical safety case report
supplier: Example Supplier Ltd (fictional)
supplier_reference: EXR-CSCR-0042 # as stated by the document; not verified
supplier_version: "3.1" # as stated by the document; not verified
supplier_date: 2026-05-01 # as stated by the document; not verified
original:
  media_type: application/vnd.openxmlformats-officedocument.wordprocessingml.document
  size_bytes: 48213
  sha256: 9f2c0e1d7b4a6c8e5f3a2b1d0c9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e
  supplied_filename: "EXR CSCR v3.1 FINAL.docx"
supersedes: null # or SRC-00N for the earlier supplier version
```

- `sha256`, `size_bytes` and `media_type` are computed by Turva from the bytes, never accepted from the client. The recorded `original` never changes after the source's first commit. Turva recomputes the checksum whenever it serves or reads the committed bytes, and refuses an original that no longer matches.
- `supplier_*` fields are what the document says about itself and are displayed as **not verified by Turva**, mirroring TH-009's handling of registrations.
- There is no field for why the document is in the file. The supplier's details already say which document and version it is, and who uploaded it and when come from the commit. Mark Bailey dropped the field as CSO on 8 December 2026, and a `source.yaml` that still holds a `reason` is refused as an unknown field.
- `status` changes (`superseded`, `withdrawn`) are new commits with a non-empty `withdrawn_reason` or a `superseded_by` reference. The source record stays in the repository and in history; the original stays in history too, unless history is rewritten to remove a mistaken upload (see Decisions). Hazards promoted from a withdrawn or superseded source keep their reference and are flagged for review; nothing is unlinked automatically.

## Extraction record

```yaml
id: EXT-001
source: SRC-001
source_sha256: 9f2c0e1d7b4a6c8e5f3a2b1d0c9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e
extractor:
  name: turva-docx-table
  version: 1
table:
  locator: { table: 4, heading: "Hazard log" } # PDF: { pages: [12], tables: [1], boxes: [{ page: 12, box: [0.05, 0.21, 0.95, 0.62] }] }
  headers:
    [Ref, Hazard, Cause, Effect, Harm, Controls, Severity, Likelihood, Risk]
column_map: # column index, from 0, feeding each field; null for none
  supplier_id: 0
  title: 1
  cause: 2
  effect: 3
  harm: 4
  controls: 5
  severity: 6
  likelihood: 7
counts: { rows_seen: 3, candidates: 2, unreadable: 1 }
candidates:
  - id: C-001
    location: { table: 4, row: 1 }
    cells:
      [
        H-01,
        Wrong patient record displayed,
        "...",
        "...",
        "...",
        "...",
        "4",
        "2",
        High,
      ]
    supplier_id: H-01
    title: Wrong patient record displayed
    cause: "..."
    effect: "..."
    harm: "..."
    controls: "..."
    supplier_assessment: { severity: 4, likelihood: 2 }
    problems: []
  - id: C-002
    location: { table: 4, row: 2 }
    cells:
      [
        H-02,
        Reminder not sent,
        "...",
        "...",
        "...",
        "...",
        Moderate,
        "3",
        Medium,
      ]
    supplier_id: H-02
    title: Reminder not sent
    cause: "..."
    effect: "..."
    harm: "..."
    controls: "..."
    supplier_assessment: { severity: null, likelihood: 3 }
    problems: [severity_not_integer]
unreadable:
  - id: U-001
    location: { table: 4, row: 3 }
    reason: merged_cells # merged_cells | image_only | no_text_layer | unsupported_construct | outside_table
    excerpt: "H-03 / H-04 (see appendix)"
```

- `cells` are the verbatim extracted text of the row, in column order. Mapped fields are copies of cells, never rewritten or summarised. A column the map does not use (here the supplier's own `Risk`) survives only in `cells`: Turva does not store a supplier risk level as a structured value. The pages show a level worked out by the server from the supplier's severity and likelihood, labelled for comparison only, and never store it ([ADR 0010](adr/0010-supplier-scores-shown-for-comparison.md)).
- `supplier_assessment` holds a score only when the mapped cell is exactly an integer 1-5; anything else is `null` with a named problem. Whether a supplier's scale means the same as Turva's is a clinical judgement, so these values are never copied into the hazard's `initial` or `residual`.
- **A two-row heading is one heading per column, and the residual pair is proposed.** Where a log's heading spans two rows, such as "Initial risk" over "Severity", "Likelihood" and "Risk", the readers record one heading per column, "Initial risk Severity", from version 2 of the Word reader and version 3 of the PDF reader. Where a log scores each hazard twice, before and after the supplier's controls, the proposed column map takes the pair whose headings say "residual": the supplier's own view of the risk left. The CSO can point the map at the other pair on any reading, and the pages name the headings the supplier's scores came from, so the pair is never mistaken. Decided by Mark Bailey, as CSO, on 9 December 2026.
- **The log is the table whose headings map the most fields.** A smaller table that also passes as a hazard log, such as a list of software defects with a severity, is never taken for it, wherever it sits. A tie goes to the first, and a later table repeating the log's headings continues it. Both readers choose this way.
- **The Word reader reads text the way Word shows it.** A row or cell inside a content control is read in its place. A non-breaking hyphen is kept as one, and a character typed in the Symbol font is read as its character; a symbol from any other font is shown as the replacement character "�", never dropped. Text deleted or moved away with tracked changes on is not read, and moved text is read where it went.
- **The PDF reader leaves out a watermark, and counts a page with no text among the log's pages.** A character set at a slant, or more than four times the size of the page's usual text, is a watermark's, so it is left out before the tables are rebuilt and never lands in a cell. A character turned a quarter turn, such as a heading written up a narrow column, is kept. A page with no text but something drawn on it, such as a scan, that sits between the log's first page and its last is one unreadable row with the reason `no_text_layer`, in its place, outlined whole on the reading pages. A row is unreadable as `merged_cells` when one of its cells runs past the top of the row below, which marks the row a merged cell starts in as well as the rows it covers. A row is `unsupported_construct` when another table sits wholly inside it, and `image_only` when a picture does; a picture behind the whole page does not count.
- **Completeness invariant:** `rows_seen` equals `candidates + unreadable`, and every row index in the located table appears exactly once. An extractor that cannot account for a row must record it as unreadable rather than omit it. A document with no locatable hazard table is a run with zero candidates and one unreadable item describing why, not an empty success.
- `source_sha256` must equal the source's current checksum. An extraction record is immutable once committed.
- **A PDF extraction records where each row and table sits.** From version 2 of the PDF reader, each candidate and unreadable row has a `box`, and the locator a `boxes` list with one entry per table read, each with its `page`. A box is four numbers from 0 to 1, left, top, right and bottom, as fractions of the page as it is shown, measured from its top left corner, so the reading pages can outline it on a picture of the page at any size. A rotated page records no boxes rather than boxes in the wrong place, and a reading recorded before boxes were recorded has none: its pages are shown without a highlight, and reading the document again records them. A box is where `pdfplumber` found the row, not evidence of what it says: the cells are the evidence ([ADR 0012](adr/0012-supplier-pdf-pages-shown-in-place.md)).

This shape matches the `Extraction` and `ExtractionRow` types already used by the props-only review component (`frontend/src/lib/safety/types.ts`), with added identities, locations, counts and unreadable items. The component's types remain provisional until the route exists.

## Review decisions

`reviews/EXT-001.yaml` is a list to which entries are appended, one decision per commit, so the commit author is the decider and the commit time the decision time.

```yaml
- item: C-001
  decision: promoted # promoted | linked | excluded | revoked
  hazards: [HAZ-004]
  opened_version: 6f1e0c9b2a8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f
- item: C-002
  decision: excluded
  reason: >
    Reminder service is not enabled in this deployment; confirmed with the
    Federation's digital lead.
  opened_version: 0a1b2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3
- item: U-001
  decision: promoted
  hazards: [HAZ-005, HAZ-006]
  opened_version: 1b2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3e4
- item: U-002
  decision: excluded
  reason: Heading material from the page above the table, not a hazard.
  opened_version: 2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3e4f5
```

- `promoted` creates a new hazard in the **same commit** as the decision and the regenerated hazard log, under the repository lock and the opened-version precondition ([ADR 0004](adr/0004-serialised-safety-file-saves.md)). The CSO enters local severity and likelihood; the form may show the supplier's values alongside but must not prefill them. The form does fill in the supplier's hazard as a draft for the CSO to check and correct: its title, cause, effect and harm from the row's mapped fields. Turva ingests hazards only, so the supplier's controls are not taken, and the hazard's narrative starts empty. Decided by Mark Bailey, as CSO, on 9 December 2026.
- **A candidate and an unreadable item take the same decisions** (layout rule 15). For an unreadable item, `promoted` creates a hazard that starts empty: Turva fills in nothing from a row it could not read, the CSO writes the hazard from the supplier's row, shown outlined beside the form, and the item is cited only as its evidence. An item already promoted may be promoted again, for another hazard it holds; the new entry names every hazard made from it so far, so the latest entry is the whole decision. Decided by Mark Bailey, as CSO, on 11 December 2026.
- `linked` records that an item is covered by one or more existing hazards, each of which gains the `source` reference in the same commit.
- `excluded` requires a non-empty `reason`, for either kind of item, such as heading material that holds no hazard.
- `acknowledged` was how an unreadable item was decided before layout rule 15, naming any hazards transcribed by hand from it. An entry already written is still read; Turva no longer records one. An entry written before rule 15 names one `hazard` rather than `hazards`, and is read as a list of one.
- `revoked` withdraws an earlier decision with a reason, taking the item off every hazard the decision named; it never deletes a hazard it produced, which is closed through the ordinary hazard rules if appropriate. Earlier entries are never edited: the storage layer compares the parsed list with the previous commit's and refuses anything other than an append.
- An item without a non-revoked decision is **outstanding**. A source reports "review complete" only when no item in its latest extraction is outstanding. That is a statement about review, not proof that the extraction found everything.

### Hazard frontmatter addition

```yaml
source:
  - ref: SRC-001/EXT-001/C-001
    supplier_id: H-01
```

A list, because a local hazard may cover several supplier hazards. Every `ref` must resolve to a candidate or unreadable item whose decision names this hazard, and vice versa, enforced like the hazard-mitigation reciprocity rule. This is deliberately not Quill's version-1 `source` shape; Quill-shaped fields remain refused, not migrated (see [the port decisions](quill-port.md)).

## Accepted input

| Input                                     | Outcome                                                                                                    |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| DOCX (OOXML word-processing package)      | Stored. Type detected from content (ZIP container and main document part), not the extension               |
| PDF with a text layer                     | Stored                                                                                                     |
| PDF without a text layer (a scan)         | Stored as evidence; its extraction records one `no_text_layer` unreadable item. OCR remains a stretch goal |
| Legacy `.doc`, `.docm`, `.rtf`, `.odt`    | Refused before writing. Macro-enabled packages are never stored                                            |
| Encrypted or password-protected document  | Refused before writing: Turva could not show it to the reviewer                                            |
| Over the size limit                       | Refused before writing. 25 MB by default, set per installation                                             |
| Malformed or truncated file               | Refused before writing, with the parser's reason. Not stored as a partial original                         |
| Byte-identical to an existing source      | Refused, naming the existing `SRC`. A withdrawn duplicate is not silently reinstated                       |
| Same supplier reference/version, new hash | Accepted only with explicit confirmation; both sources show the clash                                      |

Parsing treats the document as untrusted: bounded decompression, no external entity resolution, no fetching of linked or embedded remote content, and no execution of macros or PDF scripts. Originals are served for download only, from the safety file's Git history, where each is committed as `sources/SRC-00N/original.docx` or `original.pdf` ([ADR 0011](adr/0011-supplier-documents-in-git-and-the-nda-setting.md)), as attachments with `X-Content-Type-Options: nosniff`, after checking their checksum against the source recorded at a named version; they are never rendered inline as HTML.

The one exception is the extraction pages. While a CSO extracts a Word document's hazard table and decides its rows, Turva shows the whole document as it read it, so the CSO can see where each row came from and look around it, for example for a later version of the hazard log. It is shown on those pages alone, never on the document's own page, the safety file's pages, its published site or its PDF export, and only to those who may download the original: a current member of the file's team. It is Turva's own drawing of the text it read, in typed pieces, never the supplier's markup or styles. Each picture is decoded and drawn again as a fresh PNG from a short list of plain formats, with its size checked before any pixels are decoded; a linked picture is never fetched, and one Turva cannot open is not shown. Pictures are never part of what Turva extracts. Nothing of this is saved, in the safety file or anywhere else. Decided by Mark Bailey, as CSO, on 8 December 2026. A PDF is shown on the same pages, to the same people, as pictures of its own pages, each drawn as a fresh PNG by a separate process with limits on memory and time, with no forms or scripts started and nothing fetched ([ADR 0012](adr/0012-supplier-pdf-pages-shown-in-place.md)).

## Rejected cases (fictional)

Each is a required negative test for the implementing issues, not a shipped behaviour.

1. **Duplicate upload.** A CSO uploads `EXR CSCR v3.1 FINAL.docx` again under a new name. The checksum matches `SRC-001`; nothing is written and the response names `SRC-001`.
2. **Malformed input.** A `.docx` truncated mid-transfer fails package parsing. Nothing is written; no `SRC` number is allocated.
3. **Renamed legacy file.** `report.docx` is a `.doc` binary. Content detection refuses it despite the extension.
4. **Access.** An organisation administrator with no current named-file authority ([ADR 0006](adr/0006-named-file-teams-and-live-appointments.md)) requests upload, extraction, a decision or the original's download. All are refused; administration is not evidence authority. A collaborator whose appointment has ended is refused the same way, even though their earlier decisions remain attributed to them.
5. **Failed write.** The commit fails after the original and `source.yaml` are written. The working tree is left dirty for inspection and blocks later saves, as for hazards today; it is not reset, and no index row points at an uncommitted source.
6. **Opened-version conflict.** Two CSOs open the same extraction. One promotes `C-001`; the other, holding the older version, tries to exclude it. The second save is rejected under the lock; their draft decision and reason are retained in the client for comparison. Turva does not merge or retry with a fresh HEAD.
7. **Checksum drift.** A committed original is altered outside Turva, or a `source.yaml` is edited to record a different checksum. Turva refuses to serve or read bytes that do not match, and validation reports both an original that does not match its checksum and a recorded checksum that changed after its first commit, rather than displaying candidates against different bytes.
8. **Silent omission.** An extractor returns two candidates for a three-row table and no unreadable item. The completeness invariant fails and the extraction is refused, not saved.
9. **Supplier score copied.** A client submits a promotion whose local `initial` equals the supplier's values without the CSO entering them. The service accepts only scores from the CSO's form fields; a test asserts that promotion with no local scores is refused rather than defaulted.

## Schema version

These additions change the on-disk contract. `schema_version: 3` means a version-2 file-team file whose layout also allows supplier sources. It is reached by an explicit upgrade from version 2, made when a CSO first adds a supplier document, and never automatically. A version-1 file adopts a file team first. A file below version 3 refuses a stray `sources/` directory or hazard `source` field, and there is no automatic bulk upgrade. Saving a file team never lowers the version.

## Decisions

Taken when the layout was accepted and amended, on 4 and 6 December 2026, and recorded in [the supplier ingestion plan](../plans/2026-12-04-supplier-ingestion-plan.md):

1. **Schema:** `schema_version: 3`, as above. The alternative, a separate `capabilities` list in the manifest, was not taken.
2. **Size and Git LFS:** uploads are limited to 25 MB by default, set per installation, and kept in plain Git objects, so a clone is complete on its own. Git LFS is not used.
3. **Mistaken uploads:** the CSO confirms before upload that the document holds no patient data. A mistaken upload is withdrawn by a CSO with a reason, and the safety file's history is rewritten to remove it, through a documented procedure outside Turva, recorded as an incident. A two-person removal and tombstoning process is for later discussion.
4. **Supplier scores** show on the candidate comparison view, and read only beside the empty local score inputs when a row is added to the hazard log, with the level Turva's server works out from them, labelled for comparison only. They are never filled in or copied. Decided by Mark Bailey, as CSO, on 7 December 2026 ([#227](https://github.com/turva-uk/turva/issues/227), [ADR 0010](adr/0010-supplier-scores-shown-for-comparison.md)).
5. **PDF provenance appendix:** the PDF export gains an appendix of source identifiers, supplier-stated details and checksums, with no supplier text. Including supplier content in exports, federation or sharing is out of scope: supplier documents carry their own licence and confidentiality, which is not Turva's AGPL.

## Validation rules

Added to [safety-file-layout.md](safety-file-layout.md) after the existing eight:

- **Rule 9:** A source directory holds its record, extractions, reviews and exactly one original, named by its media type, whose bytes match the recorded checksum; and a source's recorded checksum, size and media type never change after its first commit
- **Rule 10:** Every extraction's `source_sha256` matches its source, and its counts and row indices satisfy the completeness invariant
- **Rule 11:** Extraction records and earlier review entries are never modified; reviews change only by appending
- **Rule 12:** Every hazard `source` reference resolves, and the standing decision it resolves to names that hazard, in both directions
- **Rule 13:** `excluded`, `acknowledged`, `revoked`, `withdrawn` and `superseded` carry a non-empty reason or reference

The service layer, not the file reader, additionally refuses a promotion whose local scores were not supplied by the acting CSO; Git cannot distinguish a copied score from an entered one after the fact.

## Proposed TH-010 update

On acceptance, extend the TH-010 narrative in [SAFETY.md](../SAFETY.md) with planned controls: byte-identical originals verified by checksum; candidates and unreadable items stored with exact locations and verbatim cells; a completeness invariant that refuses unaccounted rows; per-item attributable decisions with required reasons for exclusion and acknowledgement; supplier and local assessments kept apart with no score copying; and review completion reported as a review status, not as extraction completeness. Residual risk to record: an extractor can still mis-split a row or map the wrong column while satisfying the counts, so CSO comparison against the visible original remains the primary control. Severity and likelihood stay at 4 and 3, and the hazard stays open, until controls ship and are tested against a real supplier document.
