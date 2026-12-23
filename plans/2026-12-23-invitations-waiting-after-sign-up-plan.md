# Invitations waiting after sign-up plan

A person invited to an organisation can accept only through the link in the invitation email, because the link carries the invitation's secret. Someone without an account leaves that page to register, confirms their email through a second email, often in another tab, and then arrives in Turva with nothing saying an invitation is waiting. To join, they must find the invitation email and click its link again, if they realise they need to. This was found on 23 December 2026, joining an organisation on the test server as a new account.

The outcome is that Turva finds a person's invitations by their confirmed email address. Confirming an email takes someone with an invitation waiting straight to a "Your invitations" page, where **Accept invitation** makes them a member, and the invitation also waits in the in-app mailbox until it is accepted. Someone who registered without an invitation sees no change. The link in the email keeps working exactly as it does now. A confirmed address proves the same thing the link's secret does, that the person can read the mailbox the invitation was sent to, so no control is weakened: an unconfirmed or different account sees nothing, and a cancelled or expired invitation disappears.

## Open questions

- [x] **Should "Your invitations" offer a Decline button?** Declining would cancel the invitation, as an administrator's revoke does, recorded as the joiner's own act. Without it, an unwanted invitation stays on the page and in the mailbox until it expires after seven days. If yes, it belongs in Phase 2, with its own service, route and tests. - No Decline: an unwanted invitation expires on its own after seven days. Answered in `/g`, 23 December 2026.
- [x] **Which branch is this built on?** - A new `feature/*` branch from `main`, with its own pull request, not the registration notice branch this plan was written on. Answered in `/g`, 23 December 2026.
- [x] **Should the invitation email say that Turva shows the invitation once the account's email is confirmed?** - No: the email stays as it is, saying to sign in and accept through its link. Answered in `/g`, 23 December 2026.

## Phase 1: Invitations found by confirmed email, on the server

- [x] In `app/organisations/services.py`, split `_invitation_usable(invitation, token)` in two. `_invitation_open(invitation: Invitation) -> bool` holds every check that is not the secret: not accepted, not revoked, not expired, and the person who sent it is still an active, verified administrator. `_invitation_usable` becomes `_invitation_open(invitation)` and the token comparison, unchanged in behaviour, so the preview and the link's acceptance answer exactly as now.
- [x] Add `waiting_invitations(actor: User) -> list[Invitation]`, the open invitations to the person's confirmed address, oldest first, with the organisation and the sender's user selected. It refuses an unconfirmed account as `verified_actor()` does, because confirming the email is the whole proof. Match the address ignoring case: invitations are stored in lower case by `invite_member()`, and the account's own address may not be.
- [x] Add `accept_waiting_invitation(invitation_id: uuid.UUID, actor: User) -> Membership`. Share one body with `accept_invitation()` rather than copying it: a private `_accept(invitation_id, actor, *, usable, route)` that keeps the locks, the email match, the rejoining rules and the event exactly as they are, where `usable` is the check to apply and `route` is `Literal["link", "confirmed_email"]`. `accept_invitation()` passes the token check and `"link"`, `accept_waiting_invitation()` passes `_invitation_open` and `"confirmed_email"`. The `invitation.accepted` event records the route in its detail, as `record_event(..., route=route)`, so the organisation's record shows which way each person joined. A separate function, rather than making the token optional, keeps the link's route strict: a missing token can never fall through to the other check.
- [x] In `app/api/organisations.py` and `app/api/urls.py`, add two routes, each making its own authorisation decision, a verified account as the other organisation views require:
  - `GET invitations/waiting/` returns `{"invitations": [{"id", "organisation_name", "inviter_name", "expires_at"}]}` from `waiting_invitations()`, the same fields the preview gives. Each person sees only invitations to their own address, so there is nothing in the request to check.
  - `POST invitations/<uuid:invitation_id>/accept-waiting/` returns the same reply as the link's accept. An invitation for another address, or one that is no longer open, answers with the same "invalid, expired or no longer available" message as a wrong token, so an invitation's id never says whether it exists.
- [x] Update `SAFETY.md` under TH-005, beside the paragraph that says "invitations require the same verified email and grant membership only". Add a dated paragraph: a person may now accept an open invitation to their confirmed email address without the link, because confirming the address proves the same control of the mailbox the link's secret does; the invitation must still be open and its sender still an administrator; an unconfirmed or different account can neither see nor accept it; joining still grants membership only; and the organisation's record says which way each acceptance came. Name the tests below. The commit message mentions the `SAFETY.md` change and names TH-005. The Clinical Safety Officer decided this on 23 December 2026: see `## Decisions`.
- [x] Tests, in `app/api/tests/test_organisations.py`:
  - the list holds the person's open invitations, and none that were accepted, revoked or expired, or whose sender is no longer an active administrator;
  - another account's list is empty, whatever invitations exist; an unconfirmed account and a signed-out visitor are refused;
  - an address in a different case still matches;
  - `accept-waiting` makes the person a member and records `route` as `"confirmed_email"`; the link's accept still records `"link"`;
  - `accept-waiting` is refused for another account, an unconfirmed account, and an accepted, revoked or expired invitation, or one whose sender has gone, each with the same message;
  - a person rejoining by `accept-waiting` gets a new tenure and no administrator role, CSO appointment or declaration back, as by the link.
