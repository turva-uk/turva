# Responsible person from team plan

[#330](https://github.com/turva-uk/turva/issues/330): the hazard form, the mitigation form and the supplier page's "Add it to the hazard log" ask for a "Responsible email address" in a plain text box. The server checks only that it looks like an email address, so a misspelt address saves. The record then names somebody who does not exist, and it still looks complete. On 15 December 2026 the Clinical Safety Officer decided that **the responsible person is chosen only from this safety file's clinical safety team**: the people named on the file in Git who are still appointed ([ADR 0006](../specifications/adr/0006-named-file-teams-and-live-appointments.md)). A typed address with a warning was turned down, because a confirmed typo would still get through.

The outcome: a route lists the file's current team to people who may edit it, and every save path refuses a new owner who is not on that list. An existing record whose owner has left the team keeps that owner and still saves while the owner is left unchanged. The three forms offer the list in place of the text box, and they say when the recorded person is no longer on the team. Line numbers below are on `main` at `5a1813d9`.

## Open questions

- [x] **Only CSOs can be named for now. Is that acceptable?** ADR 0006 puts only appointed CSOs on a clinical safety team: `named_membership` in `app/safetyfiles/access.py` requires `member.eligible_cso` for the accountable CSO and every collaborator. So, until the "member" role (R13) exists, the responsible person can only be a CSO on the file. A nurse lead or a supplier's engineer cannot be named. The alternative is to wait for that role before building this. - Yes, CSOs only for now: build as planned, and a non-CSO can be named once the member role lets them join a team. Answered in `/g`, 21 December 2026.
- [x] **On a file with no team yet, is the legacy owner the only choice?** A legacy file is open to its owner alone (`can_edit`, `access.py:56`). The plan offers that owner, while their account is active and verified, as the only choice. - Yes, the legacy owner only, matching who can edit the file. Answered in `/g`, 21 December 2026.
- [x] **Where does the server's check run?** The issue says "in the serializer". But the serializer runs before the repository lock is taken. The team can change between that check and the save, and the "unchanged owner" rule needs the record at the opened version, which only the lock gives. Recommended: the check that decides runs inside the lock in all three save paths (Phase 2), with its error shown on the owner field. Optionally, the serializers also make a quick early check outside the lock, so an obvious refusal comes back with the other field errors. - Inside the lock only, in the three save paths, with no early check in the serializers. Answered in `/g`, 21 December 2026.
- [x] **What happens to the demo file's owners?** `demo/riverbank-bp-at-home.yaml` names `j.okafor@`, `a.patel@` and `s.whitlock@riverbank.example.nhs.uk`, who have no accounts. After this change every demo record would say "no longer on the clinical safety team". Either `./s/seed-demo` creates those three fictional people as appointed CSOs on the demo file's team, or the demo owners all become the demo account. Phase 4 follows the answer. - The demo account owns every record. The demo file has no team, so the demo account is the only person who can be chosen there. Seeding a real team would change who can edit the demo file and its Git history for no gain. Answered in `/g`, 21 December 2026.
- [x] **Which name does the list show?** The account's current name, as `responsible_name` already shows on the record's page (`access.py:68`), or the name recorded beside the person in the team's Git file (`TeamPerson.name`, `safety_file/team.py:40`)? - The account's current name, as `responsible_name` shows, so a renamed person shows their new name. Answered in `/g`, 21 December 2026.
- [x] **Which hazard in `SAFETY.md` does the control go under?** The issue's reason, a record that looks complete with nobody responsible, fits TH-001 ("An incomplete safety case is presented as complete"). The Clinical Safety Officer decides. - TH-001, decided by Mark as Clinical Safety Officer. Answered in `/g`, 21 December 2026.

## Phase 1: A route that lists the file's team

- [x] **Add `responsible_people(safety_file, repository)` to `app/safetyfiles/access.py`**, beside `responsible_name`. It returns the accountable CSO and then each collaborator from `repository.team()`, keeping only the people for whom `named_membership(team, person's account)` is not `None`. That is the same live-appointment test `can_edit` uses, so somebody whose appointment ended or who left the organisation drops off the list, and reappointment does not bring them back until the team is saved again (ADR 0006). For a file with no team, it returns the legacy owner alone, as long as `current_actor` accepts them. Each entry is a small typed `ResponsiblePerson` dataclass, holding the account's current name, `get_full_name()` as `responsible_name` uses (open question 5), and the account's email address. Where the account has no name, the option shows the email address alone. The order is fixed: the accountable CSO first, then collaborators by name. No database row stores any of this: it is read from Git and checked against the memberships each time, so the index can still be rebuilt from Git.
- [x] **Add `ResponsiblePeopleView` at `safety-files/<slug>/responsible-people/`**, in `app/api/views.py`, registered in `app/api/urls.py` as `responsible-people`, beside the file's mitigation routes. It reads through `read_evidence`, which takes the snapshot, and answers only to someone who `can_edit` the file. A reader of a public file gets a 404, not the list, so the route never tells anyone who holds an account. It returns `{"people": [{"name": ..., "email": ...}], "head_sha": ...}`. It does not reuse `FileTeamView` (`app/api/organisations.py:260`): that view shows the Git team to any reader, including people no longer appointed.
- [x] **Test it in `app/api/tests/test_responsible_people.py`**, using the `team_context` fixture from `test_organisations.py:71`. The tests cover:
  - the accountable CSO and a collaborator are both listed;
  - a collaborator whose appointment ended is left out, and stays out after reappointment until the team is saved again;
  - a legacy file lists only its owner;
  - a reader of a public file and an organisation administrator with no grant get a 404, and a signed-out visitor gets the 403 every private route gives;
  - a deactivated collaborator, and a legacy owner no longer verified, are left out, and an account with no name is listed by its address alone;
  - the response holds no other account.
    Run: `./s/test -k responsible_people`.

## Phase 2: Every save refuses a new owner off the team

- [x] **Add `check_responsible(safety_file, repository, owner, recorded)` to `access.py`.** It returns the address to store. When `owner` matches `recorded`, the value already saved, ignoring case and surrounding spaces, it returns `recorded` unchanged. That case is an existing owner left unchanged, even if they have since left the team. Otherwise it raises `ResponsiblePersonRefused`, a subclass of `safety_file.errors.ValidationError`, unless `owner` matches someone in `responsible_people`, and then it returns that account's address, so a capital letter typed by an old client is not stored. The message is "Choose someone on this file's clinical safety team." A misspelt address fails the same way as a real address outside the team, so the message never says which one it was.
- [x] **Call it inside the lock in all three save paths**, after `edit_evidence` has checked the opened version, so the team it reads is the one the save commits against:
  - `save_hazard`, `app/safetyfiles/services.py:177`, with `recorded` set to the current hazard's owner on an edit and `None` on a create. Skip the check when a PATCH leaves `owner` out.
  - `save_mitigation`, `services.py:240`, in the same way.
  - the supplier promotion, `app/safetyfiles/sources.py:503`, where the hazard is always new, so `recorded` is `None`.
- [x] **Show the refusal where each form shows its errors.** `write_hazard` and `_write_mitigation` in `app/api/views.py` (lines 490 and 528) catch `ResponsiblePersonRefused` before the general `ValidationError`, and return `{"owner": [message]}` with a 400, so the hazard and mitigation forms show it on the field. The supplier promotion needs no change here: `SourceRouteView.handle_exception` (`app/api/sources.py:203`) already returns any `ValidationError` as `non_field_errors`, and `ExtractionPages.tsx` (around line 958) shows that in its "Hazard not added" message under the title, keeping the draft. Its `HazardForm` is given no field errors. Once Phase 3 offers only the team, this refusal only happens when someone leaves the team while the form is open, so a page message is enough. The serializers keep `EmailField()` and make no team check: the check runs under the lock alone (open question 3).
- [x] **Bring the existing tests onto the team.** `VALUES["owner"]` in `app/api/tests/test_hazard_writes.py` and `test_mitigation_writes.py` becomes `owner@riverbank.example.nhs.uk`, the owner both modules' files are made with, so their own tests name the legacy owner. The modules that reuse those values with a different owner pass `{**HAZARD, "owner": owner.email}`: `team_context` in `test_organisations.py`, `test_safety_documents.py` and `test_pdf_download.py`. The supplier tests already named the team's owner. Three tests in `test_mitigation_writes.py` check that `responsible_name` gives no name for an address with no account, or for an account that may not edit the file. Saves now refuse those owners, so each test writes the owner through the storage layer, as a record saved before this change would hold it, with a `record_owner` helper. What they check is unchanged. `test_pdf_export.py` and `safetyfiles/tests/test_views.py` needed no change.
- [x] **Add the tests the issue asks for**, for hazards, mitigations and the promotion each:
  - a team member is accepted, and the stored address is the one chosen;
  - an address outside the team is refused, on the owner field for hazards and mitigations and in `non_field_errors` for the promotion, and nothing is committed (the head does not move);
  - a misspelt version of a team member's address is refused the same way;
  - an existing owner who has left the team is kept, and a save that changes another field still succeeds;
  - changing that kept owner to another off-team address is refused;
  - a team member whose appointment ends while a form is open is refused at save, because the check runs under the lock. Removing somebody from the team commits to Git, so the opened-version check already refuses a save begun before that; an ended appointment changes no Git version, which is why the test uses it.
    The hazard and mitigation tests are in `app/api/tests/test_responsible_saves.py`, and the promotion's in `test_supplier_decisions.py`. With the check taken out of `check_responsible`, nine of them fail. Run: `./s/test -k "hazard_writes or mitigation_writes or supplier_decisions or responsible"`.
- [x] **Record the control in `SAFETY.md`** in the same commit, under TH-001 (open question 6), with the 15 December 2026 decision. Lines 305 and 311 now call responsibility "recorded text". They become: responsibility is chosen from the file's current team and checked under the lock, and it still grants no access and sends no invitation. The commit message names the hazard. This changes how responsibility is recorded on safety evidence, which the Clinical Safety Officer judges.

## Phase 3: The forms offer the team

- [x] **Add the API call and types**: `ResponsiblePerson` and `ResponsiblePeople` in `frontend/src/api/types.ts`, re-exported from `@/lib/safety` with `responsiblePeoplePath(slug)` and the type guard `isResponsiblePeople`, used rather than `as`. `useResponsiblePeople(slug)`, beside the forms in `frontend/src/components/safety/`, loads the list and hands back `loading`, `failed` with its reason, or `ready` with the people. A list in a shape Turva cannot read counts as failed.
- [x] **Add `ResponsiblePersonField` in `frontend/src/components/safety/`**, built on `SelectField` (`frontend/src/components/form/SelectField.tsx`), searchable, labelled "Responsible person". Each option reads "Name (email address)", or the address alone for an account with no name, and its value is the email address. The description stays "This records responsibility. It does not invite anyone or grant access." It takes the list as a `choices` prop, because a safety component takes its data as props: each page calls `useResponsiblePeople` and passes it through the form, so stories and tests give the choices they need. While the list loads, the field waits and says so in its placeholder. If the list fails to load, the reason shows in red under the field, as the field's own error, and the field is disabled with the recorded person still shown. An error about one part of a page stays with that part. When the recorded owner is not on the list, it is kept as the selected option, shown as the bare address, and the field's description opens with "This person is no longer on the clinical safety team. Choose someone who is." in the foundation text colour. Addresses match ignoring case, as the server matches them. A sibling `ResponsiblePersonField.mdx` explains the unchanged-owner rule.
- [x] **Use it in both forms.** `HazardForm.tsx` and `MitigationForm.tsx` replace their `TextField` with `ResponsiblePersonField`, keeping `fieldErrors["owner"]`, so the server's refusal from Phase 2 shows on the field. Both take a required `responsible` prop. `HazardFormPage.tsx`, `MitigationFormPage.tsx` and the supplier page's "Add it to the hazard log" (`ExtractionPages.tsx`) each call `useResponsiblePeople` and pass it in. The client-side "Give the email address of the hazard's owner." check becomes "Choose the person responsible for this hazard.", and the mitigation form's becomes the same for a mitigation, in `mitigationInput.ts` too. The read-only views label the field "Responsible person".
- [x] **Stories and tests.**
  - `ResponsiblePersonField.stories.tsx` shows: chosen, choosing someone else, nobody chosen yet, an owner no longer on the team, a server refusal, an account with no name, nobody to name, read only, failed to load, loading and dark mode. Each passes the accessibility check in light and dark.
  - `ResponsiblePersonField.test.tsx` covers choosing a person, matching ignoring case, searching, the note for an old owner, an account with no name, the server's message, loading, the load failure and nobody to name. `useResponsiblePeople.test.ts` covers the route asked, a failure, an unreadable list and the type guard.
  - `HazardForm.test.tsx`, `MitigationForm.test.tsx`, `ExtractionPages.test.tsx`, `SafetyPresentation.integrity.test.tsx` and `mitigationInput.test.ts` swap typing an address for choosing a person. Every form story and test passes `SAMPLE_RESPONSIBLE`, from `src/test/safetyFile.ts`. `hazard-writes.test.tsx` adds a refusal shown on the field with the draft kept.
  - The end-to-end user stories `cso-adds-a-hazard`, `cso-adds-a-mitigation` and `cso-adds-the-suppliers-dcb0129` (`frontend/e2e/user-stories/`) needed no change: none types an owner, and the list opens on the person signed in. Their pictures were retaken with `just uss`.
    Run: `npx vitest run src/components/safety src/pages src/lib/safety src/api`, in `frontend/`.

## Phase 4: The demo file's owners

- [x] **Make the demo account own every demo record** (open question 4). The demo account is Dr Anita Patel, `a.patel@riverbank.example.nhs.uk` (`demo/riverbank-bp-at-home.yaml:28`), and the demo file has no team, so she is the only person the list offers there. In the YAML, every hazard and mitigation `owner` that names `j.okafor@` or `s.whitlock@riverbank.example.nhs.uk` becomes `a.patel@riverbank.example.nhs.uk`. The commit authors in the YAML stay as they are: they record who wrote each artefact, not who is responsible for it. `demo/README.md` does not name the owners, so it stays as it is. Add a test to `app/safetyfiles/tests/test_seed_demo.py` that every seeded hazard and mitigation names `CSO_EMAIL` as its owner, so a later edit to the YAML cannot bring back an owner the list cannot offer. Run: `./s/test -k seed_demo`. This changes only what a fresh seed builds: an existing demo safety file is never reset or reseeded without asking.

## Phase 5: The box itself says a person has left the team

From the Debrief, 22 December 2026: "A person who has left the team is kept and named as having left". In the walk through, the note under the label was easy to miss. Changes unit 3, so `/f` lands it with `/arpd 3`.

- [x] `ResponsiblePersonField` labels the kept option "the address (no longer on the team)", with the text in `LEFT_THE_TEAM`, once the team has loaded. While it loads, or when it fails, the box shows the address alone. Built during the walk through, not yet committed.
- [x] Remove the `NO_LONGER_ON_TEAM` note under the label, so the label carries only `RECORDS_RESPONSIBILITY`. Update the component's comment and `ResponsiblePersonField.mdx`.
- [x] Tests: `ResponsiblePersonField.test.tsx` checks the box and the option read "(no longer on the team)" and the label has only the usual help text. Ran `./s/frontend typecheck`, `npx vitest run --project=unit src/components/safety src/lib/safety` (674 passed), the same with `src/pages` (426 passed), and the `storybook-*` projects on the field and both form stories (66 passed).
- [x] Retake the Debrief's screenshots 1 to 3, which still show the old note, at the same paths in `plans/screenshots/`. Retaken with `just render`: MIT-001's edit page at 1440 wide in light, and the `NoLongerOnTheTeam` story at 768 wide in light and dark. The render found only the two missing focus outlines, on "Linked hazards" and "Additional narrative", which were there before this plan.
- [x] `SAFETY.md`: no change. The control is the same; only how the field shows a person who has left changes.

## Phase 6: `SAFETY.md` says members are never named as responsible

From the Debrief, 22 December 2026: "`SAFETY.md` says only a CSO can be named "until a member role exists", and `main` now has one". Changes unit 2.

- [x] In the "Responsible person chosen from the team" section of `SAFETY.md`, under TH-001, replace "Until a member role exists, only a CSO on the file can be named." with a sentence saying only the CSOs on the file can be named, and a mitigation's members are never offered, as the Clinical Safety Officer decided on 22 December 2026. No hazard changes.
- [x] No code changes, so no tests beyond the pre-commit hooks.

## Phase 7: The edit pages render again on fresh demo data

From the Debrief, 22 December 2026: "The edit pages could not be rendered after the move onto the latest `main`". Changes unit 3.

- [x] Reseed the demo data in this worktree with `./s/seed-demo`. Mark gave permission in `/g` on 22 December 2026. The fresh seed names Dr Anita Patel on every hazard and mitigation, so the demo data no longer has a person who has left the team. The existing demo file stopped it, so it ran as `./s/seed-demo --force`, which replaces the demo file and its Git history, as the reseed you allowed meant.
- [x] Render MIT-001's and HAZ-002's edit pages with `just render`, signed in as the demo account, and check both open with the responsible person list. Both opened, in light and dark at every width. The only findings were the missing focus outlines on "Linked hazards" and "Additional narrative", which were there before this plan.
- [x] Retake screenshot 1 as MIT-001's edit page at 1440 wide in light, now naming Dr Anita Patel, and change its line in the Debrief to say so. Its file is renamed `...-mitigation-edit-page.png`, since it no longer shows a person who has left. Screenshots 2 and 3, from the story, still show a person who has left the team.
- [x] `SAFETY.md`: no change. Only the dev data and a screenshot change.

## Human walk through

On the plan's branch, with the stack up (`./s/up -d`), signed in as the demo account (Dr Anita Patel) at `http://<worktree>.localhost:<port>`. Use demo data seeded before this branch, so its records still name the old Riverbank addresses. A fresh seed names Dr Anita Patel everywhere, so steps 4 and 5 then need a record that names somebody off the team. Walked through on 22 December 2026, before this worktree's demo data was reseeded. About 10 minutes.

1. [x] Open BP@Home, then **Hazards**, then **Add hazard**. The "Responsible person" field is a list, not a text box. It offers one person, "Dr Anita Patel (`a.patel@riverbank.example.nhs.uk`)", because BP@Home has no clinical safety team and she is its owner.
2. [x] Choose a person, fill in the rest of the form and save. The hazard's page names that person as responsible.
3. [x] Open a mitigation's edit page. The same list is there, and saving with Dr Anita Patel chosen works.
4. [x] Edit a demo hazard whose responsible person is `j.okafor@riverbank.example.nhs.uk`. The box reads `j.okafor@riverbank.example.nhs.uk (no longer on the team)`, with no extra note under the label. Change only the title and save. The save succeeds and the hazard's page still names `j.okafor@`.
5. [x] Edit the same hazard again and choose Dr Anita Patel. Save. The "(no longer on the team)" mark has gone, and the hazard's page names her.
6. [x] On a supplier document, choose **Add it to the hazard log** for an item. The hazard form there offers the same list.

## Decisions

- **The check that decides runs under the repository lock, not only at the edge.** A team change and a hazard save can overlap. Only inside `edit_evidence` are the team and the record read at the version being committed, which [ADR 0004](../specifications/adr/0004-serialised-safety-file-saves.md) already requires for every other judgement in a save.
- **A misspelt address and a real address outside the team get the same refusal.** Saying "no such account" would let anyone who can edit a file test which addresses hold accounts. `responsible_name` already avoids that.
- **An old owner is kept, never cleared.** Clearing them would change safety evidence nobody chose to change. The form says they have left and offers the list instead, so a person decides.
- **The list is its own route, not part of the team page's response.** The team page shows the Git record, including people no longer appointed, to any reader. The list must show only live appointments, and only to people who may edit the file.

## Debrief

Built on `feature/responsible-person-chosen-from-the-team`, units 1 to 4.

### Your call

- [x] **A signed-out visitor gets a 403, not the 404 the plan said.** - `ResponsiblePeopleView` uses the `IsVerified` permission every private route has, so DRF refuses a signed-out request before the view runs. The 403 still names nobody. Keeping one rule for every private route seemed better than a special case. My reading. (Unit 1.) Kept as built. My call, technical, 22 December 2026.
- [x] **`SAFETY.md` records the control under TH-001.** - A new section, "Responsible person chosen from the team", gives the 15 December decision and your 21 December choice of hazard. The mitigation and organisation sections now say naming somebody grants nothing, where they said "recorded text". No hazard is added. (Unit 2.) Kept as written. Answered in `/g`, 22 December 2026.
- [x] **The refusal says "clinical safety team" on a file with no team too.** - `RESPONSIBLE_REFUSED` reads "Choose someone on this file's clinical safety team." A legacy file has no team, only its owner, so the words fit it less well. One message keeps every refusal the same, so it never says which addresses hold accounts. My reading. (Unit 2.) Kept: one message for every file. Answered in `/g`, 22 December 2026.
- [x] **A chosen person is stored as their account's address.** - An old client sending `COLLABORATOR@…` stores `collaborator@…`, the account's own spelling. An unchanged owner is stored exactly as recorded, so a save that only changes the case of the owner makes no new version. My reading. (Unit 2.) Kept as built. My call, technical, 22 December 2026.
- [x] **The field is handed the list; it does not fetch it.** - The plan said the field would load the list itself, so no page changed. Turva's components take their data as props, so each of the three pages calls `useResponsiblePeople` and passes it through `HazardForm` or `MitigationForm`. Stories and tests give the list they need, with no network. My reading. (Unit 3.) Kept as built. My call, technical, 22 December 2026.
- [x] **When the list cannot load, the field still shows the recorded person.** - The plan said the field would stay empty. It is disabled instead, shows who the record names, and gives the reason in red underneath. An empty field would look as if the record named nobody. Saving still sends the recorded person, and the server checks them. My reading. (Unit 3.) Kept as built. Answered in `/g`, 22 December 2026.
- [x] **`SAFETY.md` says only a CSO can be named "until a member role exists", and `main` now has one.** - While this branch waited, `main` gained mitigation members (#361), who are given one mitigation and read it on their own page. Members cannot save a mitigation, so the save check never meets them, and the list still offers CSOs only, as you chose. The sentence under TH-001 is now out of date: it could say members are never offered, or members could be offered for a mitigation they hold. A CSO decides. (Unit 2.) Change: reword it to say only CSOs on the file can be named and members are never offered, in Phase 6. Answered in `/g`, 22 December 2026.

### Worth a second look

- [x] **Two user stories' pictures were retaken, and two stories still fail.** - `just uss` retook `cso-adds-a-hazard` steps 3 to 8 and every step of `cso-adds-a-mitigation`, which now show the list. `cso-adds-a-hazard` then fails at step 9, finding the title twice on the hazard's page, and `cso-adds-the-suppliers-dcb0129` cannot find "Upload a supplier document". Both fail the same way on `main`, so this branch did not cause them. Neither story needed a change for the list: none types an owner, and the list opens on the person signed in. (Unit 3.) Raised as [#384](https://github.com/turva-uk/turva/issues/384), on board 3 in Triage, to be fixed separately. Answered in `/g`, 22 December 2026.

### Open risks

- [x] **One hazard form test ran out of time once.** - "says a residual score is higher as soon as it is chosen" passed its file alone twice and the whole targeted run twice, and timed out once under that run's load. It never touches the responsible person. (Unit 3.) Left for the full run at `/publish` and CI to show. My call, technical, 22 December 2026.
- [x] **The edit pages could not be rendered after the move onto the latest `main`.** - The demo account now gets "No SafetyFile matches the given query" on BP@Home in the dev stack, so the walk through cannot be repeated on that data either. The likely cause is the membership tenure migration `main` added, which gives each membership a new identity that the demo data seeded earlier does not carry. A reseed would fix it, but needs your permission. The form and field stories were rendered instead, in light and dark, and screenshot 1 dates from before the move. (Unit 3.) Change: reseed the demo data, render the edit pages and retake screenshot 1, in Phase 7. Answered in `/g`, 22 December 2026.

### Settled

- [x] **`GET /api/v1/safety-files/<slug>/responsible-people/` lists the live team.** - The accountable CSO comes first, then collaborators by name. A legacy file lists its owner alone. (Unit 1.) Agreed as built, 22 December 2026.
- [x] **Only somebody who may edit the file gets the list.** - A public-file reader and an organisation administrator with no grant get a 404. (Unit 1.) Agreed as built, 22 December 2026.
- [x] **The tests catch the appointment check being taken out.** - With the `named_membership` filter removed, two tests in `test_responsible_people.py` fail. (Unit 1.) Agreed as built, 22 December 2026.
- [x] **The check runs under the repository lock alone, in all three saves.** - The serializers still check only the format. With the check taken out, nine tests in `test_responsible_saves.py` and `test_supplier_decisions.py` fail. (Unit 2.) Agreed as built, 22 December 2026.
- [x] **A promotion's refusal shows in its page message.** - The supplier page has no field errors, so `non_field_errors` reaches its "Hazard not added" message. (Unit 2.) Agreed as built, 22 December 2026.
- [x] **Three `responsible_name` tests now write the old owner through storage.** - Saves refuse those owners, so `record_owner` in `test_mitigation_writes.py` writes them as an older record holds them. What each test checks is unchanged. (Unit 2.) Agreed as built, 22 December 2026.
- [x] **The hazard, mitigation and supplier forms offer only the list.** - Each option reads "Name (address)", or the address alone for an account with no name, and typing narrows it. (Unit 3.) Agreed as built, 22 December 2026.
- [x] **A person who has left the team is kept and named as having left.** - Saving without choosing again keeps them, as the server allows. Addresses match ignoring case, as the server matches them. (Unit 3.) Change: the note under the label was easy to miss in the walk through, so the box itself reads "(no longer on the team)" after the address, and the note under the label is gone. Built in Phase 5. Answered in the walk through, 22 December 2026.
- [x] **A refusal shows on the field, with the draft kept.** - `hazard-writes.test.tsx` saves into a 400 naming the owner and checks both. (Unit 3.) Agreed as built, 22 December 2026.
- [x] **Only a person who may edit asks for the list.** - The form pages return their read-only view before the list is asked for, so a reader never meets the 404. (Unit 3.) Agreed as built, 22 December 2026.
- [x] **Every new story passes the accessibility check in light and dark.** - Eleven stories, run with the `storybook-*` Vitest projects with the two form story files. (Unit 3.) Agreed as built, 22 December 2026.
- [x] **A fresh demo seed names Dr Anita Patel on every hazard and mitigation.** - The YAML's 7 other owners now read `a.patel@`; the commit authors are unchanged. `test_every_hazard_and_mitigation_names_the_demo_account` fails on the old YAML, listing them. An existing demo file was not reseeded. (Unit 4.) Agreed as built, 22 December 2026.
- [x] **The box itself marks a person who has left the team.** - Once the team has loaded, the kept option reads "the address (no longer on the team)", and the note under the label is gone. While the team loads, or if it fails, the box shows the address alone, so nobody is called a leaver by mistake. `ResponsiblePersonField.test.tsx` checks the box and the option. You chose this in the walk through. (Unit 3.) Settled in the walk through, 22 December 2026.
- [x] **The forms keep `main`'s clash choices with the new field.** - Moving onto the latest `main` met its rework of both forms for field clashes. The field sits in the owner's place, the clash label reads "Responsible person", and a new hazard form test from `main` now expects "Choose the person responsible for this hazard.". 1,222 unit tests and 84 story tests passed afterwards. (Unit 3.) Agreed as built, 22 December 2026.
- [x] **`SAFETY.md` keeps both edits to the mitigation section.** - `main` reworded its end to "future mitigations given to members". The sentence now says naming somebody grants nothing, and stays separate from organisational team grants and future mitigations given to members. (Unit 2.) Agreed as built, 22 December 2026.
- [x] **Unit 4's plan ticks now travel in unit 3.** - Folding the plan into unit 3 carried all of it there, so unit 4 now changes only the demo file and its test. (Unit 3.) My call, technical, 22 December 2026.
- [x] **`SAFETY.md` says only CSOs on the file can be named.** - Under TH-001 it now says a mitigation's members are never offered, in place of "until a member role exists". You decided this in `/g`. (Unit 2.) Settled in `/g` before Phase 6 was built, 22 December 2026.
- [x] **The edit pages render again on freshly seeded demo data.** - `./s/seed-demo --force` replaced this worktree's demo file and its Git history, as you allowed. MIT-001's and HAZ-002's edit pages then opened in light and dark at every width. Screenshot 1 is retaken and renamed, since the fresh seed names Dr Anita Patel on every record. (Unit 3.) Settled in `/g` before Phase 7 was built, 22 December 2026.
- [x] **Main's new tests now name someone on the file's team.** - The full Python run found 103 tests from main's mitigation members, narrative and delegation work saving a made-up responsible person, which the save now refuses. Each now names the file's owner or the CSO on its team, and the one hazard log test that needs an owner with marks writes it through storage, as an older record holds it. No check was weakened. (Unit 2.) Fixed in `/publish`, 22 December 2026.
- [x] **The responsible person box no longer redraws on every keystroke.** - The full frontend run timed out two form tests under load. The searchable box was drawn again each time any other field changed, which made a keystroke about half as slow again as on main. The list now keeps one object until it changes, and the box redraws only when its own value or list does. A new test checks the list keeps one object. (Unit 3.) Fixed in `/publish`, 22 December 2026.

### Changes to make

- [x] **Mark a person who has left the team in the box, not under the label.** - From "A person who has left the team is kept and named as having left". The kept option reads "the address (no longer on the team)" once the team has loaded, and the `NO_LONGER_ON_TEAM` note is removed. Built and tested, not yet committed. Retake screenshots 1 to 3, which still show the note. (Unit 3.) Moved to Phase 5, which `/f` builds with `/arpd 3`, 22 December 2026.

### Screenshots

1. Editing MIT-001 in the freshly seeded demo file, naming Dr Anita Patel from the list.

   ![Editing a mitigation, naming Dr Anita Patel](screenshots/2026-12-21-responsible-person-from-team-plan-mitigation-edit-page.png)

2. The new field with a person who has left the team, in light.

   ![The field with a person who has left the team, light](screenshots/2026-12-21-responsible-person-from-team-plan-field-off-team-light.png)

3. The same, in dark.

   ![The field with a person who has left the team, dark](screenshots/2026-12-21-responsible-person-from-team-plan-field-off-team-dark.png)

4. The new field when the list could not load, in light.

   ![The field when the list could not load, light](screenshots/2026-12-21-responsible-person-from-team-plan-field-failed-light.png)

5. The same, in dark.

   ![The field when the list could not load, dark](screenshots/2026-12-21-responsible-person-from-team-plan-field-failed-dark.png)
