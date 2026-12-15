import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  AXE_CONFIG,
  EXTRA_RULES,
  ICON_CONTRAST_RULE_ID,
  LOGO_MARKER,
  SORT_CHEVRON_MARKER,
  WCAG_TAGS,
} from "./axeConfig";

const SRC = path.join(import.meta.dirname, "..", "..");

/** Every source file under `frontend/src`, as a path from there. */
function sourceFiles(folder: string = SRC): string[] {
  const found: string[] = [];

  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      found.push(...sourceFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      found.push(path.relative(SRC, full));
    }
  }

  return found;
}

describe("axe baseline", () => {
  it("covers WCAG 2.0 to 2.2 at A and AA", () => {
    expect(WCAG_TAGS).toEqual(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
  });

  it("switches on target size, which axe ships disabled", () => {
    expect(EXTRA_RULES).toContainEqual({ id: "target-size", enabled: true });
    expect(AXE_CONFIG.rules).toContainEqual({ id: "target-size", enabled: true });
  });
});

describe("icon contrast rule", () => {
  const rule = AXE_CONFIG.rules?.find((each) => each.id === ICON_CONTRAST_RULE_ID);
  const check = AXE_CONFIG.checks?.find((each) => each.id === ICON_CONTRAST_RULE_ID);

  it("measures every svg, and runs under the WCAG 2.1 AA tag", () => {
    expect(rule).toMatchObject({ selector: "svg", any: [ICON_CONTRAST_RULE_ID] });
    expect(rule?.tags).toContain("wcag21aa");
    expect(WCAG_TAGS).toContain("wcag21aa");
  });

  it("checks icons hidden from screen readers too, as they are still seen", () => {
    expect(rule?.excludeHidden).toBe(false);
  });

  it("hands axe the check as source text, which survives a trip through JSON", () => {
    const sent = JSON.parse(JSON.stringify(AXE_CONFIG)) as typeof AXE_CONFIG;
    const evaluate = sent.checks?.find((each) => each.id === ICON_CONTRAST_RULE_ID)?.evaluate;

    expect(typeof check?.evaluate).toBe("string");
    expect(evaluate).toBe(check?.evaluate);
    // axe compiles a string that starts like this; anything else it refuses.
    expect(evaluate).toMatch(/^\s*function[\s\w]*\(/);
  });

  it("lets only TurvaLogo carry the logo marker, so no other icon can opt out", () => {
    const allowed = [
      path.join("components", "logo", "TurvaLogo.tsx"),
      path.join("lib", "accessibility", "axeConfig.ts"),
    ];
    const carriers = sourceFiles().filter((file) =>
      fs.readFileSync(path.join(SRC, file), "utf-8").includes(LOGO_MARKER),
    );

    expect(carriers.sort()).toEqual(allowed.sort());
  });

  it("lets only SortChevron carry the sort arrow marker, so no other icon can opt out", () => {
    const allowed = [
      path.join("components", "sort", "SortChevron.tsx"),
      path.join("lib", "accessibility", "axeConfig.ts"),
    ];
    const carriers = sourceFiles().filter((file) =>
      fs.readFileSync(path.join(SRC, file), "utf-8").includes(SORT_CHEVRON_MARKER),
    );

    expect(carriers.sort()).toEqual(allowed.sort());
  });
});
