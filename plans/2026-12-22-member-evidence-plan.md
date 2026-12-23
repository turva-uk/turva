# Member evidence plan

R13's first half, built in #361, lets a CSO on a file's team delegate one mitigation to a member of the organisation, who can then read that mitigation and nothing else. The member cannot yet do the thing they were asked to do: say what they did and show it. Today they would have to email the CSO, who would copy it into the mitigation by hand, so the evidence would arrive outside Turva's audit trail and nobody could tell what the member actually sent. Issue #61 asks for the member's one write: submitting implementation evidence, as text and references, for a CSO to verify or return with a reason.

This plan records the contract in a new ADR, adds an append-only record of submissions and decisions to the safety file, then builds the member's submission, the CSO's verify or return, the CSO's view of what is waiting and the PDF's record of it. Submitting is not verifying, and verifying is not Turva certifying that a control works or that a system is safe to deploy: a CSO's verification is that person's recorded judgement. No submission or decision ever changes a hazard's severity, likelihood or risk level. TH-006, "a third party reads or alters safety content they should not", is the hazard every phase answers to, with TH-008 for the risk scores and TH-001 for what verification claims. Uploads stay deferred, and reminders stay with #62.

## Open questions

- [x] **Where are submissions recorded?** - In their own file, `.turva/evidence.yaml`, one entry per submission, naming the delegation it was sent under. `delegation.yaml` stays the record of who was given what, and its storage guard (never delete or change a delegation, except to record its removal) stays as it is. This follows ADR 0016, which gave delegations their own file for the same reason. The other choice is a `submissions` list inside each delegation, which keeps one record per person but means the delegation guard has to allow a second kind of change. Answered in `/g`, 22 December 2026.
- [x] **What does a submission hold?** - An evidence statement, required, and any number of references, with no limit, each one line of text, such as a document name, a ticket number or a web address. Both are shown as typed, never as formatted text or links, so a reference cannot run anything or send the reader somewhere unexpected. A CSO who wants to follow a web address copies it. No status is chosen by the member. Answered in `/g`, 22 December 2026.
- [x] **What does verifying change in the mitigation?** - In the same commit as the decision, the mitigation's `evidence` becomes the submitted statement, followed by its references, and its status becomes `verified`. The hazards it controls, and their scores, do not change. The other choice is that verifying records the decision only, and the CSO then edits the mitigation's status and evidence themselves on its form, which keeps the mitigation's own record entirely in the CSO's hands but adds a step that can be forgotten. Answered in `/g`, 22 December 2026.
- [x] **Can a member send a new submission while one is waiting?** - Yes, and the new one supersedes the waiting one, which is kept and marked superseded. A CSO can decide only the latest waiting submission, so they never verify a version the member has already replaced. The member's page and the CSO's page call it "Replaced". The other choice was to refuse a new one until the CSO has decided, which stops a member correcting a mistake. Answered in `/g`, 22 December 2026.
- [x] **Who verifies or returns a submission?** - Any CSO named on the file's team with a live appointment, the same people who can delegate. An administrator who is not a CSO on the team cannot, and nor can a member. A CSO may verify a submission on a mitigation they delegated themselves. Answered in `/g`, 22 December 2026.
- [x] **What happens to a waiting submission when the member's access is removed, or they leave?** - It stays in the record, and a CSO can still verify or return it, since it was sent while the member had access. The CSO's page says the member no longer has access. The member cannot see it any more. Answered in `/g`, 22 December 2026.
- [x] **Do members who share a mitigation see each other's submissions?** - Yes. Every member with an active delegation of the mitigation sees every submission on it and its decision, so people working on one control can see what has already been sent and why it came back. They still see nothing else in the file. The recommendation was each member's own only, to keep the view as narrow as ADR 0015 set it; the Clinical Safety Officer chose the shared view. Answered in `/g`, 22 December 2026.
- [x] **Does a returned submission's reason reach the member, and how?** - On the member's page for the mitigation, beside their submission, as "Returned" with the CSO's reason, and in the member's inbox too, in Phase 7. No email in this plan: email for delegations is #386, and the same pattern can follow for decisions in its own issue. Answered in `/g`, 22 December 2026.
- [x] **Does the CSO's inbox list submissions waiting for a decision in this plan?** - Yes, as Phase 7, since a submission nobody sees is evidence nobody checks. It needs an index of waiting submissions, rebuilt from the file as `IndexedDelegation` is, and it must follow #385, which is changing the inbox now. The other choice was to show waiting submissions only on the mitigation's page and leave the inbox to its own issue. Answered in `/g`, 22 December 2026.
- [x] **Does `SAFETY.md` need a new hazard for evidence verified without being checked?** - No new hazard: it is added as a cause under TH-011, "Guidance is mistaken for the clinical safety judgement", with its scores unchanged, in Phase 1. A CSO could verify a member's statement without reading it, and the mitigation would then read `verified`. TH-011 covers automation bias in a guided tool, but not this. The Clinical Safety Officer decided. Answered in `/g`, 22 December 2026.
- [x] **Does verifying replace an evidence statement the mitigation already has?** - Yes. The mitigation's `evidence` becomes the member's statement and references, and the old text stays in Git history and in the PDF's list of submissions. Raised in `/g` and answered there, 22 December 2026.
- [x] **May `/f` add a fictional member account, with a delegation, to `./s/seed-demo`?** - Yes, so the member's pages can be rendered and the walk through needs no accounts made by hand. It would be named as fictional, like the demo CSO, and reseeding happens only in the worktree `/f` builds in. Added to Phase 5. Answered in `/g`, 22 December 2026.
- [x] **Does `/f` stop before committing Phase 3, which is marked irreversible?** - No, as for #361: `/f` touches only temporary test repositories and its own worktree's demo, and the access checks are reviewed in the pull request before anything is merged. Answered in `/g`, 22 December 2026.
- [x] **What does a submission show of the member who sent it?** - Their name and email, to the CSO and to the other members working on the mitigation, as the CSO's Delegation table shows them. The recommendation was the name only, to match the organisation page, where a member sees no other member's email. Raised in `/g` and answered there, 22 December 2026.
- [x] **What does `/f` do if the inbox work for #385 has not merged when it reaches Phase 7?** - It stops before Phase 7. That work is local in another worktree and not yet published, so `/f` builds Phases 1 to 6, then says Phases 7 and 8 wait for it, and they are built from `main` once it has merged. Raised in `/g` and answered there, 22 December 2026.

