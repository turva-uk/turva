# Styled emails sent plan

Storybook's "Foundations/Emails" story shows Turva's styled, branded emails, rendered by `app/emails/render.py` from Jinja templates in Turva's colours and wordmark typeface. Nothing sends them. The organisation invitation goes out as a plain-text `send_mail` from `app/organisations/services.py`, and email confirmation and password resets use the plain Django templates in `app/templates/accounts/email/`. So the email a person receives looks nothing like the one Storybook shows, and only the invitation has a styled template at all. With the SMTP plan (`plans/2026-12-22-smtp-email-when-set-plan.md`) and the Mailgun sandbox, each email can now be checked in a real inbox rather than only in Storybook.

This plan sends the invitation, the email confirmation and the password reset through the renderer, one email a phase, each with its Storybook preview, and removes the old Django templates as each is replaced. The sender shows as "Turva". The malware scanner's alert stays plain text, since it goes only to the installation's own staff.

## Open questions

- [x] **Does the styled invitation keep "grants membership only"?** The plain invitation sent today ends: "This invitation expires in seven days and grants membership only, not access to safety files or a CSO appointment." The styled template leaves this out. It tells the reader what joining does not give them, which matches ADR 0006 (organisation membership is not evidence authority), so a Clinical Safety Officer decides. The choices:
  - **Keep it, as a note under the button** (recommended). The reader is told the same thing as today, and nobody joins expecting access to a safety file.
  - **Leave it out**, as the styled design does. The invitation page and the safety file itself already show what access a person has.

  Leave it out. The Clinical Safety Officer's decision. Answered 23 December 2026.

- [x] **Do the emails load their fonts from Google Fonts?** `base.html.j2` links a Google Fonts stylesheet for the wordmark typeface. A mail client that loads it tells Google that someone opened a Turva email, and many clients (Gmail and Outlook among them) ignore web fonts anyway. The choices:
  - **Drop the link and use the theme's fallback fonts** (recommended). Nothing is fetched from a third party, and most readers see no difference. The wordmark is an image, so it keeps its typeface.
  - **Keep the link**, so clients that honour web fonts, such as Apple Mail, show the typeface.

  Drop the link and use the theme's fallback fonts. No test is added to stop a fetched font or stylesheet coming back. Answered 23 December 2026.

  Corrected in `/g`, 23 December 2026: the wordmark is not an image. The logo is the square icon alone, and the name "Turva" beside it is text in Finlandica, so without the link most readers would see it in Atkinson or Arial. See the next question.

- [x] **How is the "Turva" name in the email header shown without the Google Fonts link?** It is text in Finlandica today, beside the logo image. The choices were to accept the fallback font, to draw the name as an image, or to keep the link. Draw the name as an image. Answered in `/g`, 23 December 2026.

## Before running /f

- [x] **The SMTP plan's pull request has merged**, so this plan builds on `main` with the console default and the Mailgun settings in place. Merged as #410 on 23 December 2026.
- [x] **This plan is committed with Phase 1.** It was written on 23 December 2026 and left uncommitted until the work starts, so the SMTP plan's branch does not carry it. The work started on 23 December 2026, so Phase 1's commit carries it.
- [x] **Answer the open questions above**, with `/g`. Answered 23 December 2026.

## Phase 1: The invitation is sent styled

