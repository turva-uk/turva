# SMTP email when set plan

Turva sends account email (invitations, email confirmation and password resets) and the malware scanner's alerts through `MAILERS`, which `app/config/settings.py` builds from the environment. When `EMAIL_BACKEND` is not set, it falls back to SMTP on `localhost`, port 25, with no TLS. No installation has a mail server there, so an installation that forgets the setting fails each time it sends. Development and test.turva.org both set the console backend by hand, which writes each email to the container log and sends nothing. On 22 December 2026 a free Mailgun sandbox delivered Django's test email from a development stack with only `app/.env` changed, so nothing in the code needs to be specific to Mailgun. Issue [#394](https://github.com/turva-uk/turva/issues/394) asks for the sandbox on development and test.turva.org.

This plan makes the console the default, so Turva sends real email only when the environment says SMTP, and then refuses to start without the settings SMTP needs. It lets the Helm chart send by SMTP on test.turva.org, with the login in the `turva-runtime` Secret. Last, it decides what a production installation does with console mail, since the scanner alert that `SAFETY.md` counts as a control under TH-012 would then reach only a log.

## Open questions

- [x] **How does the environment say "send by SMTP"?** - Keep `EMAIL_BACKEND`, defaulting to the console. Answered in `/g`, 22 December 2026. The choices were:
  - **Keep `EMAIL_BACKEND`, defaulting to the console** (recommended). Every `app/.env`, `app/.env.cicd`, CI, the Helm chart, `demo/README.md` and the `./s/mail` guard already use it, so nothing else changes name. Start-up accepts only the console, SMTP and in-memory backends, so a typo in the long dotted name is still caught.
  - **A short new setting, `EMAIL_SENDER=console|smtp`**, read with `env_choice` as `RISK_COLOURS` is. It reads more plainly, but every worktree's `app/.env` and each place above changes, and an old `EMAIL_BACKEND` left in a file would need a warning.
- [x] **Plain SMTP, or Mailgun's own API?** - Plain SMTP. Answered in `/g`, 22 December 2026. Plain SMTP was recommended: it works today, needs no new dependency and lets any provider be used. Mailgun's API, through a Django email package, would add bounce webhooks and tags, which nothing asks for yet.
- [x] **Where does the sending address for test.turva.org live?** - In the `turva-runtime` Secret. Answered in `/g`, 22 December 2026. Recommended: in the `turva-runtime` Secret with the login, not in `helm/turva/values.yaml`. The sandbox's domain is specific to one Mailgun account and need not be in the repository, and #395's change to a real domain then needs no chart change.
- [x] **What does a production installation do with console mail?** - Refuse to start, as an `Error`, with `SAFETY.md` updated under TH-012. Mark Bailey decided as Clinical Safety Officer. Answered in `/g`, 22 December 2026. With `DEBUG` off, the console backend writes every invitation, password reset link and scanner alert into the log, where nobody reads it, and the account links in it are secrets. `scanner_is_configured` already refuses to start without `SCANNER_ALERT_EMAILS` (`safetyfiles.E002`), and TH-012 counts that alert as a control, but with console mail it reaches no one. The choices are:
  - **Refuse to start, as an `Error`** (recommended), the same way E002 does.
  - **Warn, as a `Warning`**, which `manage.py check --deploy` shows and CI's deployment check fails on, but which lets a server start.
  - This changes a control under TH-012, so a Clinical Safety Officer decides it.
- [x] **Does the production check refuse the in-memory backend too?** CI runs its stack with `DEBUG` off and the in-memory backend (`app/.env.cicd`), so refusing it would stop CI's stack. - No: it refuses the console only. The in-memory backend stays for CI and tests, and nobody sets it on a real server by accident, since the default is the console. Answered in `/g`, 22 December 2026.
- [x] **Where does test.turva.org's SMTP host live?** It changes from `smtp.mailgun.org` to `smtp.eu.mailgun.org` if #395 picks an EU domain. - In the `turva-runtime` Secret, beside the login and from address, so #395 needs no chart change. Answered in `/g`, 22 December 2026.

## Before running /f

- [x] **Answer the open questions above**, with `/g`. Answered, 22 December 2026.

## Phase 1: Console by default, SMTP only when it is set

- [x] **Build the mail settings in a function**, `mailers_from_environment()` in `app/config/settings.py`, which returns the `MAILERS` dictionary, so the tests can call it with a changed environment as `test_risk_colours.py` does with `env_choice`. `MAILERS` and `DEFAULT_FROM_EMAIL` are set from it. Rewrite the comment above it to say the console is the default and SMTP is used only when set. Built on 22 December 2026, with the comment as the function's docstring, and `app/accounts/emails.py`'s docstring now says the console is the default.
- [x] **Default `EMAIL_BACKEND` to the console backend.** Accept only `django.core.mail.backends.console.EmailBackend`, `...smtp.EmailBackend` and Django's in-memory backend, trimmed. Anything else raises `ConfigurationError` naming the three, so a typo stops start-up rather than the first send.
- [x] **With the SMTP backend, require `SMTP_HOST` and `SMTP_FROM_ADDRESS`**, raising `ConfigurationError` naming the missing one, rather than falling back to `localhost` or `noreply@turva.org`. Default `SMTP_PORT` to 587 and `SMTP_USE_TLS` to true, the settings that worked with Mailgun, instead of 25 and false. `SMTP_USER` and `SMTP_PASSWORD` stay optional, since a relay inside a network may need neither.
- [x] **Update the places that set mail**:
  - `app/.env.example`: drop the placeholder `mail.example.com` and `system@example.com` values, which would now look meant. Say the console is the default and give the Mailgun sandbox as the worked example of switching, commented out, with no real login.
  - `.github/workflows/ci.yml`, the deployment checks step: add `SMTP_HOST` and `SMTP_FROM_ADDRESS` test values beside its `EMAIL_BACKEND`, since SMTP now refuses to start without them. Built on 22 December 2026 with no change to `ci.yml`: CI copies `app/.env.cicd` to `app/.env`, which already sets both, so a comment there now says the deployment check reads them.
  - `specifications/copilot-instructions.md`, the `MAILERS` note: add that the console is the default and SMTP needs its host and from address.

  The Helm chart still sets the console backend by hand, so test.turva.org is unchanged by this phase.

- [x] **Test it**, in `app/config/tests/test_email_settings.py`:
  - nothing set gives the console backend with no options;
  - the SMTP backend with a host and from address gives those options, port 587 and TLS on by default, and the login when it is set;
  - the SMTP backend without `SMTP_HOST`, and without `SMTP_FROM_ADDRESS`, each raise `ConfigurationError` naming the setting;
  - an unknown backend raises `ConfigurationError` naming the three accepted;
  - the console and in-memory backends never get SMTP options, which the in-memory backend rejects.
- [x] **Run the targeted tests**: `./s/test -k "email_settings or emails"`, with the stack started by `./s/up -d`. Run on 22 December 2026: `./s/test -k "email_settings or emails or mail"`, 118 passed, and `./s/test app/accounts app/config`, 230 passed.

## Phase 2: test.turva.org sends by SMTP

- [x] **Let the chart send by SMTP.** In `helm/turva/templates/config.yaml`, replace the hard-coded console backend with the SMTP backend, and add `SMTP_PORT` and `SMTP_USE_TLS` from new values in `helm/turva/values.yaml` (587, true). The host is not a value: it is in the Secret, as the next step says. Rewrite the comment above them.
- [x] **Read the login from the Secret.** In `helm/turva/templates/_helpers.tpl`, add `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM_ADDRESS` from `turva-runtime`, as `SCANNER_ALERT_EMAILS` is read. `s/deployment/apply-test`'s key check finds them by their `key:` lines, so the next deployment stops, before anything stops, until an administrator adds them. Adding them on the server is an administrator's job, done by hand as `docs/docs/test-deployment.md` says, not by this plan.
- [x] **Update the bats tests** that list the Secret's keys, in `s/tests/deploy-test.bats` and `s/tests/test-host-install.bats`. Built on 22 December 2026, with a new test in `deploy-test.bats`, "a Secret without the SMTP login stops nothing", seen to fail with `SMTP_HOST` taken out of the chart.
- [x] **Update `docs/docs/test-deployment.md`**: add a step beside the `SCANNER_ALERT_EMAILS` one for adding the four keys without printing them, with the same root-only patch file. Replace the paragraph saying console mail is the initial backend, and step 5's "read the alerts in the logs until SMTP is set up", with how mail is sent now. Say that while the sandbox is in use, only its authorised recipients receive anything, so each tester's address and every `SCANNER_ALERT_EMAILS` address must be authorised in Mailgun, and that the mail tends to land in spam. Built on 22 December 2026 as a new "Email" section before "Malware scanner". `s/checks/helm-chart` also gained `check_mail`, which checks in every phase that the chart sends by SMTP on port 587 with TLS, and that the scanner's watch reads the four keys from the Secret.
- [x] **Run the targeted tests**: `./s/test s/tests`, and the chart's render and lint as CI's chart job runs them. Run on 22 December 2026: `./s/test s/tests`, 372 passed. `./s/checks/helm-chart` could not run: Helm is not installed on this machine, so CI's chart job is the first to run it.

## Phase 3: A production installation never sends only to its log

- [x] **Add the production check**, beside the scanner's: a check in `app/accounts/checks.py`, registered from the accounts app's `ready()` as `app/safetyfiles/apps.py` registers `scanners`. With `DEBUG` off it reports the console backend, as the `Error` `accounts.E001`. It leaves the in-memory backend alone, as the open questions decided, because CI's stack runs with `DEBUG` off and that backend. Its message says invitations, password reset links and scanner alerts would go only to the log, and its hint names `EMAIL_BACKEND` and the `SMTP_*` settings. It comes after Phase 2 because test.turva.org runs with `DEBUG` off: before the chart sends by SMTP, an error here would stop it starting. Built on 22 December 2026 as `email_is_sent`.
- [x] **Test it**, in `app/accounts/tests/test_checks.py`: the check reports the console backend with `DEBUG` off, and reports nothing with `DEBUG` on, with SMTP or with the in-memory backend. Built with a fifth test, that the check is registered.
- [x] **Update `SAFETY.md` under TH-012**, as the last open question decided: in "Supplier documents that can harm a computer", the bullet saying a production installation will not start without `SCANNER_ALERT_EMAILS` adds that it will not start while its mail goes only to the log either. The commit message and the description's `### Your call` name TH-012.
- [x] **Run the targeted tests**: `./s/test -k "checks or scanner"`, then `./s/manage check --deploy` with `DEBUG=false` and the console backend, to see the new check report. Run on 22 December 2026: `./s/test app/accounts/tests/test_checks.py app/safetyfiles/tests/test_scanners.py`, 18 passed, and `manage.py check --deploy` in the `web` container with `DEBUG=false` and the console backend reported `accounts.E001`.

## Human walk through

On the plan's branch, with the stack up, your own Mailgun sandbox login to hand and an address authorised on the sandbox. About 10 minutes.

1. [x] Remove `EMAIL_BACKEND` and the `SMTP_*` lines from `app/.env` and run `./s/up -d`. Register a fictional account, then run `./s/mail --open`: the confirmation email is shown, so the console is the default.
2. [x] Set `EMAIL_BACKEND` to the SMTP backend, with no `SMTP_HOST`, and run `./s/up -d`. The `web` container does not start, and `./s/logs web` names `SMTP_HOST` as missing.
3. [x] Add the sandbox's host, login, password and from address, run `./s/up -d`, then register another fictional account with your authorised address. Its confirmation email arrives in that mailbox, perhaps in spam.
4. [x] Set `EMAIL_BACKEND` to `console.EmailBackend` with a typo and run `./s/up -d`. The container does not start, and the log names the three accepted backends.
5. [x] Run `docker compose exec -T -e DEBUG=false -e EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend web python manage.py check`. It reports `accounts.E001`: with `DEBUG` off, email would only be written to the log. It may report the scanner's checks too, since your `app/.env` is set up for development.
6. [x] Put `app/.env` back as you want it and run `./s/up -d`.
7. [x] Once the merged work is deployed to test.turva.org, ask for a password reset there at an address authorised on the sandbox. The reset email arrives. Done on 23 December 2026, after `just test-host-install` installed the new chart and `main` was deployed by hand.

## Decisions

- **Nothing in the code names Mailgun.** It is one SMTP provider, configured entirely by environment values, so #395's change to a real domain, or a change of provider, needs no code change.
- **The production check comes last.** Phases 1 and 2 are each safe on `main` alone: Phase 1 leaves the chart's console backend alone, and Phase 2's new Secret keys stop a deployment before it stops anything. The check would stop test.turva.org if it landed before the chart sends by SMTP.

## Debrief

Built on `feature/email-smtp-when-set`, units 1 to 3.

### Your call

- [x] **Departed from the plan: `ci.yml` is unchanged.** - The plan said to add `SMTP_HOST` and `SMTP_FROM_ADDRESS` to CI's deployment check. CI copies `app/.env.cicd` to `app/.env`, which already sets both, so the check gets them without a change. A comment in `app/.env.cicd` now says the deployment check reads them. (Unit 1.) My call, technical: CI already gets both values from `app/.env.cicd`, 23 December 2026.
- [x] **A blank `SMTP_FROM_ADDRESS` gives `noreply@turva.org` when SMTP is not in use.** - The plan was silent. Before, a blank value gave an empty sender. With SMTP, a blank value stops start-up, as the plan says. My reading. (Unit 1.) My call, technical: it matches the sender Turva used before a blank value crept in, 23 December 2026.
- [x] **An administrator adds four keys to `turva-runtime` before test.turva.org's next deployment.** - `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM_ADDRESS`, as the new "Email" section of `docs/docs/test-deployment.md` says. Without them, the deployment's Secret check stops the deployment before anything is stopped. (Unit 2.) Flag it at the top of the pull request, for whoever deploys next. Answered in `/g`, 23 December 2026. The four keys were then added to test.turva.org's `turva-runtime`, from the Mailgun sandbox, on 23 December 2026, so the pull request says they are in place.
- [x] **`SAFETY.md` changed under TH-012.** - The bullet saying a production installation will not start without `SCANNER_ALERT_EMAILS` now adds that it will not start while its email goes only to the log (`accounts.E001`). You decided the check as Clinical Safety Officer when we ran the grill me skill; the wording is mine. (Unit 3.) Approved as written, the Clinical Safety Officer's decision. Answered in `/g`, 23 December 2026.

### Open risks

- [x] **`./s/checks/helm-chart` has not run.** - Helm is not installed on this machine, so CI's chart job is the first to render and lint the chart with the new `check_mail`. (Unit 2.) My call, technical: left for CI's chart job at `/publish`, which must pass before merge, 23 December 2026.
- [x] **The full local gates did not run before publishing.** - `./s/lint`, `./s/test` and `./s/frontend` were skipped at the author's request, so CI's run on the pull request is the first full run. Each unit's targeted tests and pre-commit hooks passed. Skipped at the author's request in `/publish`, 23 December 2026.

### Settled

- [x] **The production check refuses the console only, not the in-memory backend**, which CI's stack runs with `DEBUG` off. (Unit 3.) Settled in discussion before the build, in `/g` on 22 December 2026.
- [x] **The two fictional passwords in `test_email_settings.py` carry `# nosec B105`**, as the other test fixtures do, after Bandit stopped the first commit. (Unit 1.) My call, technical, 23 December 2026.
