import fs from "node:fs";
import path from "node:path";

import {
  Anchor,
  Badge,
  DEFAULT_THEME,
  MantineProvider,
  defaultCssVariablesResolver,
  mergeMantineTheme,
} from "@mantine/core";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PopUpModal } from "@/components/page-message";

import breakpoints from "./breakpoints.json";
import {
  BODY_FONT,
  brandColours,
  DARK_SURFACES,
  cssVariablesResolver,
  greyScale,
  linkColourVariables,
  navIconColourValues,
  navIconCurrentColourValues,
  mutedTextColourValues,
  noticeColourValues,
  primaryScale,
  DEFAULT_RISK_COLOUR_SET,
  RISK_COLOUR_SETS,
  riskColourSets,
  secondaryScale,
  statusColourValues,
  statusTextColourValues,
  theme,
  typographyTokens,
} from "./theme";

const RISK_LEVELS = [1, 2, 3, 4, 5] as const;

type Matrix = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

/**
 * How each kind of colour vision sees a colour: Machado, Oliveira and
 * Fernandes (2009), at full severity, applied to linear RGB.
 */
const COLOUR_VISION: Record<"normal" | "deuteranopia" | "protanopia" | "tritanopia", Matrix> = {
  normal: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

/** A `#rrggbb` colour in linear RGB, 0 to 1. */
function linearRgb(colour: string): [number, number, number] {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
    const channel = parseInt(colour.slice(start, start + 2), 16) / 255;

    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return [red, green, blue];
}

/** A colour as seen with one kind of colour vision, in CIELAB (D65). */
function seenInLab(colour: string, vision: Matrix): [number, number, number] {
  const rgb = linearRgb(colour);
  const [red, green, blue] = vision.map((row) =>
    Math.min(1, Math.max(0, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])),
  ) as [number, number, number];
  const x = (0.4124 * red + 0.3576 * green + 0.1805 * blue) / 0.95047;
  const y = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  const z = (0.0193 * red + 0.1192 * green + 0.9505 * blue) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** The CIELAB distance between the two closest colours, as one kind of vision sees them. */
function closestPair(colours: string[], vision: Matrix): number {
  let closest = Infinity;

  for (const [index, first] of colours.entries()) {
    for (const second of colours.slice(index + 1)) {
      const [l1, a1, b1] = seenInLab(first, vision);
      const [l2, a2, b2] = seenInLab(second, vision);
      closest = Math.min(closest, Math.hypot(l1 - l2, a1 - a2, b1 - b2));
    }
  }

  return closest;
}

/** WCAG 2.2 relative luminance of a `#rrggbb` colour. */
function luminance(colour: string): number {
  const channels = [1, 3, 5].map((start) => parseInt(colour.slice(start, start + 2), 16) / 255);
  const [red = 0, green = 0, blue = 0] = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG 2.2 contrast ratio between two `#rrggbb` colours. */
function contrast(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a,
  );

  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

describe("shared component tokens", () => {
  it("names Turva's own scales as primary and secondary, and nothing else", () => {
    expect(theme.colors?.["primary"]).toEqual([...primaryScale]);
    expect(theme.colors?.["secondary"]).toEqual([...secondaryScale]);
    expect(Object.keys(theme.colors ?? {})).toEqual(["primary", "secondary"]);
    expect(theme.primaryColor).toBe("primary");
  });

  it("takes each brand colour from the scales, so none is a new colour", () => {
    expect(brandColours.primary).toBe(primaryScale[6]);
    expect(brandColours.secondary).toBe(secondaryScale[6]);
    expect(brandColours.mark).toBe(primaryScale[6]);
  });

  it("gives the ink on the yellow at least 7:1 on every shade it may sit on", () => {
    for (const shade of [6, 7]) {
      expect(
        contrast(brandColours.accentInk, secondaryScale[shade] ?? ""),
      ).toBeGreaterThanOrEqual(7);
    }
  });

  it("gives white text at least 4.5:1 on every status fill that takes it", () => {
    const whiteText: (keyof typeof statusColourValues)[] = [
      "success",
      "warning",
      "outstanding",
      "info",
      "accent",
      "alert",
    ];

    for (const name of whiteText) {
      expect(contrast("#ffffff", statusColourValues[name])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("gives dark text at least 4.5:1 on the fills that take it", () => {
    expect(contrast("#1a1a1a", statusColourValues.neutral)).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#1a1a1a", statusColourValues.update)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the NHS risk level fills exactly as NHS Digital publishes them", () => {
    // Table 9, DCB0160 implementation guidance v4.2, PDF page 35. Never a
    // Mantine colour standing in for one (GitHub #65, roadmap R15).
    expect(riskColourSets.nhs.fills).toEqual({
      1: "#9efeb5",
      2: "#ffff66",
      3: "#fabf8f",
      4: "#d99594",
      5: "#e36c0a",
    });
  });

  it("keeps the colour-blind friendly fills exactly as chosen", () => {
    // A traffic light that stays apart under colour blindness, chosen on
    // 15 December 2026. Level 5 is the red chosen by eye.
    expect(riskColourSets["colour-blind"].fills).toEqual({
      1: "#64966f",
      2: "#fefe08",
      3: "#febc7c",
      4: "#fd700a",
      5: "#bd0000",
    });
  });

  it("draws the colour-blind friendly set by default", () => {
    expect(RISK_COLOUR_SETS).toEqual(["colour-blind", "nhs"]);
    expect(DEFAULT_RISK_COLOUR_SET).toBe("colour-blind");
  });

  it.each(RISK_COLOUR_SETS)("gives each level's text at least 4.5:1 on its fill, %s", (set) => {
    for (const level of RISK_LEVELS) {
      const { fills, text } = riskColourSets[set];

      expect(contrast(text[level], fills[level])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(Object.keys(COLOUR_VISION) as (keyof typeof COLOUR_VISION)[])(
    "keeps every pair of colour-blind friendly levels apart, %s",
    (vision) => {
      // Under about 20 two fills look the same. The margin catches a later
      // change to one colour that brings two levels together.
      const fills = Object.values(riskColourSets["colour-blind"].fills);

      expect(closestPair(fills, COLOUR_VISION[vision])).toBeGreaterThanOrEqual(25);
    },
  );

  it("records why the colour-blind friendly set is the default: NHS levels 1 and 3 look alike", () => {
    const { fills } = riskColourSets.nhs;

    expect(closestPair([fills[1], fills[3]], COLOUR_VISION.deuteranopia)).toBeLessThan(20);
  });

  it("exposes every set's fills and text as CSS variables, the same in both schemes", () => {
    const resolved = cssVariablesResolver(mergeMantineTheme(DEFAULT_THEME, theme));

    for (const set of RISK_COLOUR_SETS) {
      for (const level of RISK_LEVELS) {
        expect(resolved.variables[`--risk-${set}-${level}-color`]).toBe(
          riskColourSets[set].fills[level],
        );
        expect(resolved.variables[`--risk-${set}-${level}-text`]).toBe(
          riskColourSets[set].text[level],
        );
      }
    }
  });

  it("draws no go-live border in either set", () => {
    // Removed from levels 4 and 5 on 15 December 2026.
    const resolved = cssVariablesResolver(mergeMantineTheme(DEFAULT_THEME, theme));
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "styles/risk-colours.css"),
      "utf8",
    );
    const names = [resolved.variables, resolved.light, resolved.dark].flatMap(Object.keys);

    expect(names.filter((name) => name.includes("go-live"))).toEqual([]);
    expect(css).not.toMatch(/go-live|box-shadow|border/);
  });

  it("points the badge's variables at the colour-blind set by default, and the NHS set on request", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "styles/risk-colours.css"),
      "utf8",
    );
    const block = (selector: RegExp): string => selector.exec(css)?.[1] ?? "";
    const byDefault = block(/:root,\s*\[data-risk-colours="colour-blind"\]\s*\{([^}]*)\}/);
    const nhs = block(/\n\[data-risk-colours="nhs"\]\s*\{([^}]*)\}/);

    for (const [rule, set] of [
      [byDefault, "colour-blind"],
      [nhs, "nhs"],
    ] as const) {
      for (const level of RISK_LEVELS) {
        expect(rule).toContain(`--risk-${level}-color: var(--risk-${set}-${level}-color);`);
        expect(rule).toContain(`--risk-${level}-text: var(--risk-${set}-${level}-text);`);
      }
    }
    // Last, so on <html> it wins over :root, which matches as strongly.
    expect(css.indexOf('[data-risk-colours="nhs"]')).toBeGreaterThan(css.indexOf(":root"));
  });

  it("registers the muted text colour for a row without access, in each scheme", () => {
    const resolved = cssVariablesResolver(mergeMantineTheme(DEFAULT_THEME, theme));

    expect(resolved.light["--muted-text-color"]).toBe(mutedTextColourValues.light);
    expect(resolved.dark["--muted-text-color"]).toBe(mutedTextColourValues.dark);
  });

  it.each([
    // The page, a card, the table's stripe and its hover.
    ["light", mutedTextColourValues.light, ["#ffffff", greyScale[0], greyScale[1]]],
    // The page, a card, and the stripe, which a muted row also hovers to.
    [
      "dark",
      mutedTextColourValues.dark,
      [DARK_SURFACES.body, DARK_SURFACES.card, primaryScale[9]],
    ],
  ] as const)(
    "keeps muted text at least 4.5:1 on every surface a row sits on, in %s mode",
    (_scheme, colour, surfaces) => {
      for (const surface of surfaces) {
        expect(contrast(colour, surface)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("draws muted text paler than the foundation text, in each scheme", () => {
    expect(contrast(mutedTextColourValues.light, "#ffffff")).toBeLessThan(
      contrast(primaryScale[9], "#ffffff"),
    );
    expect(contrast(mutedTextColourValues.dark, DARK_SURFACES.body)).toBeLessThan(
      contrast(DEFAULT_THEME.colors.dark[0], DARK_SURFACES.body),
    );
  });

  it("gives the foundation text at least 4.5:1 on the notice wash, in each colour scheme", () => {
    // Dark mode keeps Mantine's own grey text, dark.0.
    expect(contrast(primaryScale[9], noticeColourValues.light)).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(DEFAULT_THEME.colors.dark[0], noticeColourValues.dark),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("gives every light-mode status word at least 4.5:1 on white", () => {
    for (const colour of Object.values(statusTextColourValues.light)) {
      expect(contrast(colour, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("sets 19px body text and the Atkinson Hyperlegible Next font", () => {
    expect(typographyTokens.fontSizes.md).toBe("1.1875rem");
    expect(theme.fontFamily).toBe(BODY_FONT);
    expect(BODY_FONT).toContain("Atkinson Hyperlegible Next Variable");
  });

  it("sets no text size below 19px, for text or headings", () => {
    const minimum = 1.1875; // rem, 19px
    const sizes = [
      ...Object.values(typographyTokens.fontSizes),
      ...Object.values(typographyTokens.headings).map((heading) => heading.fontSize),
    ];

    for (const size of sizes) {
      expect(size).toMatch(/^[\d.]+rem$/);
      expect(parseFloat(size)).toBeGreaterThanOrEqual(minimum);
    }
  });

  it("gives Mantine's small sizes the 19px minimum too", () => {
    const resolved = cssVariablesResolver(mergeMantineTheme(DEFAULT_THEME, theme));

    expect(resolved.variables["--typo-xs"]).toBe("1.1875rem");
    expect(resolved.variables["--typo-sm"]).toBe("1.1875rem");
  });

  it("takes its breakpoints from breakpoints.json", () => {
    expect(theme.breakpoints).toEqual(breakpoints);
  });

  it("exposes the status and brand colours as CSS variables", () => {
    const resolved = cssVariablesResolver(mergeMantineTheme(DEFAULT_THEME, theme));

    expect(resolved.variables["--success-color"]).toBe(statusColourValues.success);
    expect(resolved.variables["--brand-primary"]).toBe(primaryScale[6]);
    expect(resolved.light["--success-text-color"]).toBe(statusTextColourValues.light.success);
    expect(resolved.dark["--success-text-color"]).toBe(statusTextColourValues.dark.success);
  });

  it.each(["light", "dark"] as const)(
    "draws dimmed text in the foundation text colour, the title's, in %s mode",
    (scheme) => {
      const resolved = cssVariablesResolver(mergeMantineTheme(DEFAULT_THEME, theme));

      expect(resolved[scheme]["--mantine-color-dimmed"]).toBe("var(--mantine-color-text)");
    },
  );

  it("leaves links to the scheme's link colour, readable in dark mode", () => {
    const merged = mergeMantineTheme(DEFAULT_THEME, theme);
    const resolved = cssVariablesResolver(merged);

    expect(theme.components?.["Anchor"]).toBeUndefined();
    expect(resolved.light["--mantine-color-anchor"]).toBe("var(--link-color)");
    expect(resolved.dark["--mantine-color-anchor"]).toBe("var(--link-color)");
    expect(
      contrast(resolved.dark["--link-color"] ?? "", DARK_SURFACES.body),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps complete badge labels and allows wrapping within a narrow container", () => {
    render(
      <MantineProvider theme={theme}>
        <Badge>Awaiting sign-off</Badge>
      </MantineProvider>,
    );

    const label = screen.getByText("Awaiting sign-off");
    expect(label.style.whiteSpace).toBe("normal");
    expect(label.style.overflowWrap).toBe("anywhere");
    expect(label.style.textOverflow).toBe("clip");
    const badge = label.closest<HTMLElement>(".mantine-Badge-root");
    expect(badge?.style.maxWidth).toBe("100%");
    expect(badge?.style.height).toBe("auto");
    expect(badge?.style.minWidth).not.toBe("max-content");
  });

  it("names the modal close button", () => {
    render(
      <MantineProvider theme={theme}>
        <PopUpModal opened onClose={() => undefined} title="Example">
          Body
        </PopUpModal>
      </MantineProvider>,
    );

    expect(screen.getByRole("button", { name: "Close dialog" })).toBeInTheDocument();
  });
});

describe("corners", () => {
  it.each([
    "Button",
    "TextInput",
    "Select",
    "MultiSelect",
    "Textarea",
    "PasswordInput",
    "Card",
  ])(
    "leaves %s on Mantine's default radius, so buttons, fields and cards are rounded alike",
    (component) => {
      const defaults: Record<string, unknown> =
        theme.components?.[component]?.defaultProps ?? {};

      expect(defaults["radius"]).toBeUndefined();
    },
  );

  it("keeps Mantine's own default radius, which is rounded", () => {
    const radius = mergeMantineTheme(DEFAULT_THEME, theme).defaultRadius;

    expect(radius).toBe(DEFAULT_THEME.defaultRadius);
    expect(radius).not.toBe(0);
  });
});

describe("readable text on every page", () => {
  const merged = mergeMantineTheme(DEFAULT_THEME, theme);
  const resolved = cssVariablesResolver(merged);
  const defaults = defaultCssVariablesResolver(merged);

  describe.each([
    ["the foundation text colour", "--mantine-color-text"],
    ["guidance and form descriptions", "--mantine-color-dimmed"],
    ["validation errors", "--mantine-color-error"],
  ] as const)("%s", (_description, variable) => {
    it.each([
      ["light", "body", "#ffffff"],
      ["light", "surface", merged.colors.gray[0]],
      ["dark", "body", DARK_SURFACES.body],
      ["dark", "card", DARK_SURFACES.card],
      ["dark", "input", DARK_SURFACES.input],
    ] as const)("keep normal-text contrast on the %s %s", (scheme, _surface, background) => {
      const variables: Record<string, string> = {
        ...defaults.variables,
        ...defaults[scheme],
        ...resolved[scheme],
      };
      // Follow var() references down to the colour itself.
      let foreground = variables[variable] ?? "";
      for (let depth = 0; foreground.startsWith("var(") && depth < 5; depth += 1) {
        foreground = variables[foreground.slice(4, -1)] ?? "";
      }

      expect(foreground).toMatch(/^#[0-9a-f]{6}$/i);
      expect(contrast(foreground, background ?? "")).toBeGreaterThanOrEqual(4.5);
    });
  });
});

describe("links", () => {
  const merged = mergeMantineTheme(DEFAULT_THEME, theme);
  const resolved = cssVariablesResolver(merged);

  it("follow the scheme's link colour, primary shade 7 in light mode", () => {
    expect(resolved.light).toMatchObject(linkColourVariables.light);
    expect(resolved.dark).toMatchObject(linkColourVariables.dark);
    expect(resolved.light["--link-color"]).toBe(primaryScale[7]);
  });

  it.each([
    ["body", "#ffffff"],
    ["surface", mergeMantineTheme(DEFAULT_THEME, theme).colors.gray[0]],
  ] as const)("are at least 4.5:1 on the light %s", (_surface, background) => {
    expect(
      contrast(resolved.light["--link-color"] ?? "", background ?? ""),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("darken on hover to primary shade 8, short of the body text's own colour", () => {
    expect(resolved.light["--link-hover-color"]).toBe(primaryScale[8]);
    expect(resolved.light["--link-hover-color"]).not.toBe(primaryScale[9]);
    expect(resolved.light["--link-color"]).not.toBe(primaryScale[9]);
  });

  it("render without an inline colour, so the variable decides", () => {
    render(
      <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver}>
        <Anchor href="/safety-files">Safety files</Anchor>
      </MantineProvider>,
    );

    expect(screen.getByRole("link", { name: "Safety files" }).style.color).toBe("");
  });
});

describe("the app's entry point", () => {
  const entry = fs.readFileSync(path.join(import.meta.dirname, "main.tsx"), "utf8");
  const preview = fs.readFileSync(
    path.join(import.meta.dirname, "..", ".storybook", "preview.tsx"),
    "utf8",
  );

  /** The bare `import "...";` lines of a file, with `../src/` read as `./`. */
  function sideEffectImports(source: string): string[] {
    return [...source.matchAll(/^import "([^"]+)";$/gm)].map((match) =>
      (match[1] ?? "").replace(/^\.\.\/src\//, "./"),
    );
  }

  it("gives the app the shared theme and its resolver", () => {
    expect(entry).toContain("theme={theme}");
    expect(entry).toContain("cssVariablesResolver={cssVariablesResolver}");
    expect(entry).toMatch(/from "\.\/theme"/);
    expect(entry).not.toMatch(/legacyTheme/);
  });

  it("loads the same fonts and stylesheets as Storybook, so pages match the catalogue", () => {
    expect(sideEffectImports(entry)).toEqual(sideEffectImports(preview));
  });
});

describe("dark-mode surfaces", () => {
  const resolved = cssVariablesResolver(mergeMantineTheme(DEFAULT_THEME, theme));

  it("puts the page, cards and inputs on the deep purples", () => {
    expect(resolved.dark["--mantine-color-body"]).toBe(DARK_SURFACES.body);
    expect(resolved.dark["--card-bg"]).toBe(DARK_SURFACES.card);
    expect(resolved.dark["--mantine-color-default"]).toBe(DARK_SURFACES.input);
    expect(resolved.dark["--mantine-color-dark-4"]).toBe(DARK_SURFACES.inputBorder);
  });

  it("gives the ribbon the brand purple in light mode and the page's colour in dark", () => {
    expect(resolved.light["--ribbon-bg"]).toBe(primaryScale[6]);
    expect(resolved.dark["--ribbon-bg"]).toBe(DARK_SURFACES.body);
  });

  it.each(Object.entries(statusTextColourValues.dark))(
    "keeps the %s status word at least 4.5:1 on the dark body, cards and inputs",
    (_name, colour) => {
      for (const surface of [DARK_SURFACES.body, DARK_SURFACES.card, DARK_SURFACES.input]) {
        expect(contrast(colour, surface)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("keeps links at least 4.5:1 on dark cards and inputs too", () => {
    const link = resolved.dark["--link-color"] ?? "";

    expect(contrast(link, DARK_SURFACES.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(link, DARK_SURFACES.input)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("light-mode text", () => {
  const merged = mergeMantineTheme(DEFAULT_THEME, theme);
  const resolved = cssVariablesResolver(merged);

  it("is primary shade 9, as Mantine's own black", () => {
    const defaults = defaultCssVariablesResolver(merged);

    expect(merged.black).toBe(primaryScale[9]);
    expect(defaults.light["--mantine-color-text"]).toBe(primaryScale[9]);
    expect(defaults.variables["--mantine-color-black"]).toBe(primaryScale[9]);
  });

  it("colours a default button's label too, not only body text", () => {
    const defaults = defaultCssVariablesResolver(merged);

    expect(defaults.light["--mantine-color-default-color"]).toBe("var(--mantine-color-black)");
  });

  it.each([
    ["body", "#ffffff"],
    ["surface", merged.colors.gray[0]],
  ] as const)("is at least 7:1 on the light %s, AAA for body text", (_surface, background) => {
    expect(contrast(primaryScale[9], background ?? "")).toBeGreaterThanOrEqual(7);
  });

  it("leaves dark mode to Mantine's own text colour", () => {
    expect(resolved.dark["--mantine-color-text"]).toBeUndefined();
  });
});

/** WCAG 2.2 AA's minimum for a graphic (1.4.11, non-text contrast). */
const GRAPHIC_MINIMUM = 3;

describe("icons drawn from the theme", () => {
  const resolved = cssVariablesResolver(mergeMantineTheme(DEFAULT_THEME, theme));
  // The surfaces a side bar link sits on, as Mantine's NavLink stylesheet
  // draws them. An ordinary link: the page, and its hover, which is grey 0
  // in light and `dark-6`, Turva's input surface, in dark. The current
  // link: Mantine's primary light wash, plain and hovered, which is
  // primary 1 and 2 in light, and primary 9 darkened by half and by 0.3
  // in dark.
  const lightOrdinary = ["#ffffff", greyScale[0]];
  const lightCurrent = [primaryScale[1], primaryScale[2]];
  const darkOrdinary = [DARK_SURFACES.body, DARK_SURFACES.card, DARK_SURFACES.input];
  const darkCurrent = ["#242238", "#32304e"];

  it("registers the side bar icon colours in each scheme", () => {
    expect(resolved.light["--nav-icon-color"]).toBe(navIconColourValues.light);
    expect(resolved.dark["--nav-icon-color"]).toBe(navIconColourValues.dark);
    expect(resolved.light["--nav-icon-current-color"]).toBe(navIconCurrentColourValues.light);
    expect(resolved.dark["--nav-icon-current-color"]).toBe(navIconCurrentColourValues.dark);
  });

  it.each([
    ["an ordinary link", "light", navIconColourValues.light, lightOrdinary],
    ["an ordinary link", "dark", navIconColourValues.dark, darkOrdinary],
    ["the current link", "light", navIconCurrentColourValues.light, lightCurrent],
    ["the current link", "dark", navIconCurrentColourValues.dark, darkCurrent],
  ] as const)(
    "keeps the icon of %s in %s mode at least 3:1 on every surface it sits on",
    (_link, _scheme, icon, surfaces) => {
      for (const surface of surfaces) {
        expect(contrast(icon, surface)).toBeGreaterThanOrEqual(GRAPHIC_MINIMUM);
      }
    },
  );

  it("draws an ordinary link's icon in grey 6 in light mode, the lightest grey that passes", () => {
    expect(navIconColourValues.light).toBe(greyScale[6]);
    expect(
      lightOrdinary.some((surface) => contrast(greyScale[5], surface) < GRAPHIC_MINIMUM),
    ).toBe(true);
  });

  // Grey 6 is under 3:1 on the current link's wash in light mode, and on a
  // hovered link in dark mode, which is why those take a darker grey.
  it.each([
    ["the current link in light mode", lightCurrent],
    ["any link in dark mode", darkOrdinary],
  ] as const)("needs more than grey 6 on %s", (_where, surfaces) => {
    expect(surfaces.some((surface) => contrast(greyScale[6], surface) < GRAPHIC_MINIMUM)).toBe(
      true,
    );
  });

  // The burger, and the envelope while anything is waiting, in InboxButton.
  it.each([
    ["the purple ribbon, in light mode", primaryScale[6]],
    ["the dark ribbon", DARK_SURFACES.body],
  ] as const)("keeps the ribbon's secondary 4 at least 3:1 on %s", (_where, ribbon) => {
    expect(contrast(secondaryScale[4], ribbon)).toBeGreaterThanOrEqual(GRAPHIC_MINIMUM);
  });

  it("needs more than the brand yellow, secondary 6, on the purple ribbon", () => {
    expect(contrast(secondaryScale[6], primaryScale[6])).toBeLessThan(GRAPHIC_MINIMUM);
  });

  // A radio sits on the page or a card, never inside an input.
  it.each([
    ["body", DARK_SURFACES.body],
    ["card", DARK_SURFACES.card],
  ] as const)(
    "draws a dark radio's ring and fill at least 3:1 on the dark %s",
    (_name, surface) => {
      // RadioField.module.css: an unchosen radio's grey 5 ring, a chosen one's primary 5 fill.
      expect(contrast(greyScale[5], surface)).toBeGreaterThanOrEqual(GRAPHIC_MINIMUM);
      expect(contrast(primaryScale[5], surface)).toBeGreaterThanOrEqual(GRAPHIC_MINIMUM);
    },
  );

  it("keeps the radio's secondary 2 dot at least 3:1 on its primary 5 fill", () => {
    expect(contrast(secondaryScale[2], primaryScale[5])).toBeGreaterThanOrEqual(
      GRAPHIC_MINIMUM,
    );
  });
});

describe("corners", () => {
  // Every box, field, card and button takes the theme's one corner, `md`,
  // so a value box never looks sharper than the field beside it. The
  // exceptions are marks the size of a line of text, which take `xs`,
  // and round shapes, a pill or a dot, and the editor's writing area, whose
  // top corners meet its toolbar along a straight line, with no corner.
  const textMarks = new Map([
    ["components/markdown-editor/MarkdownEditor.module.css", ["0", "0"]],
    ["components/safety/DocumentNodes.module.css", ["var(--mantine-radius-xs)"]],
    ["components/tables/OpenableCell.module.css", ["var(--mantine-radius-xs)"]],
    ["components/typography/MarkdownView.module.css", ["var(--mantine-radius-xs)"]],
    ["components/media-dropzone/MediaDropzone.module.css", ["999px"]],
    ["components/badge/UnreadBadge.module.css", ["50%"]],
    // The white patch behind a highlight's label, the size of its line of text.
    ["components/highlight/Highlight.module.css", ["var(--mantine-radius-xs)"]],
  ]);

  function stylesheets(): string[] {
    return ["components", "pages", "styles"].flatMap((folder) =>
      fs
        .readdirSync(path.join(import.meta.dirname, folder), {
          recursive: true,
          encoding: "utf8",
        })
        .filter((name) => name.endsWith(".css"))
        .map((name) => path.join(folder, name)),
    );
  }

  it("rounds every box with the theme's md corner", () => {
    const found = new Map<string, string[]>();

    for (const name of stylesheets()) {
      const css = fs.readFileSync(path.join(import.meta.dirname, name), "utf8");
      const other = [...css.matchAll(/radius:\s*([^;]+);/g)]
        .map((match) => match[1]?.trim() ?? "")
        .filter((value) => value !== "var(--mantine-radius-md)");

      if (other.length) found.set(name, other);
    }

    expect(found).toEqual(textMarks);
  });

  it("sets no other corner on a component in code", () => {
    const sized = /\bradius="(xs|sm|lg)"/;

    const files = ["components", "pages"].flatMap((folder) =>
      fs
        .readdirSync(path.join(import.meta.dirname, folder), {
          recursive: true,
          encoding: "utf8",
        })
        .filter((name) => name.endsWith(".tsx"))
        .map((name) => path.join(folder, name)),
    );

    expect(
      files.filter((name) =>
        sized.test(fs.readFileSync(path.join(import.meta.dirname, name), "utf8")),
      ),
    ).toEqual([]);
  });
});
