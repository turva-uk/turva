/**
 * Keeps the status fill colours on fills.
 *
 * Each status colour has a `bg`, a dark fill made to sit behind white
 * text, and an `fg` for drawing on the page. Every fill is below the 3:1
 * a graphic needs on the dark card, so an icon, a border or a line drawn
 * in one cannot be seen in dark mode, and axe's own rules do not measure
 * a line. This reads the source: a fill may be a background, and nothing
 * else.
 *
 * - **In a stylesheet**, `var(--<status>-color)` may only be the value of
 *   `background` or `background-color`.
 * - **In a component**, a fill may not be passed to `c=` or `colour=`,
 *   which draw text and icons. `bg=`, and Mantine's `color=` on a badge
 *   or button, fill a shape, which is what a fill is for.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** The status colours whose `--<name>-color` variable is a fill. */
const FILL_NAMES = ["success", "warning", "outstanding", "info", "accent", "alert"] as const;

const FILL_VARIABLE = `var\\(\\s*--(?:${FILL_NAMES.join("|")})-color\\s*\\)`;

/** The only properties a fill may be the value of. */
const BACKGROUND_PROPERTIES = new Set(["background", "background-color"]);

/** A place a fill is used as something other than a fill. */
interface Finding {
  file: string;
  line: number;
  text: string;
}

/** The line, counted from 1, that a character of the source is on. */
function lineOf(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

/** The trimmed text of the line a character of the source is on. */
function lineText(source: string, index: number): string {
  return source.split("\n")[lineOf(source, index) - 1]?.trim() ?? "";
}

/** A stylesheet with its comments blanked out, keeping every line break. */
function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
}

/**
 * Every fill variable in a stylesheet that is not the value of
 * `background` or `background-color`, such as a `color`, a border, an
 * outline, a `fill`, a `stroke` or a custom property.
 */
function fillsOffBackgrounds(file: string, css: string): Finding[] {
  const source = withoutComments(css);
  const findings: Finding[] = [];

  for (const match of source.matchAll(new RegExp(FILL_VARIABLE, "g"))) {
    const index = match.index ?? 0;
    const before = source.slice(0, index);
    const start = Math.max(before.lastIndexOf("{"), before.lastIndexOf(";")) + 1;
    const property = before.slice(start).split(":")[0]?.trim().toLowerCase() ?? "";

    if (!BACKGROUND_PROPERTIES.has(property)) {
      findings.push({ file, line: lineOf(source, index), text: lineText(css, index) });
    }
  }

  return findings;
}

/**
 * The value written after a JSX attribute's `=`: a quoted string, or an
 * expression in braces, up to its matching brace.
 */
function attributeValue(source: string, start: number): string {
  const opening = source[start];

  if (opening === '"' || opening === "'") {
    const end = source.indexOf(opening, start + 1);
    return end === -1 ? "" : source.slice(start + 1, end);
  }

  if (opening === "{") {
    let depth = 0;
    for (let index = start; index < source.length; index += 1) {
      if (source[index] === "{") depth += 1;
      if (source[index] === "}") depth -= 1;
      if (depth === 0) return source.slice(start + 1, index);
    }
  }

  return "";
}

/**
 * Every `c=` or `colour=` in a component given a fill: a fill variable,
 * or any `.bg`, which in Turva is a status or badge fill.
 */
function fillsAsInk(file: string, tsx: string): Finding[] {
  const fill = new RegExp(`${FILL_VARIABLE}|\\.bg\\b`);
  const findings: Finding[] = [];

  for (const match of tsx.matchAll(/(?<=\s)(?:c|colour)=/g)) {
    const index = match.index ?? 0;
    const value = attributeValue(tsx, index + match[0].length);

    if (fill.test(value)) {
      findings.push({ file, line: lineOf(tsx, index), text: lineText(tsx, index) });
    }
  }

  return findings;
}

/** A finding as one line naming the file and line, for a readable failure. */
function describeFinding({ file, line, text }: Finding): string {
  return `${file}:${line}: ${text}`;
}

const SOURCE = path.join(import.meta.dirname, "..");

const sourceFiles = fs
  .readdirSync(SOURCE, { recursive: true, encoding: "utf8" })
  .map((name) => name.split(path.sep).join("/"));

