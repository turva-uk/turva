# Return after sign in plan

A person who opens a Turva page while signed out is sent to the sign-in page, and after signing in always lands on the safety files list. Issue #363 records this. A link to a hazard's **Edit** page, a document or a supplier row loses its place whenever the session has ended, and the person has to find the page again by hand. Half of the fix is already built: `RequireSession` in `frontend/src/App.tsx` keeps the page asked for in the router's history state, as `from`. Nothing reads it. `LoginPage` always goes to `/safety-files` on success, and so does the `/login` route for a signed-in person. Because `signIn` updates the session before the form's success step runs, the route's redirect can fire first, so both places need the same answer.

The outcome is that a person sent to sign in from a page returns to that page, with its search and hash, and a person who opened the sign-in page directly still lands on the safety files list. Signing out on purpose forgets the page, so the next person to sign in on a shared computer does not land where the last one left off. The page to return to stays in the tab's own history state, never in the address bar, so a link from another site cannot set it. There is no `?next=` parameter.

## Open questions

- [x] **Should signing out on purpose forget the page the person was on?** - Yes. Today the guard saves the open page as `from` when the session ends for any reason, sign-out included, because pressing **Sign out** sets the user to nothing and the guard on that page then redirects. Once Phase 2 follows `from`, person A signing out on HAZ-001's Edit page on a shared computer would send person B there after B signs in. Signing out forgets the page, which is Phase 1, and only a session that ended some other way returns to it. Answered in `/g`, 23 December 2026.
- [x] **Where does the forgetting go, given there is more than one Sign out button?** - In the shared guard, not in the side bar's button. The side bar's **Sign out** in `App` is one of three: `VerificationNoticePage` at `/verify-email` has its own, and that page sits behind `RequireSession`, so it would save `/verify-email` as `from`. `RegistrationPage` has one too, but `/register` is not guarded, so it saves nothing. Navigating from the side bar's button alone would miss the verification page, so the session records that it was ended by a sign-out and the guard reads that. Settled from the code in `/g`, 23 December 2026.
- [x] **Should the saved page be kept through confirming an email address?** - No, and it needs no note elsewhere. Saving the page matters little for an account that is not yet confirmed: someone who means to use Turva properly is not unconfirmed for long. An unconfirmed person who signs in is sent to confirm first, and after confirming lands where that page sends them today. Answered in `/g`, 23 December 2026.

## Phase 1: Signing out forgets the page

- [x] In `frontend/src/auth/SessionProvider.tsx`, record that the session was ended by signing out: a `signedOut` boolean, set to `true` in `signOut` after `acceptSession(null)` succeeds, and back to `false` whenever a user is accepted, so signing in or registering clears it. A failed sign-out leaves it `false`: the person is still signed in and sees "You have not been signed out", as now. Any other ending, such as a session check that finds no user, leaves it `false` too. Expose it on the context, in `frontend/src/auth/sessionContext.ts`.
- [x] In `frontend/src/App.tsx`, `RequireSession`, leave `from` out when `signedOut` is true: `<Navigate to="/login" replace state={signedOut ? undefined : { from: location }} />`. This is the one place a signed-out person is sent to sign in, so every **Sign out** button on a guarded page forgets the page, the side bar's and the one on `/verify-email` alike. The page's own redirect is unchanged otherwise.
- [x] This phase is safe on `main` alone: nothing reads `from` yet, so no one sees a change.
- [x] Tests:
  - `frontend/src/auth/SessionProvider.test.tsx`: `signedOut` is `false` at first, `true` after a successful logout, still `false` after a failed one, and `false` again after signing in.
  - `frontend/src/App.test.tsx`: signing out with the side bar's button on a guarded page, such as `/settings/profile`, ends on `/login` with no `from` in `router.state.location.state`. A session check that finds no user on the same page ends on `/login` with `from` kept, as the existing "still redirects to login" test does now: extend it to check `from`.
  - `frontend/src/pages/account-workflows.test.tsx`: the existing "signs out from /verify-email with the page's own button" case also checks that `/login` holds no `from`. The `/register` case is unchanged: it stays on the registration form.
