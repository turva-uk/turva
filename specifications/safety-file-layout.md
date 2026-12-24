# Safety File Layout

The on-disk structure of a Clinical Safety Management File. Each one is a Git repository holding a Zensical documentation site, as established in [architecture-principles.md](architecture-principles.md#git-is-the-system-of-record).

This document is the contract between the storage layer, the document pipeline, and the web interface. Changing it is a schema migration, not a refactor.

## Layout

```text
<repository root>/
├── .turva/
│   ├── manifest.yaml              # Schema version, identity, template provenance
│   ├── team.yaml                  # Required from version 2; absent in owner-only version 1
│   ├── delegation.yaml            # Who was delegated which mitigation, from version 2; absent until the first
│   ├── evidence.yaml              # Members' evidence and CSOs' decisions, from version 2; absent until the first
│   ├── confidentiality.yaml       # The NDA setting, from version 2; absent until first set
│   ├── workshops.yaml             # When workshops were held, any version; absent until the first
│   └── workshop-minutes/1.md      # A workshop's minutes, by its number; absent until written
├── mkdocs.yml                     # Zensical site configuration
├── sources/                       # Version 3 only: supplier input, never published
│   └── SRC-001/
│       ├── original.docx          # The supplier's document, or original.pdf (ADR 0011)
│       ├── source.yaml            # Checksum and supplier-stated details
│       ├── extractions/EXT-001.yaml
│       └── reviews/EXT-001.yaml   # Append-only CSO decisions
└── docs/
    ├── index.md                   # Front page: system, scope, status
    ├── clinical-risk-management-plan.md
    ├── clinical-safety-case-report.md
    ├── hazards/
    │   ├── index.md               # Hazard log. Generated - do not hand-edit
    │   └── HAZ-001-<slug>.md      # One file per hazard
    ├── mitigations/
    │   └── MIT-001-<slug>.md      # One file per mitigation
    └── assets/                    # Images, attached evidence
```

### Why one file per hazard

Hazards are edited independently by different people, and a per-hazard file means a commit touches only the hazard it concerns. That keeps `git log -- docs/hazards/HAZ-003-*.md` a precise history of one safety decision, which is the audit property the whole design exists to provide. A single `hazard-log.md` would make every edit collide and every history useless.

`docs/hazards/index.md` is generated from the individual hazard files. It is committed, because the Zensical site needs it and because a reader cloning the repository should see the log without running a build step. It carries a generated-file banner.

`mkdocs.yml` names only the Markdown extensions the PDF is built with, `STRICT_EXTENSIONS` in `app/safetyfiles/pdf_contract.py`. The site then shows every document exactly as it was written: nothing typed is turned into a symbol, a fraction, a link, maths or hidden styling. Since 18 December 2026 it also names `pymdownx.caret` and `pymdownx.tilde`, with superscript and subscript switched off, so `^^words^^` is underlined and `~~words~~` struck through, and the PDF and Turva read them so for that file alone (`MARK_EXTENSION_CONFIGS`). A safety file created between 9 and 18 December 2026 names the strict list alone, and shows both as typed. A safety file created before 9 December 2026 names none, so its site reads with Zensical's defaults, which do all of those. Turva checks an edit against whichever the file names, and does not edit a file whose settings name anything else.

## Identifiers

`HAZ-001`, `MIT-001`. Zero-padded to three digits, allocated sequentially per safety file, never reused.

Identifiers are permanent. A hazard is never deleted, only closed with justification - a rule from [core-specification.md](core-specification.md) that the file layout has to support, so the filename slug may change but the identifier may not. The identifier in the frontmatter is authoritative; the filename is for human navigation.

## Hazard frontmatter

```yaml
---
id: HAZ-001
title: Patient's severe hypertension reading is not escalated
status: open # open | closed | transferred
owner: dr.patel@riverbank.example.nhs.uk
created: 2026-02-11
updated: 2026-03-04
cause: >
  Readings are reviewed in a weekly batch, so a reading above the escalation
  threshold can wait up to seven days before a clinician sees it.
effect: >
  Delay to treatment of severe hypertension, which the pathway requires to be
  acted on within 24 hours.
harm: >
  Avoidable stroke, myocardial infarction, or hypertensive emergency.
initial:
  severity: 4
  likelihood: 3
residual:
  severity: 4
  likelihood: 1
mitigations:
  - MIT-001
  - MIT-002
justification: >
  Residual likelihood is reduced to Very Low by automated same-day flagging and
  a daily safety-netting report. Severity is unchanged because the potential
  harm is unaltered; only its probability is reduced.
---
```

### Typed fields are plain text

`title`, `owner`, `cause`, `effect`, `harm` and `justification` are plain text, never Markdown: a `*` is a star and `<s>` is three characters. The generated hazard log writes each one as words, with `log_words()` and `log_paragraphs()` in `safety_file/render.py`, so every reader of the log shows the characters typed, and each line of a longer field is its own paragraph. A save refuses a field that some view of the log would show differently, such as one holding a control character, and names the field. A log written before 22 December 2026 is still accepted in the form it was written, and the next save writes it again.

### Risk level is absent, deliberately

The frontmatter records `severity` and `likelihood`. It does **not** record risk level, because risk level is derived - see [core-specification.md](core-specification.md) and the "Derived, Not Entered" principle. It is calculated when the hazard is read or rendered.

Storing it would create two sources of truth that can disagree, and a stale stored value is exactly the subjective downgrading the rule exists to prevent. The earlier `example_template/` prototype stored free-text levels such as "High" and "Medium" alongside a separately entered risk score, which permitted precisely that; this layout does not.

`severity` and `likelihood` are integers 1-5 on the scales in `core-specification.md`. Any other value is invalid and must be rejected rather than coerced.

### A residual assessment may wait while the hazard is open

`initial` is always present. `residual` may be left out while `status` is `open`, until the risk left after the hazard's mitigations has been assessed. When it is present it has both scores, never one, and it is never written as `residual: null`. Turva shows a hazard without one as "Not yet assessed", and counts it as the highest risk for go-live, without ever giving it a derived level.

## Mitigation frontmatter

```yaml
---
id: MIT-001
title: Automated same-day flagging of readings above threshold
status: implemented # proposed | implemented | verified | withdrawn
owner: j.okafor@riverbank.example.nhs.uk
created: 2026-02-18
updated: 2026-03-01
control_type: technical # elimination | technical | warning | procedural
hazards:
  - HAZ-001
evidence: >
  Threshold logic covered by automated tests; see supplier release 4.2 notes in
  docs/assets/. Verified in the 2026-03 pilot against 412 readings.
---
```

`title` is plain text, as a hazard's typed fields are, and the hazard log writes it as words on each hazard it is linked to. `evidence` is plain text too, shown with its line breaks in the PDF.

`control_type` follows the hierarchy of controls in `core-specification.md`, strongest first. It is recorded because a safety case that relies entirely on `procedural` controls is weaker than one that eliminates hazards by design, and that should be visible rather than buried in prose.

The hazard-to-mitigation relationship is recorded on both sides. That is deliberate redundancy: either file read alone is complete, which matters when a reviewer is reading a single hazard in a Git diff. The storage layer keeps the two in step and treats disagreement as a validation error.

Saving either artefact updates any changed reverse references and the generated log in the same attributable commit. An existing inconsistent relationship is reported for inspection, not silently repaired by a later save. Mitigation editing may link/unlink hazards; the hazard-entry API continues to preserve its links. Neither linking nor mitigation status changes severity/likelihood automatically. Saving an implemented or verified mitigation requires an evidence statement; older version-1 records without one remain readable, but need evidence before a mitigation save. The statement is recorded judgement, not machine verification of a control's effectiveness.

Unrecognised hazard, mitigation and assessment frontmatter fields are refused rather than silently dropped on re-save. In particular, Quill's extended version-1 `source` and `review` fields require the explicit provenance/schema work described in [the port decisions](quill-port.md); this stricter reader does not migrate or discard those fields.

A version-3 hazard may also carry a `source` list, linking it to the supplier items it came from:

```yaml
source:
  - ref: SRC-001/EXT-001/C-001
    supplier_id: H-01
```

Each `ref` is a fully qualified `SRC-nnn/EXT-nnn/C-nnn` or `U-nnn` reference. A hazard below version 3 with a `source` field is refused.

## `.turva/manifest.yaml`

```yaml
schema_version: 1
project_id: 0b9f4e2a-5c7d-4c1e-9a3f-2d8e6b1a4c70
name: BP@Home remote blood pressure monitoring
standard: DCB0160 # DCB0129 | DCB0160
template: dcb0160-deployment
template_version: 1
created: 2026-02-10
```

`schema_version` exists so that a safety file created today can be recognised and upgraded by a later version of Turva. The database index is rebuildable from these manifests, which is what makes the database disposable.

`project_id` is the join key to the database index. It lives in the repository so that the repository remains the source of truth: a restored or relocated repository still knows what it is.

### Version 2: explicitly adopted file teams

Both versions 1 and 2 are supported. Creating an owner-controlled file still writes version 1. Explicit adoption upgrades `schema_version` to 2 and writes `.turva/team.yaml` in the same attributable commit, without rewriting narrative pages, hazards, mitigations or old history. There is no automatic bulk upgrade, downgrade or organisation-name matching. A version-1 file with a stray team record, or a version-2 file without a valid team record, is refused.

The team YAML contains exactly `organisation_id`, `organisation_name`, `accountable`, `collaborators`, `members` and `reason`. `accountable` is one identity; `collaborators` is a list of identities. Each identity has exactly `user_id`, `membership_id`, `appointment_id`, `name` and `email`. `members` lists the organisation members on the file's team without CSO authority ([ADR 0015](adr/0015-mitigation-members.md)), and is written as `[]` when there are none. A person joins it with their first delegation and stays until removed from the team explicitly ([ADR 0016](adr/0016-delegations-in-their-own-file.md)). Each member has exactly `user_id`, `membership_id`, `tenure_id`, `name` and `email`, as last recorded. `tenure_id` is the membership's tenure then: leaving and rejoining starts a new one. A member has no `appointment_id`, because a member works without CSO authority, and every whole-file check reads only `accountable` and `collaborators`. The entry grants nothing by itself: which mitigations a member was delegated is recorded in `.turva/delegation.yaml`. A team save that would drop a member who still holds an active delegation is refused. IDs are canonical UUID strings; a person named twice, in the same list or across lists, and unsupported fields are rejected. The reason is non-empty recorded text. Dates and the acting identity come from the Git commit, not client-controlled metadata.

`.turva/delegation.yaml` records which mitigation each person was delegated ([ADR 0016](adr/0016-delegations-in-their-own-file.md)). It contains exactly `delegations`, a list, oldest first. Each delegation has exactly `id`, a canonical UUID; `mitigation_id`, one of the file's mitigation IDs; `person`, with exactly `user_id`, `membership_id`, `tenure_id`, `name` and `email` as they were when it was delegated; `ask`, non-empty text saying what they were asked to do; `delegated_by`, with exactly `user_id`, `name` and `email`; `delegated_at`, an ISO 8601 date and time with its zone; and `removed`, which is `null` while access is active, and otherwise has exactly `by`, in the same shape as `delegated_by`, `at`, a date and time with its zone, and `reason`, non-empty text. A removed delegation is kept, never deleted, and delegating again adds a new one. Each delegation is named once, and one person holds at most one active delegation of a mitigation. An active delegation must name someone listed under the team's `members`; a removed one is history and may name anyone. A version-1 file cannot hold the record. The file is written by the server, so its names and times come from the acting account and the server's clock, and the commit records the same change.

`.turva/evidence.yaml` records the evidence members submit for a mitigation they were delegated, and each CSO decision on it ([ADR 0018](adr/0018-member-evidence-and-cso-decisions.md)). It contains exactly `submissions`, a list, oldest first. Each submission has exactly `id`, a canonical UUID; `delegation_id`, the `id` of a delegation in `.turva/delegation.yaml`; `mitigation_id`, that delegation's mitigation; `person`, exactly that delegation's `person`; `statement`, non-empty text; `references`, a list of non-empty one-line texts, which may be empty; `based_on`, the full 40-character version the member opened; `submitted_at`, an ISO 8601 date and time with its zone; `decision`, which is `null` until a CSO decides, and otherwise has exactly `by`, in the shape of a delegation's `delegated_by`, `at`, a date and time with its zone, `outcome`, `verified` or `returned`, and `reason`, text that must not be empty when returned; and `replaced_by`, which is `null` unless a later submission under the same delegation replaced it before it was decided, and then holds that submission's `id`. A submission is never both decided and replaced. Each submission is named once, and a delegation has at most one submission that is neither decided nor replaced. A recorded submission is never deleted, moved or changed, except that one still waiting gains its decision or its `replaced_by`, once. A verification is committed with the mitigation it verifies, which changes the mitigation's status and evidence and never its hazards. A version-1 file cannot hold the record. The file is written by the server, so its names and times come from the acting account and the server's clock, and the commit records the same change.

This record preserves named accountability but cannot prove current authority. Current private-file access also requires the exact recorded membership/appointment and a still-valid profile declaration in this deployment. Reindex restores the managed marker and organisation binding, never operational roles or appointments. A fallback owner cannot edit a managed file. Reappointment creates a new identity and needs an explicit file-team save before old access can return. See [ADR 0006](adr/0006-named-file-teams-and-live-appointments.md).

### Version 3: supplier sources

Version 3 is a version-2 file-team file whose layout also allows supplier sources: the `sources/` tree and the hazard `source` field. A CSO's first supplier document makes the explicit upgrade from version 2, in its own attributable commit; it is never automatic. A version-1 file adopts a team first. Below version 3, a `sources/` directory or a hazard `source` field is refused. Saving a file team keeps the version a file already has.

The supplier's document is committed in the repository ([ADR 0011](adr/0011-supplier-documents-in-git-and-the-nda-setting.md), which supersedes [ADR 0009](adr/0009-supplier-originals-outside-git.md)). `sources/SRC-nnn/` holds `original.docx` or `original.pdf`, the document itself, named by its media type; `source.yaml`, with the original's checksum, size, media type and the supplier's stated details; `extractions/`, one immutable record per extraction run, where a PDF reading may also record each row's and table's `box` on its page; and `reviews/`, the CSO's decisions, appended one per commit. The extracted rows are the supplier's own words and are published with a public safety file. The shapes of each record are set out in [supplier-input-storage.md](supplier-input-storage.md).

### The NDA setting

`.turva/confidentiality.yaml` records whether the file is held under a non-disclosure agreement (NDA), as [ADR 0011](adr/0011-supplier-documents-in-git-and-the-nda-setting.md) sets out. It contains exactly `under_nda`, true or false, and `reason`, why the setting was last turned off, which must be non-empty when `under_nda` is false. A file without it has never been under an NDA. Only a file with a team may hold it, and each change is one attributable commit; who changed it and when come from Git. While it is on, the application treats the file as private whatever its visibility says, and the PDF export's cover says it is not to be shared.

`.turva/workshops.yaml` records when the file's clinical safety workshops were held ([ADR 0019](adr/0019-workshop-dates-are-recorded.md)), so Turva knows when to remind the accountable CSO to arrange one. It contains exactly `workshops`, a list, oldest first. Each workshop has `held_on`, a date written as `YYYY-MM-DD`; `next_due_by`, a date after `held_on`, or `null`; `recorded_by`, with exactly `user_id`, `name` and `email`; and `recorded_at`, an ISO 8601 date and time with its zone. It may also have `title`, one line of up to 120 characters; `reason`, one of `first_deployment`, `change_or_upgrade`, `after_an_incident`, `regular_review` or `other`; `reason_other`, one line of up to 120 characters, present only when `reason` is `other`; and `attendees`, a list of 1 to 50 different names, each one line of up to 200 characters. A detail not given is left out, never written as `null` or an empty list, so an entry written before these existed reads unchanged. It holds no recording. An entry is never changed or removed: a wrong one is put right by recording another, and the latest recorded entry is the one that counts. A workshop's number is its place in the list, from 1.

`.turva/workshop-minutes/<number>.md` holds the minutes of the workshop with that number, as Markdown of up to 20,000 characters. Unlike the record, minutes can be changed, each save one attributable commit. A file named for no recorded workshop, or not named for a number, fails validation. Minutes are not a page of the file's site. Version-1 and version-2 files may both hold it, and each workshop recorded is one attributable commit. The file is written by the server, so its names and times come from the acting account and the server's clock.

Identifiers are `SRC-001` per source and `EXT-001` per run within a source, with `C-001` for a candidate and `U-001` for an unreadable item within a run. None is reused.

## Placeholders

Project-level values for template rendering live in `.turva/values.yaml` where a template needs them. Rendering happens at project creation; the result is committed as ordinary Markdown.

Turva does **not** keep templates live and re-render on read. A safety case is a historical record, and a document whose text changes because a template changed is not evidence. Templates scaffold, then step out of the way.

## Document generation

The PDF is produced by building the Zensical site from the repository and running WeasyPrint over the built HTML, the approach used by <https://growth.rcpch.ac.uk>.

Generated artefacts are not committed. They are reproducible from the commit they were built from, and are cached against that commit SHA. A PDF that cannot be traced to a commit is not evidence - see TH-007 in [SAFETY.md](../SAFETY.md).

## Validation rules

The storage layer enforces these on read and on write, and refuses to write an invalid file:

1. `initial` is present, and `residual` is present unless `status` is `open`; `severity` and `likelihood` are integers 1-5 in each assessment present
2. `id` matches `HAZ-\d{3}` or `MIT-\d{3}` and is unique within the safety file
3. `id` in frontmatter matches the identifier in the filename
4. `status` is one of the permitted values
5. Every mitigation referenced by a hazard exists, and vice versa, with the relationship recorded on both sides
6. A `residual` severity or likelihood greater than its `initial` one needs a non-empty `justification` saying why the risk is higher after the controls
7. A hazard with `status: closed` has a non-empty `justification`
8. `schema_version` in the manifest is one this version of Turva understands
9. A source directory holds its record, extractions, reviews and exactly one original, named by its media type, whose bytes match the recorded checksum; and a source's recorded checksum, size and media type never change after its first commit
10. Every extraction's `source_sha256` matches its source, and its counts and row indices satisfy the completeness invariant: every row of the table is a candidate or an unreadable item, exactly once
11. Extraction records and earlier review entries are never modified; reviews change only by appending
12. Every hazard `source` reference resolves, and the standing decision it resolves to names that hazard, in both directions
13. An exclusion, acknowledgement, revocation, withdrawal or supersession carries a non-empty reason or reference
14. A hazard with `status: closed` or `status: transferred` has a `residual` assessment
15. A candidate and an unreadable item take the same decisions: `promoted`, `linked` or `excluded`. A promotion or a link names its hazards as `hazards`, one or more; an entry written before this rule, naming one `hazard`, is still read. `acknowledged` is still read, for an unreadable item only, but no longer written

Rules 9 to 13 and 15 apply to version 3 only.

Rule 6 catches transposed values, the initial and residual scores typed the wrong way round, which is a realistic data-entry error with a safety consequence. It does not forbid a higher residual: a control can genuinely make a hazard worse, and deciding that is the CSO's clinical judgement, not Turva's. So a higher residual is allowed when the CSO records why, and the form, the hazard log and the hazard's page each say it is higher. Decided by Mark Bailey, as CSO, on 9 December 2026.

Rules 1 and 14 let an open hazard wait for its residual assessment. A residual score says the risk was assessed after the hazard's mitigations, so a CSO who has just written a hazard, or brought one in from a supplier, and has no mitigations in place yet, should not have to type a score that was never assessed. Copying the initial score in would read back as an assessment that never happened. So the residual may be left blank while the hazard is open, it must be assessed before the hazard is closed or transferred, and sign-off is refused while any hazard is still waiting. A hazard without one counts as the highest risk, so it can never read as a lower one. Decided by Mark Bailey, as CSO, on 10 December 2026. No new `schema_version` is needed: every file written before stays valid, and an older build of Turva that meets a hazard without a residual refuses to read it rather than reading it wrongly.

Rule 15 gives every supplier item the same three outcomes. An unreadable item could only be acknowledged, with any hazards the CSO had added by hand elsewhere, which fitted neither a row holding two real hazards nor a row of heading material. Turva still fills in nothing from a row it could not read: a hazard promoted from an unreadable item is the CSO's own words, and the entry naming the unreadable item records that. An item already promoted may be promoted again, for another hazard it holds, and the later entry names every hazard made from it. Decided by Mark Bailey, as CSO, on 11 December 2026. No new `schema_version`: an older build of Turva refuses an entry naming `hazards` for a promotion rather than reading it wrongly.
