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

## Phase 1: the highlight becomes a shared component

- [x] Move `Highlight`, with `Highlight.module.css`, `slideInside` from `highlights.ts`, and their tests, from `frontend/src/stories/user-stories/` to a new `frontend/src/components/highlight/`, with an `index.ts`. The recorded-box loader, `highlightBoxes` and `HIGHLIGHTED_IMAGES`, stays with the user stories, since it reads their `highlights.json`. `HighlightAround`, `HighlightedButtonPair` and `buttonBox` stay with the user stories: they draw round live elements in made-up views, which guides do not do. Change the user stories' imports, and change nothing they show. Take "For Storybook only" out of `Highlight`'s file comment. Pressing a highlight still hides it for ten seconds, which lets a reader of a guide see what it covers. As built, `HighlightBox` and `slideInside` sit in `components/highlight/box.ts`, and the user stories' `highlights.ts` re-exports the type. The white patch behind an `onWhite` label moved from the `sm` corner to `xs`, since `theme.test.tsx` lets only a mark the size of a line of text take anything but `md`, and the test now lists it as one.
- [x] Add a typed action to a highlight, `HighlightAction = "read" | "press" | "type" | "choose"`, in `components/highlight/actions.ts`. Each action gives a fixed label: "Read this", "Press this", "Type here" and "Choose one". `Highlight` takes either `action` or a free `label`, and the user stories keep their free labels, such as "Open this". A guide uses actions only, so the same instruction always reads the same way. A screen reader hears the label, as now.
- [x] Keep the highlight red, as it is: the ring `--mantine-color-red-8` and the label `--mantine-color-red-9`, with its white halo. It is drawn only over a screenshot, never over a live form, so it cannot be read as a field's error. Say so in `Highlight.mdx`, and that a highlight is never placed over a live page.
- [x] Stories in `Highlight.stories.tsx` for each action and a free label, over a sample screenshot from `frontend/public/user-stories/`. Move `Highlight.mdx` beside them and add the actions to it. `.claude/rules/components.md` asks for a story and a test for each component, and `theme.test.tsx` checks the label is at least 19px.
- [x] Run `npx vitest run src/components/highlight src/stories/user-stories`, and the user-story stories in the `storybook-light` project. Ran on 22 December 2026: `npx vitest run --project unit src/components/highlight src/stories/user-stories src/stories/emails src/theme.test.tsx` (20 files, 222 tests) and `npx vitest run --project storybook-light src/components/highlight src/stories/user-stories` (17 files, 86 tests), all passing, with `npx tsc -b --noEmit` and `npx eslint` clean.
- [x] `SAFETY.md` needs no change, and the commit body says why: this moves a Storybook component into the shared folder and changes nothing a person sees in the app.

## Phase 2: the guides area and the "Create a safety file" guide

- [ ] A guide registry in `frontend/src/guides/registry.ts`: a typed list, `GUIDES`, one entry per guide. Each entry has a `slug`, `title` and `summary`, and a `version`, a whole number raised on every change to its wording. It has `reviewed`, the date its wording was last checked against its sources. It has `sources`, a non-empty list of `{ title, url, publisher, licence, checked }`, where `licence` is the `Literal` `"Open Government Licence v3.0"` and `checked` is the date the page's licence statement was read. And it has `contentHash`, the SHA-256 of the guide's Markdown file. Add `findGuide(slug)` and `guidePath(slug)`, where `guidePath` takes only a registered slug, so a link to a guide that does not exist fails the type check. Reused code keeps the AGPL-3.0 attribution that the port decisions require.
- [ ] The content loader, `frontend/src/guides/content.ts`, reads `frontend/src/guides/content/<slug>.md` with `import.meta.glob(..., { query: "?raw", eager: true })`. Each file opens with a `#` heading that matches the registry's `title`.
- [ ] `GuidesPage` at `/guides`: a `PageHeader` reading "Guides", and one `ActionCard` per guide with its summary. `GuidePage` at `/guides/:slug`:
  - **The body** in `MarkdownView`, with links in the body opened by `onLinkClick`.
  - **A "Sources" section** drawn from the registry, never from the Markdown: each source's title as an `ExternalTextLink`, its publisher and the date it was checked. Then the attribution "Contains public sector information licensed under the Open Government Licence v3.0", linked to the licence.
  - **The guide's version and reviewed date** in the body font.

  An unknown slug shows "That page does not exist.", as the catch-all route does, in `BodyText`. Both pages sit in `frontend/src/pages/`, use only `components/`, and set no width of their own. The routes go in `frontend/src/App.tsx`, inside `<RequireSession verified>`, as Safety files are, so only someone signed in with a confirmed email reads them. Guides call no API, so no endpoint changes.

