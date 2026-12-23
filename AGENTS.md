# Agent Instructions

Turva is a platform for managing clinical safety evidence for healthcare IT systems - hazards, risk assessments, mitigations and safety cases, with a regulatory-grade audit trail. It is not clinical decision support, does not process patient data, and does not replace a Clinical Safety Officer. It is safety-critical by consequence: a defect here can cause an unsafe system to be deployed in the belief that it is safe.

This file is the entry point for AI coding agents. Read it before changing anything.

Scheduled overnight runs must also follow [the overnight instructions](specifications/nightly.md). For those runs only, that file defines the issue-only work queue, PR-only workflow and narrowly pre-authorised GitHub actions, replacing the general Git workflow below. All other approval requirements and safety invariants still apply.

## Read First

- [specifications/phase-one-scope.md](specifications/phase-one-scope.md) - what the funded build delivers by Christmas. Start here; `roadmap.md` is far wider than current scope
- [specifications/architecture-principles.md](specifications/architecture-principles.md) - especially "Git Is the System of Record"
- [specifications/safety-file-layout.md](specifications/safety-file-layout.md) - the on-disk contract for a safety file
- [specifications/adr/](specifications/adr/) - decisions and their reasoning
- [specifications/core-specification.md](specifications/core-specification.md) - domain model and risk scales
- [specifications/copilot-instructions.md](specifications/copilot-instructions.md) - stack detail, conventions, and known traps
- [SAFETY.md](SAFETY.md) - Turva's own hazards and safety status
- [README.md](README.md) - setup
- [pacharanero/house-style](https://github.com/pacharanero/house-style) - adopted cross-repo standards

## Layout

| Path                     | What it is                                                                                               |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| `manage.py`              | Django entry point, at the root so `app` and `safety_file` are importable siblings                       |
| `app/`                   | The Django project: `config/` settings and urls, `accounts/` users and auth, `safetyfiles/`, the DRF API |
| `frontend/`              | The React + Mantine single-page interface, built with Vite                                               |
| `safety_file/`           | The Git storage layer. No framework imports, by design                                                   |
| `safety-file-templates/` | Templates a new safety file is scaffolded from. Not Django templates                                     |
| `demo/`                  | The fictional demo safety file, built through the production storage layer                               |
| `docs/`                  | The Zensical documentation site                                                                          |

[ADR 0001](specifications/adr/0001-use-django-for-phase-one.md) records why this is Django. [ADR 0003](specifications/adr/0003-react-frontend-over-drf.md) records the return to a React frontend over a DRF API, reversing [ADR 0002](specifications/adr/0002-monolith-over-api-first.md). The FastAPI implementation and the HTMX one are both in Git history.

## Core Invariants

- **Git is the system of record.** Each Clinical Safety Management File is its own Git repository on disk holding a Zensical site. PostgreSQL is an index over those repositories and must be rebuildable from them. No safety evidence may exist only in a database table. If you are adding a table as the authoritative home for safety content, stop and re-read the architecture principles.
- **Risk level is derived, never entered.** Severity and likelihood are captured; risk level is calculated. No code path may let a user set a risk level directly. This logic requires complete test coverage - see TH-008 in `SAFETY.md`.
- **The audit trail is attributable and append-only.** Changes create new commits attributed to the acting user. Never rewrite the history of a safety file repository.
- **Organisation administration is not evidence authority.** Version-2 file teams are recorded in Git and intersected with current membership/appointment identities. Never grant from organisation text, administrator status, old ownership or ancestry. Reappointment must not revive an old grant. Use the shared access services; preserve the file-row, organisation-row, acting-user-row, repository-lock order. See [ADR 0006](specifications/adr/0006-named-file-teams-and-live-appointments.md).
- **The API calls services, never models directly.** A DRF serializer whose `create()` touches `SafetyFile.objects` bypasses the ordering that writes the repository before the index row, and produces a row for a safety file that was never written. Call `create_safety_file()`, `declare_cso()`, and the storage layer. See [ADR 0003](specifications/adr/0003-react-frontend-over-drf.md).
- **Session-based auth, not JWT.** `django.contrib.sessions` with the database backend, and DRF's `SessionAuthentication`. CSRF is enforced on unsafe methods; the client sends `X-CSRFToken`.
- **Email config is `MAILERS`, not `EMAIL_*`.** Django 6.1 deprecated the latter; defining both raises.
- **The container runs as uid 1000, not root.** Do not revert it: as root it wrote root-owned `makemigrations` output into the bind-mounted source tree.
- **Generated files are not hand-edited.** `app/requirements*.txt` and `docs/requirements.txt` are locks; edit the `.in` files and run `s/lock`. `docs/hazards/index.md` inside a safety file is generated on every save.
- **`safety_file/` imports no web framework.** That is what makes it testable without a server, and it has now survived two interface changes and one framework change untouched. Keep it that way.
- **Commit author is always explicit.** Never let Git fall back to global config, `$USER`, or a service account for a safety file commit.
- **A save uses the opened version.** Hazard HTTP writes require `expected_head` inside `repository.edit()`; never substitute a fresh HEAD and retry a stale clinical judgement. Use `repository.snapshot()` for multi-read evidence responses. Dirty trees need inspection, not an automatic reset. See [ADR 0004](specifications/adr/0004-serialised-safety-file-saves.md).
- **PDF builds do not run repository configuration.** Capture committed sources, use the controlled page/appendix scope and trusted build config, and keep generated output outside the repository. Embedded/active content fails visibly; never allow arbitrary local/network fetching to make a failed export appear complete. See [ADR 0005](specifications/adr/0005-controlled-pdf-exports.md).
- **Prettier must not touch `.html`.** Jinja2 templates live there and Prettier mangles `{% %}` and `{{ }}`. Do not add `html` to `types_or` in `.pre-commit-config.yaml`.
- **British English.** cspell runs with `en-GB`.
- **No text below 19px.** Body text, labels, buttons, badges, captions, table cells and headings are all at least 19px, the GOV.UK and NHS minimum. The theme's `xs` and `sm` text sizes are 19px too, so a smaller size prop never shrinks the text. `frontend/src/theme.test.tsx` checks every size.
- **All text is the foundation text colour, the title's.** Body text, subtitles, field descriptions and notes all match the page title. Only text that carries a meaning takes another colour: red for an error, a link's colour, a status badge. `c="dimmed"` draws in the foundation colour too, not a grey; placeholders inside empty fields keep their grey. `frontend/src/theme.test.tsx` checks it.
- **Icons and lines use a status colour's `fg`, never its `bg`.** An icon, a stripe, a bar, a border or the line under or through a word takes `statusColours.<name>.fg`, or `var(--<name>-text-color)` in CSS. `bg`, and the `--<name>-color` variables, are fills for behind text only: every fill is below the 3:1 a graphic needs on the dark card, and axe's own rules do not measure an icon or a line.
- **No link inside a coloured message.** A link's colour cannot be read on the coloured background of a `PageStateMessage`, such as a green "Hazard imported". Name the thing in plain text, such as "HAZ-003", and put any link on the page around the message. `ExtractionPages.test.tsx` checks the decision messages hold no link.
- **No large message cards in a modal.** `PageStateMessage`, `ResultMessage` and `FormStatus` are too big for one, and a pop-up is `PopUpModal`, so a `PageStateMessage` inside one fails a test. Say how it went in text: a small coloured icon beside a bold title, then the explanation, as `FormModal` does. A failed send uses `FormStatusNarrow`, which keeps the draft.
- **No large message cards on a welcome page.** A page in `WelcomeLayout`, such as sign-in or password reset, gives its form 40% of the width, where `PageStateMessage`, `ResultMessage` and `FormStatus` are too big. Every outcome there is a `MiniStateMessage`: the icon and title inside a thin border as wide as the column, green for a success, cyan for a warning and red for an error, with the explanation beneath. Inside a form, given no message, it shows the form's failed send and takes focus. `expectNoMessageCard` in `frontend/src/test/test-utils.tsx` checks that no card is drawn there.
- **A version reference is in the body font, never in `<code>`.** A commit reference reads like the words around it. On a React page, `VersionReference` shows its first eight characters, with the full reference in its tooltip. It is shown in full where the exact version is the evidence, as at sign-off. A document page shows the document's save-count version, which is never an approval, and retains the full copyable safety-file reference in keyboard-accessible Source details so the evidence can be matched to a PDF. A file path is in the body font too, as Mark decided on 10 December 2026: it is part of the sentence, and the code font marked it out for no reason anyone recorded. Commands and document source keep `<code>`.
- **Every hint on hover is `AppTooltip`.** It has the theme's surface, text colour and 19px text, and opens on keyboard focus as well as hover. Nothing uses the browser's own tooltip, from a `title` attribute, or Mantine's `Tooltip` directly: ESLint refuses both, and an `<iframe>` keeps its `title` because a screen reader needs it. Mantine's built-in editor buttons set a `title` themselves, so `ToolbarHint` in `MarkdownEditor.tsx` takes it away. `expectHoverHint` in `frontend/src/test/test-utils.tsx` checks a hint and that no `title` is on the page.
- **Every page shows its trail in the side bar.** From a top link down to the open page, such as Safety files › BP@Home › Hazards › HAZ-001, with only the open page marked current. A page beneath another names its trail with `usePageSublink`, up to four levels below a top link, as a supplier item is: Safety files › BP@Home › Supplier documents › SRC-001 › U-001. A form for a record stops at that record's level.
- **Every page is the same width.** `MainLayout` sets the main area's width once, with `LAYOUT_CONTENT_MAX_WIDTH`, so moving between pages never changes it. A page never sets a width of its own; `MainLayout.test.tsx` checks the pages folder.
- **Every message card is directly below the page's title.** Every state message and every `FormStatus` shows straight after the page's title and any subtitle, above the introduction and any guidance, wherever on the page it is written. `PageStateMessage` draws a state message there and `FormStatus` draws itself there, and ESLint refuses `StateMessage` and `FormStatusCard` anywhere else. Write the message where its condition is worked out. Several written together, such as a refused save and the count of fields to check, go in one `PageOutcomes`, so they keep their order. A link that helps someone recover, such as one to the latest version, comes straight after the error: pass it as `recovery`. A part of the page whose message moved says a short line in its place, such as "Not available.". An error about one field stays beside its field, as does a `FieldNotice`, and a pop-up's message stays under the pop-up's title. A failed download, or a refused action beside a table, does both: its message is directly below the title, and its reason is repeated in red beside it, with `ErrorMessage`, which is not a second alert. `expectDirectlyBelowTitle` in `frontend/src/test/test-utils.tsx` checks the position.
- **Every form submits and reports problems the same way.** The submit button is unavailable only while a save is in progress, or where the person cannot act at all, such as a read-only or locked record or an inactive member: never because a field is empty or invalid. A greyed-out button cannot say what is missing. A press on an incomplete form sends nothing, shows each error beside its own field, and shows "Please check the highlighted fields" with how many fields need attention ("parts" in the document editor) directly below the page's title, or the pop-up's title, with focus moved to it on every failed press. The message never lists the problems, and the form shows no list of them at the bottom. A form built on `Form`, `SubmitButton` or `FormModal` does this already. A form that keeps its own draft, such as `HazardForm`, reports its count through `onProblems`, and its page shows it with `useProblemsStatus`, so the words come from one place, `problemsMessage`.
- **WCAG 2.2 AA is the accessibility standard.** Every page and component meets level AA. AAA is not required: a 36px button passes AA's 24px target size, so do not enlarge controls for AAA's 44px. The 19px text minimum above is stricter than AA, on purpose.
- **One ruff config**, `ruff.toml` at the repo root. It sets `src = ["."]` and excludes `specifications/archive/`. Do not add `[tool.ruff]` to `pyproject.toml`.
- **GitHub Actions are pinned to full commit SHAs** with a `# vX.Y.Z` comment. Confirm the current latest tag from the action's own repo before bumping; never pin from memory.

## Workflow

```sh
./s/up         # start the stack - the primary way to run Turva locally
./s/test       # both Python suites: safety_file (host) and app (container)
./s/frontend   # the frontend gate: types, lint, format, tests, build
./s/lint       # everything CI enforces
./s/manage     # Django management commands: migrate, makemigrations, createsuperuser
./s/psql       # a psql session against the development database
./s/lock       # regenerate dependency locks after editing a .in file
./s/docs       # serve the docs site locally
./s/seed-demo  # build the demo safety file, with an account to sign in as
./s/terraform  # GitHub repository settings, as code; see docs/docs/github-settings.md
```

## Before Every Commit

```sh
./s/lint      # pre-commit --all-files, including the Zizmor Actions audit
./s/test      # storage tests on the host; Django/API tests against container PostgreSQL
```

Do not commit red. CI runs the same checks, on pull requests **and on pushes to
`main`** - until 2026-10-09 the quality workflow explicitly skipped `main`, which
was then the branch this project committed to, so the gate existed everywhere
except where it was needed.

## Git Workflow

- Never commit or push directly to `main`. Every change goes on its own descriptive branch and reaches `main` through a pull request, whoever or whatever wrote it.
- Commit and push each validated coherent parcel to its branch; do not leave completed work only locally.
- Use conventional commit messages (`feat(area):`, `fix:`, `docs:`, `chore(deps):`, `ci:`).
- Ask if the appropriate path is unclear.

## Assurance

- Follow the house-style [class-wide fix directive](https://github.com/pacharanero/house-style/blob/main/agents.md#fix-the-class-not-just-the-instance): find the mechanism, fix it at the shared boundary, test representative paths, and report what you did not fix.
- Review the diff and the validation output after agent changes. Several problems in this repo arose from plausible-looking configuration that was never exercised: an unpinned dependency file silently overriding a pinned one, a test harness that could not override its own environment, a docs link to a path that did not exist.
- For anything touching the risk matrix, the audit trail, permissions, or AI-generated safety content, update [SAFETY.md](SAFETY.md) in the same commit or state why no change is needed.

### Human live-test scripts

When creating or reviewing a pull request whose changes could meaningfully be checked through the user interface or a user workflow, suggest a short, achievable walkthrough. Include it in the PR description's folded details when creating a PR, or in the review comment when reviewing, and point to it in the hand-off. Update it when review fixes change what needs testing.

- Normally aim for 5-15 minutes and 3-7 numbered steps, not a full regression suite. State the time estimate, branch or commit, setup, starting URL, required account role and fictional test data. Give a concrete action and observable expected result for each step.
- Cover the main changed workflow and its most important failure or regression case. Add keyboard, narrow-screen, zoom or colour-scheme checks where relevant; keep longer specialist checks separate and say when they are needed. Automated test commands alone are not a human walkthrough.
- For stacked PRs, offer one cumulative script and say which PRs the test branch includes and which separate changes it does not. Do not imply that testing one branch covers an independent dependency update.
- "Live" means a running local or explicitly authorised isolated test instance, not production. Use fictional data; never reset or reseed existing demo data without permission. Warn before steps that change access or evidence, and use disposable fixtures for them.
- Providing a script does not require a human to run it before merge. The reviewer may skip it based on the change's size, confidence or testing already completed during development. Record it as suggested/not run or skipped, with a brief reason, unless a human reports an actual result. Keep human results separate from agent-run checks. Neither replaces automated gates, independent review or clinical acceptance.
- A PR may omit a walkthrough when it is certain that the change affects neither the interface nor user workflows and no meaningful human check applies. Briefly explain why; do not invent a walkthrough or substitute an unnecessary inspection. If uncertain, provide the script. A change being backend-only or having passing automated tests is not, by itself, an exemption: backend changes can affect user workflows.

## Approval Required

Ask before publishing releases, deleting branches, force-pushing, changing secrets, closing or merging pull requests, bypassing branch protection or deployment approvals, or taking any externally visible action.

- **GitHub settings change only through Terraform, from a merged `main`.** Never change a ruleset or other repository setting through the GitHub website or API, and never run `./s/terraform apply` from a branch or an unmerged edit. Change `terraform/github/`, get the pull request reviewed and merged, check a fresh plan, then apply from an up-to-date `main`. See [GitHub settings](docs/docs/github-settings.md).

Never commit a `.env` file. Never put real patient data, credentials, or a real organisation's unpublished safety case into this repository or into a test fixture.
