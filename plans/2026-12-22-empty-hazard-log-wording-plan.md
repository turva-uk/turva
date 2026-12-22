# Empty hazard log wording plan

When a safety file has no hazards, its generated hazard log, `docs/hazards/index.md`, says "No hazards have been recorded yet." and then adds a second paragraph: "An empty hazard log is not evidence of a safe system. It means the hazard identification described in the clinical risk management plan has not yet been done." That paragraph repeats the first line in more words. The React pages dropped it in #353. Issue #357 records that it is still written into every empty safety file's log and the PDF built from it. It is also still on the old server-rendered safety file page, which adds that recording hazards through Turva is "the next piece of work", which is no longer true. No specification, ADR (architecture decision record), `SAFETY.md` hazard, issue or pull request asked for the sentence. It first appeared in the commit that added the storage layer, on 2 October 2026, and later pages copied it.

The outcome is that an empty hazard log says "No hazards have been recorded yet." alone, in the safety file, in Turva's reader and in the PDF, and the old page says "No hazards recorded yet." alone. The check that a committed log is exactly what the generator writes, `is_current_hazard_log()`, does not change. So a safety file created before this change that still has no hazards shows its hazard log as out of date and refuses a PDF until its first hazard is recorded. That is accepted on purpose: there are no live safety files, and old dev and test copies can be ignored or deleted.

## Open questions

- [x] **Does `SAFETY.md` change, given the sentence sits close to TH-001, "An incomplete safety case is presented as complete"?** - No. No control in `SAFETY.md` names the sentence, and an empty log still says plainly that no hazards are recorded, so it cannot read as a complete hazard identification. Decided by the Clinical Safety Officer. Answered in `/g`, 22 December 2026.

## Phase 1: An empty hazard log says only that it is empty

- [x] In `safety_file/render.py`, `render_hazard_log()`, write only "No hazards have been recorded yet." and the blank line after it for a file with no hazards. Remove the "An empty hazard log is not evidence of a safe system" paragraph. Both word writings, `"words"` and `"legacy"`, go through the same branch, so neither keeps the old text.
- [x] Leave `is_current_hazard_log()` as it is, accepting only what `render_hazard_log()` writes today in either word writing. Do not add the earlier empty text to what it accepts. An old empty dev or test file is then reported out of date, as decided below.
- [x] In `safety_file/repository.py`, `SafetyFileRepository.create()`, rewrite the comment above `repository._write_hazard_log()`. It quotes the old sentence, and wrongly says a file whose hazards are all closed writes the same text as a new one, when a closed hazard is still listed. Keep the reason the log is generated before the first commit: one producer for the file, so it cannot drift from what `render_hazard_log()` would say.
- [x] In `app/templates/safetyfiles/detail.html`, the empty state of the old server-rendered detail page keeps only `<p>No hazards recorded yet.</p>`. Remove the paragraph with the sentence and the claim that recording hazards is the next piece of work. The page stays: `app/config/urls.py` still routes it, and removing the interim server-rendered pages is a larger change than this issue.
- [x] Update the tests that look for the sentence, so each checks the short wording and that the sentence is gone:
  - `app/safetyfiles/tests/test_services.py`, `test_a_new_safety_file_has_no_hazards`: the new file's log holds "No hazards have been recorded yet." and not "not evidence of a safe system". Rewrite its docstring, which says the log "says what that means".
  - `app/safetyfiles/tests/test_views.py`, `test_a_new_file_says_an_empty_hazard_log_is_not_reassurance`: rename it, for example to `test_a_new_file_says_no_hazards_are_recorded`, keep the "No hazards recorded yet" check and check the sentence is absent.
- [x] Add a test in `safety_file/tests/test_repository.py`, beside the other `is_current_hazard_log()` tests, for an existing empty file's log after the change. Build an empty safety file, commit its hazard log with the old two-paragraph text in place of today's, and check that `is_current_hazard_log()` returns `False` for it and `True` for what `render_hazard_log()` writes now. This covers the issue's "existing empty file" item by proving the decided route: the old log is caught, never shown as current. Put the old wording back in `render.py` for a moment and check the test then fails, so it is not passing by accident. Built 22 December 2026 as `TestAnEmptyHazardLogWrittenBeforeTheShortWording`, which builds the old log from its own text rather than from today's render, so it cannot follow a change to `render.py`. A second test, `test_the_first_hazard_rewrites_it`, checks that recording the first hazard replaces the old log with a current one, the route the old files have. With the old wording put back, this test and both cases of the next one failed.
- [x] Add a test in `safety_file/tests/test_models.py`, beside the other `render_hazard_log()` tests, that the log for no hazards is exactly the banner, the title, the name line and "No hazards have been recorded yet.", in both word writings.
- [x] Run the targeted tests: `./s/test safety_file -k hazard_log`, then, with the stack up from `./s/up -d`, `./s/test -k "new_safety_file_has_no_hazards or no_hazards_are_recorded or hazard_log"`. Run 22 December 2026: `./s/test safety_file -k "hazard_log or HazardLog or EmptyLog or empty"`, 31 passed, and `./s/test -k "new_safety_file_has_no_hazards or no_hazards_are_recorded or hazard_log or TestDetail or safety_documents or pdf"`, 289 passed and 2 skipped, which also covers the hazard log page and the PDF export.
- [x] `SAFETY.md` does not change, and the commit says nothing about it, as the Clinical Safety Officer decided under `## Open questions`. No hazard or control in it names the sentence, an empty log still says no hazards are recorded, and the check that withholds a stale log is unchanged.
- [x] The pull request says, under `### Your call`, that safety files created before this change with no hazards show their hazard log as out of date and refuse a PDF until their first hazard is recorded, and that this was chosen because there are no live safety files.