- [x] Run `./s/test -k invitation` with the stack started by `./s/up -d`. Run 23 December 2026 as `./s/test app/api/tests/test_organisations.py app/api/tests/test_account_recovery.py`, since several new tests' names do not contain "invitation": 107 passed. An unknown invitation id answers with the plain "invalid, expired or no longer available" words, as the link's accept already does for one, and an invitation that exists but is not open, or is for another address, adds "for this verified account", also as the link's accept does.
- [x] This phase is safe on `main` alone: no page calls the new routes yet, and each makes its own decision.

## Phase 2: Confirming an email lands on the invitations

- [ ] In `app/api/views.py`, `VerificationView`, add `invitations_waiting: bool` to the success reply: whether `waiting_invitations()` finds any for the account just confirmed. The view is open to signed-out visitors, but only someone holding the confirmation link reaches the success reply, and that person owns the mailbox the invitations were sent to, so it tells them nothing they could not read in their own email. A refused confirmation's reply is unchanged. Test it in `app/api/tests/test_account_recovery.py`, beside the existing `verify` cases, both ways, and that a refused confirmation's reply holds no `invitations_waiting`.
- [ ] In `frontend/src/api/types.ts`, add a `WaitingInvitation` type and a type guard for the list, never `as`.
- [ ] Export `MEMBERSHIP_ONLY` from `frontend/src/pages/InvitationPage.tsx`, or move it beside the invitation types, so both pages say the same words.
- [ ] Add `frontend/src/pages/WaitingInvitationsPage.tsx`, the "Your invitations" page, at `/organisations/invitations` in `frontend/src/App.tsx`, behind the same verified-account guard as `/organisations`, declared before `/organisations/invitations/:invitationId`. Its side bar trail is Organisations › Your invitations, through `usePageSublink`.
  - Each waiting invitation is an `ActionCard` at its normal width, never `fullWidth`: the organisation's building icon, the organisation's name as its title, a subtitle naming who sent it and when it expires, then `MEMBERSHIP_ONLY`, and an **Accept invitation** button with an `onClick`, the label the link's page uses, with "Accepting…" while it saves. There is no Decline: see `## Open questions`.
  - **Accept invitation** is unavailable only while that acceptance is being saved. On success, the page shows the "Membership accepted" message and the "Open your organisation" card the link's page shows. A refusal shows directly below the title, and the list is read again, so an invitation that has just been cancelled leaves the page.
  - With none waiting, the page says "No invitations are waiting for you." with a link to Organisations, so a person who returns later is never stranded.
- [ ] In `frontend/src/pages/VerificationPage.tsx`, `VerificationConfirmPage`, after a successful confirmation with `invitations_waiting`:
  - if the signed-in person is the account just confirmed, compared by id as strings, go to `/organisations/invitations` with `replace`;
  - if nobody is signed in, the **Sign in** link carries `state={{ from: { pathname: "/organisations/invitations", search: "", hash: "" } }}`, which `signedInDestination` already follows, so signing in lands on the invitations;
  - if someone else is signed in, the page stays as now, since confirming a link never changes who is signed in.
  - Without `invitations_waiting`, every case is unchanged: someone who registered without an invitation is not taken anywhere new. Confirmation happens once per account, since a person cannot change their own email (`ProfileUpdateSerializer` leaves it out on purpose), so later sign-ins land as they do today.
- [ ] Check the "The invited person joins" user story, `frontend/src/stories/user-stories/invitedPersonJoins.ts` and its views, and change any step that describes going back to the invitation email after registering.
- [ ] Tests:
  - new `frontend/src/pages/WaitingInvitationsPage.test.tsx`: the cards, **Accept invitation** succeeding and failing, the empty page, the trail, and that the card is not full width;
  - `frontend/src/pages/VerificationPage.test.tsx`: each of the three cases with an invitation waiting, and none;
  - `frontend/src/pages/account-workflows.test.tsx`: registering, confirming while signed in, landing on "Your invitations" and accepting; and confirming while signed out, then signing in and landing there.
- [ ] Run, in `frontend/`: `npx vitest run src/pages/WaitingInvitationsPage.test.tsx src/pages/VerificationPage.test.tsx src/pages/account-workflows.test.tsx src/pages/organisation-workflows.test.tsx src/App.test.tsx`, and `./s/test app/api/tests/test_account_recovery.py` for the view.
- [ ] `SAFETY.md` does not change in this phase: Phase 1 recorded the control, and this phase only chooses which page a person lands on.

