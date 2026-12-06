# Licence for the dialect corpus

The files in this folder are not under Turva's licence. They are test data: nothing in the app imports them.

They hold the examples of two published specifications, each under the Creative Commons Attribution-ShareAlike 4.0 International licence (CC BY-SA 4.0): <https://creativecommons.org/licenses/by-sa/4.0/>

- **`commonmark.json`** - every example of the CommonMark Spec, version 0.31.2, by John MacFarlane. Source: <https://spec.commonmark.org/0.31.2/spec.json>
- **`gfm.json`** - the examples in the extension sections of the GitHub Flavored Markdown Spec, version 0.29-gfm, by GitHub, which is based on the CommonMark Spec. Source: `test/spec.txt` in <https://github.com/github/cmark-gfm>, at the tag `0.29.0.gfm.13`.

## What was changed

- **Each example keeps its number, its section and its Markdown.** The HTML each specification expects is left out, since these tests record what Turva's two readers make of the Markdown.
- **Only the extension examples of GitHub's specification are kept**: tables, task list items, strikethrough, autolinks and disallowed raw HTML. The rest repeat the CommonMark examples.
- **The arrow that GitHub's specification prints for a tab is a tab again.**

## The recorded readings

`*.server.json`, `*.site.json` and `*.browser.json` record what Turva's reader, the file's own site and the editor each make of every example. They quote the examples, so they are under the same licence.