- [x] Run, in `frontend/`: `npx vitest run src/auth/SessionProvider.test.tsx src/App.test.tsx src/pages/account-workflows.test.tsx`. Run 23 December 2026 with `src/pages/VerificationPage.test.tsx` and `src/pages/RegistrationPage.test.tsx` too, whose session fixtures gained `signedOut`: 5 files, 90 tests passed. With the guard's change taken out, the new sign-out test in `App.test.tsx` failed, so it is not passing by accident. `account-workflows.test.tsx`'s `start` now also returns its router, so the `/verify-email` case can read the location's state.

## Phase 2: Signing in returns to the page asked for

- [x] Add `frontend/src/auth/signedInDestination.ts`, exporting `signedInDestination(user: User, state: unknown): string`. It is the one answer to "where does a signed-in person go from `/login`?", used by both callers below, so they cannot disagree:
  - A person who still needs to verify their email goes to `/verify-email`, whatever `from` holds. Today that happens because `/safety-files` is a verified route, but some routes, such as `/settings/profile`, are not, and following `from` to one of them would skip verification. The saved page is not kept through verification: see `## Decisions`.
  - Otherwise, read `state.from` with a type guard, never `as`. It must be an object whose `pathname` is a string starting with a single `/`. Reject a `pathname` starting `//` or `/\`, which a browser can read as another site, and `/login` itself. `search` must be empty or start with `?`, and `hash` empty or start with `#`. A valid `from` returns `pathname + search + hash`. Built 23 December 2026 with one more refusal, from the unit's review: any control character in the path, search or hash. A browser drops tabs and newlines before reading an address, so `/<tab>/evil.example` would read as `//evil.example`. The cases for it failed before the check was added.
  - Anything else, including no state at all, returns `/safety-files`, as now.
- [x] In `frontend/src/auth/SessionProvider.tsx`, make `signIn` resolve to the signed-in `User`, which `session.user` already holds, and update `sessionContext.ts` to match. A sign-in reply that names nobody now rejects with "Invalid session response", the same words a malformed session read uses, rather than resolving with no one. `LoginPage` needs it to make the verification decision without waiting for the session state to update.
- [x] In `frontend/src/pages/LoginPage.tsx`, read `useLocation().state`, keep the user that `signIn` returns, and in `onSuccess` navigate to `signedInDestination(user, state)` with `replace`, so **Back** after signing in does not return to the sign-in form. `replace` is new here: today the page pushes `/safety-files`.
- [x] In `frontend/src/App.tsx`, the `/login` route's redirect for a signed-in person becomes `<Navigate to={signedInDestination(user, location.state)} replace />`. It needs `useLocation()` in `App`. A person who opens `/login` directly while signed in has no `from`, so still lands on `/safety-files`.
- [x] Tests:
  - New `frontend/src/auth/signedInDestination.test.ts`: a valid `from` with search and hash is returned whole; no state, a string, `null`, a `from` with no `pathname`, `//evil.example`, `/\evil.example`, `https://evil.example`, `/login` and a bad `search` all return `/safety-files`; an unverified person goes to `/verify-email` even with a valid `from`.
  - New `frontend/src/pages/LoginPage.test.tsx`: with `from` in the router state, a successful sign-in ends on that page; with none, on `/safety-files`; an unverified person ends on `/verify-email`; a refused sign-in stays on the form, as `account-workflows.test.tsx` already checks for the message.
  - `frontend/src/App.test.tsx`: opening `/settings/profile?from=test#details` signed out, then signing in, ends on `/settings/profile?from=test#details`. Opening `/login` while signed in ends on `/safety-files`. This covers the race, because it runs through the real route and the real page together.
- [x] Run, in `frontend/`: `npx vitest run src/auth src/pages/LoginPage.test.tsx src/App.test.tsx src/pages/account-workflows.test.tsx src/pages/VerificationPage.test.tsx`. Run 23 December 2026, with `src/pages/RegistrationPage.test.tsx` too: 6 files and 107 tests passed, then `account-workflows.test.tsx` on its own, 14 passed. Its password reset test fails now and then, on this branch and on a clean copy of `main` alike, so it is not this work's. With the `/login` route's old redirect put back, the new sign-in test in `App.test.tsx` failed: the route redirects before the page, so both needed the helper. `npm run typecheck` and `eslint` on the changed files passed.
- [x] `SAFETY.md` does not change and the commit does not mention it. This changes only which page a person sees after signing in. Every page still makes its own access decision, and no control in `SAFETY.md` names the sign-in redirect.

