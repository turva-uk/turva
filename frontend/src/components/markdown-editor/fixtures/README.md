# The editor's corpus

Test data for editing safety documents. Nothing in the app imports it. Both test suites read this one copy: the `web` container mounts `frontend/src` read-only.

- **`samples/`** - one sample for each thing the editor writes.
- **`templates/`** - copies of the documents in `safety-file-templates/dcb0160-deployment/docs/`.
- **`demo/`** - copies of the same documents as the demo safety file builds them.

Each `.md` file sits beside a `.json` file of the same name. The `.json` file is the reading `structure_of()` in `app/safetyfiles/documents.py` gives for it: the plain tree of what a reader of the safety file's site sees.

Each also sits beside a `.blocks.json` file: the blocks `open_blocks()` in `app/safetyfiles/blocks.py` gives for it, as the server will send them to the editor. The browser's tests classify and save these, so they work on what the server really sends.

- **`demo/narratives.json`** - the body of each hazard and mitigation the demo builds, with the blocks `open_blocks()` gives for it as Turva writes it. A narrative opens part by part, as a document does.
- **`dialect/`** - every example of the CommonMark specification and of the extensions GitHub adds to it, with what each reader makes of each: `*.server.json` is Turva's own reader and its blocks, `*.site.json` the file's own site, and `*.browser.json` the editor's dialect. Its `LICENCE.md` says where the examples come from. They are not under Turva's licence.
- **`invisible-characters.json`** - the characters nobody can see, which a pasted text loses and a save may not gain. It is a copy of `INVISIBLE_CHARACTERS` in `app/safetyfiles/blocks.py`, which the browser mirrors in `blocks.ts`, and a test in each suite checks its own list against it.
- **`measurement.json`** - how much of the templates and the demo opens as formatted text, how much is locked, and why.

## Recording again

The server's records are written by hand from what the tests in `app/safetyfiles/tests/test_editor_corpus.py` compute, and those tests fail when one is out of date. The browser's records, `dialect/*.browser.json` and `measurement.json`, are written by running their test file with `UPDATE_RECORDS=1`. Read the difference before committing it: a record that changed is a reader that changed.

## Rules

- **The bytes are the point.** No formatter or linter rewrites this folder. A line break is two trailing spaces, so an editor that trims them breaks a sample.
- **A recorded reading is never changed to make a test pass.** When the editor disagrees with one, the fix is in what the editor writes, or the content is locked.
- **The copies cannot drift.** `app/safetyfiles/tests/test_editor_corpus.py` fails when a copy differs from its template, or from what `demo/build.py` builds.