const stylesheets = sourceFiles.filter((name) => name.endsWith(".css"));

const components = sourceFiles.filter(
  (name) => name.endsWith(".tsx") && !/\.(test|stories)\.tsx$/.test(name),
);

function read(name: string): string {
  return fs.readFileSync(path.join(SOURCE, name), "utf8");
}

describe("the status fill colours stay on fills", () => {
  // An empty folder walk would pass everything, so make sure it found the
  // source it is meant to read.
  it("reads the stylesheets and components under frontend/src", () => {
    expect(stylesheets).toContain("components/navigation/SideNav.module.css");
    expect(stylesheets).toContain("styles/global.css");
    expect(components).toContain("components/form/Form/FormStatus.tsx");
    expect(components.some((name) => name.endsWith(".stories.tsx"))).toBe(false);
  });

  it("uses a fill in a stylesheet only as a background", () => {
    const findings = stylesheets.flatMap((name) => fillsOffBackgrounds(name, read(name)));

    expect(findings.map(describeFinding)).toEqual([]);
  });

  it("passes no fill to c= or colour= in a component", () => {
    const findings = components.flatMap((name) => fillsAsInk(name, read(name)));

    expect(findings.map(describeFinding)).toEqual([]);
  });
});

// The canary: each rule must fail on source that breaks it, so a pattern
// that matched nothing could not pass every file quietly.
describe("the fill colour check's canary", () => {
  it.each([
    ["a text colour", ".a {\n  color: var(--alert-color);\n}"],
    ["a border", ".a {\n  border-left: 4px solid var(--warning-color);\n}"],
    ["a border colour", ".a {\n  border-color: var(--success-color);\n}"],
    ["an underline", ".a {\n  text-decoration-color: var(--accent-color);\n}"],
    ["an outline", ".a {\n  outline: 2px solid var(--info-color);\n}"],
    ["an svg fill", ".a {\n  fill: var(--outstanding-color);\n}"],
    ["an svg stroke", ".a {\n  stroke: var( --alert-color );\n}"],
    ["a custom property", ".a {\n  --stripe: var(--info-color);\n}"],
    ["a hover colour", ".a:hover {\n  background: white;\n  color: var(--alert-color);\n}"],
  ])("fails a fill used as %s, naming its line", (_use, css) => {
    const findings = fillsOffBackgrounds("Sample.module.css", css);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.line).toBe(css.split("\n").length - 1);
  });

  it.each([
    ["a background", ".a {\n  background: var(--success-color);\n}"],
    ["a background colour", ".a {\n  background-color: var(--accent-color);\n}"],
    ["a status word colour", ".a {\n  color: var(--alert-text-color);\n}"],
    ["a comment", "/* never color: var(--alert-color) */\n.a {\n  color: inherit;\n}"],
  ])("passes a fill used as %s", (_use, css) => {
    expect(fillsOffBackgrounds("Sample.module.css", css)).toEqual([]);
  });

  it.each([
    ["an icon's colour", "<Icon icon={<IconCheck />} colour={statusColours.success.bg} />"],
    ["a text colour variable", '<BodyText c="var(--alert-color)">Failed</BodyText>'],
    ["a badge fill as text", "<BodyText c={badgeColours.alert.bg}>Failed</BodyText>"],
    [
      "a fill picked in braces",
      "<Icon colour={done ? statusColours.success.bg : undefined} />",
    ],
  ])("fails %s drawn in a fill", (_use, tsx) => {
    expect(fillsAsInk("Sample.tsx", `\n${tsx}\n`)).toHaveLength(1);
  });

  it.each([
    ["a card's background", "<BaseCard bg={statusColours.success.bg}>Saved</BaseCard>"],
    ["a badge's colour", "<Badge color={colour.bg} c={colour.text}>Open</Badge>"],
    ["a status word colour", "<BodyText c={statusColours.warning.fg}>Check</BodyText>"],
    ["another attribute ending in c", '<Box data-c={statusColours.alert.bg} abc="x" />'],
  ])("passes %s", (_use, tsx) => {
    expect(fillsAsInk("Sample.tsx", `\n${tsx}\n`)).toEqual([]);
  });
});
