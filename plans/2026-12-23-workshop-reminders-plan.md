# Workshop reminders plan

[#62](https://github.com/turva-uk/turva/issues/62), trimmed to what MBPCC needs: the delivery goal on the turva-uk board says a CSO can "receive workshop reminders". The funded scope says Turva does not host or record workshops. Its part is to know when one is due and email the CSO to arrange one, and the workshop's output comes back as hazards in the log. Today Turva sends no reminder, so a file can go from creation to download without anyone being prompted to hold the workshop where hazards are actually found.

The outcome: 30 days after a safety file is created, a scheduled command emails its accountable CSO, or for a file without a team its owner, to arrange a workshop, and again each week until one is recorded. The CSO records the date a workshop was held, and may give a date the next one is due by. Turva then reminds weekly from the day after that date until a later workshop is recorded. The date record is the only new evidence: it is committed to the safety file's Git history like any other change, and holds no attendees, notes or recording. Every send rechecks the person's live access, and a record of each send in the database stops duplicates. Turva creates, schedules, hosts and records nothing else of a workshop, and emails no one else. The candidate and stalled mitigation reminders, the weekly digest and snoozing in #62 are left for later work.

## Open questions

- [x] **What starts the workshop clock, and what resets it?** Turva has no workshop record: `WorkshopInput` in `frontend/src/lib/safety/types.ts` is "Not yet in Turva's API", and `SAFETY.md` ("Retained sign-off, assignment and workshop proposals") says workshop recording is outside funded phase-one scope. The options are:
  - **a)** A date-only "workshop held on" record in Git. The clock runs from the file's creation until one is recorded, then restarts from the latest date held. This changes the scope statement in `SAFETY.md` and `specifications/phase-one-scope.md`, and it answers open question 5 there, "Does the safety case need to evidence that a workshop happened?".
  - **b)** No record. The clock runs from the file's creation, and the only way to quieten it is a snooze.
  - **c)** The clock restarts whenever a hazard is added to the log. This is cheap, but it reads progress into the log, which the issue rules out.

  Recommended: a), with the clock restarting after each recorded workshop. A CSO decides it, because it changes what the safety case records. - a), but not a monthly clock. Turva reminds about the first workshop only, 30 days after the file was created if none is recorded. When recording a workshop, the CSO may give a "next workshop due by" date, and Turva reminds once that date has passed with no later workshop recorded. With no such date, recording a workshop ends workshop reminders. Turva still creates, schedules, hosts and records no workshop, and emails only the file's CSOs. Answered by the CSO in `/g`, 23 December 2026.

