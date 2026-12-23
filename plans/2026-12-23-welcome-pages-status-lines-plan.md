# Welcome pages status lines plan

The public pages (sign-in, registration, email confirmation, password reset and an invitation seen signed out) all use `WelcomeLayout`. That layout gives the page's form only 40% of the width, with the welcome panel taking the other 60%. Several of these pages still report how something went in a large filled card: `FormStatus` on success or failure, or `StateMessage`. In that narrow column the card is the loudest thing on the page. After a password reset request, a green "Request sent" card fills the form's column and pushes the "Back to sign in" link down. Sign-in and registration already avoid this: they report a failure with `FormStatusNarrow`, a single red line. `VerificationNoticePage` reports its outcomes with `StatusLine`, a small coloured icon beside a bold title with plain text beneath. `StatusLine`'s own docblock says it was made for the narrow 60:40 pages.

The outcome is one rule for every `WelcomeLayout` page: no `StateMessage`, `ResultMessage` or `FormStatus` card. A success or a state is a `StatusLine`. A failed form send is `FormStatusNarrow`. A page error that is not a form's, such as an unusable invitation, is a `StatusLine` in a new `alert` variant. `AGENTS.md` records the rule beside the matching rule for modals, and a page test fails if a card comes back.

## Open questions

- [x] **Should a success on these pages also change the page's title?** - No. "Reset your password" and "Choose a new password" keep their titles, and only the card becomes a status line. Answered in `/g`, 23 December 2026. `VerificationConfirmPage` already does: once the address is confirmed, its title becomes "Email address confirmed" and a plain sentence follows, with no card and no status line. The password reset request could do the same, for example "Check your email" over the status line, and the new password page could become "Password changed".- [x] **Should the signed-in invitation page change too?** - No: only the 60:40 views change, and the signed-in page keeps its cards. Answered in `/g`, 23 December 2026, after seeing the page. Signed in, `InvitationPage` uses `MainLayout`, not `WelcomeLayout`, so it is not a 60:40 view. It still shows a warning `StateMessage` for an unconfirmed email (`InvitationPage.tsx`, near line 210), a success `FormStatus` for "Membership accepted" (near line 222) and a warning `StateMessage` for an invitation sent to another address (near line 237).

- [x] **Should the bordered line be one named component?** - Yes: `MiniStateMessage`, one component for a success, a failure and a form's failed send on a welcome page, in place of a bordered `StatusLine`, an `alert` `StatusLine` and a bordered `FormStatusNarrow`. Decided in discussion during the walk through, 23 December 2026. Phase 6 builds it.
- [x] **Do the two lines carried over from registration take it too?** - Yes. "A confirmation email was sent" takes a green border and "Account created, but email delivery failed" an amber one, so every outcome on a welcome page looks the same. Decided in discussion during the walk through, 23 December 2026.

## Phase 1: `StatusLine` gains an `alert` variant

- [x] In `frontend/src/components/message-cards/StatusLine.tsx`, add `"alert"` to `StatusLineVariant`, with `IconAlertCircle` from `@/components/icons/appIcons` as its icon and `statusColours.alert.fg` as its colour, the same as every other variant uses its `fg`. An `alert` line takes `role="alert"`, not `role="status"`, so a screen reader announces it at once, as the `StateMessage` it replaces on the invitation page does (that page wraps the card in `<Box role="alert">`). The title stays `BodyTextBold` and the description `BodyText`, in the foundation text colour: only the icon is red, as the "All text is the foundation text colour" invariant in `AGENTS.md` asks. `statusColours.alert` in `frontend/src/styles/semanticColours.ts` already has `fg: "var(--alert-text-color)"`, so the variant name matches the colour's. Update the docblock: name the new variant, say it is for a page's own error that no form sent, such as an unusable link, and that a failed form send uses `FormStatusNarrow` instead.
- [x] In `StatusLine.stories.tsx`, add an `Alert` story, with the invitation page's wording: "This invitation cannot be used", "This invitation is invalid, expired or no longer available. Ask whoever invited you to send a new invitation.", and an `AlertDarkMode` story. The file has no all-variants story, one story for each variant instead, so the new variant follows that. Both pass the axe check in `storybook-light` and `storybook-dark`.
- [x] In `StatusLine.test.tsx`, test that the `alert` variant has `role="alert"`, and that the other three still have `role="status"`.
- [x] Nothing uses the variant yet, so this phase is safe on `main` on its own. Run `npx vitest run --project unit src/components/message-cards` and the `StatusLine` stories in `storybook-light` and `storybook-dark`.

## Phase 2: the welcome pages report outcomes in a line, not a card

