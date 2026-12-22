# Clinical safety guides plan

Turva's funded scope promises guidance that leads a Clinical Safety Officer (CSO) through building the hazard log, arranging safety workshops and giving mitigations to members ([phase-one-scope.md](../specifications/phase-one-scope.md), capability 4, and [#59](https://github.com/turva-uk/turva/issues/59), R12). Today Turva has none. A CSO who is not an expert has nothing in the app to say what DCB0160 asks of them, or which NHS England page to read. On #59 the team asked for a first slice: guidance and links to NHS England's clinical safety guidance reached from the side bar, with live, page by page guidance left for later. That guidance is a hazard of its own. TH-011 in [SAFETY.md](../SAFETY.md) records that someone may treat following the steps as having done the thinking.

This plan adds a **Guides** area, with one guide to start: how to create a new safety file. Each guide is a Markdown page with a version, a reviewed date and its NHS England sources. A guide can show screenshots of Turva with the shared highlight drawn round what to read, press, type into or choose. This is the same highlight the Storybook user stories use, moved into `frontend/src/components/` so the app can use it. The page a guide covers links to it. Guides live in the app, never in a safety file, and nothing from a guide is written into the evidence. Working out progress from recorded evidence, #59's other part, is not in this plan.

## Open questions

- [x] **Is the first slice the guides and the links to them, with progress from recorded evidence left out?** Proposed: yes. #59 keeps the progress part, or it moves to an issue of its own. - Yes: guides and links only, and progress waits. Answered in `/g`, 22 December 2026.
- [x] **Does a guide show its highlights on screenshots, or live on the page the reader has open?** Proposed: on screenshots, as the user stories do. A live highlight over the real page is a guided tour, which #59's comments left for later. `HighlightAround`, which draws round a live element, would be the start of the other way. - On screenshots. Answered in `/g`, 22 December 2026.
- [x] **Who can read the guides: only someone signed in, or anyone?** Signed in is simpler: the list and the pages sit inside `RequireSession`, like Safety files. Public helps someone trying Turva out. The guides hold only fictional data and NHS England links, and the screenshots are served from `frontend/public/` either way. - Signed in only. Answered in `/g`, 22 December 2026.
- [x] **Is the highlight red in the app too?** In the user stories it is a red ring (`--mantine-color-red-8`) with red label text. In the app, red means an error, as `ErrorMessage` and `FormStatus` use it. The other choice is one of `statusColours`, such as `info`, drawn with its `fg` as the line rule asks. - Keep red: one look across the user stories and the guides, and it only appears over pictures, never over a live form. Answered in `/g`, 22 December 2026.
- [x] **Which guides come first?** Proposed, in this order:
  - **What a deployment safety file holds**, with no screenshots.
  - **Build the hazard log** and **Score a hazard**.
  - **Workshops** and **Give a mitigation to a member**.
  - **Bring in the supplier's DCB0129**.

  Answer: just one, how to create a new safety file. The other five, and their phases, are dropped from this plan. Answered in `/g`, 22 December 2026.

- [x] **Which NHS England pages does each guide cite?** Proposed: the DCB0160 standard, its specification and implementation guidance on `digital.nhs.uk`, and NHS England's clinical safety pages. `/f` checks that each page carries the Open Government Licence statement before citing it, and records the date it checked. Mark can name others he relies on. - `/f` finds them, as proposed. Answered in `/g`, 22 December 2026.
- [x] **Does a guide stay hidden until the CSO approves its current version?** Proposed: yes, with an `approved` field in the registry and a "Not yet approved" badge in development. - No: a guide is live once its pull request is merged, and review is the check. There is no approval field. Answered in `/g`, 22 December 2026.
- [x] **Does every guide open with a fixed line saying it does not make clinical safety decisions?** Proposed: "This guide explains the process. It does not make clinical safety decisions, and following it does not make a safety case complete or approved." - No: the readers are professional CSOs, and a line that states the obvious is not wanted. Answered in `/g`, 22 December 2026.
- [x] **Who may turn a standard on or off for an organisation?** Proposed: an organisation administrator, as for the organisation's other settings. For Phase 6. An organisation administrator, the same people who manage members and invitations. Answered in `/g`, 22 December 2026.
- [x] **What does a person see with no organisation, or with several?** Proposed: with none, every standard; with several, a standard any of them uses. For Phase 6. Only the standards in use: with no organisation, no guides; with several, the guides for a standard any of them uses. Answered in `/g`, 22 December 2026.
- [x] **Does the create page offer only the standards in use?** The organisation is still typed as text on the create page, so it cannot tell which organisation's choice applies until the organisation is chosen from a list there. Proposed: wait for that, and filter only the Guides list in Phase 6. For Phase 6. Not yet: the create page's Standard field stays as it is until the organisation is chosen from a list. Answered in `/g`, 22 December 2026.
- [x] **Is turning a standard on or off recorded, and where?** It is an organisation setting, not safety evidence, so PostgreSQL holds it. Proposed: record who changed it and when, beside the setting. For Phase 6. Settled from the code: `record_event()` in `app/organisations/services.py` already records each administrator's change to an organisation, with who and when, so a change to its standards is recorded the same way. Settled in `/g`, 22 December 2026.
- [x] **What does the Guides page say when there are no guides for the person?** Raised in `/g`. It says why: "There are no guides for you yet. Guides show for the standards your organisation uses." Answered in `/g`, 22 December 2026.

