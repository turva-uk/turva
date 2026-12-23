# Hosting details out of tests plan

The public website's homepage shows two planned hosting options, each with a launch date and "Pricing TBA". Pull request #298 built those exact words into the docs site tests and into the safety record. `test_hosting_options_keep_their_distinct_dates_and_unknown_prices` in `docs/tests/test_site.py` checks for "Coming soon Q1 2027", "Coming Q2 2027" and "Pricing TBA" twice, and `test_home_content_remains_searchable` checks the search index for "Pricing TBA". `SAFETY.md` says "Published Q1/Q2 2027 hosting dates are plans", and `PRODUCT.md` keeps the same dates and pricing status. So when a date slips or a price is set, the docs CI fails although nothing about the site has broken, and the safety record needs an edit for a business detail. Issue #299 records this. The code describes the mechanism, never the commerce, and Marcus agreed on the issue that the tests can go.

The outcome is that the website copy keeps its dates and "Pricing TBA" exactly as they are, but no test and no safety record names a date or a price. The test checks the safety point instead: each planned hosting option says in words that it is not available yet, and none offers a way to buy it. Changing a date or a price on the homepage then needs no change to a test or to `SAFETY.md`.

## Open questions

- [x] **Does `PRODUCT.md` drop the dates and pricing status, or become the one place they are kept?** - Line 23 says when each hosting option is coming, that pricing is TBA, and that Marcus supplied them on 11 December 2026. The recommendation is to drop the dates, the pricing status and the "supplied by" sentence, and keep the rule: both options are planned and not available to purchase, and nobody invents prices, purchase flows, service levels, data-residency promises or launch availability. The homepage is then the only place the dates live, so they cannot drift. Keeping them in `PRODUCT.md` instead is allowed by the issue, as long as no test or safety record depends on them, but they would then be kept in two places, the homepage and `PRODUCT.md`. Drop the dates, the pricing status and the "supplied by" sentence, and keep the rule. Answered in `/g`, 23 December 2026.
- [x] **Is this the wording for the `SAFETY.md` sentence?** - Under "Public website and hosting descriptions", replace "Published Q1/Q2 2027 hosting dates are plans, not clinical acceptance or proof of production readiness." with "Planned hosting services are described as plans, not clinical acceptance or proof of production readiness." No hazard, score or control changes: the paragraph already cites TH-001, TH-003 and TH-011, and those stay. The Clinical Safety Officer approves the wording, since `SAFETY.md` is the safety record. Approved as written by the Clinical Safety Officer. Answered in `/g`, 23 December 2026.
- [x] **How are the docs site tests run before committing?** - No `./s/` script or `just` recipe builds the docs site and runs its tests. `./s/docs` only serves it, and `/publish`'s gates (`./s/lint`, `./s/test`, `./s/frontend`) do not run them, so today they run only in CI. The recommendation is a new `just` recipe that runs CI's three commands in `docs/`, `zensical build --clean --strict`, `python -m unittest discover -s tests -v` and `node --test tests/site.test.mjs`, using `.venv`'s Zensical as `./s/docs` does. The other choice is to run those three commands by hand in this unit and add no recipe. A new `just` recipe, `just docs-test`. Answered in `/g`, 23 December 2026.
- [x] **Does `/publish` run the new recipe as one of its full gates?** - The gate list is in the Turva rules in mark-house-style, not in this repository. No: the recipe is used in this plan, and CI catches a failing docs test on later changes. Raised and answered in `/g`, 23 December 2026.

## Phase 1: the tests and records stop naming dates and prices

- [x] In `docs/tests/test_site.py`, give `Page` what a check of one part of the page needs: while parsing, keep a stack of the open `<section>` elements, and for each section record its classes, its words, its `href` links, the classes of the elements inside it, and whether it holds a `<form>`, `<button>` or `<input>`. Record also which sections sit inside an element with the `turva-hosting-options` class. The parser today collects ids, links and words for the whole page only, so it cannot tell which link belongs to which hosting option.
- [x] Replace `test_hosting_options_keep_their_distinct_dates_and_unknown_prices` with `test_planned_hosting_options_say_they_are_not_available_yet`. It finds every section inside `turva-hosting-options`, and checks there is at least one, so an empty list cannot pass. For each, it checks two things:
  - **An availability note in words.** The section holds an element with the `turva-availability` class, and that element has words in it, not only a colour or an empty box. The test does not check what the words say, so a new date or a price passes.
  - **No way to buy.** The section holds no form, button or input, and every link in it is a `mailto:` link, an enquiry by email. A link to a checkout page, a sign-up form or a "Buy" button fails the test whatever its words.

  Keep the check that the `self-host`, `private-hosting` and `managed-accounts` ids are on the homepage, since the site's own links point at them. Drop the checks for "not yet available to purchase" and for `sales@turva.org`. The first is wording, which the availability note check covers by structure. The second is a business contact that can change without the site breaking, and the `mailto:` rule above already proves the enquiry route is email.

