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

/** A run of a guide's text, drawn as Markdown. */
export type TextBlock = { kind: "text"; markdown: string };

/** A screenshot of Turva in a guide, with its alt text. */
export type ScreenshotBlock = {
  kind: "screenshot";
  /** The picture beneath `public/`: "guides/<slug>/01-your-safety-files.png" */
  image: string;
  alt: string;
};

export type GuideBlock = TextBlock | ScreenshotBlock;

/**
 * A line holding only a Markdown image, `![Alt text](<slug>/<name>.png)`.
 * The alt text may not be empty, and the path is a relative PNG with no
 * way out of the guides folder.
 */
const SCREENSHOT_LINE = /^!\[([^\]]+)\]\(((?:[a-z0-9-]+\/)*[a-z0-9-]+\.png)\)\s*$/;

/** A fence opening or closing a code block, inside which nothing is a screenshot. */
const FENCE = /^\s*(```|~~~)/;

/**
 * Splits a guide's text into runs of Markdown and its screenshots, in
 * order. A screenshot is a line holding only an image; an image inside a
 * sentence, or in a code block, stays in the text, where `MarkdownView`
 * leaves it out.
 */
export function guideBlocks(markdown: string): readonly GuideBlock[] {
  const blocks: GuideBlock[] = [];
  let text: string[] = [];
  let inFence = false;

  const endText = () => {
    const joined = text.join("\n").trim();

    if (joined !== "") {
      blocks.push({ kind: "text", markdown: joined });
    }

    text = [];
  };

  for (const line of markdown.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      inFence = !inFence;
    }

    const screenshot = inFence ? null : SCREENSHOT_LINE.exec(line);

    if (screenshot) {
      endText();
      blocks.push({
        kind: "screenshot",
        alt: screenshot[1]?.trim() ?? "",
        image: `guides/${screenshot[2] ?? ""}`,
      });
    } else {
      text.push(line);
    }
  }

  endText();

  return blocks;
}
