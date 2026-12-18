# Supplier documents

When a Clinical Safety Officer (CSO) uploads a supplier's DCB0129 safety case, Turva commits the document to the safety file's Git repository, beside the record of it. The record holds the document's SHA-256 checksum and the details the document states about itself. [ADR 0011](https://github.com/turva-uk/turva/blob/main/specifications/adr/0011-supplier-documents-in-git-and-the-nda-setting.md) records why: the safety file then holds its own evidence, and a copy of it is complete.

## Where documents are kept

Each document is committed as `sources/SRC-001/original.docx` or `original.pdf`, in the safety file's own repository.

- **The `sources/` folder is outside `docs/`**, so the safety file's published site and its PDF export never include a supplier's document.
- **Turva checks every document against its checksum** whenever it reads or serves it. A changed or missing document is reported, and the safety file stops validating until an administrator has looked.
- **Turva serves a document only to a current member of the file's clinical safety team**, as a download.

The largest document a CSO may upload is set by `SUPPLIER_UPLOAD_MAX_BYTES`. It is 25 MB by default.

## What Turva refuses

Turva checks every document before it writes anything. A refused document leaves nothing behind, and uses up no source number. Turva refuses:

- **A file that is not a Word document (.docx) or a PDF**, whatever its name says. This covers an old Word document (.doc), a Rich Text Format document (.rtf) and an OpenDocument text file (.odt).
- **An empty file, or one over the upload limit.**
- **A password-protected or encrypted document**, because Turva could not show it to a reviewer.
- **A damaged or incomplete document.**
- **A Word document with macros.**
- **A Word document with an ActiveX control**, which can run code when the document opens.
- **A Word document with an embedded object**, unless the object is a plain Excel workbook (.xlsx) or Word document (.docx) that passes the same checks. A workbook with macros, links to other workbooks or a formula that starts another program (a DDE formula) is refused. So is an object embedded inside an embedded object.
- **A Word document that links to content outside itself**, such as a template on the internet, because Word fetches it when the document opens. Ordinary hyperlinks are accepted: Word follows one only when it is clicked.
- **A Word document with a field that fetches or runs content**: DDE, DDEAUTO, INCLUDETEXT, INCLUDEPICTURE, their older names INCLUDE and IMPORT, and LINK. A field whose name another field works out is refused too, since that is how these fields are usually hidden.
- **A Word document that imports another document into itself** when it opens.
- **A PDF with JavaScript, a launch action or an automatic action**, which a PDF reader can run when the PDF or one of its pages opens. A PDF that runs an action when it opens is refused too. One that only opens at a page or a zoom is accepted.
- **A PDF with an embedded file, rich media such as video, or an XFA form.**
- **A document Turva's malware scanner finds known malware in.** The message names what the scanner found.
- **A document Turva could not scan for malware**, because the scanner is down, did not answer in time or could not scan the whole document. Try again later, or tell your administrator.
- **Any document while the scanner's malware signatures are more than 7 days old.** Tell your administrator.

Turva scans the original again before each download. A download is refused while the scanner cannot check it, and when the scanner finds malware in it: tell your administrator, who can rescan every stored original, as [Malware scanning](malware-scanning.md#rescanning-what-is-stored) says.

Each refusal names what Turva found. The CSO should ask the supplier for a copy without it, rather than open the document to take it out, since opening it is the risk.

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
