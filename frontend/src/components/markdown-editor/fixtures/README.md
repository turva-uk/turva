# The editor's corpus

Test data for editing safety documents. Nothing in the app imports it. Both test suites read this one copy: the `web` container mounts `frontend/src` read-only.

- **`samples/`** - one sample for each thing the editor writes.
- **`templates/`** - copies of the documents in `safety-file-templates/dcb0160-deployment/docs/`.
- **`demo/`** - copies of the same documents as the demo safety file builds them.

Each `.md` file sits beside a `.json` file of the same name. The `.json` file is the reading `structure_of()` in `app/safetyfiles/documents.py` gives for it: the plain tree of what a reader of the safety file's site sees.

## Rules

- **The bytes are the point.** No formatter or linter rewrites this folder. A line break is two trailing spaces, so an editor that trims them breaks a sample.
- **A recorded reading is never changed to make a test pass.** When the editor disagrees with one, the fix is in what the editor writes, or the content is locked.
- **The copies cannot drift.** `app/safetyfiles/tests/test_editor_corpus.py` fails when a copy differs from its template, or from what `demo/build.py` builds.