- [x] **Add one place that sends a rendered email**, `app/emails/send.py`, with `send_rendered(template: str, context: dict[str, object], to: str) -> None`. It calls `render_email` with `asset_base_url=settings.FRONTEND_BASE_URL`, where `frontend/public/email/turva-logo.png` is served, and sends the text part as the body with the HTML attached as an alternative, through `EmailMultiAlternatives`. The from address joins `rendered["from_name"]` to `settings.DEFAULT_FROM_EMAIL` with Python's `email.utils`, so an inbox shows "Turva". `render.py` and `theme.py` keep importing no Django, as the package docstring promises, so the renderer's tests still need no database. Only `send.py` imports Django. Say so in the package docstring.
- [x] **Send the invitation through it**, in `invite_member` in `app/organisations/services.py`. The context is the inviter's full name (`issuer.user`), the organisation's name, the invited address, the link already built there, and the expiry date written out, such as "30 December 2026". Keep catching `OSError` and returning `False`, as today, so a failed send still reports that the invitation was not emailed.
- [x] **Leave the "grants membership only" note out of the styled invitation**, as `organisation_invitation.html.j2` already does, and say so in `SAFETY.md`, in the paragraph on organisation administration, CSO appointment and named file authority (TH-005, TH-006). Add that from 23 December 2026 the invitation email no longer says it grants membership only, a Clinical Safety Officer's decision: membership grants nothing whatever an email says, and the invitation page names the organisation and who sent it before anyone accepts. Name the change in the commit message.
- [x] **Draw the header's "Turva" name as an image**, `frontend/public/email/turva-name.png`, so it keeps its Finlandica typeface once the Google Fonts link goes. Make it with a script beside `render-previews`, `s/emails/render-name`, run by a new `just email-name` recipe beside `just email-preview`: it opens a small page in Playwright's Chromium (already a frontend dependency) that sets "Turva" in the Finlandica bundled by `@fontsource-variable/finlandica`, at weight 700, 37px and the theme's `header_text` white, and screenshots it with a transparent background at three times that size, so it stays sharp on high-density screens. Commit the image and the script. Built with a bats test, `s/tests/email-name.bats`, and the image is drawn 270 by 111 pixels, shown at 90 by 37. The first drawing came out in Chromium's default serif, found in the walk through on 23 December 2026: the blank page it drew on could not read the font from disk. The font is now embedded in the page, and the script stops if Finlandica has not loaded. In the same walk through the name was made the size of the app's top ribbon wordmark, 37 pixels high (1.96 times the 19px body text, 37.24px), up from 28, and the logo kept its 48 pixels, the author's choice. In `app/emails/theme.py`, replace `header_name: str` with `header_name: EmailImage`, sized to show at 37px high, with the alt text "Turva" so a client that blocks images still shows the name. In `base.html.j2`, the name's cell shows that image instead of text. White on a transparent background works in both colour schemes, because the header band is dark in both (`#716c9e` light, `#1e1b34` dark). The light band was `#54507c`, two shades darker than the app's top ribbon; in the same walk through it was changed to the ribbon's own purple, and the footer, a pale purple wash with dark text, became the same purple band with white text, the author's choices.
- [x] **Drop the Google Fonts link**: take the `<link rel="stylesheet">` out of `base.html.j2`, delete `font_link()` and its `font_link` context value from `app/emails/render.py`, and its test from `app/emails/tests/test_render.py`. Delete `EmailFont`, the theme's `fonts` and `wordmark_font_family`, which nothing uses once the name is an image, and replace `test_sets_the_name_in_the_header_in_the_wordmark_font` with a test that the header shows `turva-name.png` with the alt text "Turva". The web container saw only `frontend/src`, so `docker-compose.yml` now mounts `frontend/public/email` read-only too, as it does for the other files a test reads, so a test can check the image is three times its display size. Body text falls back through the theme's `font_family` stack, Atkinson Hyperlegible Next then Arial.
- [x] **Add `jinja2` to `app/requirements.in`** and run `./s/lock`. It is installed today only because another package needs it, and sent email must not hang on that.
- [x] **Update the docstrings that say "the real sending does not use this yet"**: `app/emails/__init__.py`, `render.py`, `previews.py`, the template's header comment, and the story's header in `frontend/src/stories/emails/Emails.stories.tsx`. Say that the invitation is sent styled, and that confirmation and password reset follow.
- [x] **Run `just email-preview`**, if the template changed, so the committed render and the backend test agree.
- [x] **Test it**:
  - in `app/emails/tests/test_send.py`: the message has the text body, one `text/html` alternative, the "Turva" display name and the logo loaded from `FRONTEND_BASE_URL`;
  - in `app/api/tests/test_organisations.py`: an invitation's email has the styled subject, names the inviter and organisation, holds the invitation link in both parts, and escapes an organisation name containing `<b>`;
  - a send that raises `OSError` still returns the invitation with `False`. The existing `test_only_admins_invite_and_failed_delivery_keeps_cooldown` already checks this, so it now stands in for `send_rendered` rather than `send_mail`, and no second test was added.
- [x] **Run the targeted tests**: `./s/test app/emails app/organisations app/api -k "invitation or email"`, with the stack started by `./s/up -d`.

## Phase 2: Email confirmation is sent styled

- [x] **Write `app/emails/templates/verify.html.j2`** from the components in `_components.html.j2`, with the wording of today's `app/templates/accounts/email/verify.txt`: the greeting by first name, a button to confirm the address, the link written out for copying, that it lasts eight hours and works once, why Turva confirms addresses, and what to do if they did not register.
- [x] **Add it to `previews()`** in `app/emails/previews.py`, with made-up values, and run `just email-preview`, so Storybook's control lists it after the invitation. It also has its own story, `EmailConfirmation`.
- [x] **Send it from `send_verification_email`** in `app/accounts/emails.py`, through `send_rendered`, then delete `verify.html` and `verify.txt` from `app/templates/accounts/email/`.
- [x] **Test it**: update the tests that read the confirmation email in `app/accounts/tests/test_views.py` and `app/api/tests/test_auth.py`, so each checks the styled subject, the link in both parts and the "Turva" sender. The renderer's own tests, in `app/emails/tests/test_render.py`, check the greeting, both links, the wording and that a first name is escaped.
- [x] **Run the targeted tests**: `./s/test app/accounts app/api app/emails -k "verification or email"`.

