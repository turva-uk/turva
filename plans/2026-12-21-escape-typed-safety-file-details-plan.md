# Escape typed safety file details plan

When a safety file is created, the details the person types go into the template files exactly as typed: the system name, the organisation and the intended use, along with the creator's name and registration from their profile. Nothing escapes them for the file they land in. In `mkdocs.yml` a name holding `"` or `\` stops the file loading, and Turva then refuses every save of every document in that safety file, because `site_reading_at()` cannot tell how the site reads Markdown. In the Markdown documents, `*`, `_`, `<`, `|` or a leading `#` turn into formatting, raw HTML or a broken table, so the first version of the documents that carry the system's identity and intended use says something other than what was typed. A Clinical Safety Officer reads those as evidence. Issue #282 records it.

The outcome is that every typed value reads back as the words typed, on the safety file's own site, in Turva's reader, in the editor and in the PDF, and `mkdocs.yml` always loads. The escaping is done on the values, in code, by the kind of file each lands in. The template text does not change, so this stays clear of the risk matrix work in #334, which edits the clinical risk management plan template and its editor corpus copies. #268, the organisation on the create form, waits for this plan, since both change how a safety file is created.

## Open questions

- [x] **Is intended use plain text or Markdown?** - Plain text, escaped like the other values. The create form is a plain text box with no formatting help, so a `*` or `#` typed there is meant as a character, and formatting can be added afterwards in the document editor, whose saves are checked. Answered in `/g`, 21 December 2026.
- [x] **What does a line break typed in intended use become?** - A new paragraph. Markdown would join two lines with one line break between them, so "Used by nurses." and "Not for children." on two lines would read as one sentence. Each run of line breaks becomes a blank line instead, so each line typed is its own paragraph, as it looked in the box. Answered in `/g`, 21 December 2026.
- [x] **Does `SAFETY.md` change?** - Yes: a cause and a control are added to TH-007, "details typed when a safety file is created are written into its documents as formatting", controlled by writing them as words. TH-007's scores stay at severity 4 and likelihood 2. Decided by the Clinical Safety Officer in `/g`, 21 December 2026. Phase 2 makes the change.
- [x] **Should a line break in the creator's profile name refuse the creation?** - No: one-line words write any line break as a space, as the hazard log already does for hazard titles. The profile form does not refuse one, but one can only arrive through the API, and the name still reads correctly. Answered in `/g`, 21 December 2026.
- [x] **Does the create form refuse invisible characters or remove them quietly?** - Refuse, naming the character, as a document save does, so nothing changes without the person seeing it. Answered in `/g`, 21 December 2026.
- [x] **Does the hazard log escape hazard titles and owners as well as the safety file's name?** - Yes, all three. Today a hazard titled "Dose \*must\* be checked" shows in the log with "must" in italics and the stars gone. Answered in `/g`, 21 December 2026.
- [x] **What happens to an existing hazard log written before the change?** - The check that the committed log is what the generator writes accepts the log in either form, today's or the new one, so no existing file's log is withheld or its PDF refused. The next hazard save writes the new form. Without this, a file whose name, titles or owners hold a character such as `*`, `_` or `&` would show "ask an administrator" until a hazard was next saved. Answered in `/g`, 21 December 2026. Phase 3 makes the change.

## Before running /f

- [x] **Make the host Python environment in this worktree.** `./s/test safety_file` runs on the host with `.venv/bin/python`, or `python3` when there is none, and this worktree has no `.venv` and no `pytest` on `python3`, so the storage suite cannot run here. Make `.venv` in the worktree the way the other Turva worktrees have it, with `pytest`, `Jinja2` and `PyYAML` from `app/requirements.dev.txt`, then check `./s/test safety_file` runs. Done in `/g`, 21 December 2026, by Claude at the author's choice: `python3 -m venv .venv` with `app/requirements.dev.txt` installed, and `./s/test safety_file` then ran 762 tests, all passing.

## Phase 1: `mkdocs.yml` always loads

