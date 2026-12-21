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

- [ ] **Add `check_responsible(safety_file, repository, owner, recorded)` to `access.py`.** It does nothing when `owner` matches `recorded`, the value already saved, ignoring case and surrounding spaces. That case is an existing owner left unchanged, even if they have since left the team. Otherwise it raises `ResponsiblePersonRefused`, a subclass of `safety_file.errors.ValidationError`, unless `owner` matches someone in `responsible_people`. The message is "Choose someone on this file's clinical safety team." A misspelt address fails the same way as a real address outside the team, so the message never says which one it was.
- [ ] **Call it inside the lock in all three save paths**, after `edit_evidence` has checked the opened version, so the team it reads is the one the save commits against:
  - `save_hazard`, `app/safetyfiles/services.py:177`, with `recorded` set to the current hazard's owner on an edit and `None` on a create. Skip the check when a PATCH leaves `owner` out.
  - `save_mitigation`, `services.py:240`, in the same way.
  - the supplier promotion, `app/safetyfiles/sources.py:503`, where the hazard is always new, so `recorded` is `None`.
- [ ] **Show the refusal where each form shows its errors.** `write_hazard` and `_write_mitigation` in `app/api/views.py` (lines 490 and 528) catch `ResponsiblePersonRefused` before the general `ValidationError`, and return `{"owner": [message]}` with a 400, so the hazard and mitigation forms show it on the field. The supplier promotion needs no change here: `SourceRouteView.handle_exception` (`app/api/sources.py:203`) already returns any `ValidationError` as `non_field_errors`, and `ExtractionPages.tsx` (around line 958) shows that in its "Hazard not added" message under the title, keeping the draft. Its `HazardForm` is given no field errors. Once Phase 3 offers only the team, this refusal only happens when someone leaves the team while the form is open, so a page message is enough. The serializers keep `EmailField()` and make no team check: the check runs under the lock alone (open question 3).
- [ ] **Bring the existing tests onto the team.** Each test that saves an owner now uses someone the file lets choose: `VALUES["owner"]` in `app/api/tests/test_hazard_writes.py:23` becomes the file owner's address, and the same goes for the shared helpers in `test_mitigation_writes.py`, `test_supplier_decisions.py`, `test_organisations.py` and `test_safety_files.py`. `test_pdf_export.py` and `safetyfiles/tests/test_views.py` write through the storage layer, so they should need no change. Confirm that while building.
- [ ] **Add the tests the issue asks for**, for hazards, mitigations and the promotion each:
  - a team member is accepted, and the stored address is the one chosen;
  - an address outside the team is refused, on the owner field for hazards and mitigations and in `non_field_errors` for the promotion, and nothing is committed (the head does not move);
  - a misspelt version of a team member's address is refused the same way;
  - an existing owner who has left the team is kept, and a save that changes another field still succeeds;
  - changing that kept owner to another off-team address is refused;
  - a team member removed while a form is open is refused at save, because the check runs under the lock.
    Run: `./s/test -k "hazard_writes or mitigation_writes or supplier_decisions or responsible"`.
- [ ] **Record the control in `SAFETY.md`** in the same commit, under TH-001 (open question 6), with the 15 December 2026 decision. Lines 305 and 311 now call responsibility "recorded text". They become: responsibility is chosen from the file's current team and checked under the lock, and it still grants no access and sends no invitation. The commit message names the hazard. This changes how responsibility is recorded on safety evidence, which the Clinical Safety Officer judges.

## Phase 3: The forms offer the team

- [ ] **Add the API call and types**: `ResponsiblePerson` and `ResponsiblePeopleResponse` in `frontend/src/api/types.ts`, and a `getResponsiblePeople(slug)` function beside the other safety-file calls. It uses a type guard on the response, not `as`.
- [ ] **Add `ResponsiblePersonField` in `frontend/src/components/safety/`**, built on `SelectField` (`frontend/src/components/form/SelectField.tsx`), searchable, labelled "Responsible person". Each option reads "Name (email address)", and its value is the email address. The description stays "This records responsibility. It does not invite anyone or grant access." It loads the list itself from the file's slug, so all three forms get it without changes to their pages. While the list loads, the field says so. If the list fails to load, the reason shows in red under the field with `ErrorMessage`, and the field stays empty, because an error about one part of a page stays with that part. When the recorded owner is not on the list, it is kept as the selected option, shown as the bare address, and a note under the field says "This person is no longer on the clinical safety team. Choose someone who is." The note uses the foundation text colour and is at least 19px. A sibling `ResponsiblePersonField.mdx` explains the unchanged-owner rule.
- [ ] **Use it in both forms.** `HazardForm.tsx:539` and `MitigationForm.tsx:337` replace their `TextField` with `ResponsiblePersonField`, keeping `fieldErrors["owner"]`, so the server's refusal from Phase 2 shows on the field. The supplier page's "Add it to the hazard log" reuses `HazardForm` (`ExtractionPages.tsx:52`), so it changes with it. The client-side "Give the email address of the hazard's owner." check (`HazardForm.tsx:453`) becomes "Choose the person responsible for this hazard.", and the mitigation form's becomes the same for a mitigation. The read-only views label the field "Responsible person" too: `HazardForm.tsx:341` currently says "Owner's email", and `MitigationForm.tsx:204` says "Responsible email address".
- [ ] **Stories and tests.**
  - `ResponsiblePersonField.stories.tsx` shows: loaded, loading, failed to load, an owner no longer on the team, and a server refusal. Each passes the accessibility check in light and dark.
  - `ResponsiblePersonField.test.tsx` covers choosing a person, the note for an old owner, and the load failure.
  - `HazardForm.test.tsx`, `MitigationForm.test.tsx`, `ExtractionPages.test.tsx` and `SafetyPresentation.integrity.test.tsx` swap typing an address for choosing a person.
  - The end-to-end user stories `cso-adds-a-hazard`, `cso-adds-a-mitigation` and `cso-adds-the-suppliers-dcb0129` (`frontend/e2e/user-stories/`) choose the person from the list.
    Run: `npx vitest run src/components/safety src/pages/ExtractionPages.test.tsx`, in `frontend/`.

