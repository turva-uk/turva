# User stories plan

Storybook shows Turva's parts, one component at a time, but nothing in it shows how they add up to a person's work: a Clinical Safety Officer (CSO) signing up, starting a safety file, logging a hazard and controlling it. Reviewers, new developers and the people Turva is shown to have to run the app and find their own way through it to see that. A user story in Storybook tells one such journey as a run of screenshots of the real app, one step to a story, with a short title and caption on each, and a small panel in the bottom right to step back and forward through it like slides.

This plan builds the frame for those stories first, then a script that photographs each journey through the real app on a throwaway stack, then one story per phase. The screenshots are committed, because Storybook builds in CI with no app running to photograph. No real view changes in this work: a step either photographs a view as it is today, or shows a view made up in Storybook for something Turva does not have yet. The stories live in `frontend/src/stories/`, which app code never imports. The stack starts on top of the views stack, at `feature/views-long-button-words-wrap`, and moves onto `main` once that stack has merged.

## Open questions

- [x] **What is the stack key?** Every branch in a stack opens with the same key, chosen before the first push, because renaming a pushed stacked branch closes its pull request. - `user-stories`, as in `feature/user-stories-step-through-frame`. Answered in `/g`, 3 December 2026.
- [x] **How does `/f` start a stack that is not on `main`?** `just stack-new` refuses to start a stack anywhere but the tip of `origin/main`, and the landing skills stop on a branch that is in no stack, so neither can start this one on top of the views stack. The choices were a `base` argument to `stack-new` in mark-house-style, waiting for the views stack to merge, or starting it by hand. - By hand, now: Claude starts the stack with `gh stack init --base feature/views-long-button-words-wrap feature/user-stories-step-through-frame`, and builds and commits Phase 1 on it outside `/f`. `/f` then runs Phases 2 onwards, adding each branch on top with `just stack-add` as usual. No change to the stack tooling. Answered in `/g`, 3 December 2026.
- [x] **Which stories, and in what order?** The phases below propose four: a CSO getting started, adding a hazard, controlling it with a mitigation, and bringing a colleague onto the file's team. Each is its own phase, so the list can grow or shrink without touching the frame. - All four, in that order. Answered in `/g`, 3 December 2026.
- [x] **Does the screenshot run use a throwaway stack, or the dev stack?** A story creates what it shows, an account, a safety file, a hazard, so a run on the dev stack leaves its records in the dev database and its commits in the dev safety files, and a second run finds the first run's account already there. - A throwaway Compose project per run, with its own ports, database and safety file folder, taken down when the run ends. The safety file folder in `docker-compose.yml` comes from a variable for it, with today's folder as the default (Phase 2). Answered in `/g`, 3 December 2026.
- [x] **How does a step show its screenshot?** `components/` has no image component, and `components.md` says to ask before creating a new atomic one. The step lives in `src/stories/`, not `components/`, so one choice was Mantine's `Image` there. - A new shared `Image` in `components/images/`, with a story and a test, which `UserStoryStep` uses and the app can use later. Asking was the point of the rule, so this answer is the go-ahead for it. Answered in `/g`, 3 December 2026.
- [x] **Is about 1.5 MB of PNGs a story acceptable in the repository?** Screenshots at double density run to around 200 KB each. Four stories of seven to twelve steps come to about 6 MB, and every retake adds the same again to Git history. - Yes: PNG at double density, sharp on a high-resolution screen. Answered in `/g`, 3 December 2026. Changed by Mark during Phase 3, 3 December 2026: PNG at normal density, for every story. A tall page at double density ran past the 500 KB that `check-added-large-files` allows a new file, and lossless re-encoding made the files larger, not smaller. Each story is now about 1 MB. Phase 2's pictures were retaken and its commit amended. Changed back by Mark on 4 December 2026: PNG at double density again, because the normal-density pictures were not good enough to show clients. `check-added-large-files` keeps its 500 KB limit for every other new file, and allows the user story screenshots up to 2 MB. All the pictures come to about 11 MB, the largest 740 KB.
- [x] **How does a story get past confirming an email?** On the throwaway stack, Django's console backend prints each email to the web container's log. - The script reads the link from the throwaway stack's log, as `demo/console_email.py` reads emails, and opens it, never printing or saving it, so the story shows the step a real person takes. The same goes for the invitation link in Phase 5. Answered in `/g`, 3 December 2026.
- [x] **How is the colleague story split?** Turva has no page to create an organisation, so the script provisions one, and the story then runs from the invitation through to the file team: about 15 to 20 steps. - One long story, in one phase. Answered in `/g`, 3 December 2026.
- [x] **Is Phase 2 split into the screenshot run and the first story?** It holds the Compose variable, Playwright, the script and recipe, and the whole first story. - No: one pull request, so the script is reviewed with something real using it. Answered in `/g`, 3 December 2026.
- [x] **Does this work change any real view?** - No. Every step photographs a view as it is today, or shows a view made up in Storybook. A page in `frontend/src/pages/` that looks wrong in a screenshot is noted in the pull request, not fixed here. Answered by Mark in `/g`, 3 December 2026.
- [x] **How does a step show a made-up view?** - Rendered live in the step, built from shared components with sample data, beneath a note saying Turva does not have it yet, so it keeps up with the components. A step takes either a screenshot or a made-up view (Phase 1). Answered in `/g`, 3 December 2026.
- [x] **Where do these stories use a made-up view?** - Only at the start of Phase 5: the operator creating the organisation, which Turva has no page for. The script still provisions it behind the scenes for the real steps that follow. Answered in `/g`, 3 December 2026.
- [x] **Does `/f` stop before committing Phase 5?** Turva's plan rules treat a change to who can edit a safety file as irreversible. - No. Phase 5 photographs the existing pages adding a colleague to a made-up file on a throwaway stack; it changes no rule about who can edit, and grants nobody anything. Its pull request's `## Risks` says so. Answered in `/g`, 3 December 2026.
- [x] **Can someone who is not a CSO be a collaborator on a safety file?** Today `app/safetyfiles/teams.py` refuses to save a team naming anyone without a current CSO appointment, and ADR 0006 names "CSO collaborators". Allowing others would mean amending ADR 0006, a `SAFETY.md` note and a CSO's decision. - No change for now: collaborators stay appointed CSOs, and people who are not CSOs will add evidence as mitigation-scoped delegates (R13, #60 and #61). Answered by Mark, 4 December 2026.
- [ ] **What do the captions call the person who runs the organisation and leads the clinical safety work?** "Lead CSO" is not a role in Turva: it appears only as sample job-title text in tests and `demo/README.md`. The administrator need not be a CSO, and in the stories one person happens to be both. One choice is to name them by the job they are doing in each step: "the administrator" in stories 4 to 6, a line in story 8 saying they appoint themselves as a CSO too, and "the accountable CSO" in stories 9 to 12. Story 5's first caption keeps "the lead CSO" for now, in Mark's wording of 4 December 2026.
- [ ] **May opening an invitation's link confirm the invited email address?** Story 7 shows a joining flow with no second email: the invitation was sent to that address, so opening its link from that inbox shows the person can read its email, as a confirmation link does. Today registration always sends a confirmation email, and ADR 0006 asks for "the same verified email identity". Taking it would change how an address is confirmed (TH-005 in `SAFETY.md`), so it needs a decision, and an ADR if agreed, before the real pages change.
- [x] **Does story 13 keep the step asking for an authenticator code at sign-off?** Turva has no authenticator app or two-factor sign-in, and no ADR, spec, issue or older code plans one. The code dialog and the sign-off panel came across with the Storybook components, and Marcus's `83df674` of 19 November 2026 made the panel say no two-factor setup is built. - Yes: the step stays, as a proposal shown in the story. Answered by Mark, 4 December 2026.
- [ ] **Should a styled email load its font from Google?** The styled email links a web font, so a mail app that loads it would contact Google for every email opened. Leaving the link out falls back to a system font.
- [ ] **What should "File team" be called?** The page and side bar say "File team", from ADR 0006. It reads like any computer file, and it holds only CSOs. "Safety file team" or "CSOs on this file" were suggested on 4 December 2026. Renaming it changes real pages.
- [ ] **Should the real invitation pages follow story 7?** The cards for creating an account or signing in, the invited address filled in and fixed, coming straight back to the invitation, and "Declare that you act as a CSO" offered after accepting. Not yet raised as an issue.
- [ ] **Should a client be able to turn off "Create an account" on the sign-in page?** Anyone can register today, from #5 in 2025, and nothing records MBPCC asking for it. Raised as #216, in the MBPCC contract scope at P3. Story 3 shows the link as it is.