- [ ] A **Guides** link in the side bar, in `frontend/src/components/navigation/navItems.ts`, after Organisations, with the `book` icon (`IconBook`, already in `appIcons.ts`) and `confirmedOnly: true`, to match its route. The open guide shows beneath it, through `usePageSublink`: Guides › Create a safety file. `SideNav.test.tsx` checks the trail.
- [ ] The guide, `create-a-safety-file.md`, titled "Create a safety file". It follows the real journey in order:
  - pressing **Create safety file** on "Your safety files", or the empty list's card;
  - the **System name**;
  - the **Standard**, and that a deployment file is DCB0160;
  - the **Organisation**;
  - the **Intended use**;
  - the "Recorded in your name" note, and why the first version is attributed to the person creating it;
  - pressing **Create safety file**, and the new file's page, with its documents as drafts marked "To be completed".

  Where it says what DCB0160 asks for, such as an intended use statement, it cites the NHS England source and never paraphrases it as though the words were Turva's own. It describes only what Turva does today. It is written for professional CSOs: no explaining what a CSO already knows, and no line telling them that the clinical decisions are theirs. Plain text in this phase. Phase 3 adds its screenshots.

- [ ] A link to the guide from `SafetyFileCreatePage` (`frontend/src/pages/SafetyFileCreatePage.tsx`), with `guidePath("create-a-safety-file")`, as a `TextLink` reading "Guide: create a safety file", in the introduction below `FormStatus`. Never put it inside a coloured message, and keep `FormStatus` first, so an error stays directly below the title. A test in the page's tests finds the link.
- [ ] Tests in `frontend/src/guides/registry.test.ts`:
  - each registered slug has a file and each file has a registry entry;
  - each file's heading matches its title;
  - each guide has at least one source, and every source is `https`, with the OGL licence and a `checked` date;
  - each `contentHash` matches its file, so changing the wording without raising `version` and the hash fails, with a message saying to do both.

  Page tests in `frontend/src/pages/GuidePage.test.tsx` and `GuidesPage.test.tsx` check that the list shows the guide, that the sources and attribution come from the registry, and that an unknown slug shows "That page does not exist.".

- [ ] A docs page, `docs/docs/writing-a-guide.md`, linked from `docs/mkdocs.yml`. It covers adding a file and its registry entry, citing sources and checking their licence, and raising the version and hash. Add any new words to the cspell config.
- [ ] Update `SAFETY.md` under TH-011, naming the hazard in the commit message. The controls are versioned wording held by its hash, sources drawn from the registry with their licence, and guides kept out of the safety file. Record that the CSO decided on 22 December 2026 that guides carry no fixed disclaimer line and need no separate approval beyond review. TH-011 stays open.
- [ ] Run `npx vitest run src/guides src/pages/GuidePage.test.tsx src/pages/GuidesPage.test.tsx src/pages/SafetyFileCreatePage.test.tsx src/components/navigation src/components/layouts`. Create the create page's test file if it does not exist yet.

## Phase 3: screenshots with highlights in the guide

- [ ] Guide screenshots are taken like the user stories': `frontend/e2e/guides/create-a-safety-file.spec.ts` walks the real app on the throwaway stack and calls `shot()`. Teach `shot()` in `frontend/e2e/user-stories/shot.ts` two things, with the user stories' calls unchanged. It takes an output root, `public/guides` for guides. Each highlight can carry its action: `highlight: { on: locator, action: "press" }`. A guide's boxes and actions are recorded in `frontend/src/guides/highlights.json`, apart from the user stories' file, so neither run rewrites the other's.
- [ ] A recipe, `just guide-screenshots`, runs the guide specs on the same throwaway stack as `s/user-stories/screenshots`. Take the stack's set-up and tear-down into a shared script in `s/user-stories/`, so the two runs build it the same way, and add `s/guides/screenshots` for the guides. The pictures are committed under `frontend/public/guides/<slug>/`, light only, at 1280 pixels wide. No image server and no bucket are needed.
- [ ] A `GuideScreenshot` component in `frontend/src/components/guides/`, with a story and a test. It draws the picture with its alt text, and a `Highlight` over each recorded box, labelled by its action. Its caption is the alt text, so a reader who cannot see the picture still knows what it points at.
- [ ] The guide page draws screenshots. `content.ts` splits a guide's Markdown into blocks. A line that is only a Markdown image, `![Alt text](create-a-safety-file/02-system-name.png)`, becomes a `GuideScreenshot`, and everything between those lines goes to `MarkdownView`. So a guide's text stays plain Markdown, and the spec that takes a picture says where its highlights go and what each asks.
- [ ] The guide's screenshots, one for each step the guide names. The spec signs in as a fictional CSO with no safety files and creates a file for a made-up system:
  - **Create safety file** on the empty list (press);
  - the **System name** field (type);
  - the **Standard** choice (choose);
  - the **Organisation** field (type);
  - the **Intended use** field (type);
  - the "Recorded in your name" note (read);
  - **Create safety file** (press);
  - the new file's "Safety file created" message (read).

  Raise the guide's `version` and `contentHash` for the added images.