- [x] In `test_home_content_remains_searchable`, replace "Pricing TBA" with "Choose how to run Turva", the heading of the hosting part of the homepage. It still proves that part of the page is in the search index, without naming a price. Check `docs/site/search.json` holds the heading after a build before relying on it.
- [x] Leave `test_entry_pages_do_not_erase_the_safety_or_documentation_boundary` as it is. It already checks that the homepage, the self-hosting page and the getting started page say "pre-release" and "not yet suitable", which is the issue's third safety point, the pre-release restriction beside the homepage actions.
- [x] In `SAFETY.md`, under "Public website and hosting descriptions", replace "Published Q1/Q2 2027 hosting dates are plans, not clinical acceptance or proof of production readiness." with "Planned hosting services are described as plans, not clinical acceptance or proof of production readiness.", the wording the Clinical Safety Officer approved under `## Open questions`. Nothing else in the paragraph changes. The commit message and the pull request's `### Your call` say `SAFETY.md` changed, naming TH-001, TH-003 and TH-011 as the hazards the paragraph cites, and that no hazard or score changed.
- [x] In `PRODUCT.md`, line 23, drop "coming Q2 2027, pricing TBA", "coming soon Q1 2027, pricing TBA" and the sentence "These dates and descriptions were supplied by Marcus on 11 December 2026.", as settled under `## Open questions`. Keep that both options are planned paid options, not yet available to purchase, the rule against inventing prices, purchase flows, service levels, data-residency promises or launch availability, and the enquiries sentence. The homepage is then the only place the dates live.
- [x] Leave the website copy alone: the dates and "Pricing TBA" stay in `docs/docs/index.md` and `docs/docs/self-hosting/index.md`, as the issue asks.
- [x] Add `just docs-test`, alias `dt`, to the `justfile`, with a comment saying it builds the docs site and runs its tests as the docs CI job does. It calls a new script, `s/docs-site/test`, following the `s/<topic>/` pattern the other recipes use (`s/docs` is already the serve script, so the folder cannot be `s/docs/`). The script runs, in `docs/`, `zensical build --clean --strict`, `python -m unittest discover -s tests -v` and `node --test tests/site.test.mjs`, stopping at the first failure. It uses `.venv`'s Zensical and Python when they are there, as `./s/docs` does, and otherwise the ones on the path. Add `s/tests/docs-site-test.bats`, as the other scripts have, checking it runs the three commands in order and stops when one fails, with each command stubbed. The `/publish` gates are not changed, as settled under `## Open questions`.
- [x] Run `just docs-test` and `bats s/tests/docs-site-test.bats`. All pass.

  Built on 23 December 2026: the build reports no issues, the 8 Python site tests and 3 Node tests pass, and the 5 bats tests pass. This worktree's `.venv` held Zensical without `mkdocstrings`, so the strict build stopped at first; once agreed, `uv pip install --python .venv/bin/python -r docs/requirements.txt` installed the docs lock CI uses. The script calls `.venv` by its absolute path, since Python warned about its prefix when called through `../.venv`. Breaking the script on purpose, with `|| true` after the build and the Python tests, turned the two "stops the run" bats tests red, so they can fail.