## Phase 1: the highlight becomes a shared component

- [x] Move `Highlight`, with `Highlight.module.css`, `slideInside` from `highlights.ts`, and their tests, from `frontend/src/stories/user-stories/` to a new `frontend/src/components/highlight/`, with an `index.ts`. The recorded-box loader, `highlightBoxes` and `HIGHLIGHTED_IMAGES`, stays with the user stories, since it reads their `highlights.json`. `HighlightAround`, `HighlightedButtonPair` and `buttonBox` stay with the user stories: they draw round live elements in made-up views, which guides do not do. Change the user stories' imports, and change nothing they show. Take "For Storybook only" out of `Highlight`'s file comment. Pressing a highlight still hides it for ten seconds, which lets a reader of a guide see what it covers. As built, `HighlightBox` and `slideInside` sit in `components/highlight/box.ts`, and the user stories' `highlights.ts` re-exports the type. The white patch behind an `onWhite` label moved from the `sm` corner to `xs`, since `theme.test.tsx` lets only a mark the size of a line of text take anything but `md`, and the test now lists it as one.
- [x] Add a typed action to a highlight, `HighlightAction = "read" | "press" | "type" | "choose"`, in `components/highlight/actions.ts`. Each action gives a fixed label: "Read this", "Press this", "Type here" and "Choose one". `Highlight` takes either `action` or a free `label`, and the user stories keep their free labels, such as "Open this". A guide uses actions only, so the same instruction always reads the same way. A screen reader hears the label, as now.
- [x] Keep the highlight red, as it is: the ring `--mantine-color-red-8` and the label `--mantine-color-red-9`, with its white halo. It is drawn only over a screenshot, never over a live form, so it cannot be read as a field's error. Say so in `Highlight.mdx`, and that a highlight is never placed over a live page.
- [x] Stories in `Highlight.stories.tsx` for each action and a free label, over a sample screenshot from `frontend/public/user-stories/`. Move `Highlight.mdx` beside them and add the actions to it. `.claude/rules/components.md` asks for a story and a test for each component, and `theme.test.tsx` checks the label is at least 19px.
- [x] Run `npx vitest run src/components/highlight src/stories/user-stories`, and the user-story stories in the `storybook-light` project. Ran on 22 December 2026: `npx vitest run --project unit src/components/highlight src/stories/user-stories src/stories/emails src/theme.test.tsx` (20 files, 222 tests) and `npx vitest run --project storybook-light src/components/highlight src/stories/user-stories` (17 files, 86 tests), all passing, with `npx tsc -b --noEmit` and `npx eslint` clean.
- [x] `SAFETY.md` needs no change, and the commit body says why: this moves a Storybook component into the shared folder and changes nothing a person sees in the app.

## Phase 2: the guides area and the "Create a safety file" guide

- [x] A guide registry in `frontend/src/guides/registry.ts`: a typed list, `GUIDES`, one entry per guide. Each entry has a `slug`, `title` and `summary`, and a `version`, a whole number raised on every change to its wording. It has `reviewed`, the date its wording was last checked against its sources. It has `sources`, a non-empty list of `{ title, url, publisher, licence, checked }`, where `licence` is the `Literal` `"Open Government Licence v3.0"` and `checked` is the date the page's licence statement was read. And it has `contentHash`, the SHA-256 of the guide's Markdown file. Add `findGuide(slug)` and `guidePath(slug)`, where `guidePath` takes only a registered slug, so a link to a guide that does not exist fails the type check. Reused code keeps the AGPL-3.0 attribution that the port decisions require.

  As built, `licence` is `"Open Government Licence v3.0" | "NHS England Information Standard terms"`, not the OGL alone. Research on 22 December 2026: section 8.1 of NHS England Digital's [terms and conditions](https://digital.nhs.uk/about-nhs-digital/terms-and-conditions) releases the site's content under the current Open Government Licence, but section 8.3 excludes the Information Standards from it. A standard, such as the DCB0160 specification, may be copied and re-used in whole or in part, but not adapted or amended without NHS England's consent. Section 8.4 asks for the attribution "Contains information from NHS England, licenced under the current version of the Open Government Licence" for combined content, in NHS England's own spelling. So the guide quotes DCB0160 requirements word for word, with their numbers, and the page shows the attribution only when a source is under the licence. The guide cites the DCB0160 specification, version 3.2 (Amd 25/2018, issued 2 May 2018), and the standard's page on `digital.nhs.uk`, which says NHS England has started a review of DCB0129 and DCB0160. No code was copied, so no file needed an attribution of its own.

