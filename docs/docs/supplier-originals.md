# Supplier documents

When a Clinical Safety Officer (CSO) uploads a supplier's DCB0129 safety case, Turva commits the document to the safety file's Git repository, beside the record of it. The record holds the document's SHA-256 checksum and the details the document states about itself. [ADR 0011](https://github.com/turva-uk/turva/blob/main/specifications/adr/0011-supplier-documents-in-git-and-the-nda-setting.md) records why: the safety file then holds its own evidence, and a copy of it is complete.

## Where documents are kept

Each document is committed as `sources/SRC-001/original.docx` or `original.pdf`, in the safety file's own repository.

- **The `sources/` folder is outside `docs/`**, so the safety file's published site and its PDF export never include a supplier's document.
- **Turva checks every document against its checksum** whenever it reads or serves it. A changed or missing document is reported, and the safety file stops validating until an administrator has looked.
- **Turva serves a document only to a current member of the file's team**, as a download.

The largest document a CSO may upload is set by `SUPPLIER_UPLOAD_MAX_BYTES`. It is 25 MB by default.

## Backing up and restoring

Supplier documents are backed up with the safety files, because they are part of them. Nothing else needs backing up for them.

## Confidentiality

A supplier's safety case is often confidential, and Git keeps every committed file for good. So a safety file that holds a supplier's document under a non-disclosure agreement (NDA) should have its NDA setting on. While it is on, Turva never makes the file public, and its PDF says it is not to be shared.

## Removing a mistaken upload

A CSO may upload the wrong document, or one that turns out to hold personal data. Before every upload, the CSO confirms the document holds no patient data, but mistakes still happen. The document stays in the file's history even after it is withdrawn, so removing it takes these steps:

1. **The CSO withdraws the source in Turva**, giving the reason. This is a new, attributed commit.
2. **An administrator records an incident**, naming the safety file, the source identifier, such as `SRC-001`, its checksum and the reason.
3. **The administrator rewrites the safety file's Git history outside Turva**, under the incident, to remove the document, and the extracted hazard rows too if they hold patient data. Turva never rewrites history itself.
4. **Every copy of the repository, including backups, is rewritten the same way**, as the incident records.

A two-person removal process inside Turva is not built yet.