## Phase 1: record the evidence contract in an ADR

Documents only, so it is safe on `main` by itself.

- [x] Write `specifications/adr/0018-member-evidence-and-cso-decisions.md`, and list it in `specifications/adr/index.md`. It builds on ADRs 0015 and 0016 and supersedes nothing, since ADR 0015 already says the member's one write comes with #61. It records the answers to the open questions above, and these points, which #61 sets:
  - **The member's one write.** A member with an active delegation, a live membership and the same tenure may submit evidence for that mitigation only. Nothing else in the file is written by a member, and a submission never changes the mitigation itself.
  - **Text and references only.** A required statement and any number of one-line references, shown as typed, with a web address as plain text, never a link. Uploads stay deferred.
  - **Submission is not verification.** A submission is a claim for a CSO to check. Verification is a CSO's recorded judgement that the evidence shows the mitigation is in place, not Turva testing the control or approving deployment.
  - **Risk scores never change.** Neither a submission nor a decision changes a hazard's severity, likelihood or risk level, or any hazard at all (TH-008).
  - **Attributable and append-only.** Each submission is one commit by the member, and each decision one commit by the CSO. Nothing in the record is deleted or rewritten, except that a waiting submission later gains its decision or is marked superseded.
  - **Access is checked again at every write**, under ADR 0006's lock order: the file row, the organisation row, the acting user's row, then the repository lock.
  - **The opened version.** A member submits against the version they opened, and a CSO decides against the version they opened, inside `repository.edit(expected_head=...)`. A stale version is refused, never retried against a fresh HEAD, and the person's draft is kept.
- [x] In `SAFETY.md`, add a "Planned member evidence" paragraph beside "Planned mitigation members", pointing to the ADR, naming TH-006, TH-008 and TH-001, and saying these controls are planned, not delivered. TH-006 stays open. Add to TH-011's cause that a CSO may verify a member's evidence without reading it, so the mitigation reads `verified` with nothing checked. TH-011's severity and likelihood do not change. A Clinical Safety Officer approves any hazard wording in the pull request's review.
- [x] Update R13 in `specifications/roadmap.md` (line 18) to point to the ADR.
- [x] Run `pre-commit run --files` on the changed Markdown files. The commit body says `SAFETY.md` changed: a planned controls paragraph, and a cause added to TH-011 with its scores unchanged.
- [x] Built on 22 December 2026. `pre-commit run --files` on the five changed Markdown files passes. The planned controls are a new "Planned member evidence" section in `SAFETY.md`, before "Responsible person chosen from the team", and TH-011's cause gains its second sentence, with the table realigned by prettier.

## Phase 2: store submissions and decisions

Storage only: after this phase the safety file can hold submissions, but nothing writes one and nothing reads them.

- [x] Add `safety_file/evidence.py`, beside `safety_file/delegation.py` and built the same way, with frozen dataclasses and Google style docstrings:
  - **`Submission`** - an `id` (a UUID), the `delegation_id` it was sent under, the `mitigation_id`, the person (reusing `DelegatedPerson`), the `statement`, a tuple of `references`, `based_on` (the full version the member opened), `submitted_at`, and `outcome`, which is empty while waiting.
  - **`Decision`** - who decided (reusing `Actor`), when, `verified` or `returned`, and the reason, which is required when returned.
  - **Replaced** - a waiting submission replaced by a later one from the same person under the same delegation records the `id` of the one that replaced it, in a `replaced_by` field, so it can never also carry a decision.
  - **`EvidenceRecord`** - every submission, oldest first, each named once, with at most one waiting submission per delegation.