## Phase 3: The invitation waits in the mailbox

- [ ] In `app/inbox/sources.py`, add an `InboxSource` with the key `organisation_invitation` and `Kind.TASK`, so it stays on the count until accepted, not until opened. Its count is the number `waiting_invitations()` finds, read live from the invitation records like the delegation notices, never copied, so a cancelled or expired invitation leaves the count by itself. It counts 0 for an unconfirmed account rather than raising, so the envelope never fails. It returns only a number, as the module's rules require: the organisation's name stays on the invitations page.
- [ ] In `frontend/src/lib/inbox/inbox.ts`, add `organisation_invitation` to `KNOWN_SOURCES`.
- [ ] In `frontend/src/pages/InboxPage.tsx`, add an "Invitations" section, shown only when that source has something waiting, saying how many invitations to join an organisation are waiting, with a link to `/organisations/invitations`.
- [ ] Tests: `app/api/tests/test_inbox_api.py` counts an open invitation, stops counting it once accepted, revoked or expired, and counts none for another account; `frontend/src/lib/inbox/inbox.test.ts` accepts the new key; the inbox page's tests show the section and its link, and leave it out when nothing is waiting.
- [ ] Run `./s/test -k inbox`, and in `frontend/`: `npx vitest run src/lib/inbox src/pages/InboxPage`.
- [ ] `SAFETY.md` does not change: the mailbox only counts what Phase 1's control already allows.

## Human walk through

On the plan's branch, with the stack up (`./s/up -d`) and the demo seeded, an organisation such as "Riverbank Health Federation" provisioned with the demo account as its administrator (`./s/manage provision_organisation --name "Riverbank Health Federation" --administrator <the demo account's email>`), and emails read from the `web` container's log. Use fictional addresses. About 15 minutes.

1. [ ] Signed in as the demo account, open Riverbank Health Federation and invite `new.joiner@example.org`. "Invitation sent" shows.
2. [ ] In a private window, register `new.joiner@example.org` from the registration page, without opening the invitation link. The page asks you to confirm your email.
3. [ ] Open the confirmation link from the `web` log in the same window and confirm. You land on "Your invitations", with a Riverbank Health Federation card, who sent it, when it expires and an **Accept invitation** button. The card is the normal width, not the whole page.
4. [ ] Without accepting, open Safety files. The envelope shows 1. Open it: an Invitations section links back to "Your invitations".
5. [ ] Press **Accept invitation**. "Membership accepted" shows, and **Open your organisation** opens Riverbank Health Federation. The envelope's count has gone.
6. [ ] Register `no.invite@example.org` in a fresh private window and confirm it. The page stays on "Email address confirmed" with its link to the safety files, as today, and the envelope shows nothing.
7. [ ] As the demo account, invite `later.joiner@example.org`. In a fresh private window, register it, sign out, then open its confirmation link and confirm. The page offers **Sign in**; signing in lands on "Your invitations".
8. [ ] As the demo account, revoke that invitation, then reload "Your invitations" as `later.joiner@example.org`. It says no invitations are waiting, and the envelope's count has gone.

## Decisions

- **A confirmed email address is accepted as proof equal to the link (fix 1).** Decided by the Clinical Safety Officer, 23 December 2026. Confirming an address and holding the link's secret prove the same control of the same mailbox, and the confirmation stops every lost-invitation journey, whatever tab, device or route the person took.
- **Clicking the invitation link does not count as confirming the email (fix 2, not chosen).** It would save one email, but an invitation forwarded to a colleague would let them make an account in the invitee's name. Turva's audit trail rests on knowing who each person is, so the confirmation email stays. It could be added later without changing this plan's work.
- **The landing happens only after confirming an email.** That is the moment a new joiner arrives, and it happens once per account. Later sign-ins land as now, and the mailbox is how anyone finds an invitation again.
- **The Organisations page does not list waiting invitations.** The landing and the mailbox cover both the new joiner and an existing member invited elsewhere, so a third place would only repeat them. It can be added if people look for invitations there.

## Debrief

Built on `feature/invitations-waiting-after-sign-up`, unit 1.

### Your call

- [ ] **`SAFETY.md` changed under TH-005.** - A dated paragraph in "Organisational collaboration and revocation evidence" records that an open invitation to a confirmed email address may now be accepted without its link, as the Clinical Safety Officer decided on 23 December 2026. It says what still holds, that each acceptance records its route, why counting the link as email confirmation was not chosen, and names the tests. The wording is new, so it is yours to check. (Unit 1.)

### Settled

- [ ] **Each `invitation.accepted` event records its route, `link` or `confirmed_email`, in its detail.** No page shows an event's detail, so it is in the organisation's record only. (Unit 1.)
- [ ] **A refusal uses the link's own words.** An unknown invitation id answers "invalid, expired or no longer available", and one that exists but is not open, or is for another address, adds "for this verified account", exactly as the link's accept does. (Unit 1.)