## Human walk through

On the plan's branch, with the stack up from `./s/up -d` and the demo data seeded, the app opened with `just turva-open`. Use an incognito window for each "fresh window" step, so it starts with no session. About 10 minutes.

1. [ ] Signed in as the demo account, open HAZ-001's **Edit** page in the demo safety file and copy its address. Paste it into a fresh window. Turva shows **Sign in**.
2. [ ] Sign in as the demo account. Turva opens HAZ-001's **Edit** page, not the safety files list. Press the browser's **Back** button: it does not return to the sign-in form.
3. [ ] In a fresh window, open the same address with `#walk-through` added to the end, and sign in. The address after sign in still ends with `#walk-through`.
4. [ ] In a fresh window, open the sign-in page directly and sign in. Turva opens the safety files list, as before.
5. [ ] Signed in, on HAZ-001's **Edit** page, press **Sign out**, then sign in again on the same tab. Turva opens the safety files list, not the Edit page.
6. [ ] Signed in, type the sign-in page's address into the address bar. Turva opens the safety files list.
7. [ ] In a fresh window, register a fictional account, such as `walk.through@example.com`, without verifying its email, then press **Sign out**. Open HAZ-001's address in that window and sign in as the new account. Turva shows the page asking you to verify your email.

## Decisions

- **The saved page is not kept through email verification.** An unverified person who signs in goes to `/verify-email`, and after verifying lands where that page sends them today. Carrying `from` that far would need it to survive the email link, which often opens a new tab where history state is empty. It is not worth it: an account stays unconfirmed only briefly, as decided under `## Open questions`.

- **The page stays in history state, not the address.** A `?next=` parameter would survive a page reload, but anyone could build a link with one, which is the open-redirect risk the issue rules out. The cost is that a reload of the sign-in page forgets the saved page, which falls back to the safety files list, the behaviour today.
- **The `/login` route and the sign-in page share one helper rather than one of them being removed.** Leaving the redirect to the route alone would also work, since the session update triggers it. Keeping both, with one answer, means the page does not depend on the order React happens to render the two in.

## Debrief

Built on `feature/sign-in-return-to-page`, units 1 and 2.

### Your call

- [ ] **A sign-in reply that names nobody now shows an error.** - `signIn` has to hand the sign-in page a person, so a successful reply with no user in it rejects with "Invalid session response", and the form shows it as a failed sign-in. Before, it would have quietly accepted no one. The real server never sends that reply. The plan was silent. My reading. (Unit 2.)

### Open risks

- [ ] **Neither unit was run in a real browser.** - Nothing on screen looks different: the change is which page opens after signing in or out. The routing tests cover it through the real `/login` route and sign-in page together, and the walk through is the check by eye. (Units 1 and 2.)
- [ ] **One password reset test fails now and then, on `main` too.** - "checks matching passwords and completes a password reset without automatic login", in `frontend/src/pages/account-workflows.test.tsx`, failed in about one run in three on its own, here and on a clean copy of `main`. It waits a second for the "Password changed" message, and under load that is not always long enough. Neither unit touches the password reset page. Where it goes, `todo.md` or a new issue, is yours to say. (Found while testing unit 2.)

### Settled

- [ ] **Signing out forgets the page in the shared guard, so every Sign out button does it**, the side bar's and the one on `/verify-email` alike. (Unit 1.)
- [ ] **A session that ends on its own still keeps the page**, as before: the "still redirects to login" tests in `App.test.tsx` now check `from` too. (Unit 1.)
- [ ] **`account-workflows.test.tsx`'s `start` returns its router as well**, so the `/verify-email` sign-out case can check no page is kept. (Unit 1.)
- [ ] **The sign-in page and the `/login` route share `signedInDestination`.** With the route's old redirect put back, "returns to the page asked for after signing in" in `App.test.tsx` failed: the route redirects first. (Unit 2.)
- [ ] **A saved page with a control character in it is refused**, from the review: a browser drops tabs and newlines, so `/<tab>/evil.example` reads as another site. The two cases in `signedInDestination.test.ts` failed before the check. (Unit 2.)
- [ ] **The sign-in page replaces its history entry**, so Back after signing in does not return to the form, as the plan set out. (Unit 2.)