- [x] In `safety_file/repository.py`, read `.turva/evidence.yaml` (missing means none), add it to `validate()`, and refuse a file whose submissions name a delegation or mitigation the file does not have. Add one save that writes the evidence record, and the mitigation too when a verification changes it, in one attributable commit, and refuses any change to a recorded submission other than adding its outcome. Update `specifications/safety-file-layout.md` with the new file. There are no live safety files, so there is no schema version change, as in ADR 0016.
- [x] Tests in `safety_file/tests/test_evidence.py`: each field's checks, round trips, the one-waiting rule, a submission naming an unknown delegation or mitigation, and the guard refusing a deleted or changed submission. Run `./s/test safety_file -k "evidence or delegation"`.
- [x] `SAFETY.md` needs no change in this phase, since nothing writes or reads the record. The commit body says so.
- [x] Built on 22 December 2026. The submission's outcome is a `decision` field, `null` until a CSO decides, beside `replaced_by`, so a submission is waiting while both are empty. A verification may leave the reason empty; a return needs one. `save_evidence` refuses a mitigation whose hazards differ from the recorded ones, so a verification can never write a reverse link. This worktree's `.venv` had no `pytest`; with your agreement, `uv pip install -r app/requirements.dev.txt` brought it up to date. Ran `./s/test safety_file -k "evidence or delegation"`: 61 passed, and `./s/test safety_file`: 1011 passed.

## Phase 3: submit, verify and return in the services

- [x] Add `app/safetyfiles/evidence.py` with three services, each taking the opened version, using `locked_file` and `repository.edit(expected_head=...)` as `give_mitigation` in `app/safetyfiles/teams.py` does, and writing one commit with an explicit author:
  - **`submit_evidence`** - checks inside the lock that the mitigation is in `member_mitigations` (`app/safetyfiles/access.py` line 64) for the acting member, finds their active delegation, records the submission and supersedes any waiting one of theirs. Attributed to the member.
  - **`verify_evidence`** - checks inside the lock that the actor passes `can_give_mitigation`, that the submission is the latest waiting one, and records the decision. In the same commit it sets the mitigation's status to `verified` and its `evidence` to the submitted statement followed by its references, and never touches a hazard. It refuses a mitigation whose status is `withdrawn`, since withdrawing is the CSO's decision that the control is no longer used, and verifying would reverse it unseen.
  - **`return_evidence`** - the same checks, with a required reason, and no change to the mitigation.

  **Irreversible: this lets a member commit to a safety file's Git history, and lets a CSO's decision change a mitigation's status and evidence.** Agreed in `/g` on 22 December 2026 that `/f` commits this unit without stopping.

- [x] Tests in `app/safetyfiles/tests/test_member_evidence.py`. First, the controls that matter most for TH-006: a member with no delegation, with a removed one, who left, or who left and rejoined is refused; a member cannot submit for another mitigation on the same file or for a mitigation on another file; an administrator who is not on the team cannot submit, verify or return. Then: a CSO collaborator can verify; a stale version is refused for both a submission and a decision, and nothing is written; a superseded submission cannot be decided; two members sharing a mitigation submit separately; verifying changes no hazard, compared file by file before and after; each commit's author is the acting person. Run `./s/test -k member_evidence` with the stack up (`./s/up -d`).
- [x] `SAFETY.md`: move the TH-006 and TH-008 controls this phase delivers from planned to delivered, naming the test file. TH-006 stays open.
- [x] Built on 22 December 2026. A submit from anyone without a live delegation, an administrator or a CSO included, raises `Http404`, so the routes in Phase 4 never say the file exists. A verified mitigation's evidence is the statement, a blank line, "References:" and each reference on a line opening "- ", as plain text, and its `updated` date moves to today. Ran `./s/test -k member_evidence`: 20 passed.

## Phase 4: submit, read and decide through the API

- [x] In `app/api/members.py` and `app/api/urls.py`, add `POST safety-files/<slug>/mitigations/<id>/evidence/` for the member's submission, and `POST .../evidence/<submission_id>/verify/` and `.../return/` for a CSO on the team. Each calls Phase 3's services, never the models, and answers 404 to anyone who cannot see the file or the mitigation, as the routes from #361 do. A stale version answers 409.
- [x] The member's read, `.../as-member/`, adds every submission on that mitigation, newest first, each with who sent it, by name and email, when, its statement and references, its outcome and, when returned, the reason. Nothing else of the file, and nothing of the other members' delegation asks.
- [x] The mitigation's response, for those who can read the whole file, adds `submissions`, newest first, each with the person, statement, references, when it was sent, its outcome, whether the member still has access, and `can_decide`.
- [x] Tests in `app/api/tests/test_member_evidence_api.py` for each route: allowed, refused for each kind of account, refused after access is removed, refused across files, and 409 on a stale version. A member sharing a mitigation sees the other member's submission, and a member of another mitigation on the same file sees none of it. Run `./s/test -k "member_evidence or mitigation_member"`.
- [x] `SAFETY.md`: record the routes under TH-006, since they change who can write what.
- [x] Built on 22 December 2026, in `app/api/evidence.py`, with the listing in `submissions_of` in `app/api/member_lists.py`. Each submission carries `standing` (`waiting`, `verified`, `returned` or `replaced`), who decided and when, the reason, `sender_has_access` and `can_decide`. The submit route checks the delegation before it reads the body, so a malformed body from someone without one is 404, never 400. The decision routes answer 404 to the member too, since a member cannot read the file. `test_a_member_reads_only_the_mitigation_they_were_given` in `app/api/tests/test_mitigation_member_api.py` changed on purpose: the member's read now has `submissions`. Ran `./s/test -k "member_evidence or mitigation_member"`: 78 passed.

