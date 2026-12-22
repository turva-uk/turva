# Inbox delegation notice plan

[#385](https://github.com/turva-uk/turva/issues/385), part of [#366](https://github.com/turva-uk/turva/issues/366): when a CSO delegates a mitigation to a member, nothing tells the member. Pull request [#361](https://github.com/turva-uk/turva/pull/361) lists a person's delegated mitigations on the inbox page, but the envelope in the top ribbon shows no count, and nothing marks a delegation as new. A delegated mitigation nobody notices is a control nobody is working on. The CSO believes the work is with someone, and that person does not know it is theirs.

The outcome: the envelope shows how many delegations the signed-in person has not yet opened, and its screen reader name says so. The inbox marks those delegations as new, and opening one marks it as seen. A removed delegation leaves the count and the inbox at once. Whether a delegation is seen is a per-person record in the database, not safety evidence, so it stays out of the safety file's Git history. This is one pull request. The email that tells a member who is away is [#386](https://github.com/turva-uk/turva/issues/386), in `plans/2026-12-22-delegation-email-plan.md`, built once this has merged.

## Open questions

- [x] **What does this branch start from?** #361 is still a draft and holds everything this builds on: `IndexedDelegation`, `MitigationsGivenToMeView`, `MemberMitigationPage` and ADR 0016. Either wait for #361 to merge and branch `feature/inbox-delegation-notice` from `main`, or branch from #361's head now and rebase onto `main` once it merges. Building on it now means this pull request shows #361's commits until then. - Wait: #361 is due to merge shortly, so branch `feature/inbox-delegation-notice` from `main` once it has. Answered in `/g`, 22 December 2026.
- [x] **Does the count come from the file or from the index?** Recommended: from the file. The count is the length of the same list the inbox shows, after each delegation is confirmed against its file through `member_mitigations`. Counting `IndexedDelegation` rows alone is cheaper, but ADR 0016 says the index grants nothing, and a stale row would show work that is not there. - From the file, the same confirmed list the inbox shows. Answered in `/g`, 22 December 2026.
- [x] **Which opening marks a delegation as seen?** Recommended: any time its member opens the member's page for that mitigation, whether from the inbox, the email's link or a bookmark. Only the member's own opening counts. A CSO or administrator reading the mitigation marks nothing. - Any opening of the member's page by the member. Answered in `/g`, 22 December 2026.
- [x] **Does `SAFETY.md` change?** Telling a member about their work is a control against a delegated mitigation going unworked, and an email puts a mitigation ID and a file name in a mailbox outside Turva. A CSO decides whether either is a new control or hazard, or whether the pull request states why no change is needed. - Add a TH-006 paragraph recording the count, the seen marks and the email as a notice that grants nothing; TH-006 stays open. Answered in `/g`, 22 December 2026. Since the split, this plan records the count and the seen marks, and the email's plan records the email.

- [x] **What takes something off the envelope's count?** - It depends on the kind of thing. The inbox will hold both notices and tasks. A task, such as returning evidence for a mitigation (#61), counts until it is done. A notice, such as "a mitigation has been delegated to you", counts only until it is opened. So the inbox is built from sources, each saying which kind it is, and the delegation notice is the first. Answered in `/g`, 22 December 2026.

- [x] **Does the count refresh while a page is left open?** - Yes: every 60 seconds while the tab is visible, at once when the tab comes back into view, on each page change and when a page says it has dealt with something. Nothing is asked while the tab is hidden. Answered in `/g`, 22 December 2026.

- [x] **Does the email belong in this plan?** - No. The work was split so each pull request stays small enough to review: this plan is the inbox count and seen marks (#385), and the email is #386, with its own plan, `plans/2026-12-22-delegation-email-plan.md`. The email's four answered questions moved there with it. Decided 22 December 2026.

- [x] **Does the CSO's Delegation table show whether the member has opened it?** - Not in this pull request, to keep #385 small. It can be raised as its own issue later. Answered in `/g`, 22 December 2026.

- [x] **What does the "New" badge look like, and where does it sit?** - A new `NewBadge` Storybook component in the `info` colour, the primary blue, placed after the mitigation's name in the Mitigation column. Answered in `/g`, 22 December 2026.

- [x] **What order does the inbox list in?** - New delegations first, then by safety file as today. Answered in `/g`, 22 December 2026.

- [x] **Should the member see the Delegation ask?** - Yes, on their page for the mitigation, from their own active delegation behind the same check: Phase 6. Answered in the walk through, 22 December 2026.

- [x] **Should the mitigation pages keep the two reminder sentences?** - No: removed from both the CSO's page and the member's page, with the controls they describe unchanged: Phase 7. Answered in the walk through, 22 December 2026.

## Before running /f

- [x] Merge #361 into `main`, then start `/f` from an up-to-date `main`. - Merged on 22 December 2026.

## Phase 1: the seen record and the count

- [x] **Add `DelegationSeen`** to `app/safetyfiles/models.py`, with its migration in this phase: `user` (a foreign key to the account, deleted with it), `safety_file` (deleted with it), `delegation_id` (the delegation's own UUID from `.turva/delegation.yaml`) and `seen_at`. A unique constraint on user, safety file and delegation ID makes marking seen idempotent. It deliberately has **no link to `IndexedDelegation`**: `index_delegations` in `app/safetyfiles/delegation_index.py` deletes and rebuilds a file's rows on every save, so a link would wipe every seen mark. Because it is keyed on the delegation's ID, removing access and delegating again creates a new delegation that shows as new again.

- [x] **Say in ADR 0016 that the seen record is not evidence.** One paragraph: it is the one table that is not rebuilt from Git, because it records what a person has opened, not anything about the safety case. Losing it only makes every delegation show as new again. `reindex_safety_files` leaves it alone.

- [x] **Move the inbox's list into a service.** The body of `MitigationsGivenToMeView.get` in `app/api/members.py` becomes `mitigations_given_to(user)` in `app/safetyfiles/inbox.py`, so the inbox and the count share one confirmed list and the API calls a service rather than models. Each item gains `new`: true when the person's active delegation of the mitigation, taken from `repository.delegations()`, has no `DelegationSeen` row. A member holds at most one active delegation of a mitigation, since `give_mitigation` refuses a second. The list puts new items first, then keeps today's order by safety file name. The view keeps its route and its answer, with `new` added.

- [x] **Build the inbox from sources**, in a new package `app/inbox/` with no models of its own. It is a plain package with an `__init__.py`, not an installed app, and `pytest` finds its tests through the `app` test path. Each source is registered there with a key, a kind and a function that counts for a person. The kind is `notice`, counted until its person opens it, or `task`, counted until it is done. **Nothing is copied into an inbox table**: each source answers from its own feature's records, so the count cannot drift from the thing it counts, and no feature has to remember to keep a copy in step. A source never puts anything a person wrote into what it returns; the words stay on the feature's own page, behind its access checks. The first source is `delegation_notice`, a `notice`: the items in `mitigations_given_to(user)` with `new` true. Returning evidence for a mitigation (#61) will add a `task` source the same way.

- [x] **Add `GET inbox/`**, answering `{"total": <number>, "sources": [{"source": "delegation_notice", "kind": "notice", "count": <number>}]}`, leaving out a source with nothing waiting. A signed-in person always gets their own count, with no file or ID in the request, so the only authorisation decision is "signed in". Anyone else gets the usual 403, like every other session route.

- [x] **Add `POST safety-files/<slug>/mitigations/<mitigation_id>/as-member/seen/`**, answering 204. It makes the same decision as `MemberMitigationView`: unless `member_mitigations` includes the mitigation for the signed-in person, it answers 404, so it never says the file exists. It records every one of that person's active delegations of the mitigation as seen. It is a POST, not a side effect of the member's GET, so CSRF protects it and reading a page never changes data.

- [x] **Tests**, in `app/safetyfiles/tests/test_inbox.py`, `app/inbox/tests/` and beside the API tests in `app/api/tests/`:
  - the total is the sum of the sources, and a source with nothing waiting is left out;
  - a new delegation counts 1 and is `new`; marking it seen counts 0;
  - new items come before opened ones, each kept in safety file order;
  - marking seen twice is fine and stores one row;
  - a removed delegation leaves the list and the count at once, seen or not;
  - removing access and delegating again shows as new;
  - one member's seen mark does not change another member's count;
  - someone who is not the mitigation's member gets 404 from the seen route, and so does a member whose access was removed;
  - rebuilding a file's index keeps its seen marks;
  - a stale `IndexedDelegation` row with no delegation in the file adds nothing to the count.

  Run `./s/test -k "inbox or delegation or member"`, with the stack started by `./s/up -d`.

- [x] Built on 22 December 2026. The seen route answers 204 to the member and 404 to everyone else, CSRF included, and the member's GET marks nothing; `app/api/tests/test_inbox_api.py` checks each. `GET mitigations/given-to-me/` now carries `new` on each item. Ran `./s/test -k "inbox or delegation or member or sources"`: 259 passed.

## Phase 2: the envelope and the new badge

- [x] **Show the count on the envelope.** Add `frontend/src/lib/inbox/` with the client call, its types and a `useInbox` hook that fetches `/inbox/` and returns the total. It asks when the layout mounts, on every route change, when a page calls `inboxChanged()` after dealing with something, every 60 seconds while the tab is visible (`INBOX_REFRESH_MS`) and at once when the tab comes back into view. Nothing is asked while the tab is hidden, since nobody is there to see a count. A source the client does not know is left out of the total, an answer of the wrong shape counts as nothing, and a failed fetch keeps the last answer and says nothing. The envelope is on every page, so it must never be what breaks one; the inbox page itself still shows the list or its error. `MainLayout.tsx` passes the total to `InboxButton` as `count`.

- [x] **Keep "waiting" in the envelope's name.** `InboxButton` already names itself "Inbox (2 waiting)", and that stays right once tasks join the count, which are waiting rather than new. Update its comment, which still says Turva has nothing to count. Its stories already show a count of 3 and of 12, so they stay.

- [x] **Add `NewBadge`** in `frontend/src/components/badge/`, beside `FeatureBadge`, with its stories and test and an entry in the badge `index.ts`. It reads "New", filled in `badgeColours.info`, the primary blue with white text, with `BADGE_VARIANT`. Show it in light and dark in its story.

- [x] **Mark new rows on the inbox.** In `frontend/src/pages/InboxPage.tsx`, the Mitigation column shows `NewBadge` after the mitigation's name for an item with `new` true, so the row reads "MIT-003: Title" then the badge. The word, not the colour, carries the meaning. Add `new: boolean` to `MitigationGivenToMe` in `frontend/src/api/types.ts`. The page keeps the server's order, which puts new items first.

- [x] **Mark it seen on opening.** `frontend/src/pages/MemberMitigationPage.tsx` sends the seen POST once the mitigation has loaded, then calls `inboxChanged()` so the envelope asks again. A failed POST shows nothing to the member: the page they came to read still works, and the delegation stays new until a later opening succeeds.

- [x] **Tests** beside each changed file: `useInbox` asks again after a minute, not while the tab is hidden and at once when it is shown again, and a failed fetch draws the envelope with no number and no error. Plus a workflow test in `frontend/src/pages/member-workflow.test.tsx`: the envelope shows 1, the inbox marks the row new, opening it sends the POST, and back on the inbox the badge and the number are gone. Run them with `npx vitest run` on those paths. Render the inbox and the ribbon with `just render`, at 320 and 1440 pixels wide.

- [x] **Record it in `SAFETY.md`**, in a new paragraph after the TH-006 delegation paragraphs: the envelope counts delegations a member has not opened, and opening one marks it seen in a per-person database record that is not evidence. Neither grants or removes access, which still comes only from an active delegation in the file. TH-006 stays open. Name the change in the commit message.

- [x] Built on 22 December 2026. The "New" badge sits inside the row's name as a fragment, so the table still draws the name as the row's button for a keyboard, named "MIT-002: ... New"; drawn as a separate group it had stopped being reachable by Tab, which the review's keyboard pass found and `member-workflow.test.tsx` now proves. `NewBadge` renders as a span so it can sit inside that button. Ran `npx vitest run --project unit src/components/layouts/ src/components/inbox/ src/pages/ src/components/badge/ src/lib/inbox` (520 passed) and the Storybook light and dark checks on the badge and envelope stories (14 passed); `npm run typecheck` is clean.

## Phase 3: the count sits at the envelope's corner, and the envelope turns yellow

From the walk through, 22 December 2026: the number beside the envelope sat up by the top of the ribbon, well clear of the envelope, and thin. Changes unit 2.

- [x] In `frontend/src/components/inbox/InboxButton.module.css`, hang the count at the envelope's top right-hand corner (`top: -0.125rem`, `left: calc(100% - 0.5rem + 3px)`, moved 3px right after a look at 2, 6, 9, 11 and 88 waiting), bold, kept at 19px, on one line so "9+" does not wrap, and letting clicks through to the button. The margin beside the envelope drops to `calc(0.75rem + 3px)`, the room the count still needs past its edge.
- [x] In `InboxButton.tsx`, draw the envelope in `WAITING_COLOUR`, `var(--mantine-color-secondary-4)`, while anything is waiting, and white otherwise. Secondary 4 is the ribbon's yellow that the burger already uses. The logo's yellow, secondary 6, is 2.82:1 on the purple ribbon, below the 3:1 an icon needs, so it is not used.
- [x] Tests: `InboxButton.test.tsx` checks the envelope's colour with something waiting and without, and failed with the colour change undone. `theme.test.tsx` checks secondary 4 is at least 3:1 on the ribbon in both schemes, and that secondary 6 is not on the purple ribbon.
- [x] `SAFETY.md`: no change. The count, its words to a screen reader and what clears it are unchanged; this is how the envelope looks.
- [x] Built on 22 December 2026. Ran `npx vitest run --project unit src/components/inbox src/theme.test.tsx src/components/layouts/MainLayout.test.tsx` (129 passed), `src/pages/member-workflow.test.tsx` with `src/components/layouts` (57 passed), and the Storybook light and dark checks on the envelope's stories (8 passed). Rendered the envelope's stories and the inbox page at 320 and 1440 wide, light and dark, with no findings.

## Phase 4: the inbox lists the mitigation and its file, and nothing more

From the walk through, 22 December 2026: the Status column split "implemented" across two lines and added little, and the sentence under the heading said less than the page shows. Changes unit 2.

- [x] In `frontend/src/pages/InboxPage.tsx`, remove the Status column, which showed the mitigation's own status as plain text, and the sentence "You can read each of these, and nothing else in its safety file." The inbox then lists the mitigation and its safety file. The mitigation's own page still shows its status, with its badge. The API's `GET mitigations/given-to-me/` still sends `status`, which came in with #361, so unit 1 is unchanged.
- [x] Tests: `member-workflow.test.tsx` checks the inbox's column headers are Mitigation and Safety file only, and that the sentence is gone. It failed with the Status column put back.
- [x] `SAFETY.md`: no change. The column showed only what the member can already read on the mitigation's page, and removing the sentence changes nobody's access.
- [x] Built on 22 December 2026. Ran `npx vitest run --project unit src/pages/ src/components/tables src/components/inbox src/lib/inbox` (593 passed); `npm run typecheck`, eslint and prettier are clean. Rendered the inbox at 320 and 1440 wide, light and dark, with no findings, and refreshed its screenshot.

## Phase 5: the inbox list catches up with the envelope

From the walk through, 22 December 2026: with the inbox open, a new delegation turned the envelope to 1 within the minute, but the list stayed as it was until a reload. Changes unit 2.

- [x] In `frontend/src/lib/inbox/inbox.ts`, add `inboxCountChanged()` and `onInboxCountChanged()`, a window event beside `inboxChanged`. `useInbox` calls it when an answer differs from the one before; its first answer says nothing, since the inbox page fetched its own list as it opened. So nothing is fetched more often than before: the page asks again only when the envelope's count has changed.
- [x] In `frontend/src/api/useApiResource.ts`, add `refresh()` beside `reload()`. It fetches the same path again and keeps showing what is there until the answer comes, so the table does not flash a spinner or lose its sorting. A failed refresh still replaces the list with the error, as any failed fetch does (TH-001), and the data kept is always the same path's.
- [x] In `frontend/src/pages/InboxPage.tsx`, listen for `onInboxCountChanged` and call `refresh()`.
- [x] Tests: `InboxPage.test.tsx` (new) shows the old list, with no spinner, while the new one is fetched, then the new delegation marked New; it failed with the listener removed. `useApiResource.test.ts` covers a refresh keeping the data and a failed refresh showing the error; both failed with the quiet path removed. `useInbox.test.tsx` checks the signal is sent only when the count changes, and failed when it was sent on every answer. `inbox.test.ts` covers the event.
- [x] `SAFETY.md`: no change. The inbox shows the same list, sooner; a failed refresh still says so, as TH-001 asks.
- [x] Built on 22 December 2026. Ran `npx vitest run --project unit src/pages src/api src/lib src/components/layouts src/components/inbox src/components/tables` (867 passed); `npm run typecheck`, eslint and prettier are clean.

## Phase 6: the member sees what they have been asked to do

From the walk through, 22 December 2026: the Delegation ask the CSO types when delegating is saved with the delegation in `.turva/delegation.yaml` (ADR 0016), and shown on the Delegation table, the Clinical safety team page and the PDF, but never to the member. Their page for the mitigation reads `GET .../as-member/`, which returns the mitigation alone, and the inbox shows only the mitigation and its file. The gap came in with #361. It matters for #386 too: its email leaves the ask out because it "stays in Turva, behind the member's access check". A new unit.

- [x] In `app/api/members.py`, `MemberMitigationView` also returns `ask`: the ask of the signed-in person's own active delegation of that mitigation, found from the file's delegations as `own_active_delegations` in `app/safetyfiles/inbox.py` does (or a sibling that returns the delegation, not only its ID), inside the same `repository.snapshot()` and after the same `member_mitigations` check, so nobody else's delegation, and nothing from a removed one, is ever read out. An empty ask is sent as an empty string.
- [x] In `frontend/src/api/types.ts`, add `ask: string` to `MemberMitigation`, and in `frontend/src/pages/MemberMitigationPage.tsx` show it under a heading "What you have been asked to do", above the mitigation's details, as plain body text kept to its line breaks. With an empty ask the section is left out rather than shown empty. The page says what it is, not where it is stored.
- [x] Tests: in `app/api/tests/test_mitigation_member_api.py`, the member's read returns their own ask; after access is removed and the mitigation delegated to them again, it returns the new ask; a second member delegated the same mitigation sees only their own. In `member-workflow.test.tsx`, the ask the CSO typed is shown on the member's page. Render the member's page at 320 and 1440 wide, light and dark.
- [x] `SAFETY.md`: a line in the TH-006 paragraph added on 22 December 2026, saying the member now sees the ask written for them on their page, behind the same check as the mitigation, and that nothing else about access changes. TH-006 stays open. Name it in the commit message.

## Phase 7: the mitigation pages drop two reminder sentences

From the walk through, 22 December 2026: the CSO's mitigation page and the member's page for it end with "Mitigation status and links never change a risk assessment automatically. Verification is recorded judgement, not certification by Turva." and "This is recorded evidence, not approval to deploy." Both have been there since 11 November 2026. They describe how Turva works rather than what the page is for, and on the member's page they sit below a mitigation the member cannot act on. Removed from both pages, as decided in the walk through. A new unit.

- [x] In `frontend/src/components/safety/MitigationDetail.tsx`, remove the "Mitigation status and links never change ..." paragraph under the linked hazards. It goes wherever `MitigationDetail` is drawn: the CSO's mitigation page and the member's page.
- [x] Remove "This is recorded evidence, not approval to deploy." from `frontend/src/pages/MitigationDetailPage.tsx` and `frontend/src/pages/MemberMitigationPage.tsx`.
- [x] Tests: `MitigationDetail.test.tsx` and `mitigation-writes.test.tsx` assert each sentence is gone, changed on purpose from asserting it is there; `member-workflow.test.tsx` checks neither is on the member's page. Render both pages at 320 and 1440 wide, light and dark.
- [x] `SAFETY.md`: a line under TH-001 and TH-008 recording that the two reminder sentences are gone from the mitigation pages, decided by the Clinical Safety Officer on 22 December 2026, and that the controls they described are unchanged: a mitigation's status and links never change a risk level, which is always derived (TH-008), an implemented or verified mitigation still needs an evidence statement, and every PDF page still says "DRAFT - not approval to deploy" (TH-001). The hazards stay open. Name it in the commit message.

## Human walk through

On the plan's branch, with the stack up and migrated (`./s/manage migrate`), the demo seeded, a clinical safety team saved on the demo file, and a second email-verified member of its organisation. Sign in as the CSO in one browser and as the member in a private window. About 10 minutes.

1. [x] As the CSO, delegate MIT-001 to the member from its Delegation table. The row shows "Active".
2. [x] As the member, open any page. The envelope in the ribbon shows **1**.
3. [x] Look at the envelope. It is yellow while anything is waiting, with the number in bold at its top right-hand corner.
4. [x] Open the inbox. MIT-001 is listed with a **New** badge, with its safety file beside it and no status.
5. [x] Open MIT-001, then go back to the inbox. The badge has gone, and the envelope is white with no number.
6. [x] As the CSO, delegate MIT-002 to the member. As the member, stay on the inbox without clicking for up to a minute. The envelope shows **1**, and without a reload the list catches up: MIT-002 is marked new, listed above MIT-001.
7. [x] As the member, open MIT-001. Under "What you have been asked to do" is the Delegation ask the CSO typed in step 1.
8. [x] On the member's page for MIT-001, and on MIT-001's own page as the CSO, there is no "never change a risk assessment automatically" sentence and no "not approval to deploy" sentence.
9. [x] As the CSO, remove the member's access to MIT-002 without them opening it. As the member, move to another page. The number has gone and MIT-002 is no longer in the inbox.

## Decisions

- **The seen state is per person, in the database, not in Git.** Seeing a delegation is a fact about a person's reading, not about the safety case, so it does not belong in the audit trail. It is the one table that cannot be rebuilt from Git, and losing it costs nothing worse than every delegation showing as new again.

- **No live push.** The count is asked for every minute while the tab is visible, not pushed over a websocket. A count never more than a minute old in front of somebody is enough, and a member who is away has the email that #386 adds. A live channel is a much bigger change than this need justifies.

- **Notices and tasks share one envelope.** A person has one place to look for everything waiting on them. Each source says whether its things clear on opening or on being done, so a task opened and then forgotten still counts, while a notice that only needs reading does not sit in the count for ever.

## Debrief

Built on `feature/inbox-delegation-notice`, units 1 to 4. Phases 3 to 5 came from the walk through and are folded into unit 2. Phase 6 is unit 3, and Phase 7 is unit 4.

### Your call

- [x] **The "New" badge is the brand purple, not blue.** - In `/g` I called the badge palette's `info` colour "the primary blue". It is Turva's brand purple, which the palette keeps for unread things, so `NewBadge` uses it as you chose. Mantine draws every Turva badge in capitals, so it reads "NEW", like the Active badge. (Unit 2.) Settled in discussion before the build: you chose the badge palette's `info` colour in `/g`. Answered in `/g`, 22 December 2026.
- [x] **`SAFETY.md` gains a TH-006 paragraph.** - It records the envelope's count, the New mark and the seen record as a notice that grants and removes nothing, and that the seen record is not evidence. TH-006 stays open. A Clinical Safety Officer decides whether that is right. (Unit 2.) Accepted as written, with TH-006 still open, including the line on the member seeing their own ask. Answered in `/g`, 22 December 2026.
- [x] **A waiting envelope is the ribbon's paler yellow, not the logo's.** - You asked for the count to sit closer and heavier, and I also turned the envelope yellow while anything is waiting, as discussed. The logo's yellow is 2.82:1 on the purple ribbon, below the 3:1 an icon needs, so it is secondary 4, the burger's yellow, at 3.22:1. (Phase 3, unit 2.) Closed in the walk through: step 3 showed the yellow envelope with its bold count, and you ticked it. Answered in `/g`, 22 December 2026.

- [x] **`SAFETY.md` records that the two reminder sentences are gone.** - A paragraph under "Mitigation authoring and reciprocal-link evidence" names both sentences, says you decided on 22 December 2026 that the pages say what they are for, and says the controls are unchanged: a risk level is always derived (TH-008), an implemented or verified mitigation still needs an evidence statement, and every PDF page still says "DRAFT - not approval to deploy" (TH-001). The hazards stay open. (Phase 7, unit 4.) Settled in discussion before the build: you decided in the walk through to remove both sentences from both pages, and the paragraph records that decision. Answered in `/g`, 22 December 2026.

### Worth a second look

- [x] **You chose to count from the files, and to refresh every minute.** - Each refresh of the envelope opens every safety file that holds one of the person's delegations, so a member with delegations in many files makes that many repository reads a minute. Counting `IndexedDelegation` rows alone would cost one query, but a stale row could then show work that is not there. Fine at the size Turva is now. (Unit 1.) Settled in discussion before the build. Answered in `/g`, 22 December 2026.
- [x] **`useApiResource` gains a quiet `refresh()`**, which every page could use. - It keeps the same path's data on screen while it fetches, and a failure still shows the error, so a failed fetch never looks like an empty list (TH-001). Only the inbox uses it so far. (Phase 5, unit 2.) My call, technical. Answered in `/g`, 22 December 2026.
- [x] **An open inbox catches up only when the count changes.** - The count is of delegations not yet opened, so removing access to one the member has already opened leaves the count as it was, and an inbox left open keeps that row until the member moves page. Opening the row then says the mitigation was taken back. Asking for the list every minute as well would close the gap, at the cost of a second read of every file each minute. My reading. (Phase 5, unit 2.) Kept as built: opening the row still refuses, and moving page clears it. Answered in `/g`, 22 December 2026.

- [x] **The member sees only their own ask, and nothing from a removed delegation.** - `own_active_delegations` in `app/safetyfiles/inbox.py` now hands back each delegation rather than its ID, so the member's read takes the ask from it after the same `member_mitigations` check. Two members of one mitigation each read their own, and one delegated again after removal reads only the new ask. (Phase 6, unit 3.) My call, technical: the plan's Phase 6 asked for exactly this, and the walk through's step 7 showed it. Answered in `/g`, 22 December 2026.

### Open risks

- [x] **A stack made before #361 needs migrating and a fresh demo.** - This worktree's dev database was behind: `./s/manage migrate` added #361's membership tenure and delegation index as well as this branch's table. Its demo safety file's team record predated #361 and no longer read, so the walk through ran on a demo rebuilt with `./s/seed-demo --force` and adopted into Riverbank Test Organisation, with a fictional member, and the renders on a separate fictional file. (Unit 2.) My call, technical: the walk through ran on the migrated, reseeded demo. Answered in `/g`, 22 December 2026.

- [x] **Some page tests time out when the machine is busy.** - With the load average at 26, a run of eight frontend folders at once failed 10 tests in `src/pages`, among them `mitigation-writes.test.tsx`, `hazard-writes.test.tsx` and `workflows.test.tsx`, which this branch does not touch. Run by folder they all passed: `src/pages` (410 passed) and the other seven folders (421 passed). It looks like timing under load, for CI to confirm at `/publish`. (Unit 2.) My call, technical: left for CI to confirm at `/publish`. Answered in `/g`, 22 December 2026.

### Settled

- [x] **Whether a member has opened a delegation is a `DelegationSeen` row**, not a commit, and `reindex_safety_files` leaves it alone. (Unit 1.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **ADR 0016 says the seen record is not evidence.** (Unit 1.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **Only the member's own `POST .../as-member/seen/` marks it**, with the CSRF token, and everyone else gets 404. Their read of the mitigation marks nothing. (Unit 1.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **`GET mitigations/given-to-me/` gains `new` on each item and lists new ones first**, so `test_the_inbox_lists_only_the_mitigations_given_to_me` now expects `new` on purpose. (Unit 1.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **The models' module docstring now names `DelegationSeen` and `ScannerAlertState`** as operational state that Git does not hold, found in the review. (Unit 1.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **The envelope asks on each page, each minute while visible and on return to the tab**, and keeps its last number quietly when a fetch fails. (Unit 2.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **A new row stays the keyboard's way into the inbox row**, found in the review: drawn as a separate group, the badge had stopped the name being a button. `member-workflow.test.tsx` failed before the fix and opens the row with Enter now. (Unit 2.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **The member workflow test in `member-workflow.test.tsx` changed on purpose**: its fake server now answers `GET /inbox/` and the seen mark. (Unit 2.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **The count sits bold at the envelope's corner, 3px right of where it was first put**, and "9+" stays on one line. Checked at 2, 6, 9, 11 and 88 waiting, in light and dark. (Phase 3, unit 2.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **The ribbon contrast test in `theme.test.tsx` now covers both ribbons**, changed on purpose from the burger's light ribbon alone, and also checks the logo's yellow is too faint for the purple one. (Phase 3, unit 2.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **The inbox no longer shows a mitigation's status, or the sentence under its heading**, as you asked in the walk through. The API still sends `status`. (Phase 4, unit 2.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **The branch is synced onto the latest `main`**, where `SAFETY.md` kept both `main`'s new "Responsible person chosen from the team" section and this branch's TH-006 paragraph, which stays beside the delegation paragraphs it follows. `./s/test -k "inbox or delegation or member or sources"` passed 261 after the sync. (Unit 2.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **The ask sits under "What you have been asked to do", above the mitigation's details**, kept to the lines the CSO typed, and left out when it is empty. `MemberMitigationPage.test.tsx` and both new API tests failed with their change undone. Rendered at 320, 390, 768 and 1440 wide and 200% zoom, in light and dark, with no findings. (Phase 6, unit 3.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **The read in `test_a_member_reads_only_the_mitigation_they_were_given` now expects `ask`**, changed on purpose, and the fake server in `member-workflow.test.tsx` now keeps the ask the CSO types. (Phase 6, unit 3.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **Three tests changed on purpose to check the sentences are gone**: "does not end with a reminder of how Turva works" in `MitigationDetail.test.tsx`, which asserted the sentence was there, the saved page in `mitigation-writes.test.tsx`, and the member's page in `member-workflow.test.tsx`. All three failed with the old pages put back. Both pages rendered at 320, 390, 768 and 1440 wide and 200% zoom, in light and dark, with no findings. (Phase 7, unit 4.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.
- [x] **Each new test failed with its change undone**: the envelope's colour, the inbox's two columns, the list catching up, the quiet refresh and the count signal sent only on a change. (Phases 3 to 5, unit 2.) Settled as built, with no question needed. Answered in `/g`, 22 December 2026.

### Screenshots

1. The inbox as a member sees it, with one delegation not yet opened, marked New and listed first, and 1 on the envelope. It lists the mitigation and its safety file only.

   ![The inbox with a new delegation](screenshots/2026-12-21-inbox-delegation-notice-plan-inbox-new.png)

2. The envelope while one thing is waiting: yellow, with the count in bold at its corner.

   ![The waiting envelope on the ribbon](screenshots/2026-12-21-inbox-delegation-notice-plan-envelope-waiting.png)

3. The member's page for MIT-001, with what they were asked to do above the mitigation's details, and no reminder sentences at the end.

   ![The member's page with the delegation ask](screenshots/2026-12-21-inbox-delegation-notice-plan-member-ask.png)

4. MIT-001's own page as the CSO, which now ends with its history.

   ![The CSO's mitigation page](screenshots/2026-12-21-inbox-delegation-notice-plan-cso-mitigation.png)

### New Storybook components

#### NewBadge

5\. The badge after a mitigation's name, in light mode.

![NewBadge in light mode](screenshots/2026-12-21-inbox-delegation-notice-plan-new-badge-light.png)

6\. The badge after a mitigation's name, in dark mode.

![NewBadge in dark mode](screenshots/2026-12-21-inbox-delegation-notice-plan-new-badge-dark.png)
