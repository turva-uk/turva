/**
 * The text of each guide, read from `content/<slug>.md` when the app is
 * built.
 *
 * Each file opens with a `#` heading, the guide's title. The page shows the
 * title in its own header, so `guideBody` hands back the rest, and the page
 * keeps its one `h1`.
 */

const FILES = import.meta.glob<string>("./content/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Each guide's whole Markdown, by slug. */
export const GUIDE_TEXT: ReadonlyMap<string, string> = new Map(
  Object.entries(FILES).map(([path, text]) => [
    path.replace(/^\.\/content\//, "").replace(/\.md$/, ""),
    text,
  ]),
);

/** The `#` heading a guide's text opens with, or nothing when it has none. */
export function guideHeading(text: string): string | undefined {
  const match = /^# (.+)\r?\n/.exec(text);

  return match?.[1]?.trim();
}

/** A guide's text below its opening heading, or nothing when there is no guide. */
export function guideBody(slug: string): string | undefined {
  const text = GUIDE_TEXT.get(slug);

  if (text === undefined) {
    return undefined;
  }

  return text.replace(/^# .+\r?\n/, "").trimStart();
}