## Before running /f

- [x] **Start the stack, and build Phase 1 by hand.** On a clean checkout of `feature/views-long-button-words-wrap`, run `gh stack init --base feature/views-long-button-words-wrap feature/user-stories-step-through-frame`, check `just stl` draws the new branch on the views branch, then build Phase 1 and commit it there. Claude does it when Mark types `i`, and commits only when he asks, as usual. Tick Phase 1's steps as they are done; `/f` starts at Phase 2. Done 3 December 2026: Phase 1 was committed on that branch with a plain `git commit`, then landed by `/f`.

## Phase 1: The step-through frame

Branch `feature/user-stories-step-through-frame`. Storybook only: no page changes, and no screenshots of the app yet. Built by hand before `/f` runs, as the open question on starting the stack decided. The branch starts with no commit of its own, so its first commit is a plain `git commit`, never `just stu`: on a bare branch that would amend the views commit beneath it. After that first commit, `just stu` is right again.

- [x] Add `@storybook/addon-links` to `frontend/package.json`'s dev dependencies, at `10.6.1`, the version `addon-a11y` and `addon-docs` are on, with `npm install` updating `package-lock.json`. Register it in `frontend/.storybook/main.ts`, with a comment saying the user stories' back and forward buttons use its `linkTo` to move from one step's story to the next. Nothing else in Storybook uses it.
- [x] Register `IconArrowRight` in `frontend/src/components/icons/appIcons.ts`, in both its export list and `iconCatalogue`, in alphabetical order. `IconArrowLeft` is there already.
- [x] Create `Image` in `frontend/src/components/images/`, with an `index.ts`, a `.stories.tsx` and a `.test.tsx`, as `components.md` asks of every new component. A thin wrapper over Mantine's `Image`: `src`, a required `alt`, so no picture reaches a screen reader unnamed (WCAG 1.1.1), and an optional `className`. It keeps the image's own proportions at full width, with a border and radius from the design system's variables. The story shows a sample picture from `frontend/public/` in light and dark; the test checks the alt text and the source.
- [x] Create `frontend/src/stories/user-stories/UserStoryNavigation.tsx`, with a CSS module: two `IconButton`s, "Previous step" and "Next step", hovering in the bottom right over whatever the step shows, inside a `nav` landmark named "User story". A button with nothing to go to is disabled, so the first step has no way back and the last no way on. Beneath them a `StoryNote`, from `src/stories/variants.tsx`, says "Navigate story. This component is not part of the final app", so nobody mistakes the panel for something Turva shows. The panel's border, background and shadow come from the design system's variables, never Mantine's `gray` scale, as `components.md` sets out, so it passes the accessibility gate in light and dark. Give it a `.stories.tsx` showing the first, a middle and the last step, and a `.test.tsx` checking the names, the disabled buttons and the note.
- [x] Create `frontend/src/stories/user-stories/UserStoryStep.tsx`, with a CSS module. It takes a `Step`, its number, the total, and the back and forward handlers. A `Step` is `{ title, caption }` with one of two things: an `image`, a screenshot of a real view, or a `view`, a function returning a view made up in Storybook for something Turva does not have yet. Tell the two apart with a type guard, `isMadeUpStep`, not `as`. The step shows a `Heading` reading "Step 3 of 7: Describe it", the caption as `BodyText`, then either the screenshot in the new `Image`, with `Screenshot: <title>` as its alt text, or the made-up view rendered live beneath a `StoryNote` saying "Made up for this story: Turva does not have this view yet", then `UserStoryNavigation`. Rendered live, a made-up view keeps up with the shared components it is built from. Leave room at the foot so the last of the step is not under the panel. The image path is beneath `frontend/public/`, which Storybook already serves through `staticDirs`, as `/user-stories/<story>/<NN>-<name>.png`.
- [x] Create `frontend/src/stories/user-stories/stepStory.tsx`: given a story's title, its steps and an index, it returns the Storybook story for that step, with back and forward wired by `linkTo` to the stories either side. Storybook reads a story's id from its export's name, so each story file exports `Step01` to the last, and `stepStory` reaches step _n_ through `storyNameFromExport("Step0n")`. Write the reason in its file comment, since it is the part a reader will not guess.
- [x] Create `UserStoryStep.test.tsx`: the heading says which step it is, the screenshot is named for the step, a made-up step renders its view beneath the note and shows no screenshot, and the navigation is wired to the steps either side. Phase 2 adds the checks on each real story.
- [x] Add any new spelling words to `cspell.config.json`'s `words`, in alphabetical order. None were needed: the pre-commit hook spell-checks Markdown only, and the plan passes.
- [x] Check: `npx vitest run src/stories/user-stories src/components/icons src/components/images` in `frontend/`, then `just sbt` for the new stories in light and dark, and `./s/frontend build-storybook`. The pull request's `## Risks` says `SAFETY.md` needs no change: no page uses anything here yet.