- [x] The content loader, `frontend/src/guides/content.ts`, reads `frontend/src/guides/content/<slug>.md` with `import.meta.glob(..., { query: "?raw", eager: true })`. Each file opens with a `#` heading that matches the registry's `title`.
- [x] `GuidesPage` at `/guides`: a `PageHeader` reading "Guides", and one `ActionCard` per guide with its summary. `GuidePage` at `/guides/:slug`:
  - **The body** in `MarkdownView`, with links in the body opened by `onLinkClick`.
  - **A "Sources" section** drawn from the registry, never from the Markdown: each source's title as an `ExternalTextLink`, its publisher and the date it was checked. Then the attribution "Contains public sector information licensed under the Open Government Licence v3.0", linked to the licence.
  - **The guide's version and reviewed date** in the body font.

  An unknown slug shows "That page does not exist.", as the catch-all route does, in `BodyText`. The sources, attribution and version are drawn by a new `GuideSources` component in `frontend/src/components/guides/`, with its stories and tests, so the page holds no reusable interface of its own. Both pages sit in `frontend/src/pages/`, use only `components/`, and set no width of their own. The routes go in `frontend/src/App.tsx`, inside `<RequireSession verified>`, as Safety files are, so only someone signed in with a confirmed email reads them. Guides call no API, so no endpoint changes.

- [x] A **Guides** link in the side bar, in `frontend/src/components/navigation/navItems.ts`, after Organisations, with the `book` icon (`IconBook`, already in `appIcons.ts`) and `confirmedOnly: true`, to match its route. The open guide shows beneath it, through `usePageSublink`: Guides › Create a safety file. `SideNav.test.tsx` checks the trail.
- [x] The guide, `create-a-safety-file.md`, titled "Create a safety file". It follows the real journey in order:
  - pressing **Create safety file** on "Your safety files", or the empty list's card;
  - the **System name**;
  - the **Standard**, and that a deployment file is DCB0160;
  - the **Organisation**;
  - the **Intended use**;
  - the "Recorded in your name" note, and why the first version is attributed to the person creating it;
  - pressing **Create safety file**, and the new file's page, with its documents as drafts marked "To be completed".

  Where it says what DCB0160 asks for, such as an intended use statement, it cites the NHS England source and never paraphrases it as though the words were Turva's own. It describes only what Turva does today. It is written for professional CSOs: no explaining what a CSO already knows, and no line telling them that the clinical decisions are theirs. Plain text in this phase. Phase 3 adds its screenshots.

- [x] A link to the guide from `SafetyFileCreatePage` (`frontend/src/pages/SafetyFileCreatePage.tsx`), with `guidePath("create-a-safety-file")`, as a `TextLink` reading "Guide: create a safety file", in the introduction below `FormStatus`. Never put it inside a coloured message, and keep `FormStatus` first, so an error stays directly below the title. A test in the page's tests finds the link.
- [x] Tests in `frontend/src/guides/registry.test.ts`:
  - each registered slug has a file and each file has a registry entry;
  - each file's heading matches its title;
  - each guide has at least one source, and every source is `https`, with the OGL licence and a `checked` date;
  - each `contentHash` matches its file, so changing the wording without raising `version` and the hash fails, with a message saying to do both.

  Page tests in `frontend/src/pages/GuidePage.test.tsx` and `GuidesPage.test.tsx` check that the list shows the guide, that the sources and attribution come from the registry, and that an unknown slug shows "That page does not exist.".

- [x] A docs page, `docs/docs/writing-a-guide.md`, linked from `docs/mkdocs.yml`. It covers adding a file and its registry entry, citing sources and checking their licence, and raising the version and hash. Add any new words to the cspell config.
- [x] Update `SAFETY.md` under TH-011, naming the hazard in the commit message. The controls are versioned wording held by its hash, sources drawn from the registry with their licence, and guides kept out of the safety file. Record that the CSO decided on 22 December 2026 that guides carry no fixed disclaimer line and need no separate approval beyond review. TH-011 stays open.
- [x] Run `npx vitest run src/guides src/pages/GuidePage.test.tsx src/pages/GuidesPage.test.tsx src/components/navigation src/components/layouts`. As built, the create page's link is tested in `src/pages/workflows.test.tsx`, beside its other whole-app tests, so no separate test file was made. Ran on 22 December 2026: `npx vitest run --project unit src/pages src/App.test.tsx src/components/navigation src/components/layouts src/components/guides src/guides` (28 files, 534 tests) and `npx vitest run --project storybook-light src/components/guides`, all passing, with `npx tsc -b --noEmit` and `npx eslint` clean. The docs site could not be built here: the host `.venv` has no `mkdocstrings`, so `zensical build --strict` and `docs/tests` did not run, and CI runs them at `/publish`. Four whole-app tests that list the side bar's links gained Guides, since a new link is what is correct now.

## Phase 3: screenshots with highlights in the guide

- [x] Guide screenshots are taken like the user stories': `frontend/e2e/guides/create-a-safety-file.spec.ts` walks the real app on the throwaway stack and calls `shot()`. Teach `shot()` in `frontend/e2e/user-stories/shot.ts` two things, with the user stories' calls unchanged. It takes an output root, `public/guides` for guides. Each highlight can carry its action: `highlight: { on: locator, action: "press" }`. A guide's boxes and actions are recorded in `frontend/src/guides/highlights.json`, apart from the user stories' file, so neither run rewrites the other's.

  As built, `shot()` takes `folder: GUIDES` in place of a bare output root, where `GUIDES` names both the pictures' folder and the highlights file, so the two can never be paired wrongly. A guide's highlight without an action throws, so every recorded guide box says what it asks.