## Phase 3: Password reset is sent styled

- [x] **Write `app/emails/templates/password_reset.html.j2`**, with the wording of today's `password_reset.txt`, and add it to `previews()`. Run `just email-preview`. It also has its own story, `PasswordReset`.
- [x] **Send it from a password reset form of Turva's own**, `TurvaPasswordResetForm` in `app/accounts/forms.py`, a `PasswordResetForm` whose `send_mail` builds the reset link from the `protocol`, `domain`, `uid` and `token` Django passes it, then calls `send_rendered`. Django still makes the token and finds the user, so nothing about how a reset works changes. Use it in `request_password_reset` in `app/accounts/services.py` (through the API's view) and as `form_class` on the `PasswordResetView` in `app/accounts/urls.py`, then drop the three template names from both and delete `password_reset.html`, `password_reset.txt` and `password_reset_subject.txt` from `app/templates/accounts/email/`.
- [x] **Test it**: update `app/api/tests/test_account_recovery.py` and the reset tests in `app/accounts/tests/test_views.py`, so each checks the styled subject, a reset link that works, the "Turva" sender, and that an unknown address still sends nothing. Django's own `send_mail` logs a failed send rather than raising, so a failure never shows whether an address has an account; the new form does the same for `OSError`, and `test_a_reset_email_that_cannot_be_sent_gives_the_same_answer` in `app/accounts/tests/test_views.py` fails without it.
- [x] **Run the targeted tests**: `./s/test app/accounts app/api app/emails -k "reset or email"`.

## Human walk through

On the plan's branch, with the stack up, `app/.env` set to your Mailgun sandbox, and an address authorised on the sandbox. Fictional names only. About 10 minutes.

1. [x] Open Storybook's "Foundations/Emails" story. The control lists the invitation, email confirmation and password reset, each in light and dark. The header's "Turva" name is in Finlandica, beside the logo, in both.
2. [x] As the demo account's organisation administrator, invite your authorised address. The invitation arrives (perhaps in spam) from "Turva", styled as Storybook shows it. Images from the local stack may not load in a web mail client, since it cannot reach your machine.
3. [x] Register a fictional account with the authorised address. The styled confirmation email arrives, and its button confirms the account.
4. [x] Ask for a password reset for that account. The styled reset email arrives, and its link lets you choose a new password.
5. [x] Ask for a reset for an address with no account. No email is sent, and the page says the same as for a real one.
6. [x] Put `app/.env` back as you want it and run `./s/up -d`.

## Decisions