## Phase 5: the member submits evidence on their page

- [x] Add a fictional ordinary member account to the demo organisation in `app/safetyfiles/management/commands/seed_demo.py`, named as fictional like the demo CSO, give the demo file a clinical safety team with the demo CSO accountable, and delegate one mitigation to the member, through `give_mitigation`, never by writing the files directly. Print the member's sign-in beside the CSO's. Reseed only this worktree, with `./s/seed-demo --force`, as agreed in `/g`.
- [x] Rework `frontend/src/components/safety/AssignmentEvidenceForm.tsx` into the member's submission form, using the shared `Form` and its fields: **Evidence**, required, and **References**, a list of one-line fields with "Add a reference" and no limit on how many. Drop its status choice and its "Not yet in Turva's API" note, and the `MyAssignment` and `AssigneeStatus` types in `frontend/src/lib/safety/types.ts` with it. Check whether `AssignmentTable.tsx` and the `proposedWorkflow.ts` helpers are still used, and remove what is not, with their tests.
- [x] Put the form on `frontend/src/pages/MemberMitigationPage.tsx`, below the mitigation, under a "Your evidence" heading, with every submission on the mitigation as a table under it, its own and other members': who sent it, when, an outcome badge ("Waiting", "Verified", "Returned" or "Replaced"), and the CSO's reason on a returned one. A failed send keeps the draft, with `FormStatus` first inside the form, as the invariants require. A 409 says the mitigation changed since it was opened, keeps the draft, and links to the latest version, straight after the error. Leaving the page with an unsent draft asks first, through the one leave-page process.
- [x] Tests beside each changed file, and a workflow test in `frontend/src/pages/member-workflow.test.tsx`: the member submits, sees "Waiting", and a failed send keeps every word. Update the stories, and run `npx vitest run --project unit` on those paths and `src/pages/`, and the Storybook checks in light and dark. Render the member's page with `just render`, at 320 and 1440 pixels wide, in light only.
- [x] `SAFETY.md`: record the delivered interface control under TH-006.
- [x] Built on 22 December 2026. The form is now `EvidenceSubmissionForm.tsx`, renamed from `AssignmentEvidenceForm.tsx`, with `EvidenceSubmissionsTable.tsx` and `EvidenceStandingBadge.tsx` beside it. `AssignmentTable.tsx` was used by no page, so it went, with its tests, stories, the `Assignment` type and the samples; `proposedWorkflow.ts` keeps `isFullSourceVersion` and `postHolderProblem`, which `SignOffPanel` and `OfficerList` use. A form's result can now carry a button, such as "Open latest version", through `message.action` in `FormContext.tsx`. Opening a submission's row shows it in full in a pop-up, which Phase 6 needed anyway. The seed provisions the demo organisation, names Dr Anita Patel accountable, and delegates MIT-001 to Joseph Okafor, the demo's fictional digital lead. Ran `./s/test -k seed_demo`: 29 passed; `npx vitest run --project unit src/pages src/components/safety src/components/form src/lib src/test`: 99 files, 1,499 tests passed; the three new components' stories and `src/components/form/Form` in both schemes: 12 files, 62 tests passed; `./s/frontend typecheck` and `./s/frontend lint`, clean. Rendered the member's page at 320 and 1440 wide in light: no findings.

## Phase 6: the CSO verifies or returns on the mitigation's page