## Human walk through

On `feature/hazard-empty-log-wording`, with the stack up from `./s/up -d` and the demo data seeded, signed in as the demo account. Use a new fictional safety file: this worktree's stack already holds one named "Empty log check", made for the build's review, so give yours another name. About 5 minutes.

1. [x] Press **Create safety file** and create a fictional file named "Walk through empty log". Open it, then **Documents**, then **Hazard log**. The log shows "No hazards have been recorded yet." and nothing about an empty log not being evidence of a safe system.
2. [x] On the same file, download the PDF. Its hazard log page says "No hazards have been recorded yet." alone.
3. [x] Open the old server-rendered page for the same file, at `/safety-files/<slug>/` on the `web` container's own port (`docker compose port web 8000`). The hazards section says "No hazards recorded yet." alone, with no mention of "the next piece of work".
4. [x] Back in the React app, record a hazard on "Walk through empty log", then open its hazard log again. The log now lists the hazard, with its summary, and no "No hazards" line.
5. [x] Open the demo safety file's hazard log. It shows its six hazards as before, so a file with hazards is unaffected.

## Decisions

- **No compatibility for old empty logs.** Main's `is_current_hazard_log()` already accepts one older form of a log, from before typed words were escaped, so old files keep working. This change does not do the same for the old empty wording, nor add a command to rewrite old logs. There are no live safety files, and the author decided on 22 December 2026 that old dev and test copies can simply be left unsupported or deleted. A rewrite command was rejected because it would be a commit to each file's history for files that hold no live evidence.
- **The old server-rendered page is trimmed, not removed.** The issue allowed either. The interim pages, list, create and detail, are still routed, and taking them out is its own piece of work, best done when the React pages are confirmed to cover them all.

## Debrief

Built on `feature/hazard-empty-log-wording`, unit 1.

### Your call

- [x] **Old empty safety files now show their hazard log as out of date.** - A file made before this change that still has no hazards holds the old two-paragraph log. Turva's Hazard log page withholds it and the PDF export refuses, until the file's first hazard is recorded and the log is written again. You chose this because there are no live safety files: old dev and test copies, including any on the test site, can be ignored or deleted. (Unit 1.) Kept as built: settled in discussion before the build, 22 December 2026.

### Open risks

- [x] **The empty file's PDF was not opened by eye.** - The PDF export tests ran and passed, but none of them reads an empty file's PDF text. Step 2 of the walk through covers it. (Unit 1.) Closed: the author downloaded the PDF in step 2 of the walk through, and its hazard log page said only "No hazards have been recorded yet.", 22 December 2026.
- [x] **Every hazard log page shows its generated-file banner as a grey code block.** - Seen in screenshot 1, above the "Hazard log" heading. The banner is an HTML comment at the top of the log, and Turva's reader draws it as text. This unit does not touch the banner or the reader, so it is not new here; it would need an issue of its own. (Unit 1.) The cause, found in `/g`: `shown_source()` in `app/safetyfiles/blocks.py` writes every part an editor would lock as raw text before the reader runs, and the banner is an HTML comment, so it is drawn although the reader means to drop it. Kept out of this work: raised as #388, in Backlog on the MBPCC board. Answered in `/g`, 22 December 2026.

### Settled

- [x] **The old server-rendered page is trimmed, not removed.** (Unit 1.) Settled in discussion before the build. The walk through found that a deployed Turva never serves these pages, so their removal is raised as #387, in Backlog on the MBPCC board, 22 December 2026.
- [x] **`test_a_new_file_says_an_empty_hazard_log_is_not_reassurance` became `test_a_new_file_says_no_hazards_are_recorded` on purpose**, for the new wording. (Unit 1.) My call, technical: the test follows the decided wording, 22 December 2026.
- [x] **`test_a_new_safety_file_has_no_hazards` now checks the short wording on purpose.** (Unit 1.) My call, technical: the test follows the decided wording, 22 December 2026.

### Screenshots

1. The Hazard log page of a new, empty fictional file, at 1440 wide: the log says "No hazards have been recorded yet." and nothing more.

   ![The empty hazard log page](screenshots/2026-12-22-empty-hazard-log-wording-plan-hazard-log.png)

2. The old server-rendered page for the same file: its Hazards section says "No hazards recorded yet." alone.

   ![The old safety file page](screenshots/2026-12-22-empty-hazard-log-wording-plan-old-page.png)