- **One email a phase.** Each phase changes what one email looks like and removes its old template, so a reviewer compares one Storybook preview with one inbox, and a later phase can wait without leaving an email half moved.
- **The scanner alert stays plain text.** It goes to the installation's own staff, from `app/safetyfiles/scanner_alerts.py`, and its job is to be read quickly in any client.
- **The header name is an image, not a web font.** A fetched font tells whoever serves it that someone opened a Turva email, and Gmail and Outlook ignore web fonts anyway. An image is fetched from Turva's own site, as the logo already is, and shows the same in every client that shows images. The cost is a second image to keep in step if the name or its colour changes, which `just email-name` remakes. A client that forces its own dark mode onto an email may lighten the header band, and white text in an image cannot be recoloured; the logo has the same limit today.
- **Delegation emails (#386) build on this.** Once Phase 1 lands, a new email is a template, a preview and a `send_rendered` call.

## Debrief

Built on `feature/email-sent-styled`, units 1 to 3.

### Your call

- [x] **`SAFETY.md` now says the invitation email no longer claims it grants membership only (TH-005, TH-006).** - Your decision as Clinical Safety Officer, recorded in the organisation access paragraph. It points to the invitation page, which still says joining grants membership only before anyone accepts. (Unit 1.) Settled in discussion before the build: the invitation note was left out as the Clinical Safety Officer's decision, answered in `/g` on 23 December 2026.
- [x] **The web container now mounts `frontend/public/email` read-only.** - The plan was silent. The test that the name image is three times its display size needs to read the image, and the container saw only `frontend/src`. It follows the other read-only mounts a test needs. My reading. (Unit 1.) My call, technical.
- [x] **The confirmation email names the address it confirms.** - It reads "Please confirm `<address>` as the address for your Turva account", where the plain email said "Please confirm your email address for Turva". It also gains the footer every styled email has, "You are receiving this because somebody registered `<address>` for a Turva account". The rest of the wording is unchanged. My reading. (Unit 2.) Seen in walk through step 3 and kept. Settled in `/g`, 23 December 2026.
- [x] **The reset email also gains a button, the link written out and the styled footer**, "You are receiving this because somebody asked to reset the password for the Turva account at `<address>`". Its wording is otherwise the plain email's. My reading. (Unit 3.) Seen in walk through step 4 and kept. Settled in `/g`, 23 December 2026.

- [x] **The walk through changed the header and footer to match the app.** - The name image first came out in a serif, because the drawing page could not read Finlandica; it is now embedded and the script stops without it. The name is the app ribbon's size, 37px. The header band is the ribbon's purple, `#716c9e`, not the darker `#54507c`, and the footer is the same purple with white text. The author's choices in the walk through. (Unit 1, and the previews of units 2 and 3.) Settled in discussion, 23 December 2026.

### Open risks

- [x] **Not yet seen in a real inbox.** - All three styled emails were rendered in Storybook at every width, light and dark, but not sent through the Mailgun sandbox. Walk through steps 2 to 4 check them. (Units 1 to 3.) Closed by walk through steps 2 to 4, in Proton Mail. Settled in `/g`, 23 December 2026.
- [x] **An address a mail client links in the footer should now be white, not the client's blue.** - Found in the walk through on 23 December 2026: Proton Mail linked the footer's email address in its own blue, as Gmail, Apple Mail and Outlook do, 1.4:1 on the new purple footer. Any link in the footer now takes the footer's text colour, underlined, through the rules Apple Mail, Gmail and Outlook.com respect. Only a real inbox adds these links, so a real email is the check. (Unit 1.) Checked in the walk through on 23 December 2026: a fresh invitation in Proton Mail showed the footer address white. Closed by the Proton Mail check above. Settled in `/g`, 23 December 2026.
- [x] **A client that forces its own dark mode may lighten the header band**, and the white name, being an image, cannot be recoloured. The logo has the same limit today. (Unit 1.) Kept as built: forced dark modes usually darken a mid purple rather than lighten it. Answered in `/g`, 23 December 2026.

### Settled

- [x] **The Google Fonts link is gone, with no test to stop it coming back.** (Unit 1.) Settled in `/g`, 23 December 2026.
- [x] **The header's "Turva" is an image, `turva-name.png`, drawn by `just email-name`.** (Unit 1.) Settled in `/g`, 23 December 2026.
- [x] **Body text falls back to Arial for readers without Atkinson Hyperlegible Next installed.** (Unit 1.) Settled in `/g`, 23 December 2026.
- [x] **`jinja2` is named in `app/requirements.in`.** The lock changed only its "via" comment. (Unit 1.) Settled in `/g`, 23 December 2026.
- [x] **`test_only_admins_invite_and_failed_delivery_keeps_cooldown` changed on purpose**, to stand in for `send_rendered` rather than `send_mail`. (Unit 1.) Settled in `/g`, 23 December 2026.
- [x] **`verify.html` and `verify.txt` are deleted from `app/templates/accounts/email/`.** (Unit 2.) Settled in `/g`, 23 December 2026.
- [x] **The confirmation tests in `test_views.py` and `test_auth.py` now check the exact subject, the "Turva" sender and the link in both parts.** (Unit 2.) Settled in `/g`, 23 December 2026.
- [x] **`renderedEmails.ts` no longer says nothing sends these emails**, a docstring unit 1 missed. (Unit 2.) Settled in `/g`, 23 December 2026.
- [x] **`TurvaPasswordResetForm` keeps Django's reset mechanism**, and both the API and the Django reset page use it. A failed send is logged and the answer stays the same, as Django's own does; `test_a_reset_email_that_cannot_be_sent_gives_the_same_answer` fails without it. (Unit 3.) Settled in `/g`, 23 December 2026.
- [x] **The three password reset templates are deleted**, leaving `app/templates/accounts/email/` empty. (Unit 3.) Settled in `/g`, 23 December 2026.
- [x] **A new API test follows the reset email's own link** and sets a new password with it. (Unit 3.) Settled in `/g`, 23 December 2026.

### Screenshots

1. The styled invitation in Storybook, light, with the name drawn as an image in Finlandica and the header and footer in the app ribbon's purple.

   ![The styled invitation](screenshots/2026-12-23-styled-emails-sent-plan-invitation.png)

2. The styled email confirmation in Storybook, light.

   ![The styled email confirmation](screenshots/2026-12-23-styled-emails-sent-plan-email-confirmation.png)

3. The styled password reset in Storybook, light.

   ![The styled password reset](screenshots/2026-12-23-styled-emails-sent-plan-password-reset.png)