- [x] On `frontend/src/pages/MitigationDetailPage.tsx`, add an "Evidence submissions" section below Delegation, shown when there are submissions: a table with Member, Sent, Outcome badge and an `EllipsisMenu` on the latest waiting submission, for a CSO on the team only, holding "Verify" and "Return". Each row opens to show the statement and references as typed. A row whose member no longer has access says so in the Outcome column, and stays decidable.
- [x] "Verify" opens a `ConfirmModal` that says what verifying records, and what it changes in the mitigation, in plain words, with no claim that Turva has checked the control. "Return" opens a `FormModal` with a required **Reason** field. Both close on success and say "Verified" or "Returned" under the page's title, as delegating says "Delegated". A 409 keeps the modal open and says the file changed first.
- [x] Tests beside each changed file, and in `frontend/src/pages/mitigation-members.test.tsx`: a CSO verifies, the mitigation shows its new status, and a reader who cannot decide sees no menu. Update the stories, run `npx vitest run --project unit` on those paths and `src/pages/`, and the Storybook checks in light and dark. Render the mitigation page with `just render`, in light only.
- [x] `SAFETY.md`: record the delivered interface control under TH-006 and TH-001.
- [x] Built on 22 December 2026, in `EvidenceSubmissionsTable.tsx`, which takes `onVerify` and `onReturn` and shows a row's menu only where the server sends `can_decide`. Opening a row was built in Phase 5. A refused verify shows its reason in the pop-up with `FormStatusNarrow`, since a large message card does not go in a modal. `evidence-identity.test.tsx` and `mitigation-writes.test.tsx` gained `submissions: []` in their fictional server's answer, since the server now always sends it. Ran `npx vitest run --project unit src/pages src/components/safety src/components/form src/lib src/test`: under load three tests timed out at 5 seconds, a different three each run, and passed when run on their own; `npx vitest run --project unit src/pages/mitigation-members.test.tsx src/components/safety/EvidenceSubmissionsTable`: all passing; the table and form stories in both schemes: 4 files, 24 tests passed; `./s/frontend typecheck` and lint, clean. Rendered the mitigation page at 320 and 1440 wide in light: no findings.

## Phase 7: show waiting and returned evidence in the inbox

Built only once the inbox work for #385 has merged into `main`. If it has not, `/f` stops before this phase, as agreed in `/g`, and reports that Phases 7 and 8 are waiting for it.

- [x] Add an `IndexedSubmission` model, with its migration, for waiting submissions and for returned ones not yet followed by a newer submission under the same delegation, rebuilt from each file's `.turva/evidence.yaml` after every evidence save and by `reindex_safety_files`, as `app/safetyfiles/delegation_index.py` does for delegations. It is never the authority.
- [x] On `frontend/src/pages/InboxPage.tsx`, list for a CSO the waiting submissions on files whose team names them, each linking to the mitigation's page. For a member, list their returned submissions that have no newer one under the same delegation, each with "Returned" and linking to their page for the mitigation; one leaves the list when they send again or their access is removed. The server finds candidates from the index, then confirms each against the file and the CSO's live appointment, or against the member's live delegation, so a stale row never shows anything.
- [x] Tests, including a stale index row that the file does not confirm, in `app/safetyfiles/tests/` and beside the inbox page. Run `./s/test -k "submission_index or member_evidence"` and `npx vitest run --project unit src/pages/`.
- [x] `SAFETY.md` needs no change: the index grants nothing. The commit body says so.

## Phase 8: record evidence and decisions in the PDF

- [x] In `app/safetyfiles/pdf_worker.py`, under the "Delegations" list, add each submission at the PDF's source version: who sent it and when, its statement and references, and its outcome with who decided, when and why. Label it as recorded history, as the delegations are, and say that a verification is a CSO's recorded judgement.
- [x] Tests for the section with a waiting, a verified, a returned and a superseded submission. Run `./s/test -k pdf`.
- [x] `SAFETY.md`: say under TH-006 that the PDF shows every submission and decision to anyone reviewing the safety case.

## Human walk through

On the plan's branch, with the stack up (`./s/up -d`) and the demo reseeded (`./s/seed-demo --force`). The seed gives the demo CSO a clinical safety team and a fictional ordinary member with one mitigation delegated to them; the seed prints both sign-ins. About 15 minutes.

1. [x] Signed in as the member, Joseph Okafor, open the inbox and then MIT-001. "What you have been asked to do" shows the fictional ask. Further down is a "Your evidence" section with an empty form, and an empty "Evidence submissions" table.
2. [ ] Leave the Evidence field empty and press "Send evidence". Nothing is sent: "Please check the highlighted fields", with "1 field needs attention.", appears directly under the page's title, and the page moves up to it. The Evidence field says to write what shows it is in place.
3. [ ] Write a short statement, add two references, one of them a web address, and send it. "Evidence sent" appears under the title, the form is blank again, and a "Waiting" row appears in the table. Open the row: the web address is plain text, not a link.
4. [ ] Sign in as the CSO. The envelope in the top ribbon shows 1. Open the inbox: "Evidence to verify or return" lists MIT-001, sent by Joseph Okafor. Open the row: it is MIT-001's page, with the submission under "Evidence submissions", below Delegation. Open its row: the statement and references are as typed.
5. [ ] Choose "Return" from the row's menu and press "Return" with no reason: nothing is sent, and the pop-up says "Please check the highlighted fields". Then give a reason and press it again. "Returned" appears under the page's title, and the envelope no longer counts it. As the member, open the inbox: "Evidence returned to you" lists MIT-001, marked "Returned", with your reason. Open the row: the submission reads "Returned" there too.
6. [ ] As the member, send a corrected submission: it leaves the member's inbox, and the CSO's inbox lists it again. As the CSO, choose "Verify": the confirmation says Turva has not checked the control. Accept it. "Verified" appears under the title, and the mitigation's status and evidence have changed. Open a hazard it controls: its scores are unchanged.
7. [ ] As the member, start a new draft. As the CSO, in another browser, remove the member's access. As the member, send the draft: it is refused, and every word you wrote is still in the form.
8. [ ] As the CSO, download the PDF. On its clinical safety team page, "Evidence from members" follows Delegations and lists every submission: the returned one with your reason, the verified one with your name, and the one refused in step 7 is not there, since nothing was sent.

