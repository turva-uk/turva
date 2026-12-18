# ADR 0014: Safety documents are edited as formatted text, block by block

- **Status**: Accepted; implementation in progress under [#55](https://github.com/turva-uk/turva/issues/55)
- **Date**: 2026-12-06
- **Decision-maker**: Mark, in [the plan for #55](../../plans/2026-12-03-safety-document-editing-plan.md)
- **Supersedes**: the Markdown-source fallback for editing, in roadmap R10 and in the rich-text line of [the port decisions](../quill-port.md). That document records the port and is left as it is; this ADR replaces that one line
- **Related**: [ADR 0004](0004-serialised-safety-file-saves.md), [ADR 0006](0006-named-file-teams-and-live-appointments.md), [#54](https://github.com/turva-uk/turva/issues/54)

## Context

A safety file stores its documents as Markdown in Git. The people who edit them are Clinical Safety Officers and their colleagues, who know a word processor, not Markdown. Until now the answer was a rich-text editor that fell back to showing the raw Markdown of the whole document whenever any part of it was unusual, and that rewrote the whole document on every save.

That design cannot give the guarantee a safety file needs, for three reasons.

- **Every rich-text library rebuilds the whole file on save.** The editor reads Markdown into its own model and writes Markdown back out, so text nobody touched can change. The author of the library under Tiptap says so plainly: there is "no guarantee of round-trips through parsing/serializing Markdown leaving the Markdown text unchanged" ([ProseMirror Markdown issue 92](https://github.com/ProseMirror/prosemirror-markdown/issues/92)). Tiptap's own Markdown support is marked beta, with open reports of text being escaped, dropped or turned into a heading without anyone editing it.
- **No standard defines the reverse direction.** The CommonMark specification says how Markdown is read, and says nothing about writing it back out. DCB0129 names no tool or format. So there is no outside rule to comply with, and the bar is Turva's own.
- **Two programs read the same file differently.** The editor reads Markdown the way GitHub does. The safety file's published site, and Turva's own reader, use Python-Markdown, which says of itself that it "is not a CommonMark implementation". A list nested by two spaces is nested in one and flat in the other.

One production system does keep untouched text exactly: Wikipedia's visual editor copies the original source for every part a person did not change ([its selective save](https://github.com/wikimedia/mediawiki-services-parsoid/blob/master/src/Html2Wt/SelectiveSerializer.php)). GitLab built the same for Markdown, lost a person's content because its record of where each part sat in the file was wrong, and removed the feature ([the revert](https://gitlab.com/gitlab-org/gitlab/-/merge_requests/200855), [the removal](https://gitlab.com/gitlab-org/gitlab/-/merge_requests/218383)). Neither checks a save before it is written. Wikipedia cannot refuse an edit; Turva can.

## Decision

People edit safety documents as formatted text, and never see or edit Markdown.

**One guarantee, in two parts.**

1. **Nothing the person did not change is altered.** Not a byte of it, and not how the site reads it.
2. **What the person did change is saved exactly as they meant it.** What they saw in the editor is what is stored and what the site shows.

Where Turva cannot prove both, it refuses: the save, or the opening of the document for editing. It says so to the person in words they can act on, keeps their draft, and never saves or shows a guess.

The rules that follow from it:

- **A document is edited in blocks.** A block is one whole top-level piece: a paragraph, a heading, a whole list, a whole table, a whole callout, a whole code sample. Nothing is preserved below the level of a whole block.
- **The server is the only authority** on where a block starts and ends, and on what the file means. It draws the boundaries as byte offsets into its own stored copy. No offset ever comes from a browser.
- **The boundaries are claims to check.** Before a document opens for editing, the blocks, the gaps between them and the ends of the file must add up to the stored file byte for byte.
- **A save names the blocks left alone and sends only the ones that changed.** The server builds the new document itself, copying every untouched block and every gap from the version that was opened.
- **A block is locked unless it is proven safe.** Content the editor cannot prove it shows faithfully is a protected block, kept byte for byte and never passed through the editor's writer.
- **A locked block is changed by unlocking it.** Turva warns first and names any word that would be lost, shows the old copy above the new while the person edits, and saves nothing until they tick that they have checked it. The result is an ordinary changed block, under every check.
- **Every save is checked before it is written, in the dialect the site reads.** Each changed block must read the way the person saw it, and no kept block may read differently because of a change elsewhere. After writing, the commit is read back and compared.
- **A changed block is written out again whole**, in the one form both dialects read the same way. Editing one cell rewrites that table's source; editing one item rewrites that list's.
- **Saves stay explicit and whole-document, against the opened version**, as [ADR 0004](0004-serialised-safety-file-saves.md) requires. Nothing merges, refreshes to a newer version or resets the repository.
  - **Note, 7 December 2026:** after a conflict, the person now settles it part by part in the editor. Turva reopens the editor on the newer version, carries the person's changes over and marks them, labels other people's, and shows each part both changed as a clash. The person decides each one, and the save is checked against the newer version. This keeps ADR 0004: Turva still merges nothing on its own, and every judgement is made against the newer version, which the person can see.

## Consequences and limits

- **A document edited outside Turva may show more protected blocks**, since hand-written Markdown is more varied than what the editor writes.
- **A document Turva cannot split cannot be edited in Turva** until it is fixed in Git. It can still be read.
- **Some valid edits will be refused.** Nobody has published how often a check across two Markdown dialects refuses or locks valid content, so the plan measures it on the template documents before any editor screen is built.
- **The first commit that touches a block may change its spacing**, because a changed block is written out whole. Blocks nobody changed never are.
- **The risk moves to two small pieces of Turva's own code**: the splitter that draws the boundaries and the comparison that decides two readings are the same. They carry the heaviest testing, including generated documents and a test that the tests notice a broken check.
- **This is not a claim of compliance with any standard.** It is Turva's own requirement, stricter than the nearest rules, and tested.

### Amended on 9 December 2026: one way of reading

A new safety file's `mkdocs.yml` now names only the Markdown extensions the PDF is built with, so its site, its PDF and Turva's reader read a document the same way. Zensical's defaults turned "1/2" into a fraction, "(c)" into a symbol and "1st" into a superscript, so ordinary clinical text was refused, and the site did not show what was written. Mark Bailey, the Clinical Safety Officer, decided that nothing typed may be changed by any output. Older safety files keep their settings until someone changes them, and Turva checks each file against the settings it names.

### Amended on 9 December 2026: no Markdown editing

"Edit Markdown", a text box for one locked block's Markdown offered from a "More" menu, is removed. Mark Bailey, the Clinical Safety Officer, decided that Turva offers no Markdown editing for now: a locked block is changed by unlocking it, or deleted. Markdown editing may return after the build funded for the Christmas delivery, as issue [#284](https://github.com/turva-uk/turva/issues/284) proposes. The save request keeps its form for a block's text sent without a formatted reading, because a conflict can still send a locked block's own stored text, unchanged, and the server checks it as before.

### Amended on 14 December 2026: narratives are saved as documents are

A hazard's or a mitigation's narrative, the free text below its fields, is now edited and saved as a document is, under this decision's one guarantee ([#260](https://github.com/turva-uk/turva/issues/260), [the plan](../../plans/2026-12-14-narrative-save-proof-plan.md)). Before, the forms sent the whole narrative as text, which the server wrote without proving it, and the editor locked the whole narrative when any part of it was unusual. Now the server opens a narrative as parts, the forms send the parts left alone and the parts written, and the server proves the result with the same checks before anything is written, then reads the commit back. A narrative sent as text is refused. A narrative the server cannot divide, such as one the site reads only as a whole, is shown read-only, and the rest of the form still saves. Mark Bailey, the Clinical Safety Officer, decided that no hazard changes, and that these controls sit under TH-001 and TH-003. The narrative's proof is `checked_narrative()` and `proven_narrative()` in `app/safetyfiles/narratives.py`, and the read-back is `_commit_read_back()` in `safety_file/repository.py`.

## Evidence and review triggers

The splitter and its byte policy are in `app/safetyfiles/blocks.py`, with tests in `app/safetyfiles/tests/test_blocks.py`. The checks every save passes before it is written are in `app/safetyfiles/document_saves.py`, and the save itself is `save_document()` in `app/safetyfiles/services.py`, which the document API's `PUT` calls. Later phases of the plan add the reading checks, the save and the editor, and record their controls in [SAFETY.md](../../SAFETY.md).

Review this decision if the editor library gains a mode that preserves source text, if the safety file's site moves to a different Markdown reader, or if the measurement shows that too much ordinary content is locked for the editor to be usable.