- [x] In `app/api/serializers.py`, `SafetyFileCreateSerializer`, refuse a name or organisation that holds a line break or any other control character, with a message that says why: "The name must be on one line." and "The organisation must be on one line.". Line breaks include `\r`, `\n`, U+0085, U+2028 and U+2029. Control characters are Unicode category `Cc`, tab included. A name with a line break breaks the overview's `#` heading, the table cells it sits in and the first commit's subject, `feat: create safety file for {name}`, so it cannot be stored as typed. Strip the organisation as `validate_name` already strips the name, and refuse it when it is blank. Built 21 December 2026: DRF's `CharField` already trims both ends and refuses a blank value, so no extra code was needed for that. A refused value is told which character it holds, such as "The name must be on one line. It holds a tab: take it out and try again."
- [x] In the same serializer, refuse any of the characters in `INVISIBLE_CHARACTERS` (`app/safetyfiles/blocks.py`) in the name, organisation or intended use, naming the character as a document save does. A save already refuses to gain one, because a person cannot see one and it could hide a change from a reviewer, so a safety file should not start with one either. Intended use may hold line breaks and tabs, but no other control character.
- [x] Back the serializer with the storage layer, so no other caller can write what the form refuses. In `safety_file/repository.py`, `SafetyFileRepository.create()` raises `ValidationError` for a `name` with a line break or control character, before `git.init`. The rule is one function in `safety_file/`, used by both, so the two cannot drift. The serializer imports it rather than repeating the character list.
- [x] In `safety_file/scaffold.py`, render `.yml` and `.yaml` templates with their own Jinja2 environment, whose `finalize` writes each value as the inside of a YAML double-quoted string: `json.dumps(value, ensure_ascii=False)[1:-1]`. Every JSON string escape (`\"`, `\\`, `\n`, `\t`, `\uXXXX`) is also a YAML double-quoted escape. Built 21 December 2026 with a small writer of its own, `_inside_yaml_quotes()`, rather than `json.dumps`: JSON leaves DEL, the C1 controls and U+2028 and U+2029 as they are, and YAML refuses the first as unprintable and reads the others as line breaks, which would change the value. The writer escapes `"` and `\` with a backslash, and every control or separator character as `\uXXXX`. The template's placeholders already sit inside double quotes (`site_name: "{{ name }} - Clinical Safety"`, `copyright: "{{ organisation }}"`), so the template text does not change. A value marked as Markdown (Phase 2) must never reach a YAML file: `finalize` raises `ValidationError` for one.
- [x] After rendering each YAML file, load it with `yaml.safe_load` and raise `ValidationError` if it does not load. This fails the creation, with nothing committed, rather than writing a safety file whose documents can never be saved. It is the check that catches a later template that puts a placeholder outside quotes.
- [x] In `app/safetyfiles/management/commands/reindex_safety_files.py`, `_organisation_from()` now returns an empty string, silently, when `mkdocs.yml` does not load. Make the command print a line naming the safety file and saying its organisation could not be read, so the loss is seen. Built 21 December 2026: a `mkdocs.yml` that loads but is not a mapping counts as not loading too, where before it raised `AttributeError`. It still indexes the file, since the repository is the record.
- [x] Tests, in `safety_file/tests/test_repository.py` (on the host) and `app/api/tests/test_safety_files.py` (in the container):
  - create a safety file named `BP "Home" app`, then `BP\Home`, `BP: Home # draft` and `BP «Home»`, with the organisation `R&D "North"`, and check that `mkdocs.yml` loads and that its `site_name` and `copyright` are exactly the typed words;
  - the API refuses a name and an organisation with each kind of line break, a tab and a zero-width space, with its message, and creates no repository;
  - `SafetyFileRepository.create()` refuses a name with a line break when called directly;
  - a template whose YAML placeholder is not inside quotes fails to create, with nothing committed;
  - `reindex_safety_files` recovers the organisation `R&D "North"` from a new file, and names a file whose `mkdocs.yml` does not load.