- [ ] Add `expectNoMessageCard()` to `frontend/src/test/test-utils.tsx`, beside `expectDirectlyBelowTitle`. It finds `welcome-form` (the `data-testid` on `WelcomeLayout`'s form column) and checks it holds no element with the test id `state-message`, `result-message` or `form-status`. Those are the ids `StateMessage`, `ResultMessage` and `FormStatus` set. Checking what is drawn, rather than what each file imports, means the check holds whatever a page imports, and it covers a card brought in through another component. Each step below calls it in the state it changes.
- [ ] **Password reset request**, in `frontend/src/pages/PasswordResetPage.tsx`. Replace `<FormStatus variant="success" title="Request sent" description={reply} />` with `<StatusLine variant="success" title="Request sent" description={reply} />`, from `components/message-cards`. `reply` is the server's own wording ("If an active account exists for that address…"), which is unchanged. The "Back to sign in" link stays below it. In `account-workflows.test.tsx`, the request test checks the status line says "Request sent" and calls `expectNoMessageCard()`.
- [ ] **New password saved**, in the same file. Replace the success `FormStatus` "Password changed" ("Your previous sessions will no longer work.") with a `StatusLine` of the same words, keeping the "Sign in with your new password" link beneath it. The existing test in `account-workflows.test.tsx` (near line 198) finds it by `role="status"` and its text, which still holds. Add `expectNoMessageCard()` to it. With nothing left using it, take `FormStatus` out of the file's import.
- [ ] **Resending the confirmation email**, in `frontend/src/pages/VerificationPage.tsx`, `VerificationNoticePage`. The form's `<FormStatus />` shows a card both when the resend works ("Email sent", with the server's detail) and when it fails. Replace it with `<FormStatusNarrow />` for the failure. `FormStatusNarrow` draws nothing on success, so the page keeps the server's detail in state from `resend()` and shows `<StatusLine variant="success" title="Email sent" description={detail} />` in the same place. The status lines that come from registration (`location.state.emailSent`, "A confirmation email was sent" or "Account created, but email delivery failed") describe the first email. Once a resend has worked, show the new line in their place rather than beside them, so the page never shows two outcomes at once. Test in `VerificationPage.test.tsx`: a resend that works shows "Email sent" and only that line, and a failed one shows the narrow red line directly below the title, focused. Call `expectNoMessageCard()` in both.
- [ ] **Confirming the email link**, in the same file, `VerificationConfirmPage`. Replace its form's `<FormStatus />` with `<FormStatusNarrow />`. Only a failure ever showed there, since a success swaps the form for the confirmed text. The test "keeps its first title when the link cannot be confirmed" adds `expectNoMessageCard()` and checks the narrow line says "Could not confirm this address". Take `FormStatus` out of the import if nothing else in the file uses it.
- [ ] **An invitation seen signed out**, in `frontend/src/pages/InvitationPage.tsx`. `MissingToken` and `Unusable` each wrap a red `StateMessage` in `<Box role="alert">`. Replace each with `<StatusLine variant="alert" …>` with the same title and description, and drop the `Box`, since the line carries `role="alert"` itself. The two components are also shown on the signed-in page, through `about`, so that page shows the line too. Leave the signed-in page's other cards as they are, as the open question decided. In `organisation-workflows.test.tsx`, the test "or says the invitation cannot be used, and offers nothing to accept" (near line 1187) still finds the alert by its role and title. Add a signed-out case with `expectNoMessageCard()`, and one for the missing token if none exists.
- [ ] Search `frontend/src/stories/user-stories/views/` for the pages above, such as `WelcomeFrame.tsx` and `CreateAccountFromInvitationView.tsx`. Update any story that draws one of these outcomes as a card.
- [ ] Run `npx vitest run --project unit src/pages/account-workflows.test.tsx src/pages/VerificationPage.test.tsx src/pages/organisation-workflows.test.tsx src/test` and the user-story views in `storybook-light` and `storybook-dark`.
- [ ] Render the password reset page after a request, and the signed-out invitation page with an unusable link, at 1440 and 320 pixels wide, in light, as `just render` sets out. Commit them as `plans/screenshots/welcome-pages-status-lines-<description>.png`.
- [ ] `SAFETY.md` needs no change. Only how an outcome is drawn changes: no access, evidence, attribution or risk derivation changes. Invitations touch permissions, so the commit body gives that reason.

## Phase 3: `AGENTS.md` records the rule

- [ ] In `AGENTS.md`, under Core Invariants, add a rule beside "No large message cards in a modal": "**No large message cards on a welcome page.** A page in `WelcomeLayout`, such as sign-in or password reset, gives its form 40% of the width, where `StateMessage`, `ResultMessage` and `FormStatus` are too big. A success or a state is a `StatusLine`; a failed form send is `FormStatusNarrow`; an error that no form sent is a `StatusLine` in the `alert` variant. `expectNoMessageCard` in `frontend/src/test/test-utils.tsx` checks it."
- [ ] In `frontend/src/components/layouts/WelcomeLayout.tsx`, add one sentence to the docblock saying the same, pointing at `StatusLine` and `FormStatusNarrow`, so someone building a new welcome page meets the rule where they start.
- [ ] Run `./s/lint` on the changed files through the pre-commit hooks, which check the spelling and formatting of `AGENTS.md`.