As built, on 3 December 2026:

- **The stack was started from a new branch.** `gh stack init --base` refuses to run while the checkout is on a branch that is already in a stack, so `feature/user-stories-step-through-frame` was cut from the views branch with `git switch -c` first, then registered with `gh stack init --base feature/views-long-button-words-wrap feature/user-stories-step-through-frame`.
- **The step types live in `steps.ts`**, apart from the components, so the type guard `isMadeUpStep` sits beside the types it narrows.
- **A screenshot's path has no leading slash**, such as `user-stories/<story>/01-sign-in.png`. `UserStoryStep` puts `import.meta.env.BASE_URL` in front, as `BrandSpinner` does for its picture, so the paths still work if Storybook is ever served beneath a folder.
- **The frame has stories of its own**, under "User stories/Frame": the navigation at the first, a middle and the last step, and a step of each kind. The real stories sit beside them under "User stories".
- **The screenshots for the pull request found two things**, fixed before it landed: the navigation panel is taller than the first room left at a step's foot, so the foot is now 13rem; and the dashed edge round a made-up view vanished in dark mode, so it takes Mantine's default border colour rather than the cards'.
- **Checks run**: `npx vitest run --project=unit src/stories/user-stories src/components/images src/components/icons` (7 files, 84 tests passed), `npx vitest run --project='storybook-*'` on the same folders (14 files, 38 axe checks in light and dark passed), `npm run typecheck`, `eslint` and `prettier --check` on the changed files, and `npm run build-storybook`, all passing. The links between steps are first exercised by a real story in Phase 2.

## Phase 2: The screenshot run, and a CSO getting started

Branch `feature/user-stories-cso-getting-started`. The first story, with what takes its pictures.

- [x] Make the safety file folder in `docker-compose.yml` a variable: `${TURVA_DATA_DIR:-./.turva-data}/safety-files`, with a comment saying the screenshot run points it at a folder of its own. The default is the folder used today, so the dev stack and every existing worktree are unchanged. Extend the test that reads `docker-compose.yml` for running two stacks side by side, so it checks the folder has a default and is read from the variable. The pull request's `## Risks` names this change: it is the mount for the system of record, and the default is what keeps every existing stack pointing where it did.
- [x] Add `@playwright/test` to `frontend/package.json`'s dev dependencies at `1.64.1`, the version of `playwright` already there, so one browser download serves both.
- [x] Create `frontend/playwright.user-stories.config.ts`: tests from `e2e/user-stories/`, one worker and in order, since a later story may build on an earlier one; a two-minute timeout; Desktop Chrome at 1280 pixels wide, double density, light mode only; the base URL from `E2E_BASE_URL`. Its comment says this is a build step, not a test of the app, so no test suite and no CI job runs it. Add it and `e2e/` to `tsconfig.node.json`'s `include`, so `tsc -b` checks them. Vitest's unit project only collects `src/**/*.test.{ts,tsx}`, so it will not pick up the specs.
- [x] Create `frontend/e2e/user-stories/shot.ts`, which takes one screenshot into `frontend/public/user-stories/<name>.png`. Before it shoots it moves the mouse to the corner, so nothing is photographed lit up by a hover; waits for `document.fonts.ready`, so no step shows the fallback font; and grows the window to the page's `scrollHeight`, so a long page is shown whole with the footer at its foot. Never `fullPage`, which stitches the pinned footer across the middle.
- [x] Create `s/user-stories/screenshots`, with a `justfile` recipe, `user-story-screenshots`, alias `uss`, that passes its arguments through to Playwright. It starts a throwaway stack as its own Compose project, with free ports and `TURVA_DATA_DIR` set to a new temporary folder it creates itself, so Docker cannot make it as root; waits for it with `--wait`; runs the migrations; builds the demo safety file into that folder with `demo/build.py <folder>/safety-files/demo-bp-at-home` and adopts it with `manage seed_demo`, for the stories that start from the demo; then runs `npx playwright test --config playwright.user-stories.config.ts` with `E2E_BASE_URL` at the stack's frontend. A trap takes the stack down with its volumes and deletes the folder, on failure too, so a red run leaves nothing behind.
- [x] Create `frontend/e2e/user-stories/cso-getting-started.spec.ts`. Through the screens, as a person would: the CSO registers, confirms their email, declares themselves a CSO on their profile with their professional registration, and creates their first safety file, landing on its page. The confirmation link is read from the throwaway stack's console email, as `demo/console_email.py` reads it, and used, never printed or saved. Every name is made up, and every email address is at the reserved `.example` domain, as the demo safety file's are.
- [x] Create `frontend/src/stories/user-stories/csoGettingStarted.ts`, the steps, each with a title, a caption of a sentence or two and its image, and `CsoGettingStarted.stories.tsx`, titled "User stories/CSO getting started", exporting `Step01` onwards with `name: "1. <title>"`. Run `just uss` and commit the screenshots it takes, after looking at every one.
- [x] Extend `UserStoryStep.test.tsx` with a check on every story: each screenshot a step names is on disk, each step's story is named after it in order, and the spec takes exactly the screenshots the steps name, leaving out the made-up steps, which have none. That is what keeps the three lists from drifting.
- [x] Check: `npx vitest run src/stories/user-stories`, `./s/frontend typecheck`, `just sbt`, `./s/frontend build-storybook`, and the extended Compose test with `./s/test -k compose`. `SAFETY.md` needs no change: the app is untouched, and the risk levels in the pictures are the server's own.