## Decisions

- **Text and references only, no uploads.** #61 says so. Supplier uploads already needed malware scanning and their own storage decisions (ADRs 0009, 0011 and 0013), so attachments for member evidence are their own piece of work.
- **A decision never changes a hazard.** #61 asks that risk scores never change automatically. A verified mitigation may justify a reassessment, but that is a CSO's separate judgement, made on the hazard's own form, where TH-008's controls already apply.
- **The member's write is checked inside the lock, not before it.** A delegation can be removed between the member opening the page and pressing send, so the check that counts is the one made after the locks are taken, as #61's "recheck revocation" asks.

## Debrief

Built on `feature/evidence-from-members-verified-or-returned`, units 1 to 8.

### Your call

- [ ] **TH-011 has a new cause in `SAFETY.md`.** - Its cause now ends "A CSO may also verify a member's mitigation evidence without reading it, so the mitigation reads verified with nothing checked". Its severity and likelihood are unchanged. A Clinical Safety Officer approves a hazard's wording. (Unit 1.)
- [ ] **`SAFETY.md` has a "Planned member evidence" section** - listing the planned TH-006, TH-008 and TH-001 controls from ADR 0018. It says they are not delivered and that TH-006 stays open. (Unit 1.)
- [ ] **A verification may give no reason; a return must.** - The plan gives Return a Reason field and Verify only a confirmation, so the stored decision allows an empty reason when verified. The other choice is an optional reason on Verify too. My reading. (Unit 2.)
- [ ] **`SAFETY.md` says the TH-006 and TH-008 controls are delivered in the services.** - A new paragraph under "Member evidence", which was "Planned member evidence", names `app/safetyfiles/tests/test_member_evidence.py`. TH-006 stays open. (Unit 3.)
- [ ] **A verified mitigation's evidence lists the references under "References:".** - The statement, a blank line, then each reference on a line opening "- ", as plain text. The plan said "followed by its references" and no more. The other choice is the references on lines of their own with no heading. My reading. (Unit 3.)
- [ ] **`SAFETY.md` records the evidence routes under TH-006.** - A paragraph under "Member evidence" names each route and who gets past it. TH-006 stays open. (Unit 4.)
- [ ] **A statement is capped at 20,000 characters and a reference at 1,000.** - The plan set no limit on how many references, and none is set, but a single field without a cap could hold a whole document. The other choice is no caps at all. My reading. (Unit 4.)
- [ ] **`SAFETY.md` records the member's page under TH-006.** - A paragraph under "Member evidence" says what the member sees and sends, that the form offers no status, and that a refused send keeps the draft. TH-006 stays open. (Unit 5.)
- [ ] **A returned submission is red, "Returned", and a replaced one yellow, "Replaced".** - Waiting is the warning colour and only Verified is green, so unchecked evidence never looks checked. The plan named the words, not the colours. My reading. (Unit 5.)
- [ ] **The form starts with one empty reference field.** - With a bin beside each and "Add a reference" below. The other choice is no field until "Add a reference" is pressed. My reading. (Unit 5.)
- [ ] **The demo member is Joseph Okafor, the demo's fictional digital lead**, delegated MIT-001 with a fictional ask, and he signs in with the demo password. The demo's organisation, Riverbank Health Federation, is provisioned with Dr Anita Patel as administrator and appointed CSO. (Unit 5.)
- [ ] **`SAFETY.md` records the CSO's side under TH-006 and TH-001.** - A paragraph under "Member evidence" says who is offered Verify and Return, what the confirmation says and that a refusal keeps the pop-up open. TH-006 stays open. (Unit 6.)
- [ ] **The Verify confirmation's words.** - "MIT-001 will read verified, with Joseph Okafor's statement and references as its evidence, recorded as your judgement. Turva has not checked that the control works. No hazard's scores change." The button is the ordinary colour, not red. My reading. (Unit 6.)
- [ ] **The evidence section shows only once something has been sent.** - As the plan said, so a mitigation nobody has sent evidence for shows no empty table. (Unit 6.)
- [ ] **The member's inbox shows the CSO's reason beside a returned submission.** - ADR 0018 says the reason shows "there and in the member's inbox"; the plan's Phase 7 named only "Returned" and the link. I followed the ADR, so the list has a Reason column. The member is checked against their live delegation first, the same check as their page. The other choice is "Returned" alone, with the reason only on their page. My reading. (Unit 7.)
- [ ] **The envelope counts the evidence as well as the list showing it.** - Waiting evidence counts for every CSO on the file's team until one of them decides it, and returned evidence counts for its member until they send again. Both are tasks, which clear when done, not when opened. The plan named only the inbox page. My reading. (Unit 7.)
- [ ] **The CSO's list has Mitigation, Safety file and Sent by, the longest waiting first**, with no date column. My reading. (Unit 7.)
- [ ] **`SAFETY.md` records the PDF's evidence section under TH-006.** - A paragraph under "Member evidence" says what each submission shows and that the section calls a verification a CSO's recorded judgement. TH-006 stays open. (Unit 8.)
- [ ] **The PDF's section is "Evidence from members", after Delegations**, and shows each statement in the same boxed style as the recorded team reason, with the full source version the member opened. The plan said "under the Delegations list" and no heading. My reading. (Unit 8.)