- [x] A recipe, `just guide-screenshots`, runs the guide specs on the same throwaway stack as `s/user-stories/screenshots`. Take the stack's set-up and tear-down into a shared script in `s/user-stories/`, so the two runs build it the same way, and add `s/guides/screenshots` for the guides.

  As built, the shared script is `s/user-stories/throwaway-stack.sh`, sourced by both, with `s/tests/guide-screenshots.bats` beside the user stories' bats test. The guides' pictures are taken at double density, as the user stories' are, so the `check-screenshot-size` hook and the floors reach check now cover `frontend/public/guides/` too, with the 2048 KB limit. The pictures are committed under `frontend/public/guides/<slug>/`, light only, at 1280 pixels wide. No image server and no bucket are needed.

- [x] A `GuideScreenshot` component in `frontend/src/components/guides/`, with a story and a test. It draws the picture with its alt text, and a `Highlight` over each recorded box, labelled by its action. Its caption is the alt text, so a reader who cannot see the picture still knows what it points at.

  As built, the alt text is the picture's only description: a visible caption repeating it would be read out twice. Every label sits on the white patch, because the pictures are light and a bare label crossed the field descriptions above the highlighted fields.

- [x] The guide page draws screenshots. `content.ts` splits a guide's Markdown into blocks. A line that is only a Markdown image, `![Alt text](create-a-safety-file/02-system-name.png)`, becomes a `GuideScreenshot`, and everything between those lines goes to `MarkdownView`. So a guide's text stays plain Markdown, and the spec that takes a picture says where its highlights go and what each asks.
- [x] The guide's screenshots, one for each step the guide names. The spec signs in as a fictional CSO with no safety files and creates a file for a made-up system:
  - **Create safety file** on the empty list (press);
  - the **System name** field (type);
  - the **Standard** choice (choose);
  - the **Organisation** field (type);
  - the **Intended use** field (type);
  - the "Recorded in your name" note (read);
  - **Create safety file** (press);
  - the new file's "Safety file created" message (read).

  Raise the guide's `version` and `contentHash` for the added images.

  As built, the CSO is the made-up Sam Okafor of the made-up Hillside Community Health, who creates an account through the screens and confirms its email from the throwaway stack's log, as the colleague in the user stories does. The made-up system is WoundWatch community wound photography. The guide is now version 2. Several pictures are the same page with a different highlight, so their files are identical, and Git stores each once.

- [x] Tests in `frontend/src/guides/screenshots.test.ts`, failing when:
  - a guide names a picture that is not in `public/guides/`;
  - a picture has no recorded highlight, or a recorded highlight belongs to no picture;
  - a picture has no alt text;
  - an action is not one of the four.
- [x] Run `npx vitest run src/guides src/components/guides src/components/highlight` and `just guide-screenshots`.

  Ran on 22 December 2026: `just guide-screenshots` (1 spec passed, 8 pictures); `npx vitest run --project unit src/guides src/components/guides src/components/highlight src/pages src/App.test.tsx src/components/navigation src/components/layouts src/stories/user-stories src/theme.test.tsx` (763 passed, 6 timed out under load, and those 4 files passed when rerun alone, 50 tests); `npx vitest run --project storybook-light --project storybook-dark src/components/guides src/components/highlight` (32 passed); `bats s/tests/user-story-screenshots.bats s/tests/guide-screenshots.bats s/tests/floors-reach.bats`; `s/floors/reach`; `npx tsc -b --noEmit`; `shellcheck`. `just user-story-screenshots` was not run again: it shares the stack script the guides run proved, and its bats test passes.

- [x] `SAFETY.md` needs no change, and the commit body says why: the pictures show only the throwaway stack's fictional data, and the guide's words change only to place them.

## Phase 4: changes from the walk through

From the human walk through, 22 December 2026, at step 5. Changes unit 2, so it lands with `/arpd 2`.

- [x] **The specification link says it downloads a PDF.** NHS England's server sends the DCB0160 specification with `content-disposition: attachment`, so the browser saves it instead of showing it, and a link from Turva cannot change that. As GOV.UK and the NHS label links to files, the link now reads "... specification version 3.2 (PDF, 501 KB, downloads)". A source gains an optional `file` in `frontend/src/guides/registry.ts`, with its format and the size the server gave (512,567 bytes), and `fileNote()`, in `frontend/src/components/guides/fileNote.ts`, turns it into the label. `registry.test.ts` fails when a source's address ends in `.pdf` and it has no `file`.
- [x] **Guides sits above Organisations in the side bar**, in `frontend/src/components/navigation/navItems.ts`, with the whole-app tests that list the side bar's links in order.
- [x] **The Information Standard's terms read "an NHS England Information Standard"**, without "which may be copied but not adapted". The rule still governs how a guide is written, in `docs/docs/writing-a-guide.md` and `SAFETY.md`; the page no longer says it.
- [x] **The Open Government Licence attribution line is gone**, with `OGL_URL`. Each source still names its publisher and its licence. The licence asks anyone reusing it to acknowledge the source with the publisher's attribution statement and, where possible, link to the licence, so the source lines are now the only acknowledgement. Your call, as decided in the walk through.
- [x] **The version line has its own heading, "Guide version"**, after Sources, so it reads as about the guide, not the sources.
- [x] Ran `npx vitest run --project unit src/guides src/components/guides src/components/navigation src/pages/workflows.test.tsx src/pages/hazard-writes.test.tsx src/pages/organisation-workflows.test.tsx src/pages/GuidePage.test.tsx src/App.test.tsx src/components/layouts`, the same in `--project storybook-light --project storybook-dark` for `src/components/guides src/components/navigation`, and `npx tsc -b --noEmit`.
- [x] `SAFETY.md` needs no change: the guides' controls under TH-011 are unchanged, and how a source is labelled or attributed is not a clinical safety control.