- [x] Prove the tests check the mechanism, not the words, then undo each change:
  - Change "Coming soon Q1 2027" to "Coming soon Q3 2027" and one "Pricing TBA" to "From £100 a month" in `docs/docs/index.md`, rebuild and run the tests. They pass, which is the issue's last "Done when" item.
  - Empty one `turva-availability` note, rebuild and run. The new test fails.
  - Add `<a href="https://example.org/checkout">Buy now</a>` inside one planned option, rebuild and run. The new test fails.

  Record each result in this step.

  Results, 23 December 2026: the changed date and the £100 price passed all 8 tests. The empty note failed with "An availability note has no words". The "Buy now" link failed with `'https' != 'mailto'`. A `<button>Subscribe</button>` added to the other option failed with "A planned option offers a form control". Each change was undone with `git checkout -- docs/docs/index.md`.

- [x] Run `grep -rn "2027\|TBA" docs/tests SAFETY.md PRODUCT.md` and check nothing is left.

## Human walk through

On the plan's branch, with the docs site served by `just docs` at `http://localhost:8001`. Nothing in the Turva app changes. About 5 minutes.

1. [x] Run `just docs-test`. The site builds and every docs test passes.
2. [x] Open the docs site's homepage and scroll to **Choose how to run Turva**. The two planned options still show their dates and "Pricing TBA", as before.
3. [x] Check each planned option's only link is an email enquiry, with no button to buy or sign up.

## Decisions

- **"No way to buy" is checked by structure, not by words.** A list of shopping words, such as "buy", "checkout" or "subscribe", would miss any word left off it. Allowing only `mailto:` links and no form controls in a planned option catches every purchase route a page could add, and needs no change when the copy changes.
- **Planned options are found by their container, not by their ids.** The test checks every section inside `turva-hosting-options`, so a third planned option added later is checked without editing the test.

## Debrief

Built on `feature/hosting-details-out-of-tests`, unit 1.

### Your call

- [x] **`SAFETY.md` changed, under "Public website and hosting descriptions".** - The dates sentence now reads "Planned hosting services are described as plans, not clinical acceptance or proof of production readiness.", the wording approved before the build. The paragraph still cites TH-001, TH-003 and TH-011, and no hazard, score or control changed. (Unit 1.) Settled in discussion before the build: the Clinical Safety Officer approved the wording in the first `/g`. 23 December 2026.
- [x] **`PRODUCT.md` says the homepage gives when each option is expected.** - The plan said to drop the dates and keep the rule, but not what replaces them. Line 23 now says both options are planned and not yet available to purchase, and that the homepage gives when each is expected. My reading. (Unit 1.) Kept as built. Answered in `/g`, 23 December 2026.

### Open risks

- [x] **A purchase route without a link address is not caught.** - The check finds forms, buttons, inputs and every `href` that is not `mailto:`. A planned option that sold through an element with a script click handler, or an `<a>` with no `href`, would pass. The homepage has neither, and the docs site runs no scripts of its own there. (Unit 1.) Left as built, with the gap recorded here. Answered in `/g`, 23 December 2026.

### Settled

- [x] **The test checks planned hosting by structure, not by its words.** (Unit 1.) Settled in discussion before the build. 23 December 2026.
- [x] **The checks for "not yet available to purchase" and `sales@turva.org` are gone**, as the plan set out. (Unit 1.) Settled in discussion before the build. 23 December 2026.
- [x] **`PRODUCT.md` no longer holds the dates or the pricing status.** (Unit 1.) Settled in the first `/g`. 23 December 2026.
- [x] **`just docs-test` builds the docs site and runs its tests**, through `s/docs-site/test`, and the `/publish` gates are unchanged. (Unit 1.) Settled in the first `/g`. 23 December 2026.
- [x] **Review fix: the check is `planned_option_problems`, with canary tests.** - `PlannedOptionCheckTests` in `docs/tests/test_site.py` feeds it small pages, and three of its cases failed with the link check taken out. Before, its failures were proved only by hand. (Unit 1.) My call, technical. 23 December 2026.
- [x] **The docs lock was installed into this worktree's `.venv`**, once agreed, because its Zensical had no `mkdocstrings`. (Unit 1.) Settled during the build, when it was agreed. 23 December 2026.
- [x] **The bandit test-lines floor rose to 21,591.** - The full lint run at `/publish` measured 23,990 lines, from work already on `main`, and `s/floors/minimums` says a raised floor is committed with the work. (Unit 1.) Fixed in `/publish`, 23 December 2026. Later the same day `main` raised the floor further, to 22,126, so the unit keeps `main`'s line and no longer changes `s/floors/minimums`.