As built, on 3 December 2026:

- **The story has eleven steps.** The profile is a form in three steps, Identity, Registration and Declaration, so the story photographs each.
- **Email addresses use the reserved `.example` domain**, such as `sam.okafor@northgate-health.example`, as the demo safety file does, rather than `example.com`.
- **`e2e/user-stories/consoleEmail.ts` finds a link in the last email**, from the throwaway stack's web log, undoing quoted-printable wrapping. Phase 5 uses it for the invitation link too.
- **The specs have a TypeScript project of their own, `tsconfig.e2e.json`.** The screenshot helper runs code in the page, which needs the browser's types, and the Node project for the Vite configs has none.
- **Each action waits at most 15 seconds**, so a story that cannot find a field fails quickly rather than at its two-minute limit.
- **`s/tests/user-story-screenshots.bats` checks the script** with Docker, curl, npx and Python stubbed: its own project, ports and folder, the migration and demo build, the arguments passed on, and the clean-up after a pass and after a failure.
- **The links between steps were checked in the built Storybook**: Next on step 1 opens step 2, and Previous opens step 1 again.
- **Checks run**: `npx vitest run --project=unit src/stories/user-stories` (15 tests passed), `npx vitest run --project='storybook-*' src/stories/user-stories` (32 axe checks in light and dark passed), `npm run typecheck`, `eslint` and `prettier --check` on the changed files, `npm run build-storybook`, `bats s/tests/user-story-screenshots.bats` (5 passed), and `./s/test -k compose` (11 passed). Each new check was broken on purpose once and seen to fail. `just uss` ran the story end to end and left no containers or folders behind.

## Phase 3: A CSO adds a hazard

Branch `feature/user-stories-cso-adds-a-hazard`.

- [x] Create `cso-adds-a-hazard.spec.ts`, signing in as the demo CSO that `seed_demo` made: the demo safety file, its hazard log, a new hazard, the hazard described with its cause, effect and harm, its severity and likelihood scored before and after its controls, saved with the next id, and found in the log. The caption on the scoring step says the risk level is worked out by Turva from the two scores, never chosen, which is what TH-008 in `SAFETY.md` requires.
- [x] Create `csoAddsAHazard.ts` and `CsoAddsAHazard.stories.tsx`, titled "User stories/CSO adds a hazard", add the story to the checks in `UserStoryStep.test.tsx`, run `just uss`, and commit the screenshots after looking at each.
- [x] Check: as in Phase 2. `SAFETY.md` needs no change.

As built, on 3 December 2026:

- **`s/user-stories/screenshots` sets the demo account's password itself**, with `seed_demo --password`, and passes it to the specs as `USER_STORY_DEMO_PASSWORD`. A story that signs in as the demo CSO then never depends on what `app/.env` says. A sixth bats test checks it.
- **`e2e/user-stories/demoCso.ts` signs in as the demo CSO**, Dr Anita Patel, for this story and the next two.
- **The made-up hazard is a cuff error accepted as a reading.** The first draft repeated the demo's own HAZ-002, a reading filed against the wrong patient, so it was changed.
- **The hazard log breaks "Mandatory elimination" in the middle of the word**, in the narrow risk columns. That is a real view, so this work leaves it, and the pull request notes it.
- **The pictures are taken at normal density**, as the PNG question above now records. The hazard log at double density was 723 KB, over the pre-commit hook's 500 KB; at normal density it is 330 KB.
- **The story checks find the frontend folder from the test file**, not from where Vitest was started, so they pass from the repository root too.
- **Retaking every story rewrites the earlier stories' pictures**, because each shows a new commit reference. Only this story's pictures went into this unit.
- **Checks run**: `npx vitest run --project=unit src/stories/user-stories` (18 passed), `npx vitest run --project='storybook-*' src/stories/user-stories` (48 passed), `npm run typecheck`, `eslint` and `prettier --check`, `bats s/tests/user-story-screenshots.bats` (6 passed), `shellcheck`, and `just uss`, which ran both stories end to end.

## Phase 4: A CSO controls a hazard with a mitigation

Branch `feature/user-stories-cso-adds-a-mitigation`.

- [x] Create `cso-adds-a-mitigation.spec.ts`, as the demo CSO: a hazard, a new mitigation for it, the mitigation saved, and the hazard showing the mitigation among its controls, with its risk after controls.
- [x] Create `csoAddsAMitigation.ts` and `CsoAddsAMitigation.stories.tsx`, titled "User stories/CSO adds a mitigation", add the story to the checks, run `just uss`, and commit the screenshots after looking at each.
- [x] Check: as in Phase 2. `SAFETY.md` needs no change.

As built, on 3 December 2026:

- **The story controls the demo's HAZ-006**, a patient who waits with urgent symptoms, thinking somebody watches their readings. Its only control was a leaflet given at enrolment, so a technical control, a message in the app after every reading, adds something the demo does not already have. A first draft used HAZ-005, which already has a daily reconciliation report.
- **The hazard's risk after controls does not change when the mitigation is linked**, and the story says so rather than showing a change. Turva never changes a hazard's severity or likelihood from a mitigation's link or status; the CSO reviews the assessment separately, as the mitigation form itself says.
- **Checks run**: `npx vitest run --project=unit src/stories/user-stories` (21 passed), `npx vitest run --project='storybook-*' src/stories/user-stories` (60 passed), `npm run typecheck`, `eslint` and `prettier`, and `just uss cso-adds-a-mitigation`, end to end.

## Phase 5: A CSO brings a colleague onto the file

Branch `feature/user-stories-cso-adds-a-colleague`.

