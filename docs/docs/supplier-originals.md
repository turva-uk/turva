# Supplier originals

When a Clinical Safety Officer (CSO) uploads a supplier's DCB0129 safety case, Turva keeps the document itself outside the safety file's Git repository. Git records only its SHA-256 checksum and the details the document states about itself. [ADR 0009](https://github.com/turva-uk/turva/blob/main/specifications/adr/0009-supplier-originals-outside-git.md) records why: a supplier's safety case is usually confidential, and a safety file may one day be made public.

## Where originals are kept

Turva files each original in a private folder, named by its checksum. The folder is set by the `SUPPLIER_ORIGINALS_ROOT` environment variable. In development it is `.turva-data/supplier-originals`, created by `./s/up` beside the safety files.

- **The folder is evidence.** Back it up with the safety files and the database. A safety file's Git history without its originals cannot show a CSO the document a hazard came from.
- **Keep it outside every safety file's repository**, and never serve it as static or media files. Turva serves an original only to a current member of the file's team, as a download.
- **Turva checks every original against its checksum** whenever it reads or serves it. A changed or missing original is reported, never shown.

The largest document a CSO may upload is set by `SUPPLIER_UPLOAD_MAX_BYTES`. It is 25 MB by default.

## Removing a mistaken upload

A CSO may upload the wrong document, or one that turns out to hold personal data. Before every upload, the CSO confirms the document holds no patient data, but mistakes still happen. Removing an upload is done in this order:

1. **The CSO withdraws the source in Turva**, giving the reason. This is a new, attributed commit. The record stays in Git with its checksum, and no supplier text is in that record.
2. **An administrator records an incident**, naming the safety file, the source identifier, such as `SRC-001`, its checksum and the reason.
3. **The administrator deletes the original from the folder.** Its path is the first two characters of the checksum, then the full checksum: for example, `9f/9f2c0e1d...`. Delete it from every backup too, as the incident records.
4. **Only if the extracted hazard rows themselves hold patient data**, the administrator rewrites the safety file's Git history outside Turva, under the incident, to remove them. Turva never rewrites history itself. Every copy of the repository, including backups, must be rewritten the same way.

A two-person removal process inside Turva is not built yet.