- [x] Run `./s/test safety_file -k repository`, `./s/test -k "safety_files or reindex"` and `npx vitest run src/pages/SafetyFileCreatePage.test.tsx`, with the stack started by `./s/up -d`. Ran 21 December 2026: `./s/test safety_file` (797 passed), `./s/test -k "safety_files or reindex"` (91 passed) and `./s/test -k "editor_corpus or site_reading or demo"` (293 passed). The page has no test file of its own, and no frontend code changed: the form shows a field's server message beside the field through `apiFailure`, whose tests ran with `npx vitest run --project unit src/lib/forms` (4 passed). Unit tests for the line rule are in `safety_file/tests/test_words.py`, which Phase 2 adds to.

## Phase 2: the documents show the words typed

- [x] Add `safety_file/words.py`, with one function that writes plain text as Markdown words, exactly as the document editor writes words, so a block that holds one opens as formatted text and saving it untouched changes nothing. The editor's writing is in `frontend/src/components/markdown-editor/extensions.ts` and its library:
  - `&`, `<` and `>` become `&amp;`, `&lt;` and `&gt;`, which the library's `encodeHtmlEntities` does first;
  - a backslash goes before each of ``\ ` * _ [ ]``, as its `escapeMarkdownSyntax` does, and before `{`, as `escapeBraces` does;
  - `~` becomes `&#126;`, as `tildesAsReferences` does, since Python-Markdown shows `\~` with its backslash;
  - `|` takes a backslash, so a value reads the same in a table cell as in a paragraph;
  - at the start of each line, the openings `protectLineStarts` protects: `#`, `>`, and `-` or `+` before a space, a hyphen or the line's end, take a backslash; a number then `.` or `)` takes one before the mark; three `!` or `?`, and a line of `=`, start with `&#33;`, `&#63;` or `&#61;`;
  - spaces at the start and end of each line are dropped, so four spaces never make a code block and two never make a line break.

  Every backslash it writes is before a character in `fixtures/escaped-characters.json`, the ones every reader escapes. A test checks that, so a character only some readers escape cannot slip in.

- [x] In `safety_file/words.py`, add two small value types. `Words` is plain text, which is escaped. `Markdown` is text already written as Markdown, which is placed as it is. In `scaffold.py`, the Markdown environment's `finalize` escapes a `Words` value or a bare `str`, and places a `Markdown` value as it is. A bare `str` is escaped because a value nobody marked is safest read as words. A `Markdown` value in a YAML file raises, as Phase 1 set up.
- [x] In `app/safetyfiles/services.py`, `template_values()`, mark the values that are meant as Markdown: `TO_BE_COMPLETED` (`*To be completed.*`), and the creator's email as a link, both in `cso_name` when they have no full name and in `cso_email`, which the template puts in `<...>`. Python-Markdown does not read a backslash inside a link, so an email is placed as a link only when it holds no space, `<`, `>` or backslash; otherwise it is placed as escaped words. Everything else is words: the name, the organisation, the creator's full name and their registration. The `created` date and the project's UUID stay bare strings: they escape to themselves, and a test checks it.

  Built differently: an email that cannot be a link is refused before anything is written, rather than placed as escaped words. `cso_email` sits inside the template's own `<...>`, so escaped words there would show a broken link with its brackets. Only a quoted email address can hold a space, `<`, `>` or a backslash. `TO_BE_COMPLETED` stays a plain string, wrapped as `Markdown` where it is placed. The demo's `demo/build.py` marks its organisation and Clinical Safety Officer details as `Words` and its hand-written prose as `Markdown`, so the demo's documents and their corpus copies do not change.

- [x] Intended use is `Words`, many lines: each line is escaped as above, and each run of line breaks, `\r\n` included, is written as one blank line, so each line typed is its own paragraph. Every other value is one-line `Words`, where any line break is written as a space, so a name from the creator's profile that holds one still sits in its table cell. The create form already refuses one in the name and organisation (Phase 1); the profile does not, but one can only arrive through the API.
- [x] In `SAFETY.md`, add the new cause and its control to TH-007, as the Clinical Safety Officer decided under open questions. In the hazard log table, append to TH-007's cause "; or details typed when a safety file is created are written into its documents as formatting". Keep the cell within the column's current width, so Prettier does not re-pad the whole table: #334 is changing TH-008, the next row, and a re-padded table would conflict with every row. Leave the scores at 4 and 2. Under `### Profile and creation interface evidence`, add a paragraph for the control: the details typed at creation, and the creator's name and registration, are written as words, the way the editor writes them, so each shows as typed in the editor, the app's pages, the file's own site and the PDF, which is the "Text shows the same everywhere" rule applied to creation; `mkdocs.yml` is checked to load before anything is committed; the form refuses line breaks and invisible characters it cannot store as typed. Say that Mark Bailey, as Clinical Safety Officer, added the cause on 21 December 2026 and that the hazard stays open. Name TH-007 in the commit message and under the pull request's `### Your call`.
- [x] Tests:
  - in a new `safety_file/tests/test_words.py`, on the host, each rule above, with plain examples: the host suite has no Markdown reader and imports nothing from `app/`, so it checks the written text, not its reading;
  - in a new `app/safetyfiles/tests/test_words_reading.py`, in the container, a Hypothesis test that any one-line text, written as words and read by Turva's reader (`MARKDOWN_EXTENSIONS`) and by both site readings (`DEFAULT_SITE`, `STRICT_SITE`), gives back exactly that text in a paragraph and in a table cell; that many-line intended use gives one paragraph for each line typed; and that every backslash the function writes is before a character in `fixtures/escaped-characters.json`;
  - in `app/safetyfiles/tests/test_editor_corpus.py`, extend the test that checks a new safety file opens with no locked block (around line 266): create one named `BP "Home" *beta* | <div>`, with the organisation `R&D \ Unit_1 ~ North`, the intended use `# Not a heading\n1. Not a list\n!!! not a box`, and a creator whose name is `Ann *Smith*`. Every edited document opens with no block locked, and `structure_of()` of each gives the typed words;
  - add that new safety file's overview to the corpus as `samples/typed-details.md`, with its `.json` and `.blocks.json` recorded as the corpus README sets out, so the browser's tests prove the editor agrees and saves each block back unchanged;
  - the PDF of that file shows the name and organisation as typed, in `app/safetyfiles/tests/test_pdf_export.py`.

  Built differently: the reading test checks Turva's reader and the strict site reading, which a new safety file's `mkdocs.yml` names, and a test checks that it does. The older default reading reads `$x$` as maths, which no reader escapes, so it cannot be held to the same rule; the corpus test still opens every block of the new file under both. A bold test was added, for the name inside `**...**` mid-sentence, and blank characters such as a non-breaking space are dropped at either end of a line, as spaces are, since the site drops a line of only those.

- [x] Run `./s/test safety_file -k "words or repository"`, `./s/test -k "words_reading or editor_corpus or pdf_export or safety_files"` and `npx vitest run src/components/markdown-editor`, with the stack started by `./s/up -d`.

## Phase 3: the hazard log shows the words typed

- [x] In `safety_file/render.py`, `render_hazard_log()` writes the safety file's name as `**{name}**`, unescaped, and `_escape_cell()` escapes only `|` in hazard titles and owners, so a hazard titled "Dose \*must\* be checked" shows "must" in italics with its stars gone. Write all three as one-line `Words` from Phase 2, which also writes a line break as a space, as `_escape_cell()` does now, so a log row stays one line. Remove `_escape_cell()`. Hazard titles and owners are typed in plain text fields, so this shows them as typed.

  Built differently: `_escape_cell()` stays, renamed `_legacy_cell()`, because the older writing the next step accepts is made with it. A mitigation's title in a hazard's detail, and the owner in the detail's list, are written as words too: they are the same typed values in another place.

- [x] Before the hazard log is shown (`app/safetyfiles/documents.py`, around line 1058) and before a PDF is built (`app/safetyfiles/pdf_export.py`, around line 145), Turva checks that the committed log is exactly what `render_hazard_log()` writes now, a TH-008 control against stale risk levels. A log committed before this phase, for a file whose name, titles or owners hold a character the new writing escapes, would fail that check: it would be withheld, and its PDF refused with "ask an administrator", until a hazard was next saved. So both checks accept the log in either form, as decided under open questions. Give `render_hazard_log()` a keyword that selects how words are written, the new way by default and today's way, `**{name}**` and `|` only, for the check alone. It must be the same generator with the one switch, never a frozen copy, so the risk levels, labels and counts in both forms come from today's `safety_file/risk.py`, and the check still catches a stale risk level in either. #334 is changing the risk matrix and may change what the log says about risk, so rebase onto it if it has landed, and keep the switch to word writing only. Only `render_hazard_log()` writes the log on a save, and it always writes the new form.

  Built as one function, `is_current_hazard_log()` in `safety_file/render.py`, which both checks call, so they cannot drift apart.

- [x] `SAFETY.md`: this touches a TH-008 control, so say so in the paragraph Phase 2 added, in one sentence: the canonical hazard log check accepts a log written before escaping, generated from the same current risk derivation, so it still refuses a stale risk level, and no TH-008 control is weakened. Name TH-008 under the pull request's `### Your call`, with that reason.
- [x] Tests, in `safety_file/tests/test_repository.py` and `app/safetyfiles/tests/test_pdf_export.py` and the document reading tests beside `documents.py`:
  - a safety file named `BP "Home" *beta*`, with a hazard titled `Dose *must* be checked` owned by `j_okafor@riverbank.example.nhs.uk`, has a log that shows all three as typed in Turva's reader;
  - a log written the old way for that file is shown and exports a PDF, and the next hazard save rewrites it the new way;
  - a log in either form with a wrong risk level is withheld and refuses a PDF, as now;
  - the demo's log is byte for byte what it was, since its titles and owners hold no character the new writing escapes, so the demo's corpus copies in `fixtures/demo/` do not change.
- [x] Run `./s/test safety_file -k "render or repository"` and `./s/test -k "pdf_export or documents or editor_corpus"`, with the stack started by `./s/up -d`.

## Human walk through

On the plan's branch, with the stack up (`./s/up -d`) and the demo data seeded (`./s/seed-demo`), signed in as the demo account, opened with `just turva-open`. All the data is fictional. About 10 minutes.

1. [x] Open **Safety files**, then create a new one. Name it `BP "Home" *beta* | <div>`, set the organisation to `R&D \ Unit_1`, and type two lines of intended use: `# Not a heading` and `1. Not a list`. Save. The safety file is created.
2. [x] Open its overview. The heading is the name exactly as typed, with its quotes, stars, bar and `<div>`, and nothing is in italics. The status table has its two columns, with the organisation in one cell. The intended use shows both lines as words, with no heading and no numbered list.
3. [x] Open the overview in the document editor. The first lines and the intended use open as formatted text, not as locked parts.
4. [x] Change one word of the intended use and save. The save works, which shows `mkdocs.yml` loads.
5. [x] Open the clinical risk management plan and the clinical safety case report. The name and organisation read as typed in each.
6. [x] Download the PDF. The name and organisation read as typed in it too.
7. [x] Add a hazard titled `Dose *must* be checked`, then open the hazard log. The title shows with its stars, not in italics, and so does the safety file's name above it.
8. [x] Start another safety file and paste a name with a zero-width space in it, such as copied from a web page. The form refuses it and names the character.

   Copy the name below to paste it. It holds a real zero-width space, written between "BP" and "Home", which no screen shows:

   ```text
   BP​Home
   ```

## Decisions

- **The values are escaped, not the templates changed.** Escaping in `scaffold.py` by file type covers every template, including later ones, and needs no `| filter` on each placeholder that a new template could forget. It also leaves the template text and its editor corpus copies untouched, which #334 is editing.
- **Words are written as the editor writes them, not with every possible escape.** Escaping every Markdown character would read correctly, but a block written differently from the editor's writing changes on its first save, and that change would show in the file's history as an edit nobody made.
- **Safety files already created are not rewritten.** Putting an existing file's documents right would be a new commit to its history, which is a person's decision for each file, not something a deployment should do. Phase 1's reindex message shows any file whose `mkdocs.yml` does not load.
- **The form refuses, the storage layer backs it.** The serializer gives the message a person can act on. `SafetyFileRepository.create()` refuses the same name, from the same function, so a script or a later caller cannot write what the form would refuse.

## Debrief

Built on `feature/creation-escape-typed-details`, units 1 to 3.

### Your call

- [x] **The storage layer escapes YAML values itself, not with `json.dumps`.** - The plan named `json.dumps`. JSON leaves DEL, the C1 control characters and U+2028 and U+2029 as they are. YAML refuses DEL as unprintable and reads the others as line breaks, so the value would change. `_inside_yaml_quotes()` in `safety_file/scaffold.py` writes `\"` and `\\` with a backslash, and every control or separator character as a `\u` escape. Departed from the plan. (Unit 1.) My call, technical: `json.dumps` would change some values. Settled in `/g`, 21 December 2026.
- [x] **`SAFETY.md` gains a cause and a control on TH-007.** - The cause is details typed at creation written into the documents as formatting. The control paragraph sits under "Profile and creation interface evidence", with the scores kept at 4 and 2 and the hazard open, as decided under open questions. The table row kept its column width, so no other row moved. (Unit 2.) Settled in discussion before the build, under open questions. Settled in `/g`, 21 December 2026.
- [x] **A creator whose email cannot be a link is refused, not written as escaped words.** - The plan said to write such an email as words. The template puts `cso_email` inside its own `<...>`, so words there would show a broken link with its brackets. Only a quoted email address can hold a space, `<`, `>` or a backslash, and the refusal comes before any folder is made. The create page then shows its general "could not create" message, not one that names the email. Departed from the plan. (Unit 2.) Kept as built. Answered in `/g`, 21 December 2026.
- [x] **The demo marks its values itself.** - `demo/build.py` passes its organisation and Clinical Safety Officer details as `Words`, and its hand-written prose as `Markdown`. The demo's documents and their corpus copies are byte for byte what they were. My reading. (Unit 2.) My call, technical. Settled in `/g`, 21 December 2026.
- [x] **The stale hazard log check accepts a log in either form (TH-008).** - A log committed before unit 3 is shown, and exports a PDF, when it is what the same writer makes the older way from today's hazards. Both forms come from today's risk derivation, so a wrong risk level fails in either, and tests prove it. Nothing about how risk is derived changed. As decided under open questions. (Unit 3.) Settled in discussion before the build, under open questions. Settled in `/g`, 21 December 2026.
- [x] **An owner email with an underscore loses part of its mail link on an older safety file's own site.** - The log writes `j_okafor@...` as `j\_okafor@...`, the way the editor writes words. Turva's reader, the PDF and a new file's site show it exactly as typed. An older file's site, with the default reading, turns bare emails into mail links, and there the link starts after the underscore, though the text still reads as typed. Leaving `_` unescaped in emails would differ from the editor's writing. My reading. (Unit 3.) Kept as built. Answered in `/g`, 21 December 2026.
- [x] **An organisation is checked only at the form, not in the storage layer.** - The plan backs only the name with `SafetyFileRepository.create()`, because the organisation is not one of its arguments: it arrives inside the template values. A script that creates a file directly can still pass an organisation with a line break. The YAML escaping keeps `mkdocs.yml` loading either way. My reading. (Unit 1.) My call, technical: unit 2 writes a line break in it as a space, so a script's organisation cannot break a document either. Settled in `/g`, 21 December 2026.

### Settled

- [x] **The create form refuses a line break, a tab or a control character in the name and organisation.** (Unit 1.) Settled in `/g`, 21 December 2026.
- [x] **The create form refuses a character nobody can see, in all three fields, and names it.** (Unit 1.) Closed by the human walk through, step 8. Settled in `/g`, 21 December 2026.
- [x] **Intended use keeps its line breaks and tabs, and refuses any other control character.** (Unit 1.) Settled in `/g`, 21 December 2026.
- [x] **`mkdocs.yml` must load before the first commit, or nothing is committed.** (Unit 1.) Settled in `/g`, 21 December 2026.
- [x] **The index rebuild names a file whose `mkdocs.yml` does not load.** - Before, it indexed a blank organisation without a word. (Unit 1.) Settled in `/g`, 21 December 2026.
- [x] **Review fix: an empty `copyright:` line is now an empty organisation.** - The index rebuild read YAML's null as the word "None". `test_an_empty_copyright_line_is_an_empty_organisation` in `app/safetyfiles/tests/test_reindex.py` failed before the fix. (Unit 1.) Settled in `/g`, 21 December 2026.
- [x] **Review addition: every placeholder in a YAML template must sit inside double quotes.** - The escaping is written for double quotes, so a single-quoted placeholder would load with its backslashes shown. `test_every_yaml_placeholder_in_the_templates_sits_inside_double_quotes` checks the templates, and a second test proves the check finds one outside. (Unit 1.) Settled in `/g`, 21 December 2026.

- [x] **The reading test holds Turva's reader and the strict site reading to the rule, not the default site reading.** - The plan named both site readings. The default one reads `$x$` as maths, and no reader escapes that, so no writing can pass it. A new file's `mkdocs.yml` names the strict reading, and a test checks it does. The corpus test still opens every block of the new file under both readings. Departed from the plan. (Unit 2.) Settled in `/g`, 21 December 2026.
- [x] **Blank characters at either end of a line are dropped, not only spaces.** - A line of only non-breaking spaces vanishes on the site, so it is dropped here too, which a test found. The form trims the fields already. (Unit 2.) Settled in `/g`, 21 December 2026.
- [x] **A mitigation's title, and the owner in a hazard's detail, are written as words too.** - The plan named the name, titles and owners. These are the same typed values in two more places in the log. (Unit 3.) Settled in `/g`, 21 December 2026.
- [x] **Both stale log checks call one function, `is_current_hazard_log()`.** - The page and the PDF cannot drift apart. `_escape_cell()` stays as `_legacy_cell()`, since the older form is made with it. (Unit 3.) Settled in `/g`, 21 December 2026.
- [x] **The demo's hazard log is byte for byte as it was.** - A test checks both writings give the same log for the demo. (Unit 3.) Settled in `/g`, 21 December 2026.
- [x] **Each document shows the typed marks as typed, and opens with no part locked.** - Seen in the overview and in its editor, below. (Unit 2.) Closed by the human walk through, steps 2, 3 and 5 to 7. Settled in `/g`, 21 December 2026.
- [x] **Review fix: the email is checked before the folder is reserved.** - It was checked after, so a refused email left an empty folder in the storage root. `test_an_email_that_cannot_be_a_link_leaves_nothing_behind` covers it. (Unit 2.) Settled in `/g`, 21 December 2026.
- [x] **Review addition: a name inside `**...**` mid-sentence reads as typed.** - The templates name the system in bold inside a sentence, which the plan's paragraph and cell tests did not cover. (Unit 2.) Settled in `/g`, 21 December 2026.
- [x] **The new hazard log tests read the risk level from the hazard.** - #375 changed what severity 4 and likelihood 3 derive, and three tests had level 4 written in, so `./s/test` failed once the units moved onto `main`. They now take the level from the hazard's own assessment. (Unit 3.) Fixed in `/publish`, 21 December 2026.

### Screenshots

1. The create page after sending a name with a zero-width space in it. The error sits below the title, and again beside the name field.

   ![The create page refusing a hidden character](screenshots/2026-12-21-escape-typed-safety-file-details-plan-create-form-hidden-character.png)

2. The overview of a new safety file named `BP "Home" *beta* | <div>`, for `R&D \ Unit_1 ~ North`, with three lines of intended use. Every mark shows as typed, and nothing is in italics, a heading or a list.

   ![The overview showing the typed marks as typed](screenshots/2026-12-21-escape-typed-safety-file-details-plan-overview-typed-marks.png)

3. The same overview in the document editor. Every part opens as text the editor can change, with none locked.

   ![The overview open in the editor with no part locked](screenshots/2026-12-21-escape-typed-safety-file-details-plan-overview-editor-typed-marks.png)

4. The hazard log of that safety file, with a hazard titled `Dose *must* be checked`, owned by `j_okafor@riverbank.example.nhs.uk`. The name, the title and the owner read as typed in the table and in the detail.

   ![The hazard log showing the name, title and owner as typed](screenshots/2026-12-21-escape-typed-safety-file-details-plan-hazard-log-typed-marks.png)