- [x] Make the organisation first, in `s/user-stories/screenshots`: after `seed_demo`, run `manage provision_organisation --name "<made-up name>" --administrator <the demo CSO's email>`. Turva has no page to create an organisation, and the command makes one with the demo CSO as its verified administrator and no CSO appointment, so the real steps that follow have it to work on.
- [x] Create a made-up view, `frontend/src/stories/user-stories/views/CreateOrganisationView.tsx`, for the story's first step, since Turva has no page for it: Turva's operator naming the organisation and choosing its first administrator, the demo CSO. Build it only from shared components, such as `PageHeader`, the form fields and `ButtonPair`, with sample data matching the name and email the script provisions, so the next step's screenshot follows on. It is not a page and nothing in the app imports it; Turva's real page for this, when it comes, is other work.
- [x] Create `cso-adds-a-colleague.spec.ts`, one long story of about 15 to 20 steps after the made-up first one, through the screens: the demo CSO opens their organisation and invites a colleague; the colleague, in a fresh browser context, registers with the invited address, confirms it, declares themselves a CSO on their profile, and accepts the invitation; the demo CSO appoints the colleague, and themselves, as the organisation's CSOs; then opens the demo file's File team, adopts the file into the organisation and adds the colleague. The confirmation and invitation links come from the console email, as Phase 2 settled. The captions say what each choice records, as the pages do: membership is not access to evidence, and an appointment is the organisation's decision, not Turva checking the register. The story shows who may do what, and says nothing about what anything costs. `/f` does not stop before committing this phase, as the open question on it decided.
- [x] Create `csoAddsAColleague.ts` and `CsoAddsAColleague.stories.tsx`, titled "User stories/CSO adds a colleague", add the story to the checks, run `just uss`, and commit the screenshots after looking at each.
- [x] Check: as in Phase 2. `SAFETY.md` needs no change.

As built, on 3 December 2026:

- **The story has eighteen steps**: the made-up first one, then seventeen screenshots. The colleague is Ruth Adeyemi, in a browser of her own, and the invitation link comes from the console email as the confirmation link does.
- **Adding a role saves at once.** The organisation page asks first only when a role is taken away, so the appointments need no confirmation step.
- **Adopting the file saves and returns to the safety files list**, so the story opens the file's team page again to show the team as recorded.
- **The made-up view's sample values are written out in its test**, rather than exported, because a file that exports a component and an object trips the fast-refresh lint rule.
- **All four stories run on one throwaway stack, in Playwright's alphabetical order**, so this story adopts the demo file before the hazard and mitigation stories run. Their pictures from a full run show the file adopted; each story's steps still pass. A full `just uss` run passed all four.
- **Checks run**: `npx vitest run --project=unit src/stories/user-stories` (27 passed), `npx vitest run --project='storybook-*' src/stories/user-stories` (96 passed before the last small changes, and the story checks again after them), `npm run typecheck`, `eslint` and `prettier`, `bats s/tests/user-story-screenshots.bats` (7 passed), `shellcheck`, `npm run build-storybook`, and `just uss` for all four stories.

## Phase 6: The whole journey, in nine stories

- [x] Retell the stories as the nine steps of "The whole journey" below, one Storybook story for each, numbered and titled as the journey is, so Storybook lists them in order. The journey is one list, `frontend/src/stories/user-stories/journey.ts`, and each story's file, `Journey<number><Name>.stories.tsx`, is checked against it.
- [x] Split and stitch the screenshots already taken, with no retake. The colleague story's made-up first step is story 1, its next two screenshots story 2, the invitation through the new member story 3, and the appointments and file team story 4. The hazard and mitigation stories together are story 7. The specs and their picture folders stay as they were.
- [x] Show steps 5, 6, 8 and 9 as placeholders: one page, `UnderConstruction`, saying the story is under construction and what it will show. Step 9, the download, works today; only its screenshots are missing.
- [x] Take out "CSO getting started", with its spec, its eleven pictures and its gitleaks allowlist entry. Its person and organisation, Sam Okafor at Northgate, are not the journey's, so its pictures cannot be stitched into it, and the journey has no step for a CSO working alone.
- [x] Check the journey in `UserStoryStep.test.tsx`: nine stories numbered 1 to 9, each listed by its number and title, every screenshot the specs take shown once in the order taken, and each placeholder one page under construction.

As built:

- **Step titles that repeated within story 7 were made distinct**: "Hazard saved" and "Mitigation saved", "Describe the mitigation", and "A hazard to control" for the hazard the mitigation controls.
- **Double density again**, at Mark's request, so the pictures are good enough to show clients. `frontend/playwright.user-stories.config.ts` sets `deviceScaleFactor: 2`, and `.pre-commit-config.yaml` runs `check-added-large-files` twice: 500 KB for any new file outside `frontend/public/user-stories/`, and 2048 KB for the PNGs inside it. GitHub itself has no file size rule set for the repository. A full `just uss` retook every picture at 2560 pixels wide; a 723 KB test picture failed outside the folder and passed inside it.
- **Checks run**: `npx vitest run src/stories/user-stories --project unit` (42 passed), `npx vitest run --project='storybook-*' src/stories/user-stories` (82 passed), `npx tsc -b`, `eslint` and `prettier`, and `bats s/tests/user-story-screenshots.bats` (7 passed). Storybook's live index lists the nine stories in order.

## Phase 7: The technical steps first

- [x] Open the journey with the technical work, as placeholders to start with: "1. Set up Turva on the client's server" and "2. Create the operator". The nine stories after them move to 3 to 11, in Storybook, `journey.ts`, the stories files' names and titles, and every comment that cites a story's number.
- [x] Story 1 points at the Helm chart and the installation, email and backup work still to do, #122, #141 and #142. Story 2 says Turva has no operator role yet: an operator is whoever can run commands on the server, and `createsuperuser` gives them an account on the admin site.

As built:

- **Storybook sorts the numbers as numbers**, so 10 and 11 come after 9, not after 1.
- **Checks run**: `npx vitest run src/stories/user-stories --project unit` (46 passed), `npx vitest run --project='storybook-*' src/stories/user-stories` (86 passed), `npx tsc -b`, `eslint` and `prettier`.

## Phase 8: Terminals for the command-line steps