- [x] **What starts the unreviewed candidate clock, and what resets it?** Recommended: the clock starts at the commit that stored the extraction. A decision on one candidate does not restart it, so deciding one candidate a fortnight never stops the reminder. It stops once nothing is outstanding by `effective_decisions` in `safety_file/sources/models.py`. A revoked decision makes its item outstanding again, counted from the commit that revoked it. - Out of scope: the plan was trimmed to MBPCC's reminder requirement. Decided by the CSO, 23 December 2026.
- [x] **What is a stalled mitigation, who is told, and does Phase 5 wait for #61?** #61, evidence submission, is still open, so nothing yet marks a mitigation as submitted. Recommended: Phase 5 is built only after #61 merges, and it is left out of the `/f` run if #61 has not merged by then. A delegation is stalled 14 days after it was made, or after the CSO returned the evidence, with no submission since. Its member is told. A submission waiting 14 days for the CSO to verify it tells the file's CSOs. - Out of scope: the plan was trimmed to MBPCC's reminder requirement. Decided by the CSO, 23 December 2026.
- [x] **Who is told about each kind?** Recommended: workshops and candidates go to the file's accountable CSO and collaborators, and a stalled mitigation goes to the member holding it. Each is rechecked live at send time through the shared access services. Nobody is told for being an organisation administrator. - Workshop and candidate reminders go to the file's accountable CSO only, not to collaborators. Who is told about a stalled mitigation is part of that question. Answered by the CSO in `/g`, 23 December 2026.
- [x] **Does an item's first reminder go at once, or wait for the digest?** Recommended: at once, on the first run after the item passes its limit. After that it goes in the weekly digest, sent on Monday at 08:00 UK time. The issue's "invitations still send immediately" is read as organisation invitations and the delegation email, [#386](https://github.com/turva-uk/turva/issues/386), which stay as they are and outside this plan. - At once, as recommended. Answered by the CSO in `/g`, 23 December 2026.
- [x] **How long is a snooze, and whose is it?** Recommended: 14 days, for the person who snoozed only. Another CSO on the same file is still reminded. A snooze can be ended early. It is kept in the database, since it is not evidence. - No separate snooze: "remind me again on", in the next question, does its work for the one reminder left. Decided when the plan was trimmed, 23 December 2026.
- [x] **What does the email say?** Recommended: how many of each kind are waiting and a link to Turva's home page, with no file name, no hazard or mitigation text and no slug. A slug is made from the system's name by `allocate_slug` in `app/safetyfiles/services.py`, so a link to the file would name it. The cost is that the person finds the item after signing in. The alternative names each file, with a link to its page. - Counts for each file, naming the file and linking to its page. It still holds no hazard, mitigation or candidate text. Answered by the CSO in `/g`, 23 December 2026.
- [x] **Does `SAFETY.md` change?** With only the workshop reminder left: an email to someone who has lost access would disclose that a file exists, under TH-005, and a reminder that read as a workshop having happened, or as progress, would be TH-011. Recommended: a paragraph under each, naming the live recheck and the "Handled" wording. A CSO decides which hazards gain a paragraph and whether any new hazard is recorded. - TH-005, for the live recheck, and TH-011, so a reminder or a recorded workshop date never reads as clinical progress. Answered by the CSO in `/g`, 23 December 2026.
- [x] **Which branch?** Recommended: `feature/workshop-reminders`, from an up-to-date `main`, in its own worktree. This plan was written in the `feature/inbox-delegation-notice` worktree and is not committed there. - `feature/workshop-reminders`, as recommended. Answered by the CSO in `/g`, 23 December 2026.
- [x] **How often is a workshop reminder repeated?** - Weekly, until the workshop is recorded. Answered by the CSO in `/g`, 23 December 2026.
- [x] **Which reminders does MBPCC need?** The delivery goal on the turva-uk board names one: "receive workshop reminders". The 14-day candidate and stalled mitigation reminders, the weekly digest and snoozing came from the port decisions in `specifications/quill-port.md`, before the draft agreement. - Workshop reminders only. The rest of #62 stays in the issue for later work. Decided by the CSO, 23 December 2026.
- [x] **Is a workshop reminder ended by a date recorded in Git, or by marking it handled?** The first answer above chose a date-only "workshop held on" record. The port decisions, `specifications/quill-port.md` line 15, rule that out: "no dates/attendees/notes record", and "the CSO can handle or snooze a nudge without claiming a workshop took place". Recommended: **Mark as handled**, with an optional "Remind me again on" date, kept in the database because it is not evidence and claims nothing. It gives the same reminders as the first answer, with no Git record and no change to the scope wording. Phase 2 is written for it. The other choice is the date record, which changes `SAFETY.md` and `specifications/phase-one-scope.md` and adds a safety file commit. - Record the workshop date, as the first answer above chose, and replace the line of the port decisions that rules it out in a new ADR. Phase 2 records it. Answered by the CSO in `/g`, 23 December 2026.
- [x] **Who can record a workshop date?** Each record is a commit attributed to the person who made it. - The accountable CSO only, the same person who gets the reminder. Answered by the CSO in `/g`, 23 December 2026.
- [x] **Do recorded workshop dates appear in the PDF?** - Not now: they show on the safety file's page only, and the PDF export is unchanged. Answered by the CSO in `/g`, 23 December 2026.
- [x] **What happens for a file without a clinical safety team?** A version-1 file, which creating a file still writes, has an owner and no accountable CSO. - Its owner gets the reminders and can record workshop dates. Answered by the CSO in `/g`, 23 December 2026.
- [x] **How is a wrong workshop date put right?** History is never rewritten. - By recording a new entry: the latest recorded entry counts, and the wrong one stays in the file's history. Answered by the CSO in `/g`, 23 December 2026.
- [x] **What does a deployment do with a reminder run already under way?** Suspending the CronJob stops new runs only, and `s/deployment/apply-test` stops only `frontend` and `web` before migrating. - Fix it in this branch: the deploy asks the run to stop, and the reminders it did not reach are sent by the next hourly run. It never kills the run: if the run does not stop, the deploy waits for it. Decided by the CSO, 23 December 2026.
- [x] **Does the deployment stop the malware scanner check the same way?** - Yes: ask it to stop, and never kill it. Decided by the CSO, 23 December 2026.

## Before running /f

- [x] Create `feature/workshop-reminders` from an up-to-date `main` in its own worktree, and move this plan there. Created in the turva-3 worktree from `main` at `d4d485b3`, 23 December 2026.
- [x] Wait for the turva-4 email branch, `feature/email-smtp-when-set`, to merge into `main` first. It changes how Turva chooses between SMTP and printing email to the log, which the `--as-of` check in Phase 2 and every send rely on. Merged as #410 on 23 December 2026, and this branch's work moved onto `main` at `fd255242`.

## Phase 1: recording a workshop

Built before the reminders, though planned after them: the reminders read the dates this phase records, so it lands first, as unit 1, and is safe on `main` on its own. Reordered when landing, 23 December 2026.

- [x] **Write ADR 0019, "Workshop dates are recorded"**, in `specifications/adr/`, and list it in `specifications/adr/index.md`. It records the CSO's decision of 23 December 2026: a safety file records the date each workshop was held, and optionally when the next is due, so Turva knows when to remind. It still records no attendees, notes or recording, and hosts nothing. It replaces the "no dates" part of the workshop line in the port decisions, `specifications/quill-port.md` line 15, which is left as it is, as ADR 0015 did for its line. Update the workshop paragraph in `specifications/phase-one-scope.md` and the "Retained sign-off, assignment and workshop proposals" paragraph in `SAFETY.md` to match, and answer open question 5 in the scope document with a link to the ADR.

- [x] **Add `.turva/workshops.yaml`** to `specifications/safety-file-layout.md`, for version-1 and version-2 files alike. It contains exactly `workshops`, a list, oldest first. Each entry has exactly `held_on`, a date; `next_due_by`, a date after `held_on`, or `null`; `recorded_by`, with exactly `user_id`, `name` and `email`; and `recorded_at`, an ISO 8601 date and time with its zone. An entry is never changed or removed. A wrong one is put right by recording another, and the latest recorded entry is the one that counts. The file is written by the server, so its names and times come from the acting account and the server's clock. Add `Repository.workshops()` and `record_workshop()` in `safety_file/`, with no web framework imports, written inside `repository.edit()` with `expected_head` and an explicit author. **This is a commit to a safety file's Git history**, so `/f` stops and asks before committing this unit.

- [x] **Add `GET` and `POST` on `safety-files/<slug>/workshops/`**, through a service. `GET` answers the latest entry, every entry, whether the reader may record one and the version read. When the next reminder is due is left out: the card does not show it. `POST` records an entry, with `expected_head`, and refuses a `held_on` in the future or a `next_due_by` on or before `held_on`. Recording is for the accountable CSO, or for a version-1 file its owner, by the same check as sending. Reading is for anyone who `can_read` the file. Someone who cannot read it gets 404, so the route never says it exists, and any other reader who tries to record gets 403. `POST` is protected by CSRF.

- [x] **Add a `WorkshopCard` Storybook component** in `frontend/src/components/safety/`, with stories in light and dark and an `.mdx` guide. It shows "Last workshop held on" and the date, or that none is recorded, and "Next due by" and the date when one is set. For the person who can record, it offers **Record a workshop**, which opens a `FormModal` with the date held and an optional "Next workshop due by" date. A stale save keeps what was typed and says so under the modal's title, as `FormModal` does for every failure. A failed read of the workshops shows the card with the error in red and no button, so it never reads as none recorded. It follows the 19px, colour and version-reference rules in `AGENTS.md`. Show it on `SafetyFileDetailPage`. The `WorkshopForm` component that exists on `main` collects attendees, hazards and notes, which this record leaves out, so it is not used here.

- [x] **Tests**: the storage tests in `safety_file/tests/` for the new file, including a stale `expected_head` refused, a version-1 and a version-2 file, unsupported fields refused, and the commit's author; a future `held_on`, and a due-by on or before it, are refused; a collaborator gets 403 when recording and can read, and someone outside the file gets 404; the card's own tests, and an axe check in its stories; `SafetyFileDetailPage.test.tsx` offers **Record a workshop** to the accountable CSO only. Run `./s/test safety_file -k workshop`, `./s/test app/api/tests/test_workshops.py` and `npx vitest run src/components/safety/WorkshopCard.test.tsx src/pages/SafetyFileDetailPage.test.tsx`.

## Phase 2: the workshop reminder email

- [x] **Add an installed app, `app/reminders/`**, with its own models and migration in this phase. `ReminderSent` records one send: `user` (deleted with the account), `safety_file` (deleted with the file), `kind` (a `TextChoices` with one value, `workshop`, so later reminder kinds from #62 fit without a new table), `due_from` (the moment this run of reminders became due), `number` (0 for the first send, then 1, 2 and so on, one a week), `claimed_at` and `sent_at`, which is empty until the email has gone. A unique constraint on user, file, kind, `due_from` and `number` is the duplicate-send protection. Like `DelegationSeen`, it has no link to any index table, and `reindex_safety_files` leaves it alone.

- [x] **Work out when a workshop reminder is due**, in `app/reminders/workshop.py`, from the latest workshop recorded. With none, it is due 30 days after the file was created, taken from the file's first commit through a new `repository.first_commit()`, not `SafetyFile.created_at`, which a rebuilt index would reset. With one that has `next_due_by`, a new run of reminders is due from the day after that date, with sends numbered from 0. With one that has no `next_due_by`, no reminder is ever due again, until another entry is recorded. Send `number` n is due 7 times n days after `due_from`. The file is read through `repository.snapshot()` and nothing is written to Git, so sending never touches the audit trail and keeps ADR 0008's single-writer rule.

- [x] **Recheck the person at send time.** For a file with a team, the reminder goes to the person named `accountable` in `.turva/team.yaml`, as the file is read in that run, who must still hold the live appointment `named_membership` in `app/safetyfiles/access.py` checks. For a version-1 file, it goes to the file's owner. Either way they must pass `can_edit`, with an active account and a verified email. Otherwise nothing is sent and nothing is recorded, so access that comes back later starts afresh. A new accountable CSO gets the next send due. No reminder is decided from organisation text, administrator status or old ownership of a team file.

- [x] **Claim, then send.** A send first commits its `ReminderSent` row with `claimed_at` set, then sends, then sets `sent_at`. A send that raises clears its claim, so the next run tries again. If the process dies between claiming and sending, the row stays claimed with no `sent_at`. The command then reports any such row over an hour old and exits non-zero, so a lost reminder shows in the job's status and is never sent twice.

- [x] **Write the email** in `app/reminders/emails.py`, as plain text, with a subject of "Time to arrange a clinical safety workshop". It names the safety file, links to its page under `FRONTEND_BASE_URL`, the address page links in emails already use, and says that Turva does not hold workshops, that the hazards the workshop finds go in the hazard log, and that the reminders stop once the workshop's date is recorded on the file's page. It holds no hazard or mitigation text. It never says a workshop is overdue by any standard, or that anything has been checked.

- [x] **Add `./s/manage send_reminders`**, in `app/reminders/management/commands/`. It goes through every safety file, sends each reminder that is due, and prints how many it sent, skipped and could not send. `--as-of <ISO date and time>` runs it as though it were that moment, so the timing can be tried at once through console mail. It is refused unless `DEBUG` is on and email is printed to the log, by whatever setting the turva-4 email branch lands. Built to read `MAILERS["default"]["BACKEND"]`, allowing only the console and in-memory backends, by the names #410 gave them in `app/config/settings.py`. A new setting, `REMINDERS_ENABLED`, defaults to off: with it off, the command says so and sends nothing. That keeps this phase safe on `main`, before a CSO has seen the email.

- [x] **Schedule it.** In `docker-compose.yml`, add a `reminders` service in a `reminders` profile, from `web`'s image, with the safety files mounted, running the command every hour, as `scanner-watch` runs `check_scanner`. The mount can be written to, not read-only: even a read takes the repository's shared lock in `.git/turva.lock`, which opens the file for writing, and the command still writes nothing to Git. Built, with three tests in `app/config/tests/test_compose.py`, 23 December 2026. Add `helm/turva/templates/reminders.yaml`, an hourly CronJob with `concurrencyPolicy: Forbid`, suspended while `serving` is false or `reminders.enabled` is false, with the evidence volume because it reads safety files, and extend the chart's tests. Built once #410 merged, 23 December 2026: it runs at seven minutes past each hour, with a 10-minute limit, and reads the SMTP keys #410 put in `turva-runtime`, so it needs no new keys. `reminders.enabled` also sets `REMINDERS_ENABLED` in the web ConfigMap, and the database's network policy lets the job in. `s/checks/helm-chart` checks it in every phase, with reminders off and on. A deployment suspends it, but `s/deployment/apply-test` stops only `frontend` and `web` before migrating, so a run already under way is not waited for. Phase 3 closes that gap.

- [x] **Document it** in a new `docs/docs/reminders.md`: what is reminded, after how long, who is told, what the email says and how to try it with `--as-of`. Link it from the docs navigation, and add any new words to the cspell config. It also says how a workshop is recorded, from Phase 1.

- [x] **Update `SAFETY.md`**: a paragraph under TH-005, that each send rechecks the person's live access, so no email reaches someone who has lost it, and one under TH-011, that a reminder never says a workshop is overdue, held or that anything has been checked. Built as the second paragraph of the "Workshop dates and reminders" section Phase 1 adds.

- [x] **Tests**, in `app/reminders/tests/`, with the in-memory mail backend:
  - a file 29 days old sends nothing, and 30 days old sends one email to the accountable CSO;
  - a version-1 file's owner gets it;
  - a collaborator, a member and an organisation administrator are sent nothing;
  - a second run sends nothing, and a run 7 days later sends the next;
  - an accountable CSO whose appointment ended, or who left the organisation, is sent nothing;
  - after the accountable CSO changes, the new one gets the next send;
  - the email names the file and links to its page, and holds no hazard text;
  - the clock comes from the first commit, and survives `reindex_safety_files`;
  - a send that raises leaves no claim, and the next run sends;
  - a claim left an hour without `sent_at` makes the command fail and is not resent;
  - `--as-of` is refused with `DEBUG` off, and when email goes by SMTP;
  - with `REMINDERS_ENABLED` off, nothing is sent;
  - no workshop recorded still reminds at 30 days, recording one with no due-by date stops every later send, and with a due-by date nothing is sent until the day after, then sends start from 0;
  - a later entry with an earlier `held_on` still counts as the latest;
  - `first_commit()` is the commit that created the file, in `safety_file/tests/`.

  Run `./s/test -k reminders` and `./s/test safety_file -k first_commit`, with the stack started by `./s/up -d`. Built as 20 tests in `app/reminders/tests/test_sending.py`.

## Phase 3: a deployment waits for scheduled runs

A deployment suspends the reminders and scanner-watch CronJobs, but a run already under way keeps going while `s/deployment/apply-test` migrates the database. The CSO decided to close the gap here: ask each run to stop, never kill it, and wait.

- [ ] **Let a reminder run stop between files.** `send_reminders` handles `SIGTERM` by setting a flag, and `send_due_reminders` in `app/reminders/sending.py` checks it before each safety file. A send under way, from its claim through the email to `sent_at`, always finishes, so a stop never leaves a claim behind. The files it did not reach are still due, and the next hourly run sends them. The command prints that it stopped early and how many it sent, and exits 0: nothing was lost. The command runs as the container's first process, which ignores a signal it has no handler for, so the handler is what lets it stop at all.
- [ ] **Leave `check_scanner` as it is.** It does one check and at most one email, within `CLAMD_TIMEOUT`, so finishing is its stop. With no handler, it ignores the signal and the deploy waits for it.
- [ ] **Ask and wait in `s/deployment/apply-test`**, in a new `stop_scheduled_runs` function. For each of `turva-reminders` and `turva-scanner-watch`, it finds the pods not yet Succeeded or Failed by their `app` label. It sends each running one `SIGTERM` through `k3s kubectl exec`, to process 1 with Python's `os.kill`, never `kubectl delete`, which would kill it after the grace period. Then it waits until none is left running, for up to 11 minutes, longer than either job's own `activeDeadlineSeconds`. If one is still running then, the deploy fails before anything is migrated and says to inspect it, as an interrupted migration does. It runs twice: after `frontend` and `web` stop and before the first `helm upgrade`, and again after that upgrade has suspended the CronJobs and before the migration, to catch a run that started in between. Neither call patches the CronJobs, so Helm stays the only writer of their fields.
- [ ] **This changes a root-installed control.** The controls hash covers `apply-test`, so after this merges an administrator runs `just test-host-install` on the test server, or every deployment refuses with "Nothing was stopped". The pull request says so under its open risks.
- [ ] **Docs**: replace the gap's note in `docs/docs/reminders.md` and the "Workshop reminders" section of `docs/docs/test-deployment.md` with what a deployment now does.
- [ ] **Tests**: in `app/reminders/tests/test_sending.py`, a flag set before the second file sends the first and leaves the second due; a run after it sends the second; a flag set during a send still marks that send sent. A command test sends itself `SIGTERM` through a patched send and checks the message and exit status. In `s/tests/deploy-test.bats`, with the `k3s` stub answering pod lists from a variable: a running reminders pod gets the `exec` signal, no `delete` of a pod is ever logged, the deploy waits and then migrates; a pod that never stops fails the deploy before `migrate=true`, with the wait shortened by a test-only variable; no running pod sends no signal. Prove the negative assertions can fail. Run `./s/test -k reminders` and `bats s/tests/deploy-test.bats`.
- [ ] **`SAFETY.md`** needs no change: the stop is operational, and no hazard's controls change. Say so in the commit.

## Human walk through

On `feature/workshop-reminders`, with the stack up by `./s/up -d`, the demo seeded by `./s/seed-demo`, `REMINDERS_ENABLED=true` in `app/.env` and `web` recreated, signed in as the demo CSO, who is BP@Home's accountable CSO. The dates are relative to the day the demo file was created. About 10 minutes.

1. [ ] Run `./s/manage send_reminders --as-of <29 days after>T09:00`. It says nothing was sent.
2. [ ] Run it for 31 days after. The terminal prints one email to the demo CSO. It names BP@Home, links to its page, asks them to arrange a workshop and says Turva does not hold it. It holds no hazard text.
3. [ ] Run the same command again. Nothing is sent. Run it for 38 days after: the next reminder is printed.
4. [ ] Open BP@Home's page. The workshop card says no workshop is recorded. Click **Record a workshop**, enter today as the date held and a week from today as the next due by, and save. The card shows both dates.
5. [ ] Run the command for 3 days from today: nothing is sent. Run it for 8 days from today: a reminder is printed.
6. [ ] Record another workshop, held today, with no due-by date. The card shows it. Run the command for 60 days from today: nothing is sent.
7. [ ] Click **Record a workshop** again, enter today as the date held and yesterday as the next due by, and save. The modal says the due-by date must be after the date held, and keeps both dates as typed.
8. [ ] Set `REMINDERS_ENABLED=false`, recreate `web` and run the command. It says reminders are off and sends nothing.

## Decisions

- **Only the workshop reminder is built now.** It is the one reminder MBPCC's delivery goal names. The rest of #62 stays open in the issue, and the `kind` field leaves room for it without a new table.
- **Workshop dates are evidence, and sends are not.** A recorded workshop is part of how the safety case's hazards were found, so it goes in Git, attributed and append-only. Who was emailed and when is not about the safety case, so it lives in the database, as `DelegationSeen` does. Losing it only means a reminder might be sent again.
- **Claim, then send, so a duplicate is never sent.** The other order, sending first and recording after, as `check_scanner` does, retries a crashed send but can email twice. Here a crash leaves a claim the command reports and fails on, so a lost reminder shows in the job's status.
- **A deployment asks scheduled runs to stop, and never kills them.** Killing a run in the middle of an email would leave a claim with no answer, and the reminder would never be sent. Asking lets the run finish the email it is on, and the hourly schedule picks up the rest. The cost is that a deployment can wait up to 11 minutes for a slow run.
- **One hourly command decides what is due.** A missed run catches up, and `--as-of` tries any timing through console mail without waiting for it. The same command runs from Docker Compose and Helm.

## Debrief

Built on `feature/workshop-reminders`, units 1 and 2.

### Your call

- [ ] **`SAFETY.md` gains a "Workshop dates" section.** - It sits under TH-005, for who may record and read the dates, and TH-011, for a date claiming nothing about the hazard log. A CSO decides it. (Unit 1.)
- [ ] **No limit on how far apart the dates may be.** - `held_on` can be 1900 and `next_due_by` 9999. A typo of 2062 for 2026 in the due date would stop reminders for 36 years. The "not in the future" rule is checked by the API only, so a commit made by hand with a future date still validates. The other choice is a limit, such as a due date at most 2 years after the workshop. My reading: the plan set no limit. (Unit 1.)

- [ ] **A claim left without its email fails every later run.** - When a run dies between claiming a reminder and sending it, the command reports that claim and fails, every hour, until someone acts. Nothing yet says how to clear it, or whether the lost reminder should then go. The other choice is a recipe that releases a claim, so the next run sends it. (Unit 2.)
- [ ] **A file with nobody to remind is skipped quietly.** - When a team file's accountable CSO loses their appointment, no reminder goes, which TH-005 needs. But the job stays green and counts it with "already sent", so nobody learns the file has stopped being reminded. The other choice is to name such files in the command's output, still emailing nobody else. (Unit 2.)

### Worth a second look

- [ ] **You chose that the latest recorded entry counts.** - That is how a wrong date is put right. The cost: recording an older workshop afterwards, with no due date, becomes the latest and stops every reminder. The other choice is that the entry with the latest `held_on` counts, with a correction recorded as a new entry for the same day. (Unit 1.)

### Open risks

- [ ] **The recorder's name is not checked against Git.** - `_validate_workshops` in `safety_file/repository.py` checks that entries only append, but not that `recorded_by` matches the commit's author. Turva's own writes always match. A commit made by hand could name someone else, and the card would show it. (Unit 1.)
- [ ] **An unknown failure after a save says "Nothing was saved".** - If the reply to a successful save cannot be read, the shared `apiFailure` message is shown, although the commit was made. Trying again gets a conflict, so nothing is recorded twice. (Unit 1.)
- [ ] **The Workshops card vanishes for a moment after recording.** - The overview reloads at the new version and the card waits for its own read. (Unit 1.)
- [ ] **Some mail server failures could send a reminder twice.** - If the server accepts the email and then fails on its closing reply, `send_mail` raises, the claim is cleared and the next run sends it again. The docs say each reminder is sent once. (Unit 2.)
- [ ] **An unexpected error stops the whole run.** - An error other than a mail or file error, such as a database error, stops the run with its claim left behind. The files after it in the run wait until the next hour. (Unit 2.)
- [ ] **The Compose `reminders` profile was not started for real.** - Its service definition is tested, and the command was run by hand. (Unit 2.)
- [ ] **The card's time-zone test runs in London's zone only.** - The card passed its tests under `TZ=America/Los_Angeles` when run by hand, but the suite does not run it there. (Unit 1.)

### Settled

- [ ] **Recording lands first, as unit 1, and the reminders second.** - You chose this when `/f` started. (Unit 1.)
- [ ] **Recording a workshop commits to the safety file's history.** - You agreed before unit 1 was committed. (Unit 1.)
- [ ] **Only the accountable CSO, or a version-1 file's owner, records.** - A collaborator gets 403, and someone who cannot read the file gets 404. (Unit 1.)
- [ ] **A wrong date is put right by recording another.** (Unit 1.)
- [ ] **The PDF export is unchanged.** (Unit 1.)
- [ ] **Review fix: the card's read error now sits inside the card.** - It was drawn below the card's border, seen in the render. (Unit 1.)
- [ ] **Review fix: recording looks the file up with `visible_file()`**, as the confidentiality route does, so a CSO whose team record cannot be read is told why. No test of its own. (Unit 1.)
- [ ] **Review fix: ADR 0019 now says anyone who can read the file can read the dates.** - It said collaborators and members, which the route never did. (Unit 1.)
- [ ] **Review addition: `TestWhoMayRecord` in `app/api/tests/test_workshops.py`.** - It pins that an ended appointment, leaving the organisation, an inactive or unverified account and a deactivated version-1 owner may not record. Shown failing with the appointment check taken out. (Unit 1.)

- [ ] **Only the workshop reminder is built.** - The rest of #62 stays in the issue, as you chose. (Unit 2.)
- [ ] **Reminders go to the accountable CSO only, weekly, and the first at once.** - You chose these in `/g`. (Unit 2.)
- [ ] **Reminders are off until turned on.** - `REMINDERS_ENABLED` in Compose and `reminders.enabled` in the Helm chart both default to false. (Unit 2.)
- [ ] **Review fix: an SMTP send gives up after 30 seconds.** - Django's SMTP backend had no time limit, so a stalled mail server could hold a run for ever. This covers every email Turva sends. `test_smtp_defaults_to_port_587_with_tls` failed before it. (Unit 2.)
- [ ] **Review fix: the chart check now checks the job's command and its 10-minute limit.** - Shown failing on a copy of the chart with each one changed. (Unit 2.)
- [ ] **Review addition: a file that cannot be read is reported, and the others are still sent.** - `test_a_file_that_cannot_be_read_is_reported_and_the_others_are_still_sent`. (Unit 2.)

### Screenshots

1\. BP@Home's overview, with the new Workshops card beside Supplier documents.

![The overview with the Workshops card](screenshots/2026-12-23-workshop-reminders-plan-overview.png)

### New Storybook components

#### WorkshopCard

2\. No workshop recorded yet, in light mode.

![None recorded, light](screenshots/2026-12-23-workshop-reminders-plan-card-none-recorded-light.png)

3\. No workshop recorded yet, in dark mode.

![None recorded, dark](screenshots/2026-12-23-workshop-reminders-plan-card-none-recorded-dark.png)

4\. A workshop recorded, with the next due by date, in light mode.

![Recorded, light](screenshots/2026-12-23-workshop-reminders-plan-card-recorded-light.png)

5\. A workshop recorded, with the next due by date, in dark mode.

![Recorded, dark](screenshots/2026-12-23-workshop-reminders-plan-card-recorded-dark.png)

6\. Recording one, with the date picker open, in light mode.

![Recording one, light](screenshots/2026-12-23-workshop-reminders-plan-card-recording-one-light.png)

7\. Recording one, with the date picker open, in dark mode.

![Recording one, dark](screenshots/2026-12-23-workshop-reminders-plan-card-recording-one-dark.png)

8\. The workshops could not be read, in light mode.

![Could not be read, light](screenshots/2026-12-23-workshop-reminders-plan-card-could-not-be-read-light.png)

9\. The workshops could not be read, in dark mode.

![Could not be read, dark](screenshots/2026-12-23-workshop-reminders-plan-card-could-not-be-read-dark.png)