### Worth a second look

- [ ] **A malformed `.turva/evidence.yaml` now makes `reindex_safety_files` skip that file**, as a malformed `.turva/delegation.yaml` already does, since both are read in the same step. The file is reported as skipped with the reason, and its index rows stay as they were. (Unit 7.)

### Open risks

- [ ] **After a failed press, the page's title sits just above the window.** - The evidence form's message now shows directly below the title, and takes focus. But the shared `FormStatus` scrolls its own card to the top of the window, so at 1440 pixels wide the title is about 120 pixels out of view. Every form built on `FormStatus` does the same. The work to put every page's message under its title, under way separately, is where scrolling to the top of the page belongs. (Unit 5.)
- [ ] **The member's inbox was not rendered.** - The render set-up signs in as the demo CSO only. `member-workflow.test.tsx` walks the member's side: the returned row, its reason, and its leaving once they send again. Walk-through step 5 shows it. (Unit 7.)

### Settled

- [ ] **ADR 0018 records the `/g` answers of 22 December**, and supersedes nothing, since ADR 0015 already named #61 as the member's one write. (Unit 1.)
- [ ] **A verification can never write a hazard link.** - `save_evidence` refuses a mitigation whose hazards differ from the recorded ones; `test_a_verification_that_would_change_a_hazard_or_lose_evidence_is_refused` covers it. (Unit 2.)
- [ ] **Anyone without a live delegation who tries to submit is told nothing exists.** - An administrator, a CSO and a member of another mitigation all get `Http404`, and nothing is written; `test_only_a_member_with_a_live_delegation_can_submit_and_nothing_is_written` covers it. (Unit 3.)
- [ ] **The submit route refuses before it reads the body.** - So anyone without a delegation gets 404 whatever they send; `test_a_refusal_comes_before_the_body_is_read` covers it. (Unit 4.)
- [ ] **`test_a_member_reads_only_the_mitigation_they_were_given` changed on purpose**, since the member's read now has `submissions`. (Unit 4.)
- [ ] **The prototype `AssignmentTable` went**, with its tests, stories and samples, since no page used it and the Delegation table does its job. Its two cases in `ProposedWorkflows.integrity.test.tsx` went too, and the evidence form's cases moved into `EvidenceSubmissionForm.test.tsx`; the workshop cases there stay. (Unit 5.)
- [ ] **Two rows from the same member open with buttons of the same name**, the member's, in the keyboard pass. Each opens its own row, but a screen reader hears two "Joseph Okafor" buttons. (Unit 5.)
- [ ] **The host's frontend packages were out of date**, missing `fast-check` and `@mantine/dropzone`, so `./s/frontend install` ran before the type check. (Unit 5.)
- [ ] **Two other page tests' fictional servers now send `submissions: []`**, `evidence-identity.test.tsx` and `mitigation-writes.test.tsx`, since the real server always sends it. (Unit 6.)
- [ ] **Under load, the full unit run timed out three tests at 5 seconds**, a different three each time, in files this work did not change as well as ones it did. Each passed on its own. CI runs the full suite at `/publish`. (Unit 6.)
- [ ] **The branch moved onto `main` after #392 merged**, on 22 December 2026, clashing in seven files. Both sides were kept: the member's read sends `ask` and `submissions`, the routes hold the inbox's and the evidence's, and `SAFETY.md` keeps the inbox paragraph above "Member evidence". The member's page shows "What you have been asked to do" above the mitigation, and drops the "recorded evidence, not approval to deploy" line, as `main` did. `MemberMitigationPage.test.tsx`, new on `main`, gained `submissions: []` in unit 5. (Units 1, 3, 4 and 5.)
- [ ] **The member's page was trimmed and its evidence renamed during the walk through**, as you asked on 22 December 2026, so the page states what is there without explaining access or process:
  - The opening line is only "From the safety file BP@Home remote blood pressure monitoring.", without "You were given this mitigation to work on, so you can read it, but nothing else in the safety file."
  - The mitigation's own evidence is headed "Evidence on record", with the line "What the safety file holds for MIT-001 now. Evidence you send replaces it once a CSO verifies it." The CSO's page keeps "Implementation and verification evidence". `MitigationDetail` takes `evidenceHeading` and `evidenceNote` for it.
  - Linked hazards reads only "Recorded against HAZ-001.", without "You were given this mitigation alone, so the hazards are not shown."
  - The evidence form no longer ends with "A CSO on the safety file's team reads your evidence for MIT-001, then verifies it or returns it to you with a reason.", so it no longer takes `mitigationId`.
  - Tests check each: `MitigationDetail.test.tsx`, `EvidenceSubmissionForm.test.tsx` and `member-workflow.test.tsx`. (Unit 5.)