- [x] Add `TerminalView`, a made-up terminal in `frontend/src/stories/user-stories/views/`: each command after a prompt, and what came back, as real text in a dark panel at 19px, wrapped rather than scrolled, named for a screen reader as a figure.
- [x] Story 1, "Set up Turva on the client's server", is one terminal step: the namespace, the secrets, `helm install`, the pods starting and the health check. One step is enough to show it happens at a command line. The chart, backups and health check are still to be built, in #122, #141 and #142.
- [x] Story 2, "Create the operator", is one terminal step running `createsuperuser`, with the prompts Turva's user model asks for.
- [x] Story 3 runs `provision_organisation` in a terminal first, as it is done today, then shows the made-up page under its own note: "A page we could build: today Turva has only the command in step 1".
- [x] A made-up step can carry a note of its own. The frame's standard note, "Made up for this story: Turva does not have this view yet", is gone from every story, at Mark's request: everyone reading them knows which parts are built and which are to be built. The dashed edge still marks a made-up view.
- [x] The captions name people by their job, not by a made-up name: the lead CSO, the administrator, a colleague, an engineer in the client's IT team. The screenshots and terminals still show sample names.

As built:

- **Checks run**: `npx vitest run src/stories/user-stories --project unit` (51 passed), `npx vitest run --project='storybook-*' src/stories/user-stories` (88 passed), `npx tsc -b`, `eslint` and `prettier`.

## Phase 9: Real-looking made-up pages, and highlights

- [x] Add `AppFrame`, the app's own frame drawn round a made-up page from the real `TopRibbon`, `SideNav`, `InboxButton` and `Footer`, sitting in the page like a picture rather than pinned to the window as `MainLayout` is. Story 3's made-up page uses it, with "Create an organisation" marked in the side bar, and no dashed edge.
- [x] Add `Highlight`: a thick red card with round corners and a light grey wash, over the element a screenshot step points at, with an optional label above it. Pressing it hides it for ten seconds, as its tooltip says.
- [x] The screenshot run records where each highlighted element sits: `shot(page, name, { highlight: locator })` writes its box, as fractions of the picture, to `frontend/src/stories/user-stories/highlights.json`, so a retake keeps the highlight on the element. Story 5's first step points at "Send membership invitation".
- [x] Check that every step asking for a highlight has a recorded box, and that no box is left that no step asks for.
- [x] The label is red text with a thin white halo and no card, centred on the card above it. A label wider than the card spills over both sides, sliding sideways only to stay on the picture, and wraps only when it is wider than the picture itself.
- [x] Story 5 opens with the organisation's page, highlighting "Invite a member", the button that opens the invitation, so the reader sees what was pressed. The colleague pictures from 04 on move up one number.
- [x] Captions name no organisation, safety file, hazard or mitigation, and say what happens without dictating how.

As built:

- **Checks run**: `npx vitest run src/stories/user-stories --project unit` (64 passed), `npx vitest run --project='storybook-*' src/stories/user-stories` (90 passed), `npx tsc -b`, `eslint` and `prettier`, and `just uss cso-adds-a-colleague` to record the highlights.

## Phase 10: Every story told, and signing in

- [x] Build the four placeholder stories as made-up pages inside `AppFrame`, each built by a background agent and checked: uploading the supplier's DCB0129 (five steps), checking what Turva read (six), signing it off (six), and downloading the finished file (three real screenshots, ending on the PDF's cover page, turned into a picture with `pdftoppm`, which the screenshot run now checks for).
- [x] Add story 3, "Someone signs in", from its own spec, `someone-signs-in.spec.ts`: the sign-in page, the details entered with "Sign in" highlighted, and the safety files they land on. Story 10, the team getting the file ready, no longer starts by signing in. The stories after it move up one number.
- [x] `AppFrame` takes a trail of side bar links as well as one.
- [x] No story is a placeholder now. `UnderConstruction` stays, for a story still to be written.

As built:

- **Checks run**: `npx vitest run src/stories/user-stories --project unit` (131 passed), `npx vitest run --project='storybook-*' src/stories/user-stories` (134 passed), `npx tsc -b`, `eslint` and `prettier`, `bats s/tests/user-story-screenshots.bats` (8 passed), `shellcheck`, and `just uss` for the new sign-in and download specs.

## Phase 11: Show what to press, and two page fixes

- [x] Highlight what to press, do or read on the screenshot steps of stories 6, 7 and 10, numbered where a step has several things to do in order, such as ticking two boxes and pressing "Save profile". A screenshot can carry several highlights: `shot()` takes a list of elements, and `highlights.json` keeps a list of boxes for each picture, checked against the labels the step gives.
- [x] Add `HighlightAround`, the same red card drawn round a live element in a made-up view. Background agents used it to highlight every step of stories 8, 9 and 11. A highlight's label stays inside the screenshot or made-up view it sits in.
- [x] Rename story 5's first step "Your organisations (list)".
- [x] **Changes a real page.** Add the shared `StatusLine`, the small coloured icon, bold title and explanation `FormModal` drew for itself, and use it on the 60:40 email confirmation pages in place of `StateMessage` and the full success card. `FormModal` uses it too.
- [x] **Changes a real page.** "Membership accepted" sits directly below the invitation page's title, says what membership does and does not give, and opens the organisation from an `ActionCard` rather than a link.

As built:

- **Checks run**: `npx vitest run src/stories/user-stories src/pages src/components/message-cards src/components/form-modal --project unit` (346 passed), the Storybook accessibility run over the same folders (168 passed), `npx tsc -b`, `eslint`, `prettier --check`, the bats tests (24 passed), and a full `just uss` retake.

## Phase 12: Say what each picture is

