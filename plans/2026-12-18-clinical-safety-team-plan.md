# Clinical safety team plan

[#217](https://github.com/turva-uk/turva/issues/217) asks whether the interface should stop saying "File team". A file team is the appointed Clinical Safety Officers (CSOs) named on a safety file: one accountable CSO and any collaborators, recorded in the file's Git history ([ADR 0006](../specifications/adr/0006-named-file-teams-and-live-appointments.md)). "File" reads as one computer file, and "team" as everyone who helps. In the issue, Marcus proposed "Clinical Safety Team" and Grant agreed. He also asked to remove two disclaimers from the team page, the kind of reassuring wording that adds nothing.

The outcome: every label people see says "Clinical safety team", the team page loses its disclaimer-style text, and ADR 0006 uses the new name. The code, the API and the on-disk team record keep "file team" as their internal name. Line numbers below are on `main` at `a4261ad`.

## Decisions

- [x] **What is the label?** "Clinical safety team", in sentence case like "Safety files" and "Supplier documents", and lower case mid-sentence ("the clinical safety team page"). Answered by Grant, 18 December 2026.
- [x] **Does the rename reach the code?** No. Only what people see changes: screens, side bar, messages, buttons and the PDF. `FileTeamPage`, `FileTeamDetail`, the `/team/` API path, `safety_file/team.py` and the team record in each safety file keep their names. Renaming those touches the storage contract and would need its own issue. Answered by Grant, 18 December 2026.
- [x] **Which disclaimers go?** Marcus's two, plus every similar line on the team page. Removed: "Recorded names are not proof of current appointment…"; the "A team change is not a clinical judgement" note; "Do not use this to delegate a single mitigation."; "Nothing has changed; this file remains owner-controlled."; and the "Opening version… Nothing changes until you save." line. "Select an organisation deliberately" becomes "Select an organisation". The adoption paragraph becomes "Adopting this file names you as its first accountable CSO." Answered by Grant, 18 December 2026.
- [x] **Does removing the version line weaken stale-save protection?** No. The save still sends `expected_head` ([ADR 0004](../specifications/adr/0004-serialised-safety-file-saves.md)), so a save over someone else's is still refused, with the error and a link to the latest team. A test is added to prove this. Agreed 18 December 2026.
- [x] **How far does ADR 0006 change?** Its title and text say "clinical safety team", and one line notes that the code still calls it the file team. The file name stays, so existing links still work. Line 35's "the export and interface warn" becomes "the export warns", because the interface warning is removed and the PDF's stays. Answered by Grant, 18 December 2026.
- [x] **Does `SAFETY.md` change?** Wording only, at line 141. No hazard or control changes: the removed text is not a listed control, and access rules are unchanged. Answered by Grant, 18 December 2026.
- [x] **What about the Team card on a safety file's page?** Its title becomes "Clinical safety team", and its button "Manage clinical safety team". Answered by Grant, 18 December 2026.
- [x] **What is the PDF heading?** "Clinical safety team at this source version". It drops "Named", and its warning paragraph stays. Answered by Grant, 18 December 2026.
- [x] **What does the create page's hint say?** "To add this file to an organisation, adopt it from its clinical safety team page after creating it." Answered by Grant, 18 December 2026.

## Steps

- [x] **1. Branch** `feature/clinical-safety-team-label` from up-to-date `main`.
- [x] **2. Rename on the team page**, `frontend/src/pages/FileTeamPage.tsx`:
  - the page title "Clinical safety team: BP@Home", and the side-bar label;
  - the loading and error text;
  - the "Clinical safety team saved" message, and the "Save clinical safety team" button.
- [x] **3. Remove the disclaimers** on the team page, as decided above, along with any imports nothing uses afterwards.
- [x] **4. Team card**, `SafetyFileDetailPage.tsx` lines 357 and 403.
- [x] **5. Other pages:**
  - `SafetyFileCreatePage.tsx` line 78;
  - `SafetyFileSettingsPage.tsx` line 179;
  - `SupplierSourcePages.tsx` lines 284 and 370.
- [x] **6. PDF**, `app/safetyfiles/pdf_worker.py` lines 248, 257 and 287.
- [x] **7. Unit tests:**
  - update the strings in `organisation-workflows.test.tsx`, `SideNav.test.tsx`, `SafetyFileSettingsPage.test.tsx`, `SupplierSourcePages.test.tsx` and `test_pdf_export.py`;
  - add checks that the removed text is gone and that a stale save is still refused.
- [x] **8. e2e, stories and comments:**
  - `cso-adds-a-colleague.spec.ts` line 230;
  - the SideNav, SideNavLink and ActionCard stories, and the Journey 8 story;
  - comments in `SideNav.tsx`, `SideNavLink.tsx` and `pageSublink.ts`.
- [x] **9. Documents:** ADR 0006 and its entry in `adr/index.md`, `SAFETY.md` line 141, `demo/README.md` and `docs/`. Older plans and archived specifications stay as they are, because they are history.
- [x] **10. Final search:** no "File team" or "file team" left in anything people see.
- [x] **11. Checks:** `./s/frontend` (in the container), `./s/test` and `./s/lint`.
- [x] **12. Pull request** [#360](https://github.com/turva-uk/turva/pull/360), closing #217, after Grant approves. It lists the decisions and includes a five-minute live-test script.

## Working log

- **18 December 2026.** Read the issue, its comments and Marcus's two screenshots. "File team" appears in 47 files, about 6 of which show it to people. ADR 0006 line 35 records the interface warning that screenshot 1 shows, so the ADR changes with it. Decisions above agreed with Grant in a question-and-answer review. Branch created.
- **18 December 2026, step 2.** In `FileTeamPage.tsx`, the page title, side-bar label, loading and error text, saved message and save button now say "clinical safety team": 11 lines in all. The comment at line 30, "A saved file team", is internal, so it keeps the code's name, as decided. The save button's line went over Prettier's 96-character width, so it is wrapped. The tests still look for the old words until step 7, so the frontend suite fails until then.
- **18 December 2026, step 3.** Removed the seven disclaimer-style lines from `FileTeamPage.tsx`. `GuidanceNote` and `BodyTextInline` were then unused, so their imports went. `IconAlertTriangle` stays, because three warnings still use it. The save still sends `expected_head: detail.head_sha`, so a stale save is still refused. The adoption sentence also shows to someone who cannot manage the team, as the longer one did, so a reader of an owner-controlled file sees "Adopting this file names you as its first accountable CSO." too. Not yet type-checked: the host has Node 24 and the stack is not running.
- **18 December 2026, environment.** The local stack's `web` image predated `python-docx`, so it was rebuilt and the pending scanner-alert migration (0004) applied. Node 26.13.0 is installed through nvm, with a local, untracked `.nvmrc`. Root-owned build output from 11 December was handed back to the user. The full frontend type-check passes.
- **18 December 2026, step 4.** On the safety file's page, the card title is now "Clinical safety team" and its button "Manage clinical safety team". `SafetyFileDetailPage.test.tsx` checks the card titles, so it changed with them: 47 tests pass. The card's summary still ends "Appointments are not professional verification.", text in the style removed from the team page. It is outside the agreed scope, so it is left for Grant to decide.
- **18 December 2026, team card summary.** Grant decided to remove "Appointments are not professional verification." from the end of the team card's summary on the safety file's page. The same idea also appears on the Organisation page: the "Appointment is not professional verification" guidance note, and the "Appointed (not professional verification)" status. That page is outside this change, so it is listed in the pull request for a later decision.
- **18 December 2026, step 5.** Changed the create page's hint to the agreed sentence. On the settings page, "This file has no clinical safety team yet" and the "clinical safety team page" link. On the supplier pages, "No clinical safety team yet", "from its Clinical safety team card" and "a CSO named on the clinical safety team". Two of these were not in the plan; they follow from the rename and the card's new title. The three pages' own tests were updated with them: 91 pass, types and lint pass.
- **18 December 2026, step 6.** In `pdf_worker.py`, the PDF's contents entry and section heading now read "Clinical safety team at this source version". The NDA warning on the cover says "the organisation named on its clinical safety team". The section's paragraph on what the record does not prove stays, as decided. `test_pdf_export.py` checks the new heading: 19 tests pass in the container. Ruff 0.17.6, the pre-commit version run through `uvx`, finds nothing, because neither the host nor the container has ruff installed.
- **18 December 2026, step 7.**
  - `organisation-workflows.test.tsx`: five tests changed to the new words. Two tests checked text that is now removed: the "not a clinical judgement" note, and the opening version shown on hover. In their place are three tests that check, with the team not yet adopted, adopted, and with no eligible appointment, that none of the removed wording is on the page.
  - The new tests were run against `main`'s version of the page, and all three fail there, so they do catch the wording coming back.
  - A refused save is still covered by "retains a rejected team draft…". That test checks the error under the title, the link to the latest team, the kept draft, and that every retry sends the opened version.
  - `SideNav.test.tsx` builds its own label, so it passed either way. It now uses the new name for consistency.
  - In `test_supplier_provenance.py`, the NDA cover test now also checks "the organisation named on its clinical safety team.".
  - Results: 3,357 frontend unit tests pass, along with types and lint, and 24 PDF tests pass in the container.
- **18 December 2026, step 8.**
  - Renamed the label in the e2e heading check, the SideNav, SideNavLink, ActionCard and PageHeader stories, the Journey 8 story and its captions, `MainLayout.test.tsx`'s sample message, and the comments in `SideNav.tsx`, `SideNavLink.tsx`, `SideNav.module.css` and `pageSublink.ts`. The PageHeader story already said "Safety file team", the issue's first proposal.
  - A search for the hyphenated "File-team" found two visible mentions the plan had missed, on the Organisation page: "File-team decisions" and "a file's team". Both now say "clinical safety team".
  - The Journey 8 caption "A team change does not change any risk score." was dropped, to match the note removed from the page.
  - Internal comments, test names, `src/test/safetyFile.ts` and screenshot file names keep "file team", as decided in D2.
  - Results: 3,357 unit tests and 86 story tests for the changed stories pass, along with types, lint and format.
  - The committed user-story screenshots in `frontend/public/user-stories/` still show the old wording. See the open question below.
- **18 December 2026, screenshots.**
  - Grant installed the PDF page tools the script needs. `.venv` lacked `python-docx`, so the safety file's dependencies were installed into it from the lock.
  - `s/user-stories/screenshots` then retook 47 of the 69 images, and 5 of the 7 journeys passed. Images 22 and 23 of cso-adds-a-colleague show the new title, side-bar label and button, without the removed text.
  - Two journeys fail at steps this change does not touch, and were already broken on `main`:
    - cso-checks-what-turva-read waits for a heading "Which column is which", which no longer exists in the code, since the reading pages were redesigned in early December.
    - cso-adds-a-hazard trips Playwright's strict mode, because the hazard's title now appears twice on its page.
  - Their images up to the failure are retaken; the rest are unchanged.
- **18 December 2026, screenshots kept.** Grant chose a smaller diff.
  - Kept 22 retaken images that show wording this change makes:
    - the Organisation page (cso-adds-a-colleague 03, 05–07 and 14–17);
    - the safety file page's renamed card and the team page (cso-adds-a-colleague 19–23, cso-adds-a-hazard 03, cso-adds-a-mitigation 02 and 09, cso-adds-the-suppliers-dcb0129 01, someone-downloads-the-file 01 and 02);
    - the supplier upload form (cso-adds-the-suppliers-dcb0129 02 and 03);
    - the PDF cover's contents (someone-downloads-the-file 03).
  - The other 24 were put back. Many committed screenshots were already out of date against `main`, such as the safety file page now being about 570 pixels taller, so the kept images also pick up those unrelated changes.
  - In `highlights.json`, only the 14 entries for kept images change; the rest are as committed.
  - The two broken journeys (cso-checks-what-turva-read and cso-adds-a-hazard) are not fixed here. They are recorded here and will be noted in the pull request.
- **18 December 2026, step 9.**
  - ADR 0006 is now titled "Named clinical safety teams intersected with live appointments". A new "Naming" line records the rename, and that the code, `/team/` and `.turva/team.yaml` keep "file team". "The export and interface warn" became "the export warns", and "a file-team grant" became "a clinical safety team grant". The ADR's file name is unchanged, and `adr/index.md` matches the new title.
  - `SAFETY.md` lines 109 and 141 are reworded; no hazard or control changes. The dated test record at line 297 is left as written.
  - `docs/docs/supplier-originals.md` now says "a current member of the file's clinical safety team".
  - `demo/README.md`: the section heading and the walkthrough's button names match the screen: **Adopt into an organisation**, **Manage clinical safety team**, and the organisation page's **This organisation's safety files**, which replaces a "File-team administration" label that no longer existed.
  - `AGENTS.md`, `architecture-principles.md`, `safety-file-layout.md`, `supplier-input-storage.md` and `roadmap.md` describe the on-disk record and access rules, so they keep "file team" (D2).
- **18 December 2026, step 10.**
  - The sweep covered the React pages, Django's own screens and emails, and the API's messages.
  - Seven refusal messages said "this file's team": four from the API (`sources.py` twice, `teams.py`, `confidentiality.py`) and three on pages (`ExtractionPages.tsx` twice, `SupplierSourcePages.tsx`). They now say "this file's clinical safety team". No test checks their wording.
  - The storage layer's own checks of the team record (`safety_file/team.py`, `repository.py`) keep "file team" (D2), as do docstrings, comments, test names and screenshot file names.
- **18 December 2026, step 11.**
  - `./s/frontend`: types, lint (one warning already on `main`), format, 3,357 unit tests, build and Storybook build all pass.
  - The gate raised the vitest floor from 1,502 to 2,248, because of tests added on `main` since 8 December. That was undone to keep this change focused.
  - Python: 762 `safety_file` tests and 1,957 app tests (7 skipped) pass. `bats` is not installed, but no `s/` script changed.
  - `./s/lint` passes on every file, once three issues in this plan were fixed (inline HTML and two unknown words).
- **18 December 2026, after the checks.** Grant noticed the Safety file settings card missing from the freshly seeded demo file. This is expected: the card shows only for a file with a team (ADR 0011), and the reseeded file had not yet been adopted. Following that up, a wider search for a bare "its team" found two visible mentions the sweep had missed:
  - the settings card's "Whether this file may be shared outside its clinical safety team.";
  - the API refusal "You may read this file but cannot manage its clinical safety team." (`app/api/organisations.py`).

  Short forms on the team page itself, such as "this team decision" and "You cannot manage this team", read naturally under its title and are left as they are. Tests pass: 47 for the file page, 77 for the API's organisation and team tests. Ruff and Prettier pass.

- **18 December 2026, step 12.** Committed as `4ce57bf`, pushed `feature/clinical-safety-team-label`, and opened [#360](https://github.com/turva-uk/turva/pull/360). Its description lists the decisions, the checks run, the screenshots kept, the open points and the live-test script, with Grant's partial run recorded.