## Phase 5: each guide names the standards it is for

From the discussion after the walk through, 22 December 2026: guides and templates for other governance standards, such as ISO 27001, may come later, so a guide says which standards it is for. No other standard is added now: the author decided not to add any other standards for now. Changes unit 2, so it lands with `/arpd 2`.

- [x] Each guide in `frontend/src/guides/registry.ts` names the standards it is for, as `standards`, from the two Turva's API knows (`SafetyFileInput["standard"]`: DCB0160 and DCB0129). "Create a safety file" is for DCB0160. `guidesFor(standard)` lists a standard's guides, and `STANDARD_TITLES` names each standard as the create page does, without its "(template not yet available)" note.
- [x] The Guides page shows each standard's guides under the standard's name, "DCB0160 - deploying a system", and leaves out a standard with no guides yet, so DCB0129 has no heading.
- [x] Guides stay in the app's code, never in a template: a template is copied into each new safety file's Git history, where a guide would become part of the evidence and never be corrected (TH-011). A later template for another standard sits beside `safety-file-templates/dcb0160-deployment/`, and its guides name that standard.
- [x] `docs/docs/writing-a-guide.md` says to name the standards in a new guide's registry entry.
- [x] Tests: `registry.test.ts` fails when a guide names no standard, names one twice or names one Turva does not know, and checks `guidesFor`; `GuidesPage.test.tsx` checks the DCB0160 heading and that DCB0129 has none. Ran `npx vitest run --project unit src/guides src/components/guides src/pages/GuidesPage.test.tsx src/pages/GuidePage.test.tsx src/pages/workflows.test.tsx` (62 passed), `npx vitest run --project storybook-light --project storybook-dark src/components/guides` (14 passed) and `npx tsc -b --noEmit`. `just render` on `/guides` found nothing.
- [x] `SAFETY.md` needs no change: which list a guide sits in is not a clinical safety control.

## Phase 6: an organisation chooses the standards it uses

From the same discussion: turning a standard on or off for an organisation hides its guides, and later its template, together. Only Turva's two standards, DCB0160 and DCB0129, are offered; no other is added. A new unit. Waits on the open questions marked "For Phase 6".

- [x] Add the standards an organisation uses to the organisation's row in PostgreSQL, as a list of Turva's standards, every one on by default so nothing changes for an existing organisation. A setting, not safety evidence, so it lives in the database. The migration only adds a field. Built as a JSON list on `Organisation.standards`, defaulting to every standard, saved in Turva's order (`0003_organisation_standards`).
- [x] A service in `app/organisations/services.py` that changes the standards, for an organisation administrator only, through `administrator()`, recording the change with `record_event()`. An API route in `app/api/organisations.py` reads and changes it through that service, never the model directly. Any member may read it. Validate the list in the serializer: only known standards, and at least one. Built as `update_standards()` and `PUT organisations/<id>/standards/`; the form sends the standards it showed as `expected_standards`, so a change saved by someone else since is refused with a 409 rather than overwritten. Both organisation reads now carry `standards`.
- [x] On the organisation's page, a section "Standards" with a tick box for each standard and a save button, built from shared components. Built at the foot of the page, in a `BaseCard` with `CheckboxField`s and the shared `Form`; saving none is refused before anything is sent. A member who is not an administrator reads a sentence naming the standards instead.
- [x] The Guides page shows only the guides for a standard one of the person's organisations uses. With no organisation, or none using a standard with guides, it shows no guides and says "There are no guides for you yet. Guides show for the standards your organisation uses." A guide for a standard not in use is hidden from the list, not refused: its address still opens it.
- [x] Existing safety files keep their standard, whatever the organisation chooses later.
- [x] The create page's Standard field is unchanged: it still offers both standards, until the organisation is chosen from a list there.
- [x] Tests: the service and route, both refusals (an unknown standard, an empty list) and the authorisation decision, against PostgreSQL with `./s/test -k standards`; the page and the Guides list with `npx vitest run`. Ran `./s/test -k standards` (15 passed), `./s/test -k "organisation or standards"` (115 passed) and `npx vitest run --project unit` on `src/pages/organisation-workflows.test.tsx`, `src/pages/GuidesPage.test.tsx`, `src/guides` and `src/pages/workflows.test.tsx` (100 passed), with the side bar, App, hazard writes, create page, `lib/safety`, guide components and guide page tests (268 passed). `just render` on the organisation page and `/guides` found nothing.
- [x] `SAFETY.md`: state why no change is needed, or the hazard, for the Clinical Safety Officer to decide. No change: the setting chooses only which guides are listed. It grants no access to a safety file, changes no file's standard and enters no safety evidence, and only an administrator may change it, recorded in the organisation's history.