- [x] Put a line beneath every step's picture, on the right, saying what it is: "Real page in Turva" for a screenshot, "Mock-up: a page we could build" for a made-up page, and "Example commands" for a terminal. `sourceLabel()` in `steps.ts` works it out from the step, so it cannot be left off; a terminal step says `terminal: true`. The hand-written "A page we could build" notes above the made-up views, and the step's `note` field, are gone. Text only, with no icon, since an icon would have to join the app's own icon registry.
- [x] Highlight the email address and password fields on story 3's first step, each labelled "Complete". Only story 3 was retaken, with `just uss someone-signs-in`; its pictures came out unchanged, and `highlights.json` gained the two boxes.
- [x] Change story 5's first caption to Mark's wording: the lead CSO sees the new organisation under the Organisations link in the side bar, and is its administrator, but nobody is appointed as its CSO yet.
- [x] Highlight the organisation's row on story 5's list, labelled "Open this". Story 6 starts by opening the organisation from the list again, as a new screenshot, `04-open-the-organisation`, so the later colleague pictures move up one number, to 05 to 20. Its next step is called "Send an invitation", and its caption says the administrator creates an invite.
- [x] Split story 6 in two: "The administrator invites someone", opening the organisation, inviting a colleague and seeing the invitation sent, and "The invited person joins", from opening the email's link to membership accepted. "A new member", the administrator seeing the colleague on the organisation's page, now opens story 8, "The administrator appoints the CSO". Stories 7 to 12 became 8 to 13, with their files, titles and comments, and the checks count thirteen stories. No picture was retaken for the split.
- [x] Rebuild story 7, "The invited person joins", as a better way to join, in made-up pages: the invitation email from Turva with one button to open it; the invitation, with "New to Turva?" and "Already have an account?" as cards that each name the invited address and bring the person back; creating an account with that address filled in and fixed, and no second email; the invitation again, signed in, to accept; and membership accepted, offering "Declare that you act as a CSO" first. Its last step, declaring the role, stays a screenshot of the real profile page. The views are `InvitationEmailView`, `JoinChoicesView`, `CreateAccountFromInvitationView`, `AcceptInvitationView` and `JoinedView`, with `WelcomeFrame` drawing a signed-out page in the real `WelcomeLayout`. No real page changes. The spec still walks today's flow, so the colleague can be appointed, but photographs only declaring the role; the five old pictures, 08, 09, 10, 12 and 13, and their boxes are gone.
- [x] Start story 8 by opening the organisation from the list, as a new screenshot, `13-open-the-organisation`, and highlight the new member's card on "A new member", labelled "The new member".
- [x] Show story 7's first step as a styled, branded email. A new `app/emails/` package renders HTML emails from Jinja templates in Turva's colours, with one email so far, the organisation invitation; the real sending does not use it yet. `just email-preview` writes the render to `frontend/src/stories/emails/rendered/`, a backend test checks the committed render matches, and "Foundations/Emails" shows it in Storybook in a sandboxed frame. Story 7 step 1 shows that render, with the highlight measured onto its button. Built by a background agent.
- [x] Show a screenshot's highlights only once the picture has loaded, so they no longer crowd at its top while it loads. The shared `Image` gains an optional `onLoad`.
- [x] Story 8: highlight Safety files in the side bar on "Both appointed", then two new steps, opening the safety file from the list and pressing "Adopt into an organisation" on its Team card, before adopting the file. The pictures after them became 20 to 22.
- [x] Story 8: photograph the team page before any choice is made, so "Adopt the file" shows the organisation unchosen, as the real page starts. A new step, "Name the team", shows the organisation chosen with nobody named and no reason given; "Name the colleague" then shows them filled in, with only the adopt button highlighted. The pictures after it became 22 and 23, and story 8 has eleven steps.
- [x] Story 10 starts where signing in lands: a screenshot of the CSO's safety files with the file highlighted, from a new spec, `cso-checks-what-turva-read.spec.ts`; then, made up, the file's supplier documents with the DCB0129 listed to open, and the document's page offering "See what Turva read" on its next-step card. Story 10 has nine steps.
- [x] Mock-ups use the shared components wherever they can. Five made-up views drew their form's two buttons by hand, because `ButtonPair` cannot wrap one of its own buttons; they now draw the real `ButtonPair` through `HighlightedButtonPair`, which measures the main button and lays the highlight over it, with a wider gap so the highlight's border stays clear of Cancel. On the supplier document's next-step card, the two buttons line up along their foot.
- [x] Rename story 11 "Preparing the DCB0160 document", and say on its step 7 that the CSO is going to add a mitigation.
- [x] Story 11: a new step 3, "Record a new hazard", highlights the Record hazard button beside the hazard log's search and filter, and the hazard spec now presses it rather than opening the form's address. The hazard pictures after it became 06 to 09, and story 11 has thirteen steps.
- [x] Move the frame, step and highlight stories from "User stories/Frame" to a new "User stories tools" folder in Storybook: "User stories tools/Frame", "/Step" and "/Highlight", with the guide under "/Highlight/Guide". Only the four titles change; the files stay where they are. Done on 4 December 2026.
- [x] Split story 11 in two, so a hazard recorded in one story is not followed by a mitigation for a different one: story 11, "Preparing the DCB0160 document: record a new hazard", and story 12, "Preparing the DCB0160 document: control a hazard", which says it opens a hazard already in the log. Stories 12 and 13 became 13 and 14, and the checks count fourteen stories. Story 12 starts from the safety files page that signing in lands on, then the file's page and the hazard log, as three new screenshots; the mitigation pictures after them became 04 to 09.
- [x] Rename story 10 "CSO reads over import from DCB0129".
- [x] Story 12: highlight the Linked hazards field on "Record a mitigation", which shows the form opened already linked to the hazard, and on "Mitigation saved" highlight the hazard among its linked hazards; the spec now opens the hazard from that row rather than from its address.
- [x] Story 12: from the hazard, the CSO goes back to the file from the side bar, a new step "Back to the safety file" highlights Open mitigations, and the spec follows that route to the mitigations list, now picture 10. A highlight's label can ask for a white patch behind it, `onWhite`, where it has to sit over text in a tight side bar; story 11's Hazards link and story 12's file link use it.
- [x] Rename story 13 "CSO signs off the DCB0160".
- [x] Rename story 14 "Download the signed off DCB0160".
- [x] **Changes a real page.** A prepared PDF is said directly below the safety file page's title, in a success `StateMessage`, as well as beneath the download card: `PDFDownload` tells the page the version through a new `onPrepared`, as it already passes a failure through `onFailure`. Story 14's second step highlights the message.
- [x] The styled email's header sets "Turva" in Finlandica, the app's wordmark typeface, loaded with its other font.
- [ ] **Changes what Turva exports.** In its own pull request, stacked on this one: the PDF's cover sets the wordmark in Finlandica, from a static bold font file made from the app's own web font and installed in the `web` image, since WeasyPrint may not fetch a font; and the cover leads with the system and organisation, with a small Turva logo and wordmark in the footer rather than "Turva" as the cover's headline. Decided by Mark on 4 December 2026.

