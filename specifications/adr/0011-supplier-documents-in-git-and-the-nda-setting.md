# ADR 0011: Supplier documents are kept in Git, with an NDA setting

- **Status**: Accepted; implemented. Supplier documents are committed beside their records, and the NDA setting is stored, enforced and shown on the safety file settings page.
- **Date**: 2026-12-08
- **Decision-maker**: Mark Bailey, recorded on [#233](https://github.com/turva-uk/turva/issues/233)
- **Supersedes**: [ADR 0009](0009-supplier-originals-outside-git.md), which kept supplier originals in a private store outside Git
- **Related**: [ADR 0005](0005-controlled-pdf-exports.md), [ADR 0006](0006-named-file-teams-and-live-appointments.md), [supplier-input-storage.md](../supplier-input-storage.md), TH-010 in [SAFETY.md](../../SAFETY.md)

## Context

ADR 0009 kept a supplier's DCB0129 out of every safety file's Git repository, so a safety file could be made public without exposing a confidential supplier document. Git held only the document's checksum, and the bytes lived in a private original store on a persistent volume.

That made the safety file incomplete as evidence. A clone of its repository could not show the document a hazard came from. The original store was one more thing to back up and restore in step with the safety files, and a restore that missed it left sources whose originals could not be checked. Turva's first principle is that Git is the system of record, and the original store was evidence that lived outside it.

The confidentiality risk ADR 0009 answered is real, but it applies only where a supplier's terms forbid sharing. It can be met by marking those safety files, rather than by taking every supplier document out of every file.

## Decision

1. **The supplier's document is committed into the safety file's repository**, as `sources/SRC-00N/original.docx` or `original.pdf`, named by its media type, beside `source.yaml` and in the same attributed commit. `source.yaml` still records the document's SHA-256, size and media type, and the details the document states about itself.
2. **Layout rule 9 checks the committed bytes.** A source folder holds exactly one original, whose bytes match the recorded checksum, and the recorded checksum never changes after its first commit. Turva checks the bytes again whenever it reads or serves them, so a changed original is never shown.
3. **The `sources/` folder stays outside `docs/`**, so the published site and the controlled PDF export never include a supplier's document (ADR 0005).
4. **A safety file gains an NDA (non-disclosure agreement) setting.** While it is on, Turva treats the file as private whatever its visibility says, the admin site refuses to make it public, the file is marked as under an NDA in Turva's pages, and its PDF says it is not to be shared.
5. **Only a CSO appointed on the file's team may change the setting.** Turning it on needs no reason. Turning it off needs one, recorded in the safety file. Each change is an attributed commit. An organisation administrator with no named authority is refused, as ADR 0006 sets out.
6. **The setting does not gate an upload.** A CSO should think about it before uploading a supplier's document, but since the appointed CSO can change it at any time, Turva does not refuse an upload to a file without it. The upload page mentions it quietly, because its use is not to be encouraged.
7. **A mistaken upload is removed by rewriting history.** The CSO withdraws the source with a reason, and an administrator rewrites the file's history outside Turva, recorded as an incident. Turva never rewrites history itself.

## Consequences

- A safety file is complete evidence on its own. Backing it up backs up its supplier documents, and the private original store, its settings and its backup steps are removed.
- A supplier's document stays in the file's history for good. Turning the NDA setting off later does not remove any document committed while it was on, so the reason for turning it off must say why sharing is now allowed.
- Up to 25 MB per document is kept in plain Git objects. Git LFS is not used, so a clone stays self-contained.
- Removing a mistaken upload is heavier than under ADR 0009, since it always means rewriting history, and every copy of the repository must be rewritten the same way.
- Files built under ADR 0009, with no original in their source folders, no longer validate. No deployment holds real supplier evidence yet, so none needs migrating.

## Review triggers

Revisit before adding sharing or federation between organisations, when the two-person removal process is discussed, and if a supplier's terms forbid even a private copy in Git.