## Human walk through

On `feature/guides-area-and-first-guide`, with the stack up (`./s/up -d`) and the demo data seeded (`./s/seed-demo`), signed in as the demo CSO. About 10 minutes.

1. [x] Click **Guides** in the side bar. The list shows **Create a safety file** with its summary.
2. [x] Open it. The side bar reads Guides › Create a safety file, with only the guide marked current.
3. [x] Read down the guide. It has eight screenshots, each under the step it shows, with a red highlight round what to press, type into, choose or read, labelled "Press this", "Type here", "Choose one" or "Read this" on a white patch.
4. [x] Click a highlight. It disappears for ten seconds, then comes back.
5. [x] At the foot, check the two NHS England sources, the terms each is under and the day they were checked, then the Open Government Licence attribution and the guide's version. Click a source. It opens the NHS England page it names, in a new tab.
6. [x] At the foot, the specification link ends "(PDF, 501 KB, downloads)", there is no attribution line, and "Guide version" heads the version line. Guides sits above Organisations in the side bar.
7. [x] Go to **Safety files** and press **Create safety file**. The create page has a "Guide: create a safety file" link below its title, which opens the guide.
8. [x] Narrow the window to a phone's width. The guide's text and screenshots fit, and each highlight stays on its element.
9. [x] Open `/guides/no-such-guide`. The page says "That page does not exist.".
10. [x] On **Guides**, the guide sits under the heading "DCB0160 - deploying a system", with no heading for DCB0129.
11. [x] As an administrator of the demo organisation, open its page and untick DCB0160 under **Standards**, then save. **Guides** now says "There are no guides for you yet. Guides show for the standards your organisation uses." Tick it again and the guide comes back.
12. [x] As a member who is not an administrator, open the organisation's page. The standards show, with no way to change them.

## Decisions

- **Guides live in the app, not in the safety file.** TH-011 asks that guidance stays distinguishable from the CSO's reasoning in the finished document. Keeping guides out of the file's Git history, and never inserting their words into a hazard or document, means nothing in the evidence can be guide text passed off as judgement.
- **The version is held to the wording by a hash.** #59 asks for versioned guidance. A number someone must remember to raise drifts, so the test fails when the wording changes and the hash does not.
- **Sources come from the registry, not the Markdown.** The page draws the sources and the Open Government Licence attribution from typed data, so a guide cannot leave them out, and a test checks each has its licence and checked date.
- **No reader levels.** The guides explain one process to whoever does it, so there is no filtering by role, unlike permissions. If a guide later suits only administrators, that is a field to add then.
- **Pictures are committed, not served by a backend.** The guides hold only fictional screenshots, so `frontend/public/` serves them like the user stories' pictures, with no image server, bucket or sign-in check for images.
- **Progress from recorded evidence is left out.** It needs its own design: what counts as evidence for each step, and how to keep it apart from CSO reasoning and review decisions. #59 keeps it, and nothing here claims a step is done.

## Debrief

Built on `feature/guides-area-and-first-guide`, units 1 to 4.

### Your call

