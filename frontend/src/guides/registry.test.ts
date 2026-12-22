import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDE_TEXT, guideBody, guideHeading } from "./content";
import {
  findGuide,
  GUIDE_STANDARDS,
  GUIDES,
  guidePath,
  guidesFor,
  SOURCE_LICENCES,
  standardsInUse,
  type GuideSource,
} from "./registry";

const CONTENT = path.join(import.meta.dirname, "content");

/** Each Markdown file in the content folder, by slug. */
function files(): string[] {
  return fs
    .readdirSync(CONTENT)
    .filter((name) => name.endsWith(".md"))
    .map((name) => name.replace(/\.md$/, ""))
    .sort();
}

describe("the guide registry", () => {
  it("has a file for every guide, and a guide for every file", () => {
    expect(GUIDES.map((guide) => guide.slug).sort()).toEqual(files());
    expect([...GUIDE_TEXT.keys()].sort()).toEqual(files());
  });

  it("gives every guide a different slug", () => {
    const slugs = GUIDES.map((guide) => guide.slug);

    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it.each(GUIDES.map((guide) => [guide.slug, guide] as const))(
    "opens %s with a heading that matches its title",
    (slug, guide) => {
      expect(guideHeading(GUIDE_TEXT.get(slug) ?? "")).toBe(guide.title);
    },
  );

  it.each(GUIDES.map((guide) => [guide.slug, guide] as const))(
    "ties %s's version to its wording by the file's hash",
    (slug, guide) => {
      const text = fs.readFileSync(path.join(CONTENT, `${slug}.md`));
      const hash = createHash("sha256").update(text).digest("hex");

      expect(
        hash,
        `The wording of ${slug}.md changed. Raise its version in registry.ts and set its contentHash to ${hash}.`,
      ).toBe(guide.contentHash);
    },
  );

  it.each(GUIDES.map((guide) => [guide.slug, guide] as const))(
    "cites at least one NHS England source for %s, each with its terms and the day they were checked",
    (_, guide) => {
      expect(guide.sources.length).toBeGreaterThan(0);

      for (const source of guide.sources) {
        expect(new URL(source.url).protocol).toBe("https:");
        expect(SOURCE_LICENCES).toContain(source.licence);
        expect(source.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(new Date(`${source.checked}T00:00:00Z`).toISOString().slice(0, 10)).toBe(
          source.checked,
        );
      }
    },
  );

  it.each(GUIDES.map((guide) => [guide.slug, guide] as const))(
    "says which of %s's sources link to a PDF, with its size, so the link can say it downloads",
    (_, guide) => {
      for (const source of guide.sources) {
        const isPdf = new URL(source.url).pathname.toLowerCase().endsWith(".pdf");
        const file: GuideSource["file"] = source.file;

        expect(file?.format, source.url).toBe(isPdf ? "PDF" : undefined);
        if (file) {
          expect(Number.isInteger(file.bytes) && file.bytes > 0).toBe(true);
        }
      }
    },
  );

  it.each(GUIDES.map((guide) => [guide.slug, guide] as const))(
    "names at least one standard %s is for, each once and each one Turva knows",
    (_, guide) => {
      expect(guide.standards.length).toBeGreaterThan(0);
      expect(new Set(guide.standards).size).toBe(guide.standards.length);
      for (const standard of guide.standards) {
        expect(GUIDE_STANDARDS).toContain(standard);
      }
    },
  );

  it.each(GUIDES.map((guide) => [guide.slug, guide] as const))(
    "gives %s a whole version from 1, and a real reviewed date",
    (_, guide) => {
      expect(Number.isInteger(guide.version) && guide.version >= 1).toBe(true);
      expect(new Date(`${guide.reviewed}T00:00:00Z`).toISOString().slice(0, 10)).toBe(
        guide.reviewed,
      );
    },
  );
});

describe("finding a guide", () => {
  it("finds a guide by its slug, and nothing for an unknown one", () => {
    expect(findGuide("create-a-safety-file")?.title).toBe("Create a safety file");
    expect(findGuide("no-such-guide")).toBeUndefined();
    expect(findGuide(undefined)).toBeUndefined();
  });

  it("finds the guides for a standard, and none for a standard with none", () => {
    expect(guidesFor("DCB0160").map((guide) => guide.slug)).toEqual(["create-a-safety-file"]);
    expect(guidesFor("DCB0129")).toEqual([]);
  });

  it("finds the standards in use: any an organisation uses, in Turva's order, and none without one", () => {
    expect(standardsInUse([])).toEqual([]);
    expect(standardsInUse([{ standards: ["DCB0129"] }])).toEqual(["DCB0129"]);
    expect(standardsInUse([{ standards: ["DCB0129"] }, { standards: ["DCB0160"] }])).toEqual([
      "DCB0160",
      "DCB0129",
    ]);
  });

  it("puts each guide under /guides", () => {
    expect(guidePath("create-a-safety-file")).toBe("/guides/create-a-safety-file");
  });

  it("hands back a guide's text without its opening heading", () => {
    const body = guideBody("create-a-safety-file") ?? "";

    expect(body).not.toMatch(/^# /m);
    expect(body).toMatch(/^## Start a new file$/m);
    expect(guideBody("no-such-guide")).toBeUndefined();
  });
});
