import { describe, expect, it } from "vitest";
import { guideBlocks } from "./content";

describe("guideBlocks", () => {
  it("splits the text at each line that is only a picture", () => {
    const blocks = guideBlocks(
      "## One\n\nFirst step.\n\n![The first page](a-guide/01-first.png)\n\n## Two\n\nSecond step.\n",
    );

    expect(blocks).toEqual([
      { kind: "text", markdown: "## One\n\nFirst step." },
      { kind: "screenshot", image: "guides/a-guide/01-first.png", alt: "The first page" },
      { kind: "text", markdown: "## Two\n\nSecond step." },
    ]);
  });

  it("leaves a picture inside a sentence in the text", () => {
    const text = "See ![the page](a-guide/01-first.png) here.";

    expect(guideBlocks(text)).toEqual([{ kind: "text", markdown: text }]);
  });

  it("leaves a picture inside a code block in the text", () => {
    const text = "```\n![The page](a-guide/01-first.png)\n```";

    expect(guideBlocks(text)).toEqual([{ kind: "text", markdown: text }]);
  });

  it("leaves a picture with no alt text in the text, where it is not shown", () => {
    const text = "![](a-guide/01-first.png)";

    expect(guideBlocks(text)).toEqual([{ kind: "text", markdown: text }]);
  });

  it("leaves a picture outside the guides folder in the text", () => {
    for (const text of [
      "![The page](../secret/01.png)",
      "![The page](https://example.com/01.png)",
      "![The page](a-guide/01.svg)",
    ]) {
      expect(guideBlocks(text)).toEqual([{ kind: "text", markdown: text }]);
    }
  });
});