- [x] **The white patch behind an `onWhite` label now has the `xs` corner, not `sm`.** - `theme.test.tsx` lets only `md`, or `xs` for a mark the size of a line of text, once the stylesheet sits in `frontend/src/components/`. The patch is one line of text high, so it is listed there as a text mark. Keeping `sm` would need a new exception in the corner rule. The user stories' "2. Then press the file" label shows the change. My reading. (Unit 1.) My call, technical. Settled in `/g`, 22 December 2026.
- [x] **A highlight given both `action` and `label` shows the action's words.** - A guide only ever gives an action, and a user story only a label, so the plan was silent on both. The action wins, so a guide's wording cannot be overridden by a stray label. My reading. (Unit 1.) My call, technical. Settled in `/g`, 22 December 2026.
- [x] **Departed from the plan: a source's licence can be the Open Government Licence or "NHS England Information Standard terms".** - NHS England's terms put its website under the Open Government Licence but leave its Information Standards out: a standard may be copied, but not adapted without consent. So the DCB0160 specification is cited under its own terms, the guide quotes requirements 3.1.1 and 4.2.2 word for word, and each source names the terms it is under. The plan's research note under Phase 2 has the sections. (Unit 2.) Settled in discussion before the build, when the sources' terms were checked and the wording changed in the walk through.
- [x] **`SAFETY.md` has a new section, "In-app guides", under TH-011.** - It records three controls: a guide never enters a safety file, every guide cites NHS England from typed data, and the wording is versioned by a hash. It records your decision of 22 December 2026: no fixed disclaimer line, and no approval beyond review. TH-011 stays open. (Unit 2.) Kept as written, with TH-011 open. Answered in `/g`, 22 December 2026.
- [x] **The guide's wording is yours to check as CSO.** - `frontend/src/guides/content/create-a-safety-file.md` says to create the file when the project starts, quoting requirement 3.1.1, and quotes 4.2.2 on intended use. It describes each field as the create page has it today. My reading of what a professional CSO needs. (Unit 2.) Closed in the walk through: steps 3 and 5 read down the guide and its sources. Settled in `/g`, 22 December 2026.
- [x] **The sources and the guide's version are drawn by a new `GuideSources` component.** - The plan put them on the page itself. The page rules keep reusable interface out of pages, so it went into `frontend/src/components/guides/`, with stories and tests. (Unit 2.) My call, technical. Settled in `/g`, 22 December 2026.
- [x] **Every label on a guide's screenshot sits on the white patch.** - The plan did not say. Laid straight over the picture, "Type here" crossed the field description above the System name field, so `GuideScreenshot` always passes `onWhite`. My reading. (Unit 3.) My call, technical. Settled in `/g`, 22 December 2026.
- [x] **A guide's screenshot has alt text and no visible caption.** - The plan said the caption is the alt text. A visible caption repeating it would be read out twice, so the alt text alone describes each picture. My reading. (Unit 3.) My call, technical. Settled in `/g`, 22 December 2026.
- [x] **The guide is now version 2.** - The plan asked to raise it for the pictures. Version 1 was never published, so you may prefer to keep it at 1 until the guide first ships. (Unit 3.) Kept at version 2. Answered in `/g`, 22 December 2026.
- [x] **No `SAFETY.md` change for an organisation's standards.** - The change adds a write only an administrator may make, so it touches permissions, which needs a reason. The setting chooses only which guides are listed: it grants no access to a safety file, changes no file's own standard and enters no safety evidence, and each change is recorded in the organisation's history. (Unit 4.) No change, for the reason given. Answered in `/g`, 22 December 2026.
- [x] **A person in no organisation now sees no guides on the Guides page**, with the sentence you chose, though each guide still opens at its own address and the create page still links to its guide. (Unit 4.) Settled in discussion before the build, in the Phase 6 open questions.

### Open risks

- [x] **The docs site was not built here.** - The host `.venv` has no `mkdocstrings`, so `zensical build --strict` and `docs/tests` did not run on the new "Writing a guide" page and its navigation entry. CI runs them at `/publish`. (Unit 2.) My call, technical: `/publish` and CI build it. Settled in `/g`, 22 December 2026.
- [x] **`just user-story-screenshots` was not run again after its stack set-up moved into `s/user-stories/throwaway-stack.sh`.** - The guides run used the same script end to end and took its pictures, and `s/tests/user-story-screenshots.bats` passes, but the user stories' own run, which takes several minutes, was not repeated. (Unit 3.) My call, technical: carried into the pull request as an open risk. Settled in `/g`, 22 December 2026.
- [x] **The page shows no Open Government Licence attribution line.** - You asked for it to go in the walk through. The licence asks anyone reusing NHS England's website content to acknowledge the source with its attribution statement and, where possible, link to the licence. Each source line still names NHS England and "Open Government Licence v3.0", without a link to the licence, so that is now the only acknowledgement. (Unit 2.) Enough as it is: each source line names NHS England and the licence. Answered in `/g`, 22 December 2026.
- [x] **The full local gates were not run before publishing.** - You asked to skip them: the frontend tests fail in three worktrees for a reason still being looked into, while CI passes. GitHub CI is the gate for this pull request. Decided in `/publish`, 22 December 2026.

### Settled

