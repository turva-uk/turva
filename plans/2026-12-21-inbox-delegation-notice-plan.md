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

- [ ] **Show the count on the envelope.** Add `frontend/src/lib/inbox/` with the client call, its types and a `useInbox` hook that fetches `/inbox/` and returns the total. It asks when the layout mounts, on every route change, when a page calls `inboxChanged()` after dealing with something, every 60 seconds while the tab is visible (`INBOX_REFRESH_MS`) and at once when the tab comes back into view. Nothing is asked while the tab is hidden, since nobody is there to see a count. A source the client does not know is left out of the total, an answer of the wrong shape counts as nothing, and a failed fetch keeps the last answer and says nothing. The envelope is on every page, so it must never be what breaks one; the inbox page itself still shows the list or its error. `MainLayout.tsx` passes the total to `InboxButton` as `count`.

- [ ] **Keep "waiting" in the envelope's name.** `InboxButton` already names itself "Inbox (2 waiting)", and that stays right once tasks join the count, which are waiting rather than new. Update its comment, which still says Turva has nothing to count. Its stories already show a count of 3 and of 12, so they stay.

- [ ] **Add `NewBadge`** in `frontend/src/components/badge/`, beside `FeatureBadge`, with its stories and test and an entry in the badge `index.ts`. It reads "New", filled in `badgeColours.info`, the primary blue with white text, with `BADGE_VARIANT`. Show it in light and dark in its story.

- [ ] **Mark new rows on the inbox.** In `frontend/src/pages/InboxPage.tsx`, the Mitigation column shows `NewBadge` after the mitigation's name for an item with `new` true, so the row reads "MIT-003: Title" then the badge. The word, not the colour, carries the meaning. Add `new: boolean` to `MitigationGivenToMe` in `frontend/src/api/types.ts`. The page keeps the server's order, which puts new items first.

- [ ] **Mark it seen on opening.** `frontend/src/pages/MemberMitigationPage.tsx` sends the seen POST once the mitigation has loaded, then calls `inboxChanged()` so the envelope asks again. A failed POST shows nothing to the member: the page they came to read still works, and the delegation stays new until a later opening succeeds.

- [ ] **Tests** beside each changed file: `useInbox` asks again after a minute, not while the tab is hidden and at once when it is shown again, and a failed fetch draws the envelope with no number and no error. Plus a workflow test in `frontend/src/pages/member-workflow.test.tsx`: the envelope shows 1, the inbox marks the row new, opening it sends the POST, and back on the inbox the badge and the number are gone. Run them with `npx vitest run` on those paths. Render the inbox and the ribbon with `just render`, at 320 and 1440 pixels wide.

- [ ] **Record it in `SAFETY.md`**, in a new paragraph after the TH-006 delegation paragraphs: the envelope counts delegations a member has not opened, and opening one marks it seen in a per-person database record that is not evidence. Neither grants or removes access, which still comes only from an active delegation in the file. TH-006 stays open. Name the change in the commit message.

## Human walk through

On the plan's branch, with the stack up and the demo seeded, a clinical safety team saved on the demo file, and a second email-verified member of its organisation. Sign in as the CSO in one browser and as the member in a private window. About 10 minutes.

1. [ ] As the CSO, delegate MIT-001 to the member from its Delegation table. The row shows "Active".
2. [ ] As the member, open any page. The envelope in the ribbon shows **1**.
3. [ ] Open the inbox. MIT-001 is listed with a **New** badge.
4. [ ] Open MIT-001, then go back to the inbox. The badge has gone and the envelope shows no number.
5. [ ] As the CSO, delegate MIT-002 to the member. As the member, stay on the inbox without clicking for up to a minute. The envelope shows **1**; reload the inbox and MIT-002 is marked new, listed above MIT-001.
6. [ ] As the CSO, remove the member's access to MIT-002 without them opening it. As the member, move to another page. The number has gone and MIT-002 is no longer in the inbox.

## Decisions

- **The seen state is per person, in the database, not in Git.** Seeing a delegation is a fact about a person's reading, not about the safety case, so it does not belong in the audit trail. It is the one table that cannot be rebuilt from Git, and losing it costs nothing worse than every delegation showing as new again.

- **No live push.** The count is asked for every minute while the tab is visible, not pushed over a websocket. A count never more than a minute old in front of somebody is enough, and a member who is away has the email that #386 adds. A live channel is a much bigger change than this need justifies.

- **Notices and tasks share one envelope.** A person has one place to look for everything waiting on them. Each source says whether its things clear on opening or on being done, so a task opened and then forgotten still counts, while a notice that only needs reading does not sit in the count for ever.

## Debrief

Built on `feature/inbox-delegation-notice`, unit 1.

### Worth a second look

- [ ] **You chose to count from the files, and to refresh every minute.** - Each refresh of the envelope opens every safety file that holds one of the person's delegations, so a member with delegations in many files makes that many repository reads a minute. Counting `IndexedDelegation` rows alone would cost one query, but a stale row could then show work that is not there. Fine at the size Turva is now. (Unit 1.)

### Settled

- [ ] **Whether a member has opened a delegation is a `DelegationSeen` row**, not a commit, and `reindex_safety_files` leaves it alone. (Unit 1.)
- [ ] **ADR 0016 says the seen record is not evidence.** (Unit 1.)
- [ ] **Only the member's own `POST .../as-member/seen/` marks it**, with the CSRF token, and everyone else gets 404. Their read of the mitigation marks nothing. (Unit 1.)
- [ ] **`GET mitigations/given-to-me/` gains `new` on each item and lists new ones first**, so `test_the_inbox_lists_only_the_mitigations_given_to_me` now expects `new` on purpose. (Unit 1.)
- [ ] **The models' module docstring now names `DelegationSeen` and `ScannerAlertState`** as operational state that Git does not hold, found in the review. (Unit 1.)
