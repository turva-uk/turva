# Writing a guide

Turva shows guides inside the app, under **Guides** in the side bar, for anyone signed in with a confirmed email address. Each guide walks through one task in Turva, such as creating a safety file, and cites the NHS England pages behind it. A guide lives in the app only: nothing in it is ever written into a safety file.

## Add a guide

1. Write the guide as Markdown in `frontend/src/guides/content/<slug>.md`. The slug is the guide's address, such as `create-a-safety-file`, which opens at `/guides/create-a-safety-file`.
2. Open the file with a `#` heading, the guide's title, in sentence case. Use `##` headings for its steps. The page shows the title in its own header and drops the `#` line.
3. Add the guide to `GUIDES` in `frontend/src/guides/registry.ts`: its slug, title, a one-sentence summary for the list of guides, the standards it is for, such as `standards: ["DCB0160"]`, `version: 1`, the day you checked its wording as `reviewed`, its sources and its `contentHash`. The list of guides shows a guide only to someone whose organisation uses one of its standards. An organisation administrator chooses those on the organisation's page.
4. Run `npx vitest run src/guides` in `frontend/`. The hash test fails and prints the hash to put in `contentHash`.
5. Link the guide from the page it covers, with `guidePath("<slug>")`, so a link to a guide that does not exist fails the type check.

## Add screenshots

A guide shows screenshots of Turva, each with a red highlight on what the step asks the reader to read, press, type into or choose. The pictures are taken from the real app, so they stay true to it:

1. Write a spec in `frontend/e2e/guides/<slug>.spec.ts` that walks the task through the app as a fictional person, as `create-a-safety-file.spec.ts` does. Every name in it is made up.
2. Take each picture with `shot(page, "<slug>/<nn>-<step>", { folder: GUIDES, highlight: { on: <the element>, action: "press" } })`. The action is `read`, `press`, `type` or `choose`, and labels the highlight "Read this", "Press this", "Type here" or "Choose one".
3. Run `just guide-screenshots`. It starts a throwaway stack, runs the specs, saves the pictures under `frontend/public/guides/<slug>/` and records each highlight in `frontend/src/guides/highlights.json`, then takes the stack down.
4. Put each picture in the guide on a line of its own, `![What the picture shows](<slug>/<nn>-<step>.png)`. The text in the brackets is the picture's alt text, so say what it shows and what is highlighted.

`npx vitest run src/guides` fails when a guide names a picture that is not there, a picture has no alt text or no highlight, or a highlight has no action.

## Write for professional Clinical Safety Officers

The readers are Clinical Safety Officers. Say what each field or button in Turva does and what the standard asks for. Do not explain clinical risk management itself, and do not add lines telling the reader that the clinical decisions are theirs.

Describe only what Turva does today. A guide that describes a feature before it is built tells the reader something false.

## Cite NHS England

Every guide cites at least one NHS England source, listed in its registry entry. The page draws the sources and their terms from the registry, so a guide never repeats them in its Markdown.

Each source records the terms it can be reused under, and the day those terms were last read:

- **`Open Government Licence v3.0`** - NHS England's website content, under section 8 of its [terms and conditions](https://digital.nhs.uk/about-nhs-digital/terms-and-conditions).
- **`NHS England Information Standard terms`** - an information standard, such as the DCB0160 specification. The same terms let anyone copy and re-use a standard, in whole or in part, but not adapt or amend it without NHS England's consent. So quote a standard word for word, in quotation marks, with its requirement number, and never rewrite its words as your own.

Never suggest that NHS England endorses Turva.

## Change a guide

Any change to a guide's wording raises its `version` by one, and changes `reviewed` when you checked it against its sources again. The hash test fails until `contentHash` matches the new file, so a changed guide cannot keep its old version number.