- [x] **`Highlight` moved to `frontend/src/components/highlight/`, with `HighlightAround`, `HighlightedButtonPair` and `buttonBox` left with the user stories.** (Unit 1.) Settled in discussion before the build.
- [x] **The four actions read "Read this", "Press this", "Type here" and "Choose one".** (Unit 1.) Settled in discussion before the build.
- [x] **The highlight stays red, drawn only over a screenshot.** (Unit 1.) Settled in discussion before the build.
- [x] **An empty label is now read out as "Highlighted".** - `names an empty label as a plain highlight, not an empty one`, in `Highlight.test.tsx`, failed before the fix. (Unit 1.) Settled in discussion before the build.
- [x] **Guides are for people signed in with a confirmed email**, behind `RequireSession verified`, with the side bar link marked `confirmedOnly`. (Unit 2.) Settled in discussion before the build.
- [x] **One guide, "Create a safety file", linked from the create page.** (Unit 2.) Settled in discussion before the build.
- [x] **No disclaimer line and no approval step.** (Unit 2.) Settled in discussion before the build.
- [x] **Four whole-app tests that list the side bar's links now include Guides**, because the new link is what is correct. (Unit 2.) Settled in discussion before the build.
- [x] **Eight screenshots, taken by `just guide-screenshots` on a throwaway stack**, as a made-up CSO of a made-up organisation creating a made-up system. (Unit 3.) Settled in discussion before the build.
- [x] **The screenshot size check and the floors reach check now cover `frontend/public/guides/`**, at the user stories' 2048 KB limit. (Unit 3.) Settled in discussion before the build.
- [x] **The guide page test now reads the version from the registry**, since unit 3 changed the version that was written into it. (Unit 3.) Settled in discussion before the build.
- [x] **The specification link reads "(PDF, 501 KB, downloads)".** - NHS England's server sends the PDF as a download, which a link from Turva cannot change. A source that links to a PDF must say so in the registry, or `registry.test.ts` fails. (Unit 2.) Settled in discussion before the build.
- [x] **Guides sits above Organisations in the side bar**, as you asked in the walk through. (Unit 2.) Settled in discussion before the build.
- [x] **The Information Standard's terms read "an NHS England Information Standard"**, without "which may be copied but not adapted", as you asked. (Unit 2.) Settled in discussion before the build.
- [x] **The version line has its own heading, "Guide version"**, as you asked. (Unit 2.) Settled in discussion before the build.
- [x] **Each guide names the standards it is for, and the Guides page groups guides by standard**, with no other standard added, as you asked. Choosing standards per organisation is Phase 6, still to build. (Unit 2.) Settled in discussion before the build.
- [x] **`fileNote()` sits in its own file, `frontend/src/components/guides/fileNote.ts`**, so the component's file exports only the component and fast refresh keeps working. (Unit 2.) Settled in discussion before the build.
- [x] **The guide's screenshots were retaken after Guides moved above Organisations**, so the side bar in each picture matches the app. (Unit 3.) Settled in discussion before the build.
- [x] **An organisation's standards are a list on its row, every one on by default**, so nothing changes for an organisation that exists already. The migration only adds the field. (Unit 4.) Settled in discussion before the build.
- [x] **A form opened before someone else saved is refused with a 409**, because it sends the standards it showed. The draft is kept, as the role forms keep theirs. (Unit 4.) Settled in discussion before the build.
- [x] **Saving the same standards records nothing in the organisation's history.** `test_saving_the_same_standards_records_nothing` proves it. (Unit 4.) Settled in discussion before the build.
- [x] **The Standards section sits at the foot of the organisation page**, its tick boxes in one fieldset, "Standards this organisation works to", so a screen reader reads them as one group. Saving none is refused before anything is sent. (Unit 4.) Settled in discussion before the build.
- [x] **The history shows the change as `organisation.standards_changed`**, raw, as it shows every other action. (Unit 4.) Settled in discussion before the build.

### Screenshots

1. The Guides page, with the guide under its standard, "DCB0160 - deploying a system", and Guides above Organisations in the side bar.

   ![The Guides page](screenshots/2026-12-22-clinical-safety-guides-plan-guides-list.png)

2. The foot of the "Create a safety file" guide: its last screenshot, with the created message to read, then its sources, with the specification link marked as a PDF download, and the guide's version under its own heading.

   ![The Create a safety file guide](screenshots/2026-12-22-clinical-safety-guides-plan-create-a-safety-file-guide.png)

3. The top of the guide, beneath Guides in the side bar, with its first two screenshots: each under the step it shows, with its highlight labelled on a white patch.

   ![The guide with its screenshots](screenshots/2026-12-22-clinical-safety-guides-plan-guide-with-screenshots.png)

4. The create page, with "Guide: create a safety file" under its introduction.

   ![The create page with its guide link](screenshots/2026-12-22-clinical-safety-guides-plan-create-page-link.png)

5. New Storybook component `Highlight`, its `Press` story in light mode: a guide's highlight round the button to press, labelled "Press this".

   ![The Press story in light mode](screenshots/2026-12-22-clinical-safety-guides-plan-highlight-press-light.png)

6. `Highlight`'s `Press` story in dark mode.

   ![The Press story in dark mode](screenshots/2026-12-22-clinical-safety-guides-plan-highlight-press-dark.png)

7. New Storybook component `GuideSources`, its `CreateASafetyFile` story in light mode: two sources, the first marked as a PDF download, each with its terms and checked date, then the guide's version under its own heading.

   ![The CreateASafetyFile story in light mode](screenshots/2026-12-22-clinical-safety-guides-plan-guide-sources-light.png)

8. `GuideSources`'s `CreateASafetyFile` story in dark mode.

   ![The CreateASafetyFile story in dark mode](screenshots/2026-12-22-clinical-safety-guides-plan-guide-sources-dark.png)

9. New Storybook component `GuideScreenshot`, its `Type` story in light mode: a guide's picture with "Type here" on its white patch.

   ![The Type story in light mode](screenshots/2026-12-22-clinical-safety-guides-plan-guide-screenshot-light.png)

10. `GuideScreenshot`'s `Type` story in dark mode. The picture stays light, as it was taken.

    ![The Type story in dark mode](screenshots/2026-12-22-clinical-safety-guides-plan-guide-screenshot-dark.png)

11. The foot of the organisation page as its administrator sees it: the Standards section, with a tick box for each standard and "Save standards".

    ![The Standards section](screenshots/2026-12-22-clinical-safety-guides-plan-organisation-standards.png)