## Phase 4: The demo file's owners

- [ ] **Make the demo account own every demo record** (open question 4). The demo account is Dr Anita Patel, `a.patel@riverbank.example.nhs.uk` (`demo/riverbank-bp-at-home.yaml:28`), and the demo file has no team, so she is the only person the list offers there. In the YAML, every hazard and mitigation `owner` that names `j.okafor@` or `s.whitlock@riverbank.example.nhs.uk` becomes `a.patel@riverbank.example.nhs.uk`. The commit authors in the YAML stay as they are: they record who wrote each artefact, not who is responsible for it. `demo/README.md` does not name the owners, so it stays as it is. Add a test to `app/safetyfiles/tests/test_seed_demo.py` that every seeded hazard and mitigation names `CSO_EMAIL` as its owner, so a later edit to the YAML cannot bring back an owner the list cannot offer. Run: `./s/test -k seed_demo`. This changes only what a fresh seed builds: an existing demo safety file is never reset or reseeded without asking.

## Human walk through

On the plan's branch, with the stack up (`./s/up -d`), signed in as the demo account (Dr Anita Patel) at `http://<worktree>.localhost:<port>`. Use demo data seeded before this branch and do not reseed it, so its records still name the old Riverbank addresses. About 10 minutes.

1. [ ] Open BP@Home, then **Hazards**, then **Add hazard**. The "Responsible person" field is a list, not a text box. It offers one person, "Dr Anita Patel (`a.patel@riverbank.example.nhs.uk`)", because BP@Home has no clinical safety team and she is its owner.
2. [ ] Choose a person, fill in the rest of the form and save. The hazard's page names that person as responsible.
3. [ ] Open a mitigation's edit page. The same list is there, and saving with Dr Anita Patel chosen works.
4. [ ] Edit a demo hazard whose responsible person is `j.okafor@riverbank.example.nhs.uk`. The field keeps that address and says the person is no longer on the clinical safety team. Change only the title and save. The save succeeds and the hazard's page still names `j.okafor@`.
5. [ ] Edit the same hazard again and choose Dr Anita Patel. Save. The note has gone, and the hazard's page names her.
6. [ ] On a supplier document, choose **Add it to the hazard log** for an item. The hazard form there offers the same list.

## Decisions

- **The check that decides runs under the repository lock, not only at the edge.** A team change and a hazard save can overlap. Only inside `edit_evidence` are the team and the record read at the version being committed, which [ADR 0004](../specifications/adr/0004-serialised-safety-file-saves.md) already requires for every other judgement in a save.
- **A misspelt address and a real address outside the team get the same refusal.** Saying "no such account" would let anyone who can edit a file test which addresses hold accounts. `responsible_name` already avoids that.
- **An old owner is kept, never cleared.** Clearing them would change safety evidence nobody chose to change. The form says they have left and offers the list instead, so a person decides.
- **The list is its own route, not part of the team page's response.** The team page shows the Git record, including people no longer appointed, to any reader. The list must show only live appointments, and only to people who may edit the file.

## Debrief

Built on `feature/responsible-person-chosen-from-the-team`, unit 1.

### Your call

- [ ] **A signed-out visitor gets a 403, not the 404 the plan said.** - `ResponsiblePeopleView` uses the `IsVerified` permission every private route has, so DRF refuses a signed-out request before the view runs. The 403 still names nobody. Keeping one rule for every private route seemed better than a special case. My reading. (Unit 1.)

### Settled

- [ ] **`GET /api/v1/safety-files/<slug>/responsible-people/` lists the live team.** - The accountable CSO comes first, then collaborators by name. A legacy file lists its owner alone. (Unit 1.)
- [ ] **Only somebody who may edit the file gets the list.** - A public-file reader and an organisation administrator with no grant get a 404. (Unit 1.)
- [ ] **The tests catch the appointment check being taken out.** - With the `named_membership` filter removed, two tests in `test_responsible_people.py` fail. (Unit 1.)
