# ADR 0009: Supplier originals are kept outside Git

- **Status**: Superseded by [ADR 0011](0011-supplier-documents-in-git-and-the-nda-setting.md) on 2026-12-08. It was implemented in the storage layer, the API and the PDF provenance appendix, then replaced: supplier documents are now committed beside their records.
- **Date**: 2026-12-06
- **Decision-maker**: Mark Bailey, recorded on [#233](https://github.com/turva-uk/turva/issues/233)
- **Amends**: [supplier-input-storage.md](../supplier-input-storage.md), accepted on 4 December 2026 ([#223](https://github.com/turva-uk/turva/issues/223)), which committed the supplier's original document into the safety file's repository
- **Related**: [ADR 0005](0005-controlled-pdf-exports.md), [ADR 0006](0006-named-file-teams-and-live-appointments.md), [ADR 0008](0008-kubernetes-and-helm-deployment.md), [#121](https://github.com/turva-uk/turva/issues/121)

## Context

A supplier's DCB0129 safety case is usually confidential, under the supplier's own licence and terms rather than Turva's. A Turva safety file can be made public, and sharing one means sharing its Git repository, which keeps every committed file for good. The accepted storage layout put the supplier's original, unchanged, in `sources/SRC-001/original.docx`. Once committed, a safety file that ever held one could never be published or shared without exposing the supplier's whole document, even after the file was withdrawn.

The original still matters as evidence. TH-010 in [SAFETY.md](../../SAFETY.md) is about an extraction that silently drops or garbles a supplier hazard, and its main control is the CSO comparing what Turva read against the document itself. So the document must stay available to the file's team, and Turva must be able to prove which exact document a hazard was read from.

## Decision

1. **The supplier's document is never stored in Git**, in the safety file's repository or any other. `source.yaml` records only what Turva computed from the uploaded bytes (SHA-256, size and media type), the filename as supplied, and what the document says about itself. Anyone holding the original can prove it is the exact document by its checksum.
2. **The original is kept in a private original store outside Git**, filed under its SHA-256, so Turva can read its tables and the CSO can reopen it for the side-by-side check. On every installation the store is a private folder on a persistent volume, outside every safety file, reached through Django's file system storage in `django-storages`, so an installation could switch to a bucket later through settings. It is never published or shared, and it is backed up with the installation's other volumes. The framework-free storage layer defines only the interface: put, get and check by checksum.
3. **The extracted rows stay in Git, word for word, as evidence.** Candidates and unreadable items keep their verbatim cells and locations, as the accepted layout set out. They are the supplier's own words: if a safety file is made public, its extracted rows are published with it. That is accepted knowingly, as a much smaller exposure than the whole document.
4. **The layout is `schema_version: 3`**: a version-2 file-team file whose layout also allows supplier sources, reached by an explicit upgrade from version 2 and never automatically. A version-1 file adopts a team first.
5. **A mistaken upload is withdrawn, then deleted from the store.** A CSO withdraws the source with a reason, as a new commit, and an administrator deletes the original from the original store, recorded as an incident. Git history is rewritten, through a documented procedure outside Turva, only if the extracted rows themselves hold patient data. Before upload, the CSO confirms the document holds no patient data. A two-person removal and tombstoning process inside Turva is for later discussion.
6. **Uploads are limited to 25 MB by default**, set per installation. Git LFS is not needed, since no large file enters Git.

## Consequences

- A safety file can be published or shared without the supplier's document. Its extracted rows go with it.
- Validation rule 9 changes meaning. It cannot check stored bytes, so the storage layer checks that a source directory holds nothing beyond its record, extractions and reviews, and that a source's recorded checksum never changes after its first commit. Checking a supplied original against the recorded checksum is the original store's job, and is how drift in the store (rejected case 7) is caught.
- A Git clone of a safety file is no longer complete evidence on its own: the original store must be backed up and restored with it. A missing original is reported as missing, never hidden: the extracted rows and decisions remain readable, but the side-by-side check cannot run until the original is restored.
- Turva gains one more thing to back up. The backup work in the supplier ingestion plan covers it.

## Review triggers

Revisit before any installation stores real supplier evidence in a public safety file; before adding sharing or federation between organisations; and when the two-person removal process is discussed.
