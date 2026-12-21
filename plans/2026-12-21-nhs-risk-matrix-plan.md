# NHS risk matrix plan

Turva works out each hazard's risk level from its severity and likelihood with the table in `safety_file/risk.py`. Five of its 25 cells, L2/S3, L3/S2, L3/S4, L3/S5 and L4/S3, are one level higher than Table 9 of NHS Digital's DCB0129 and DCB0160 implementation guidance. On 14 December 2026 that difference was kept on purpose ([#65](https://github.com/turva-uk/turva/issues/65)). Issue [#334](https://github.com/turva-uk/turva/issues/334) then traced where it came from. Marcus Baw found that it began as an error: an illustrative example hazard in the architecture page now at `specifications/archive/architecture/vmpt.md` scored severity 4 and likelihood 3 as level 4, and the table in `risk.py` was later written to agree with that example and "verified" against it. His own earlier copy of the matrix, the DCB0129 MkDocs template and the NHS guidance all agree with Table 9. A matrix that differs from the one the rest of the DCB0129 world uses makes Turva's risk levels hard to compare with any other safety case.

Mark Bailey decided as Clinical Safety Officer on 21 December 2026 to adopt Table 9 exactly, reversing the 14 December decision. The outcome is that every cell matches Table 9, every place that prints or copies the matrix says so, and `SAFETY.md` TH-008 records how the difference began and why it was corrected. Because a risk level is derived each time a hazard is read and never stored, every existing assessment regrades at once. In two cells, L3/S4 and L4/S3, a hazard drops from level 4 to level 3 and so stops blocking go-live. There are no live safety cases, so nothing is done about those hazards beyond recording the change. Existing safety files keep their generated hazard log page and their risk management plan as last written, until each is next saved.

## Open questions

- [x] **Adopt Table 9 exactly?** - Yes. Mark Bailey decided as CSO, 21 December 2026, after Marcus Baw's trace on #334.
- [x] **Do anything about hazards that stop blocking go-live?** - No action. There are no live safety cases, so no real hazard drops without being noticed, and TH-008 records the change. Mark Bailey decided as CSO, 21 December 2026.
- [x] **Rebuild the generated pages in existing safety files?** - No. They are left until each file is next saved, since there are no live safety cases. Mark Bailey decided, 21 December 2026.
- [x] **Should TH-008 say how the difference began?** - Yes: that the five cells began as an error, found in #65 and traced in #334, and that Table 9 was then adopted. Mark Bailey decided as CSO, 21 December 2026.
- [x] **What happens to the demo's two level 3 hazards?** Under Table 9, HAZ-003 and HAZ-004's residual assessments, severity 3 and likelihood 2, derive level 2, not 3. The demo's `residual_risk_statement` in `demo/riverbank-bp-at-home.yaml` says "Two remain at level 3", each with a documented justification and the CSO's explicit acceptance, so it would be wrong. Their justifications say the controls reduce likelihood "from High to Low". The choices are to rewrite the statement so all six are reduced to level 2, keeping the clinical reasoning as written (recommended, since the reasoning is still true and only the derived level changed), or to raise their residual likelihood to Medium so they stay at level 3, which keeps a level 3 example in the demo but means rewriting both justifications. - All six at level 2: the statement is rewritten, and the severities, likelihoods and justifications stay as written. Answered in `/g`, 21 December 2026.
- [x] **Does this plan correct other repositories that copied the old table?** Marcus Baw's trace on #334 found another turva-uk repository with the same table and the same "verified" note. - No: this plan changes Turva only, and Mark Bailey handles that repository separately. Answered in `/g`, 21 December 2026.

## Before running /f

- [x] **Answer the open question above**, with `/g`. Answered, 21 December 2026.

## Phase 1: Adopt Table 9 in the code, the tests and the template

- [x] **Change the five cells in `_RISK_MATRIX` in `safety_file/risk.py`** to Table 9's: L2/S3 3 to 2, L3/S2 3 to 2, L3/S4 4 to 3, L3/S5 5 to 4, L4/S3 4 to 3. Rewrite the comment above it: the table is Table 9 of the DCB0160 implementation guidance, version 4.2, 2 May 2018, PDF page 35, with its SHA-256, and Table 9 of the DCB0129 guidance is the same; a Clinical Safety Officer adopted it on 21 December 2026 (#334, TH-008), after the five stricter cells kept on 14 December were traced to an error. Drop the two `vmpt.md` worked examples from the comment, since the first is the error itself. Change the module docstring's "Turva's matrix is not a simple product" to say Table 9 is not one. Change the example in `derive_risk_level`'s docstring from `severity=4, likelihood=3` giving 4 to giving 3. This is the change to how risk level is derived that the repository's rules give to a Clinical Safety Officer: Mark Bailey decided it as CSO on 21 December 2026. Built on 21 December 2026.

- [x] **Hold the matrix to the decision and to the source, in `safety_file/tests/test_risk.py`.** Keep both tables written out in the test, never read from `risk.py`, so an edit to the code cannot also edit the test:
  - **`DECIDED_MATRIX`** becomes the table adopted on 21 December 2026, with its comment updated to that decision.
  - **`NHS_TABLE_9`** stays as typed from the PDF.
  - **Remove `STRICTER_THAN_TABLE_9`** and `test_five_cells_differ`. Replace `test_cell_matches_table_9_or_is_one_level_stricter` with a test that each of the 25 cells equals Table 9, so a change to any cell, up or down, fails against the source as well as against the decision.
  - **`TestWorkedExamples`** keeps severity 4, likelihood 1 giving 2, which Table 9 agrees with. The severity 4, likelihood 3 case now asserts 3, with a comment that `vmpt.md`'s level 4 for it was the source of the error. Rename it for what it now checks, such as `test_major_severity_medium_likelihood_is_undesirable`, and correct the class docstring.
  - **`test_severity_outweighs_likelihood`** still passes, but its docstring is now untrue: Table 9 is symmetric, so swapping severity and likelihood gives the same level in every cell, and "S5 L3 derives 5 while S3 L5 derives 4" no longer holds. The asymmetry was part of the error. Replace it with `test_severity_and_likelihood_count_equally`, which asserts the symmetry, with a docstring saying Table 9 weighs them equally and the earlier asymmetry came from the five erroneous cells.
  - **The monotonic, corner, range, catastrophic and go-live tests stay as they are**, since Table 9 passes them. Check that `test_levels_four_and_five_block_go_live` is unchanged: the go-live rule is about levels, not cells.

- [x] **Update the risk management plan template**, `safety-file-templates/dcb0160-deployment/docs/clinical-risk-management-plan.md`: the five cells in the `### Risk matrix` table, and replace "This matrix is stricter than the example in NHS Digital's DCB0129 and DCB0160 implementation guidance: five cells are one level higher." with "This matrix is Table 9 of NHS Digital's DCB0129 and DCB0160 implementation guidance." `test_template_table_is_the_matrix_turva_uses` checks the printed table against the code, cell by cell. Only new safety files get the new text: an existing file's plan is a document its team edits, and is left as written.

- [x] **Update the editor corpus copies of that template**, in `frontend/src/components/markdown-editor/fixtures/templates/`: copy the template to `clinical-risk-management-plan.md`, then rewrite its `.json` and `.blocks.json` by hand from what `app/safetyfiles/tests/test_editor_corpus.py` computes, as that folder's `README.md` sets out. Its rule holds: a recorded reading is never changed to make a test pass, so read the difference before committing it. Only the five cells and the one sentence should change. Do the same for `fixtures/demo/clinical-risk-management-plan.*`, whose matrix comes from the same template. Its residual risk statement changes in Phase 2. The four records were computed in the `web` container with `structure_of()` and `open_blocks()`, and the difference was read before recording it: exactly the five cells and the one sentence, in both the template and demo copies.

- [x] **Update the frontend's sample matrix**, `SAMPLE_RISK_MATRIX` in `frontend/src/test/safetyFile.ts`, to Table 9. `app/config/tests/test_sample_risk_matrix.py` checks it against `derive_risk_level`, cell by cell. The `assessment()` helper derives its levels from it, so any frontend test that names a level or a colour for one of the five cells will now fail. Fix each by correcting the level the test expects, where the test is about what that cell derives, never by moving it to another cell to keep the old number. Two samples meant to block go-live, `BLOCKING_HAZARD` in `frontend/src/test/safetyFile.ts` and the level 4 sample in `RiskScoreBadge.test.tsx`, moved from S4 L3 to S4 L4: they are about level 4, not about what S4 L3 derives. The tests about `MITIGATED_HAZARD`'s S4 L3 now expect 3, Undesirable. "Never shows a late answer" in `HazardForm.test.tsx` checked that no level 4 appeared; with S4 L3 now 3 that would pass whatever the form did, so it checks for level 3 instead. The story samples in `src/stories/hazardRows.ts` and `RiskScoreBadge.stories.tsx` were brought into line too.

- [x] **Correct the fixtures that pair a changed cell with its old level**, so test data never shows a level the matrix cannot derive. On the server, `app/api/tests/test_safety_files.py` asserts severity 4, likelihood 3 as level 4, "Mandatory elimination": it becomes level 3, "Undesirable". In the browser, the served payloads in `frontend/src/lib/safety/api.test.ts`, `frontend/src/lib/safety/hazardInput.test.ts`, `frontend/src/pages/hazard-writes.test.tsx`, `frontend/src/pages/mitigation-writes.test.tsx` and `frontend/src/pages/HazardDetailPage.test.tsx` pair one of the five cells with its old level. These tests do not derive anything, so they pass either way: correct the level and its words, and leave the severity and likelihood alone. Search for the other cells too, `git grep` for each severity and likelihood pair beside a `risk_level`, as these five files are the ones found when the plan was written. A search of every severity and likelihood pair beside a `risk_level` found these and two deliberate mismatches, in `HazardTable.test.tsx` and `RiskScoreBadge.test.tsx`, which check that a page shows the level the server sends, so they stay. Running the suites found more tests that relied on S4 L3 being 4 without saying so: `safety_file/tests/test_models.py`, `test_repository.py`, `app/safetyfiles/tests/test_views.py` and `app/api/tests/test_safety_documents.py`. A blocking residual cannot be above its initial assessment, so the blocking tests now use S4 L4 for both. The stale hazard log test edited the level it expected to find, and would have edited nothing.

- [x] **Update `SAFETY.md` under TH-008**, in "Planned risk presentation and source review". Keep the 15 November and 14 December paragraphs: they are the record. Add a paragraph after the 14 December one, dated 21 December 2026, saying that:
  - #334 traced the five stricter cells to an error: an illustrative example in `vmpt.md` scored severity 4, likelihood 3 as level 4, the table in `risk.py` was written to agree with it and "verified" against it, and no published source has those cells;
  - Mark Bailey decided as Clinical Safety Officer to adopt Table 9 exactly, reversing the 14 December decision, so that Turva's levels match the matrix the rest of the DCB0129 and DCB0160 world uses;
  - every assessment regraded at once, because a level is derived when it is read. L3/S4 and L4/S3 dropped from level 4 to level 3, below the go-live block. No live safety cases existed, so nothing was done about hazards whose level fell;
  - existing safety files keep their generated hazard log and their risk management plan as written until each is next saved, and their history keeps the levels shown at the time;
  - the controls are now that the test holds all 25 cells to the decided table and to Table 9, which are the same, and that the template prints Table 9 and says so.

  End it, as the 14 December paragraph does, with TH-008 remaining open: a test is not clinical validation. The TH-008 row's own severity and likelihood are unchanged. Change the 14 December paragraph's two control bullets only where they would now be untrue to a reader, for example by adding "(until 21 December 2026)" after "stricter than the NHS example", rather than rewriting the record. This change touches the risk matrix, so the commit message and the description's `### Your call` name TH-008 and the reason for the change.

- [x] **Update the roadmap's R17 note** in `specifications/roadmap.md`, after "Source checked on 15 November 2026", with one sentence: on 21 December 2026 a CSO adopted Table 9 exactly, after #334 traced the difference to an error. R17 stays ticked. Done, and R17's own entry now says the 14 December decision was reversed.

- [x] **Run the targeted tests**: `./s/test safety_file -k risk`, `./s/test -k "sample_risk_matrix or editor_corpus or safety_files or hazard_writes"`, and `npx vitest run` on each frontend test file changed or failing, with the stack started by `./s/up -d`. Then `./s/test safety_file` in full, since the storage layer's tests are quick and the matrix is what TH-008 is about. Run on 21 December 2026: `./s/test safety_file`, 762 passed. The targeted Django runs found tests relying on S4 L3 being 4 in files nobody had named, so `./s/test` ran in full too: 2719 passed, 7 skipped. `npx vitest run --project unit` on `src/components/safety`, `src/lib/safety`, `src/pages`, `src/components/tables`, `src/stories` and `src/theme.test.tsx` passed, apart from one timing failure, and `tsc -b` passed. "Says a residual score is higher as soon as it is chosen" in `HazardForm.test.tsx` timed out at 5 seconds twice in the large batch, and passed on its own, as it does on its own with every other test in its file. It types a sentence with `userEvent`, which is slow under load, and is not changed by this unit.

## Phase 2: Bring the demo safety file up to date

- [ ] **Rewrite the demo's residual risk statement**, `residual_risk_statement` in `demo/riverbank-bp-at-home.yaml`, so all six hazards are reduced to a derived residual risk level of 2 and none remains at level 3, as the open question settles. Drop the sentence naming HAZ-003 and HAZ-004 as level 3 with the CSO's acceptance, and keep the closing sentence on the residual risks being acceptable. Under Table 9 the demo's initial levels change too: HAZ-001 (severity 4, likelihood 3), HAZ-003 and HAZ-004 (severity 3, likelihood 4) drop from level 4 to level 3. Read every hazard's `justification` and `body`, and the plan's other fields, for a level they name, and correct any that no longer holds. Keep every clinical judgement, the severities, likelihoods and justifications, as written: only the derived levels changed.

- [ ] **Update the corpus copy of the demo plan**, `frontend/src/components/markdown-editor/fixtures/demo/clinical-risk-management-plan.*`, and `fixtures/demo/narratives.json` if a hazard's body changed, from what `demo/build.py` builds, as the folder's `README.md` sets out. `app/safetyfiles/tests/test_editor_corpus.py` fails when a copy differs.

- [ ] **Run the targeted tests**: `./s/test -k "editor_corpus or seed_demo or pdf_export"`, whose tests build the demo in a scratch folder, never over the running stack's demo. Reseeding the demo with `./s/seed-demo` replaces the demo safety file, so it is left for Mark to run in the walk through.

## Human walk through

On the plan's branch, with the stack up (`./s/up -d`), signed in as the demo account. Run `./s/seed-demo` first: it rebuilds the fictional demo safety file, replacing the one there. About 10 minutes.

1. [ ] Open BP@Home's hazards. HAZ-001's initial risk shows **3**, "Undesirable", where it showed 4, and its residual still shows **2**.
2. [ ] Open a new hazard's form and set severity **Major** and likelihood **Medium**. The derived risk shows **3 - Undesirable**.
3. [ ] Change the likelihood to **High** and the severity to **Considerable**. It still shows **3 - Undesirable**. Change the severity to **Major**. It shows **4 - Mandatory elimination**, the go-live block.
4. [ ] Set severity **Catastrophic** and likelihood **Medium**. It shows **4**, not 5.
5. [ ] Cancel the form without saving.
6. [ ] Create a new safety file, then open its clinical risk management plan. Its risk matrix matches Table 9, and the sentence under it says it is Table 9 of NHS Digital's DCB0129 and DCB0160 implementation guidance.
7. [ ] Open BP@Home's clinical risk management plan. Its residual risk statement agrees with the levels the hazard log shows.

## Decisions

- **Table 9 exactly, not a matrix of Turva's own.** The guidance calls Table 9 an example and leaves the choice to the organisation, which is why the 14 December decision kept Turva's. But Turva's five cells were never chosen: they came from one illustrative example, and no clinical reasoning stands behind them. A safety case scored on a matrix nobody else uses cannot be compared with the safety cases around it, and Marcus Baw, who wrote the original example, agrees Turva should match NHS England.

- **Less strict in five cells, accepted.** Adopting Table 9 lowers five cells and takes two below the go-live block. That is the one way this change makes Turva less strict, and it is accepted because the higher levels came from an error, not a judgement. With no live safety cases, no real hazard falls below the go-live line unnoticed.

- **No rebuild of existing safety files.** A rebuild would be a commit to every safety file's history by a system author, for files that hold no live evidence. Each file's generated hazard log is rebuilt on its next save anyway, and its history keeps the levels shown at the time, which is the honest audit trail.

- **The record is added to, not rewritten.** `SAFETY.md` keeps the 14 December decision and adds the 21 December one beside it, so a reader sees that the matrix was kept, then traced, then corrected, and why.

## Debrief

Built on `feature/risk-matrix-matches-nhs-table-9`, unit 1.

### Your call

- [ ] **`SAFETY.md` TH-008 changed.** - A new paragraph dated 21 December 2026 records the adoption of Table 9, how the five cells began as an error, that L3/S4 and L4/S3 fell below the go-live block, and that no live safety cases existed. The 14 December paragraph is kept, with "a decision reversed on 21 December 2026, below" after its first sentence and "(until 21 December 2026)" in its template bullet, so the record reads in order. A Clinical Safety Officer decides the wording. (Unit 1.)
- [ ] **Samples meant to show level 4 or 5 moved to a cell that still gives it.** - `BLOCKING_HAZARD` in `frontend/src/test/safetyFile.ts`, the level 4 sample in `RiskScoreBadge.test.tsx` and `RiskScoreBadge.stories.tsx`, the level 5 sample in `src/stories/Colours.stories.tsx`, and the blocking hazards in `safety_file/tests/test_models.py` and `test_repository.py` now use S4 L4 or S5 L4. They are about a level, or about the go-live block, not about what one cell derives, so the plan's "never move a test to another cell" did not reach them. A blocking residual cannot sit above its initial assessment, so the storage tests moved the initial to S4 L4 too. My reading. (Unit 1.)

### Open risks

- [ ] **One form test times out under load.** - "Says a residual score is higher as soon as it is chosen" in `HazardForm.test.tsx` timed out at 5 seconds twice in a run of 71 files, and passes on its own and with the rest of its file. It types a sentence with `userEvent`. This unit does not change it, and CI has not run it yet. (Unit 1.)
- [ ] **"Undesirable" breaks in the middle of the word in the hazard log.** - The risk columns are narrow, so at 1440 wide the last "e" of "Undesirable" drops to a line of its own, as the user stories plan found for "Mandatory elimination" and left. More of the demo's hazards are at level 3 now, so it shows on five rows of six. Screenshot 1. (Unit 1.)

### Settled

- [ ] **The matrix is Table 9 exactly**, held cell by cell to the decision and to Table 9 in `safety_file/tests/test_risk.py`. (Unit 1.)
- [ ] **"Severity outweighs likelihood" became "severity and likelihood count equally"**, since Table 9 is symmetric and the old asymmetry came from the error. (Unit 1.)
- [ ] **The `vmpt.md` worked example, S4 L3, now expects level 3**, with a comment that it was the source of the error. (Unit 1.)
- [ ] **Review fix: the `Initial` story in `HazardScores.stories.tsx` expected level 4** for S4 L3. Its play test failed before the fix. (Unit 1.)
- [ ] **"Never shows a late answer" in `HazardForm.test.tsx` checks for level 3**, the late answer's level, so it still proves something now S4 L3 gives 3. (Unit 1.)
- [ ] **The stale hazard log test edits "→ **3**"**: with the old "→ **4**" it would have changed nothing, and its commit failed. (Unit 1.)
- [ ] **The editor corpus records were recomputed**, and differ from before only in the five cells and the one sentence. (Unit 1.)
- [ ] **Two deliberate mismatches stay**, in `HazardTable.test.tsx` and `RiskScoreBadge.test.tsx`, which check a page shows the level the server sends. (Unit 1.)

### Screenshots

1. The demo's hazard log, in light mode at 1440 wide, before the demo is reseeded: HAZ-001, scored S4 L3, and HAZ-003 and HAZ-004, scored S3 L4, now show initial risk 3.

   ![The demo's hazard log](screenshots/2026-12-21-nhs-risk-matrix-plan-hazard-log.png)
