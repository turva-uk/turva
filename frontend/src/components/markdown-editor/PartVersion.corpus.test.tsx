/**
 * PartVersion over the corpus: a card draws a part as the editor does.
 *
 * Every sample in `fixtures/` is opened in the editor, and each part the
 * editor can edit is drawn in a `PartVersion`, as a clash or a deletion
 * card draws it. The card must show no Markdown, as the editor shows
 * none, and the same words the editor shows for that part, so a part
 * reads the same in a card as in the document around it.
 */

import { screen, waitFor } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import type { OpenedBlock } from "./blocks";
import MarkdownEditor from "./MarkdownEditor";
import PartVersion from "./PartVersion";

const CORPUS = path.resolve(__dirname, "fixtures");
/**
 * A part whose first mark is written as words, such as `\# Not a heading`
 * or `&#33;!! not a box`: the document's own words, which a card shows as
 * typed, so they look like Markdown and are not.
 */
const OPENS_WITH_TYPED_MARK = /^(?:\\[#>+-]|\d+\\[.)]|&#(?:33|61|63);)/;

/**
 * Formatting written as Markdown: emphasis, a link, a table rule, a
 * heading, a bullet, a callout's or content tab's marker, a footnote, an
 * abbreviation or an attribute list. The pattern the editor's own corpus
 * test uses, with the extensions the server's reader draws.
 */
const MARKDOWN_SHOWN =
  /\*\*\S|\]\(|\|\s*-{3}|(^|\n)#{1,6} |(^|\n)\s*[-*+] \S|!!!|\?\?\?|(^|\n)=== "|\[\^[^\]]+\]|\*\[[^\]]+\]:|\{ ?[#.][\w-]+/;

/** Words, with the spaces between them made even, as `textContent` gives them. */
function words(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

const SAMPLES = ["samples", "templates", "demo"].flatMap((folder) =>
  readdirSync(path.join(CORPUS, folder))
    .filter((name) => name.endsWith(".blocks.json"))
    .map((name) => path.join(folder, name)),
);

describe("PartVersion over the corpus", () => {
  it.each(SAMPLES)(
    "draws each part of %s as the editor shows it",
    async (sample) => {
      const blocks = JSON.parse(
        readFileSync(path.join(CORPUS, sample), "utf8"),
      ) as OpenedBlock[];
      const { unmount } = renderWithMantine(
        <MarkdownEditor label={sample} blocks={blocks} onDraftChange={() => undefined} />,
      );
      const locked = blocks.filter((each) => !each.editable);

      await waitFor(() =>
        expect(screen.queryAllByText("This part is locked").length).toBeGreaterThanOrEqual(
          locked.length,
        ),
      );

      // The editor holds one node for each part, in order.
      const editor = screen.getByRole("textbox", { name: sample });
      const shown = [...editor.children].map((node) => words(node.textContent));
      const editable = blocks.flatMap((block, index) =>
        block.editable && !isLocked(editor.children[index]) ? [{ block, index }] : [],
      );

      unmount();

      for (const { block, index } of editable) {
        const card = renderWithMantine(<PartVersion texts={[block.text]} />);
        const drawn = screen.getByTestId("quoted-text").textContent;

        if (!OPENS_WITH_TYPED_MARK.test(block.text)) {
          expect(drawn, `${sample}, part ${String(block.id)}`).not.toMatch(MARKDOWN_SHOWN);
        }
        expect(words(drawn), `${sample}, part ${String(block.id)}`).toBe(shown[index]);
        card.unmount();
      }
    },
    60_000,
  );
});

/** Whether the editor's node for a part is a locked part, which a card draws as its source. */
function isLocked(node: Element | undefined): boolean {
  return (
    node === undefined ||
    node.matches("[data-locked-part]") ||
    node.querySelector("[data-locked-part]") !== null
  );
}