- [ ] Tests in `frontend/src/guides/screenshots.test.ts`, failing when:
  - a guide names a picture that is not in `public/guides/`;
  - a picture has no recorded highlight, or a recorded highlight belongs to no picture;
  - a picture has no alt text;
  - an action is not one of the four.
- [ ] Run `npx vitest run src/guides src/components/guides src/components/highlight` and `just guide-screenshots`.
- [ ] `SAFETY.md` needs no change, and the commit body says why: the pictures show only the throwaway stack's fictional data, and the guide's words change only to place them.

## Human walk through

On the plan's branch, with the stack up (`./s/up -d`) and the demo data seeded, signed in as the demo CSO. About 10 minutes.

1. [ ] Click **Guides** in the side bar. The list shows **Create a safety file** with its summary.
2. [ ] Open it. The side bar reads Guides › Create a safety file, with only the guide marked current.
3. [ ] Read down the guide. Each screenshot has a red highlight round what to press, type into, choose or read, labelled "Press this", "Type here", "Choose one" or "Read this".
4. [ ] Click a highlight. It disappears for ten seconds, then comes back.
5. [ ] At the foot, check the NHS England sources, their checked dates and the Open Government Licence attribution. Click a source. It opens the NHS England page it names.
6. [ ] Go to **Safety files** and press **Create safety file**. The create page has a "Guide: create a safety file" link below its title, which opens the guide.
7. [ ] Narrow the window to a phone's width. The guide's text and screenshots fit, and each highlight stays on its element.
8. [ ] Open `/guides/no-such-guide`. The page says "That page does not exist.".

## Decisions

- **Guides live in the app, not in the safety file.** TH-011 asks that guidance stays distinguishable from the CSO's reasoning in the finished document. Keeping guides out of the file's Git history, and never inserting their words into a hazard or document, means nothing in the evidence can be guide text passed off as judgement.
- **The version is held to the wording by a hash.** #59 asks for versioned guidance. A number someone must remember to raise drifts, so the test fails when the wording changes and the hash does not.
- **Sources come from the registry, not the Markdown.** The page draws the sources and the Open Government Licence attribution from typed data, so a guide cannot leave them out, and a test checks each has its licence and checked date.
- **No reader levels.** The guides explain one process to whoever does it, so there is no filtering by role, unlike permissions. If a guide later suits only administrators, that is a field to add then.
- **Pictures are committed, not served by a backend.** The guides hold only fictional screenshots, so `frontend/public/` serves them like the user stories' pictures, with no image server, bucket or sign-in check for images.
- **Progress from recorded evidence is left out.** It needs its own design: what counts as evidence for each step, and how to keep it apart from CSO reasoning and review decisions. #59 keeps it, and nothing here claims a step is done.

## Debrief

Built on `feature/guides-area-and-first-guide`, unit 1.

### Your call

- [ ] **The white patch behind an `onWhite` label now has the `xs` corner, not `sm`.** - `theme.test.tsx` lets only `md`, or `xs` for a mark the size of a line of text, once the stylesheet sits in `frontend/src/components/`. The patch is one line of text high, so it is listed there as a text mark. Keeping `sm` would need a new exception in the corner rule. The user stories' "2. Then press the file" label shows the change. My reading. (Unit 1.)
- [ ] **A highlight given both `action` and `label` shows the action's words.** - A guide only ever gives an action, and a user story only a label, so the plan was silent on both. The action wins, so a guide's wording cannot be overridden by a stray label. My reading. (Unit 1.)

### Settled

- [ ] **`Highlight` moved to `frontend/src/components/highlight/`, with `HighlightAround`, `HighlightedButtonPair` and `buttonBox` left with the user stories.** (Unit 1.)
- [ ] **The four actions read "Read this", "Press this", "Type here" and "Choose one".** (Unit 1.)
- [ ] **The highlight stays red, drawn only over a screenshot.** (Unit 1.)
- [ ] **An empty label is now read out as "Highlighted".** - It was read as ". Press to hide the highlight for ten seconds."; `names an empty label as a plain highlight, not an empty one`, in `Highlight.test.tsx`, failed before the fix. (Unit 1.)

### Screenshots

New Storybook components:

#### Highlight

1. The `Press` story in light mode: a guide's highlight round the button to press, labelled "Press this".

   ![The Press story in light mode](screenshots/2026-12-22-clinical-safety-guides-plan-highlight-press-light.png)

2. The `Press` story in dark mode.

   ![The Press story in dark mode](screenshots/2026-12-22-clinical-safety-guides-plan-highlight-press-dark.png)