## Human walk through

In this worktree, with the stack up (`./s/up -d`) and the demo data seeded, signed out, in light mode. About 10 minutes.

1. [x] Open `/password-reset`, type the demo account's email address and click **Request password reset**. In place of the form there is a green tick beside a bold "Request sent", inside a thin green border as wide as the column, with the server's sentence beneath it in ordinary text. There is no green fill, and "Back to sign in" sits just below.
2. [x] Open the reset link from the email. Type a new password in both fields and click **Change password**. A green tick and a bold "Password changed" show inside a thin green border, then "Your previous sessions will no longer work.", then the sign-in link. There is no green fill.
3. [x] Open the same reset link again and try to set a password. Directly below the title, a red icon and "Could not change your password" sit inside a thin red border, with the reason and "Your entries have not been cleared." beneath. The fields keep what you typed.
4. [ ] Signed out, open `/organisations/invitations/<any id>` with nothing after a `#`. A red icon beside a bold "The invitation token is missing" shows inside a thin red border, with "Reopen the complete link from the email." beneath it. There is no red fill.
5. [ ] Register a new fictional account, such as `walkthrough@example.com`, so the "Confirm your email address" page opens. A green tick and "A confirmation email was sent" sit inside a thin green border. Click the button to send the email again. The registration line is replaced by a green tick and "Email sent" inside a thin green border, with no green fill.
6. [ ] Open the email confirmation link with its last part changed, so it cannot be confirmed. A red bordered line under the title says "Could not confirm this address", with the reason beneath, and the title stays "Confirm the email address in this link".
7. [ ] Make the window narrow, about phone width, and repeat step 1. The welcome panel is hidden and the status line still reads cleanly, at full width.

## Decisions

- **`StatusLine` gains a variant; no new component is made.** The `alert` case is the one outcome `StatusLine` could not say. `FormStatusNarrow` is for a form's failed send, reads the form's context and focuses itself, so it does not fit an invitation link that is unusable before any form is shown. Adding a variant keeps one component for "how it went, as text" on these pages, and the components rule asks to ask before making a new atomic component.
- **The guard checks what is drawn, not what is imported.** A test that scans each page's imports would be simpler. But `InvitationPage.tsx` holds a welcome view and a `MainLayout` view in one file, so a scan would either block that file's main-layout cards or have to skip it. Checking for the cards' test ids inside `welcome-form` in each outcome's test catches exactly what a person would see.
- **Focus is unchanged on success.** `FormStatus` today takes focus only on a failure, and a success line is announced through `role="status"`. The status lines keep that: a failure, through `FormStatusNarrow`, takes focus, and a success is announced without taking focus.
- **The signed-in invitation page keeps its cards.** It uses `MainLayout` at full width, where a card is not too big, so the rule covers only `WelcomeLayout` pages. Its two link errors keep their cards too, decided in the walk through: only the signed-out page, in `WelcomeLayout`, takes the line.

## Debrief

Built on `feature/welcome-pages-status-lines`, unit 1.

### Your call

- [ ] **Once resend is pressed, the registration line goes.** - The plan said a resend that works replaces "A confirmation email was sent" or "Account created, but email delivery failed". A failed resend takes it away too, and only the red line shows. Keeping it would put an old outcome beside a new one. My reading. (Unit 2.)
- [ ] **A warning is cyan, not amber.** - You chose a border for "Account created, but email delivery failed", and the plan said amber. Turva's warning colour is a dark cyan, `statusColours.warning.fg`, so the line uses that, as every other warning does. My reading. (Unit 1.)
- [ ] **A bordered error's title has no full stop.** - The single red line read "Could not sign you in. Email address or password is incorrect." In the border, the title stands alone, as "Request sent" does, so it reads "Could not sign you in" with the reason beneath. My reading. (Unit 1.)

### Settled

- [ ] **`StatusLine`'s `alert` variant is an alert, with only its icon red.** `IconAlertCircle` takes `statusColours.alert.fg`, and the title and text keep the foundation text colour. `StatusLine.test.tsx` checks the alert role, and that the other three variants stay a status. (Unit 1.)

### Screenshots

1. The new `alert` status line, in light mode.

   ![MiniStateMessage in light mode](screenshots/2026-12-23-welcome-pages-status-lines-plan-mini-state-message-light.png)

2. The same line in dark mode, where the icon takes the lighter red.

   ![MiniStateMessage in dark mode](screenshots/2026-12-23-welcome-pages-status-lines-plan-mini-state-message-dark.png)
