# ADR 0012: A supplier's PDF pages are shown in place, drawn sealed

- **Status**: Proposed, for Mark Bailey to accept in review of [#274](https://github.com/turva-uk/turva/pull/274). He decided, as CSO on 8 December 2026, that a PDF is shown in the same frame; the sealing and the limits here are for him to accept. The server half is implemented, and the reading pages show it in the next unit
- **Date**: 2026-12-08
- **Decision-maker**: Mark Bailey
- **Related**: [ADR 0005](0005-controlled-pdf-exports.md), [ADR 0011](0011-supplier-documents-in-git-and-the-nda-setting.md), [supplier-input-storage.md](../supplier-input-storage.md), TH-010 in [SAFETY.md](../../SAFETY.md)

## Context

A CSO checks each row Turva read from a supplier's hazard table, but needs to see where in the document Turva took it from, and what sits around it. A document can hold an old hazard log early on and the current one later. For a Word document, the reading pages show Turva's own drawing of the text it read. A PDF has no structure to draw from: `pdfplumber` rebuilds its tables from the positions of the text and the ruling lines. Pictures of the PDF's own pages show what the supplier wrote, as they laid it out.

A supplier's document had never been shown inline, and drawing one means running a PDF engine on the server over a document Turva does not trust.

## Decision

1. **The reading pages show a supplier's PDF as pictures of its own pages**, in the same frame as a Word document, to the same people (a current member of the file's team, the rule for downloading the original), on those pages alone.
2. **Each page is drawn by `pypdfium2`**, the PDFium binding that `pdfplumber` already brings, as a fresh PNG. The PDF itself never reaches the browser this way. A page is drawn 1,240 pixels wide, at most three times its own size and in at most 20 million pixels, whatever size it claims.
3. **Drawing runs sealed, as ADR 0005's exports do.** A separate process, `app/safetyfiles/page_worker.py`, is given the document in a private temporary folder and nothing of the app's: no database credentials, Django secret or API key. It has 1 GiB of memory, 20 seconds of CPU time and 30 seconds in all. PDF forms and scripts are never started, nothing is fetched, and only Turva's own messages leave it. This is resource containment, not a general-purpose sandbox for untrusted code.
4. **The pictures are made from the original committed in Git**, at the version the page opened, after its checksum is checked, and are not kept anywhere. About 0.4 seconds a page, mostly the process starting, so there is no cache.
5. **Each PDF reading records where `pdfplumber` found its table and rows**, as boxes in fractions of the page as it is shown, so the frame can outline them. This is version 2 of the PDF reader. A rotated page records no boxes, rather than boxes in the wrong place. A reading recorded before has none: the frame shows its pages with no highlight, and reading the document again records them.

## Consequences

- The CSO sees the supplier's own pages, with the part Turva read outlined, and can look around the whole document for a hazard log Turva did not read.
- A box is where `pdfplumber` found a row, not evidence of what the row says: the recorded cells are the evidence, and a box can be slightly off where the PDF's drawing and its text disagree.
- PDFium, native code, now reads supplier documents on the server. The worker's limits bound what one document can do, but a flaw in PDFium is a risk to the worker's process, which is why it holds nothing of the app's. Keeping `pypdfium2` current is part of keeping the locks current.
- Many pages asked for at once start a process each. Pictures load as the CSO scrolls to them, and rate limits and capacity remain operational work, as ADR 0005 says of its exports.