- [ ] **The branch moved onto `main` again on 23 December 2026, after #396 let every submit button be pressed on an incomplete form.** The evidence form and the Return pop-up are built on the shared `Form` and `FormModal`, so they took it with no change: a press with the field empty sends nothing, marks the field and says "Please check the highlighted fields" with the count. `main` had also given the old `AssignmentEvidenceForm` a count; it stays deleted, as unit 5 replaced it. `EvidenceSubmissionForm.test.tsx` now presses the button rather than checking it is unavailable (unit 5), and the Return test waits for the message to take focus before typing again, since it takes focus a frame after the press (unit 6). (Units 5 and 6.)

- [ ] **The evidence form's messages show directly below the page's title**, as you asked on 23 December 2026, though the form is further down the page. `EvidenceSubmissionForm` takes a `statusTarget`, the member's page passes the element below its title, and a failure takes focus there. A success shows only as the page's "Evidence sent", so it never shows twice. Two tests in `MemberMitigationPage.test.tsx` check the position, for a press with the field empty and for a refused send. (Unit 5.)
- [ ] **Every CSO on the team sees the same waiting submission, and it leaves every list once one decides it.** - A CSO of the organisation who is not on the file's team, an administrator and the member see nothing; `test_submission_index.py` covers each. (Unit 7.)
- [ ] **A stale index row shows nothing.** - `test_a_stale_index_row_shows_nothing` writes a waiting and a returned row the file does not hold. (Unit 7.)
- [ ] **The inbox page test answers each list by its address**, since the page now fetches two lists and the order they arrive in is not fixed. It checks both are fetched again when the envelope's count changes. (Unit 7.)
- [ ] **Sending evidence, verifying and returning tell the envelope to ask again**, so its count changes without waiting a minute. (Unit 7.)
- [ ] **The branch moved onto `main` again on 23 December 2026, after #407, #408 and #409.** Two clashes: `app/api/views.py`, where `main` renamed the file check to `visible_file` and unit 4 added `submissions_of`, kept both (unit 4); and `AssignmentTable`, which `main` gave the app's tooltip and two new timestamp tests in `ProposedWorkflows.integrity.test.tsx`. It stays deleted, as unit 5 replaced it, so those two tests went with it (unit 5). (Units 4 and 5.)
- [ ] **The PDF test covers a waiting, a verified, a returned and a replaced submission**, in one fictional file, with each outcome's words and each statement: `test_the_pdf_records_every_member_submission_and_what_became_of_it`. (Unit 8.)

### Screenshots

1. The member's page for MIT-001, with one waiting and one returned submission, in light.

   ![The member's page](screenshots/2026-12-22-member-evidence-plan-member-page.png)

2. The evidence submission form, in Storybook, in light.

   ![The evidence submission form, light](screenshots/2026-12-22-member-evidence-plan-form-light.png)

3. The evidence submission form, in Storybook, in dark.

   ![The evidence submission form, dark](screenshots/2026-12-22-member-evidence-plan-form-dark.png)

4. The evidence submissions table, every outcome, in Storybook, in light.

   ![The evidence submissions table, light](screenshots/2026-12-22-member-evidence-plan-submissions-light.png)

5. The evidence submissions table, every outcome, in Storybook, in dark.

   ![The evidence submissions table, dark](screenshots/2026-12-22-member-evidence-plan-submissions-dark.png)

6. The evidence standing badges, in Storybook, in light.

   ![The evidence standing badges, light](screenshots/2026-12-22-member-evidence-plan-badges-light.png)

7. The evidence standing badges, in Storybook, in dark.

   ![The evidence standing badges, dark](screenshots/2026-12-22-member-evidence-plan-badges-dark.png)

8. The mitigation's page as the CSO, with the waiting submission's menu, in light.

   ![The CSO's mitigation page](screenshots/2026-12-22-member-evidence-plan-cso-page.png)

9. The evidence submissions table as a CSO sees it, in Storybook, in light.

   ![The submissions table for a CSO, light](screenshots/2026-12-22-member-evidence-plan-submissions-cso-light.png)

10. The evidence submissions table as a CSO sees it, in Storybook, in dark.

    ![The submissions table for a CSO, dark](screenshots/2026-12-22-member-evidence-plan-submissions-cso-dark.png)

11. The CSO's inbox, with one member's evidence waiting, in light.

    ![The CSO's inbox](screenshots/2026-12-22-member-evidence-plan-cso-inbox.png)

12. The PDF's clinical safety team page, with one waiting submission under "Evidence from members".

    ![The PDF's evidence section](screenshots/2026-12-22-member-evidence-plan-pdf-evidence.png)

13. The member's page after pressing "Send evidence" with the Evidence field empty, at 1440 pixels wide: the message is directly below the title, which is scrolled just out of view.

    ![The member's page with fields to check](screenshots/2026-12-22-member-evidence-plan-member-problems.png)
