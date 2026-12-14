# Narrative save proof plan

A safety document save is proven on the server before anything is written: the server builds the new text from its own committed copy, copies every part left alone byte for byte, and refuses the whole save with "Nothing was saved" when it cannot prove each changed part reads as the editor showed it ([ADR 0014](../specifications/adr/0014-documents-edited-as-formatted-text.md)). A hazard's or a mitigation's narrative gets none of this ([#260](https://github.com/turva-uk/turva/issues/260)). The browser alone decides whether it can show a narrative, in `classifyField()`, and the server stores whatever narrative text arrives. A bug in the browser's check, or a client that skips it, could change a narrative's meaning on save without anyone being told: a list that renumbers, or a link that retargets, leaving a hazard reading differently from what the Clinical Safety Officer approved (TH-001, TH-003).

The outcome is that a narrative is saved exactly as a document is. The server sends an editor the narrative's parts, the form sends back the parts kept and the parts written, and `checked_save()` proves the result before it is committed. A narrative left alone is copied from Git, never taken from the browser, and once the forms have moved over the server takes no narrative text at all. The same pull request closes the two gaps this leaves: the hazard and mitigation pages draw a narrative with the reader its save is proven against, and a save that meets a newer version reopens the form on that version, as a document's editor does, rather than stopping.

## Open questions

- [x] **A Clinical Safety Officer decides: does this change any hazard in `SAFETY.md`?** - No new or changed hazard. The work adds a control to TH-001 and TH-003, recorded in the editor and save-proof paragraphs in Phase 3. Decided by the Clinical Safety Officer. Answered in `/g`, 14 December 2026.
- [x] **Is a narrative locked part by part, as a document is, rather than whole?** - Yes, part by part. Only the part the editor cannot show, such as one holding an image, is locked, and the rest stays editable, as in a document. Today a narrative is locked whole only because no server reading of its parts existed. `SAFETY.md` says "a narrative is locked whole", so Phase 3 rewrites that sentence. Answered in `/g`, 14 December 2026.
- [x] **Does a narrative save also read the commit back from Git, as a document save does?** - Yes, in Phase 3, so a narrative has the whole of the document save's proof. It is not in #260's checklist. A document save compares the committed text with what was meant, because a `.gitattributes` rule or filter can change what Git stores, and a hazard save did not. Answered in `/g`, 14 December 2026.
- [x] **Are the two gaps the plan first left for later fixed here, or opened as follow-up issues?** - Fixed in this pull request, as Phases 4 to 6. The gaps: the hazard and mitigation pages drew a narrative with the browser's `MarkdownView`, a different reader from the one the save is proven against, and a save that met a newer version only stopped. Answered in `/g`, 14 December 2026.
- [x] **How do the pages draw a narrative?** - With the server's reader, as a document page does: `render_document()`'s output drawn by `DocumentNodes`, replacing `MarkdownView` on the hazard and mitigation pages. What is shown is then exactly what the save was proven against. The alternative, keeping `MarkdownView` and testing it against the server's reader, would leave two readers to keep in step. Answered in `/g`, 14 December 2026.
- [x] **What does a form do when its save meets a newer version?** - It reopens on the newer version with the person's draft carried over. A field nobody else changed keeps the draft. A field somebody else changed shows both values and who changed it, and the person picks one, scores included. The narrative is settled part by part, as a document is. Nothing saves until they save again. The alternatives were reopening only when the narrative alone had changed, or making the person re-enter every changed field. Answered in `/g`, 14 December 2026.
- [x] **A Clinical Safety Officer decides: does reopening on a newer version change any hazard in `SAFETY.md`?** - No new or changed hazard. It is recorded as a control under TH-003 and TH-004, as the document clash handling was. Decided by the Clinical Safety Officer. Answered in `/g`, 14 December 2026.

## Phase 1: The server opens a narrative as parts and proves a save of it

This phase adds the checked route alongside today's `body` field, so it is safe on `main` alone: nothing that works today stops working, and nothing is less checked than it is now.

- [x] **Share the opening of parts.** Move the part of `editing_blocks()` in `app/api/views.py` that reads the site's settings with `site_reading_at()`, calls `open_blocks()` and turns each failure into a reason a person can read, into a function in `app/safetyfiles/` with no web framework imports. The document view and the narrative use it alike, so a narrative is refused editing for exactly the reasons a document is: too large, cannot be divided into parts, or read by the site only as a whole.

- [x] **Send an editor the narrative's parts.** `HazardDetailView` and `MitigationDetailView` add `narrative: {"blocks": [...], "unavailable": null}` to their response, read under the same snapshot as the rest of the record, and only for somebody who may edit: a part holds the source, as a document's does. The base is the narrative as `frontmatter.parse()` returns it from the committed file. When it cannot be opened, `blocks` is null and `unavailable` gives the reason. Somebody who may only read gets neither.

- [x] **Prove a narrative save, in a service beside `save_document()`.** Add `checked_narrative()` to `app/safetyfiles/services.py`, or a small module beside `document_saves.py`. It takes the stored narrative and the parts sent, and calls `checked_save()` with the site reading at the opened version and the record's path inside `docs/` as `source_path`, which keeps relative links resolving as the site resolves them. A rename moves the file within the same folder, so the path's folder is the same either way. A new hazard or mitigation has no stored narrative, so its base is empty and every part is a written part.

  `frontmatter.serialise()` strips a narrative's leading and trailing newlines and adds one. So the bytes proven are the bytes written, refuse a result that this rule would change, rather than trim it after the proof. A test shows the editor never produces one.

- [x] **Accept the parts on every narrative write.** `HazardWriteSerializer` and `MitigationWriteSerializer` in `app/api/serializers.py`, and `PromotedHazardSerializer` in `app/api/sources.py`, gain an optional `narrative`, a list of `DocumentPartField` entries as `SafetyDocumentWriteSerializer` takes. A request that sends both `body` and `narrative` is refused. `save_hazard()`, `save_mitigation()` and the promotion in `app/safetyfiles/sources.py` run `checked_narrative()` inside `edit_evidence()`, under the lock and against the opened version, and only then set the record's body. A save that leaves `narrative` out keeps the stored narrative, read from Git. A refusal raises `SaveRefused`, which `RepositoryView.handle_exception()` already answers with 422, the message and the entries concerned.

- [x] **Test it through the real API and Git**, in `app/api/tests/`:
  - a refused narrative answers 422 starting "Nothing was saved", names the entry, and leaves the file's head and history unchanged, for a hazard, a mitigation and a promotion;
  - a kept part is copied from Git even when the request's hash names it correctly but other parts change;
  - a save that leaves the narrative out leaves it byte for byte;
  - a reader gets no `narrative` in the detail response;
  - a narrative the site reads only as a whole, such as one with a footnote, comes back unavailable, and a save of it is refused.

## Phase 2: The forms send the narrative as parts

- [x] **Edit the narrative as the parts the server sent.** `HazardForm.tsx` and `MitigationForm.tsx` use the editor's document mode, with the server's `narrative.blocks`, as `SafetyDocumentEditor.tsx` does, and send the result of `buildSave()` as `narrative`. A new record opens with no parts. Promotion in `ExtractionPages.tsx` uses `HazardForm` with a blank narrative, so it needs no change of its own beyond the form's. A part the editor cannot show is locked on its own, and changed only by unlocking it, under the rules the document editor already has.

- [x] **A narrative that cannot be opened is shown, not edited.** When `narrative.unavailable` is set, the form shows the narrative read-only with that reason beside it, sends no `narrative`, and still saves every other field. The narrative then stays exactly as stored.

- [x] **Show a refused narrative as the document page does.** A 422 with entries puts "Nothing was saved" in the form's `FormStatus`, directly below the title, and marks the parts concerned in the editor with `EditorIntegrityAlert`. The draft is kept, every field included, as `SafetyDocumentPage.tsx` keeps a document's.

- [x] **Update the types and the client.** In `frontend/src/lib/safety/`, the hazard and mitigation inputs carry `narrative` entries in place of `body`, and the detail types carry the `narrative` parts. Type the response with a type guard, not `as`.

- [x] **Test the forms**: `HazardForm.test.tsx`, `MitigationForm.test.tsx` and the promotion tests cover a narrative left alone sending kept parts, a changed part sending its text and structure, an unavailable narrative saving the other fields, and a 422 keeping the draft with the alert shown. Update the forms' stories for a narrative with a locked part and an unavailable one.

Built as planned, with these differences, each recorded in the pull request's `### Decisions to check`:

- **A narrative nobody changed is left out of the save**, rather than sent as every part kept. Phase 1's server keeps a narrative that is left out exactly as stored, so the result is the same with nothing to prove, and an untouched narrative can never be refused. A changed narrative sends kept parts by id and written parts as text, as a document does.
- **A refused narrative shows `EditorIntegrityAlert` directly below the title**, which is built on `FormStatus` and says "Nothing was saved". It does not mark the parts concerned in the editor, because the document page does not either: `outcomeOf()` passes no part ids today. Marking them is for both editors at once.
- **The editor's whole-field mode is not removed here.** It carries about sixty tests of the editor's own fidelity, so its removal is Phase 7, which ports them first.
- **The form and its two callers share `NarrativeField` and `narrativeSave()`**, in `components/safety/`, so the hazard form, the mitigation form and promotion behave alike.

## Phase 3: The server takes no narrative text, and reads each save back

- [x] **Remove `body` from every narrative write.** Take `body` out of the three write serializers and out of the allowed fields in `save_hazard()`, `save_mitigation()` and `PROMOTION_FIELDS`, so a narrative reaches Git only through `checked_narrative()`. `StrictWriteSerializer` refuses an unknown field, so an old client that sends `body` is refused with 400 rather than saved unchecked. A test proves it.

- [x] **Read the narrative back after the commit.** In `safety_file/repository.py`, `_save()` reads the saved record back from the new commit and compares its narrative with what was meant. A mismatch raises `DocumentReadBackError`, naming the commit, which the API already answers with 503 and "Do not rely on that version". The commit is left for an administrator, never reset. The storage layer stays free of web framework imports, and `safety_file/tests/` covers a `.gitattributes` rule that rewrites a narrative.

- [x] **Record the control in `SAFETY.md`.** Rewrite the "Markdown editor fidelity" paragraph's "a narrative is locked whole" to say a narrative is locked part by part, as a document is. Extend the save-proof paragraph to say a hazard's and a mitigation's narrative are proven and read back in the same way. Record the Clinical Safety Officer's decision of 14 December 2026 that no hazard changes, and that the control belongs to TH-001 and TH-003. The commit message says that `SAFETY.md` changed.

- [x] **Update ADR 0014**, which says a narrative is saved as a whole field, to say that narratives now use the same save as documents, with the date and a link to this plan.

- [x] **Close #260** from the pull request, ticking each item of its checklist.

Built as planned, with these differences, each recorded in the pull request's `### Decisions to check`:

- **A narrative sent as text is refused with its own message**, "Send the narrative as its parts, in narrative", from `NarrativeWriteSerializer` in `app/api/serializers.py` and from the services below it, rather than DRF's general "This field cannot be set.", so an old client is told what to do.
- **The read-back covers every file a save writes, and a promotion too.** `_commit_read_back()` in `safety_file/repository.py` compares each written file, the hazard log included, with what Git holds, for `_save()` and for `_append_decision()`, which writes a promoted hazard. The plan named `_save()` alone, but a promoted hazard's narrative reaches Git through the decision's commit.
- **ADR 0014 had no sentence about narratives to rewrite**, so it gains an amendment dated 14 December 2026, as its two earlier amendments are written.
- **`kept()` and `written()` moved to `app/api/tests/parts.py`**, because importing them from `test_safety_document_saves.py` into the hazard write tests made a circular import.

## Phase 4: The pages draw a narrative with the server's reader

- [x] **Send the narrative as the server reads it.** `HazardSerializer` and `MitigationSerializer` responses, on the detail views, add the narrative as `render_document()` gives it, with the record's path inside `docs/` as `source_path`, so links resolve as they do on the file's own site. It is the reader the save is proven against, and the one a document page uses.

- [x] **Draw it with `DocumentNodes`.** `HazardDetail.tsx` and `MitigationDetail.tsx` draw the narrative from those nodes with `DocumentNodes`, as `SafetyDocumentPage.tsx` draws a document, in place of `MarkdownView`. Whatever `render_document()` counts as not shown is said beside the narrative, as a document page says it. `MarkdownView` stays for the supplier text panels and guidance, which are not saved through this route.

- [x] **Test that a page shows what a save proved.** A Django test saves a narrative through the API and checks the detail response's nodes are the reading `checked_save()` compared. Frontend tests cover a narrative with a list, a link and a callout drawn from nodes, and the "not shown" note. Update the detail components' stories.

- [x] **Record it in `SAFETY.md`**: the paragraph on the shared Markdown display says the hazard and mitigation pages now draw a narrative with the server's reader, under "Text shows the same everywhere" (TH-001, TH-003).

Built as planned, with these differences, each recorded in the pull request's `### Decisions to check`:

- **The reading is a field of its own on the detail response, `narrative_reading`**, beside `narrative`, the editor's parts, rather than inside the hazard or mitigation record. Every reader is sent it, since it holds nothing the record's `body` does not.
- **`shown_reading()` in `app/safetyfiles/documents.py` is the one place a page's reading is made**, for a document and for a narrative, so the two cannot drift. A narrative's refusals use its own words, "this narrative", from `NARRATIVE_UNAVAILABLE_MESSAGES`.
- **The pages check the reading's shape with `narrativeReadingOf()`**, and show anything else as a narrative that cannot be shown, never as an empty one.
- **The forms' read-only narrative, in `NarrativeField`, still uses `MarkdownView`.** It is left for a follow-up, and asked about in the pull request.

## Phase 5: The server says what changed since the opened version

- [x] **Accept `?since=` on the hazard and mitigation detail views**, as the document view does, with `SafetyDocumentSinceSerializer`, for somebody who may edit only, and refuse a version that is not an earlier version of the file in the same words.

- [x] **Say who changed each field.** Walk the record's saves between the opened version and the newest, following a rename as `hazard_history()` does with `--follow`, since a title change moves the file. For each field that differs, name the save that last changed it. A mitigation's linked hazards are a field like any other. Keep the work in `app/safetyfiles/` beside `document_changes.py`, with no web framework imports, and stop at `MAX_REPLAYED` saves as `changes_since()` does, saying Turva cannot name who changed what.

- [x] **Say who changed each part of the narrative.** Reuse `changes_since()`'s part matching, `align_blocks()` and `block_hashes()`, on the narrative as each save held it rather than on the whole file, so the frontmatter is never treated as a part. Answer in the shape `changed_since_data()` gives a document, so the editor's clash screens take it unchanged.

- [x] **Test it through the real API and Git**: a field changed by somebody else is named with their save, a rename between the two versions is followed, a narrative part changed by somebody else is named, and a reader gets no `changed_since`.

Built as planned, with these differences, each recorded in the pull request's `### Decisions to check`:

- **A retitle is followed by the record's identifier, not by `--follow`.** `record_history_between()` in `safety_file/repository.py` asks Git for every save to a file named `<identifier>-*.md` in the record's directory, and `record_path_at()` finds the record's file at each version the same way. `--follow` guesses a rename from how alike two files are, so a large edit with a retitle could be missed.
- **The fields are the ones each form edits**, `HAZARD_FIELDS` and `MITIGATION_FIELDS` in `app/safetyfiles/record_changes.py`, compared as stored in the frontmatter. A field changed and changed back is not named. A save that touched the record without changing a form field, such as a mitigation linking it, is listed with no field.
- **`replayed_parts()` in `app/safetyfiles/document_changes.py` is the one part replay**, for a document and for a narrative.
- **`changed_since` is typed in `frontend/src/api/types.ts` as `RecordChanges`**, ready for Phase 6.

## Phase 6: A form reopens on the newer version

- [x] **Reopen on a 409.** When a hazard or mitigation save is refused because somebody saved first, the form page fetches the newer version with `?since=` set to the version it opened, and reopens the form on it, saying somebody saved first. The draft is carried over: nothing is lost and nothing is saved. Promotion of a supplier item creates a new hazard, so it has nothing to reopen and keeps today's message.

- [x] **Settle each field.** A field the person did not change takes the newer value, marked with who changed it. A field the person changed that nobody else did keeps the draft. A field both changed shows both values and who changed theirs, and the person must pick one before the form saves. Scores are fields like any other, and the risk level beside them comes only from `previewAssessment`, never worked out on the page (TH-008). Build the field clash as a component in `components/`, with stories, as the pages rule requires.

- [x] **Settle the narrative as a document is**, with `conflictOpening()` and the editor's clash parts, as `SafetyDocumentPage.tsx` does, from the parts the server named in Phase 5.

- [x] **Save against the newer version only once everything is settled.** The form sends the newer version as `expected_head`, so a second person saving first in the meantime reopens it again. ADR 0004's rule holds: a stale judgement is never re-saved without the person seeing what changed.

- [x] **Test it**: in `HazardFormPage` and the mitigation form page tests, a 409 reopens the form with the draft, an untouched field takes the newer value, a field both changed blocks the save until picked, and a second 409 reopens again. Add a short note to ADR 0004 saying forms now reopen on the newer version, and record the control in `SAFETY.md` under TH-003 and TH-004, with the Clinical Safety Officer's decision of 14 December 2026 that no hazard changes.

Built as planned, with these differences, each recorded in the pull request's `### Decisions to check`:

- **Changes are found in the browser and attributed by the server.** `settleFields()` in `frontend/src/lib/safety/reopen.ts` compares the opened, draft and newer values itself, and takes only who changed each field from `changed_since.fields`. So a field still settles when the server cannot say who changed it; the form then says "a newer save".
- **A field both people changed to the same value needs no choice.**
- **The clash sits above its field**, as `FieldClash` in `frontend/src/components/safety/`. The draft stays in the box until a choice is made, and the box stays editable after it.
- **When the newer version cannot be fetched or compared**, the form keeps the draft and the version it opened, with today's link to the latest version, so nothing is lost and nothing is saved against a version the person did not see.
- **A read-only clash shows both values as text**, since a disabled choice dims them below a readable contrast.

## Phase 7: Retire the editor's whole-field mode

Split out of Phase 2 while building it. The whole-field mode, `NarrativeEditor` in `MarkdownEditor.tsx` with `classifyField()` in `blocks.ts`, carries about sixty tests, and many of them guard the editor's own fidelity rather than the forms. Removing it in Phase 2 would have made that unit two units' reading, and deleting those tests outright would lose what they prove.

- [x] **Port each of its tests that guards the editor itself to the document mode**, in `MarkdownEditor.integrity.test.tsx`, `MarkdownEditor.test.tsx`, `blocks.test.ts`, `dialect.test.ts`, `extensions.test.ts`, `hazardBody.test.ts` and `measurement.test.ts`, so what each proves still holds once the mode is gone. A test that proves only `classifyField()`'s verdict on a whole narrative goes with it, named in the pull request. Done. Every render test in `MarkdownEditor.test.tsx` and `MarkdownEditor.integrity.test.tsx` now opens parts built with `opened()`, and reads what would be written from the draft's `prepareSave()`. The verdicts that guard the editor, such as a punctuation-only note and the resources refused before any element is made, now ask `classifyBlocks()`. The measurement counts each demo narrative by the parts the server opens it as, recorded beside it in `fixtures/demo/narratives.json` by `test_editor_corpus.py`: 50 parts, all editable, where it counted 13 whole narratives. `blocks.test.ts` opens each demo narrative from those parts and saves it untouched as kept parts alone. The `classifyField` tests went with it, 19 of them: the constructs it locked, the bare web and email addresses, the curly-bracket and tilde cases, the `<` and `>` lock and the narrative not written as the editor writes it. Each proved the browser's own verdict on a whole narrative. A part is now held to the server's reading of it, which the dialect corpus and the corpus samples prove for every construct, and a part left alone is kept byte for byte, so the editor's writing form no longer matters to it. The dialect test's narrative check and `hazardBody.test.ts`'s `classifyField` check went for the same reason.

- [x] **Remove the mode.** Take out `NarrativeEditor`, `classifyField()`, `focusUncheckedNarrative`, `NARRATIVE_UNCHECKED` and anything else only it uses, and its stories. Update the examples in the doc comments of `EditedTextPanel.tsx` and `TextComparison.tsx`, which name that mode. Done. `MarkdownEditor` is now the document editor alone, and its stories open parts; the four narrative-locked-whole stories went, since the Document stories show a locked part, its unlock pop-up and its two copies. The examples in `EditedTextPanel.tsx` and `TextComparison.tsx` now show the editor's own part content, `NodeViewContent`, which is what the editor puts in them.

## Decisions

- **`body` stays accepted until Phase 3.** Accepting both for two phases keeps each phase safe on its own. Removing it last means no client can save a narrative unchecked once the work is done.
- **The page and clash phases come after the save phases.** Each stands on the proven save beneath it: the page draws the reading a save proved, and the clash screens settle parts the server opened. Phase 4 depends only on Phases 1 to 3, so it is safe on its own if the clash phases change.