As built:

- **Checks run**: `npx vitest run --project=unit src/stories` (161 passed), `npx vitest run --project=storybook-light --project=storybook-dark src/stories/user-stories` (140 passed), `npx tsc --noEmit`, `eslint` and `prettier --check`, `just uss someone-signs-in` and `just uss cso-adds-a-colleague`, and the changed steps looked at in the running Storybook. Not committed yet: it is folded into #214's commit next time the branch is amended.

## Decisions

- **The screenshots are committed.** Storybook builds in CI with no app running, so it cannot photograph one. The cost is the repository's size, which the open question on PNGs weighs.
- **A story is screenshots of the real app, with a made-up view only where Turva has none.** It shows what a person sees today, including the pages still moving onto the shared components, and a retake with `just uss` brings it up to date. A made-up view fills a gap in the journey; it never stands in for a real view that exists. The stories do not test the app: a journey that breaks shows up as a failed retake, not a failed CI run.
- **Light mode only.** The app's screenshots are taken light, as for the pull requests. The frame itself, the heading, caption and panel, still passes the accessibility gate in light and dark.
- **The stack moves to `main` once the views stack merges.** `just stack-refresh` rebuilds the stack's record with `main` as its trunk, without touching a commit. Until then each phase's pull request is reviewed against the branch below it, as any stacked one is.

## The whole journey

The story Mark wants to tell end to end, from setting Turva up on the
client's server to the finished deployment safety file, so the Turva team
and the first client can see what needs to be done. It covers the technical
work as well as what the client's people do. Each step says what Turva can
do today. More steps may be added.

1. **Set up Turva on the client's server** - not built. The client's IT
   team installs Turva with Helm, connects its email, and backs up its
   safety files and database. The chart and instructions are #122, #141
   and #142, under ADR 0008.
2. **Create the operator** - no operator role exists. Today an operator is
   whoever can run commands on the server. `createsuperuser` gives them an
   account on Turva's admin site, where a CSO's registration can be marked
   as checked.
3. **Someone signs in** - built. Somebody who already has an account
   opens Turva, signs in, and lands on their safety files.
4. **An operator adds the organisation** - command line only, with
   `provision_organisation`. There is no page for it, by decision in ADR
   0006 and `SAFETY.md`, and no issue to add one. Story 3 shows it as a
   made-up view.
5. **The organisation gets an administrator** - the concept exists. The
   operator names the first administrator when provisioning, and an
   administrator can make other members administrators on the
   organisation page. Being an administrator gives no access to safety
   evidence.
6. **The administrator invites someone** - built. They open the
   organisation and invite a colleague by email.
7. **The invited person joins** - built, with a better way shown in the
   story. Today they open the invitation, create an account, confirm their
   email address from a second email, reopen the invitation and accept.
   Story 7 shows one email, the address filled in, and a straight return to
   the invitation, as made-up pages.
8. **The administrator appoints the Clinical Safety Officer (CSO)** -
   built, on the organisation page, for a member who has declared the
   role on their profile.
9. **The CSO uploads the supplier's DCB0129** - not built. It is #121,
   which waits on `specifications/supplier-input-storage.md` being
   accepted.
10. **The CSO checks that what Turva read from it is correct** - not
    built. It is #57 (extraction) and #58 (reviewing what was found), after
    #121.
11. **Preparing the DCB0160 document** (the team adds to and changes it until it is ready) -
    partly built. Hazards and mitigations can be added and changed, as in
    Phases 3 and 4. Editing the documents is #55, the guided workflow is
    #59, and delegates adding evidence are #60 and #61.
12. **The CSO signs it off** - not built as an action. The safety case
    report has a sign-off section written as text, which #55 would make
    editable, and the #55 plan asks a CSO how that section should be
    treated.
13. **Someone downloads the finished product** - built. The safety file
    page offers a PDF download of a controlled set of pages, as ADR 0005
    sets out.

## Roles in Turva

What Turva has today, from ADR 0006 and the code, worked out with Mark on 4
December 2026. Every role is held within a scope, and one person can hold
several at once: in the stories, the person who leads the clinical safety
work is also the organisation's administrator.

- **The person: a user** - anyone who registers and confirms their email
  address. It gives nothing on its own.
- **The person: a declared CSO** - the CSO declaration and professional
  registration on their own profile. It is the only competency in Turva,
  and it can be held with or without an appointment. It gives nothing on
  its own: it makes the person eligible to be appointed. Turva does not
  verify it (TH-009); the operator can mark a registration as checked by
  hand on the admin site, and what more Turva may claim is R165 (#3).
- **The installation: the operator** - an account made with
  `createsuperuser` by whoever runs the server. It provisions
  organisations and opens the admin site, and has no shortcut to safety
  evidence.
- **An organisation: a member** - someone who accepted an invitation.
  Membership only.
- **An organisation: an administrator** - named by the operator when the
  organisation is provisioned, or made one by another administrator.
  Invites members, appoints CSOs and sees the file titles, but no
  evidence. It needs only a verified account, not a CSO declaration.
- **An organisation: an appointed CSO** - a member with a CSO declaration,
  appointed by an administrator. Withdrawing the declaration ends the
  appointment, and declaring again needs a new appointment. It can be put
  on a file's team, and sees no evidence until it is.
- **A safety file: the accountable CSO** - the one appointed CSO that the
  file's team, recorded in Git, names as answering for the file. Edits the
  evidence and manages the team.
- **A safety file: a collaborator** - an appointed CSO the team names.
  Edits the evidence, but cannot manage the team. A collaborator must be
  an appointed CSO, as the open questions record.
- **A mitigation: a delegate** - planned, in R13 (#60 and #61). Someone who
  is not a CSO adds evidence for one mitigation. ADR 0006 says a file team
  grant must not stand in for it.

Still to decide: who may sign a file off, which story 12 shows only as
sample rules for a CSO to settle, and whether anyone can read a private
file without editing it, such as a reviewer or an auditor.
