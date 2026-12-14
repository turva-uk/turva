import fs from "node:fs";
import path from "node:path";

import {
  Anchor,
  Badge,
  DEFAULT_THEME,
  MantineProvider,
  Modal,
  defaultCssVariablesResolver,
  mergeMantineTheme,
} from "@mantine/core";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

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
  noticeColourValues,
  primaryScale,
  riskBorderColourValues,
  riskColourValues,
  secondaryScale,
  statusColourValues,
  statusTextColourValues,
  theme,
  typographyTokens,
} from "./theme";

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

  it("keeps the risk level fills exactly as NHS Digital publishes them", () => {
    // Table 9, DCB0160 implementation guidance v4.2, PDF page 35. Never a
    // Mantine colour standing in for one (GitHub #65, roadmap R15).
    expect(riskColourValues).toEqual({
      1: "#9efeb5",
      2: "#ffff66",
      3: "#fabf8f",
      4: "#d99594",
      5: "#e36c0a",
    });
  });

  it("gives the dark text at least 4.5:1 on every risk level fill", () => {
    for (const fill of Object.values(riskColourValues)) {
      expect(contrast("#1a1a1a", fill)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("exposes each risk level fill as a CSS variable, the same in both schemes", () => {
    const resolved = cssVariablesResolver(mergeMantineTheme(DEFAULT_THEME, theme));

    for (const [level, fill] of Object.entries(riskColourValues)) {
      expect(resolved.variables[`--risk-${level}-color`]).toBe(fill);
    }
    expect(resolved.variables["--status-text-dark"]).toBe("#1a1a1a");
  });

  it.each([
    ["light", "#ffffff", "#ffffff"],
    ["dark", DARK_SURFACES.body, DARK_SURFACES.card],
  ] as const)(
    "gives the go-live border at least 3:1 on the %s page and its cards",
    (scheme, page, card) => {
      const resolved = cssVariablesResolver(mergeMantineTheme(DEFAULT_THEME, theme));
      const border = riskBorderColourValues[scheme];

      expect(resolved[scheme]["--risk-blocks-go-live-border"]).toBe(border);
      expect(contrast(border, page)).toBeGreaterThanOrEqual(3);
      expect(contrast(border, card)).toBeGreaterThanOrEqual(3);
    },
  );

  it("draws the go-live border red in light mode and white in dark", () => {
    expect(riskBorderColourValues).toEqual({
      light: statusColourValues.alert,
      dark: "#ffffff",
    });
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
        <Modal opened onClose={() => undefined} title="Example">
          Body
        </Modal>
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

  it("keeps the burger's secondary 4 at least 3:1 on the purple ribbon", () => {
    expect(contrast(secondaryScale[4], primaryScale[6])).toBeGreaterThanOrEqual(
      GRAPHIC_MINIMUM,
    );
  });

  it("keeps the radio's secondary 2 dot at least 3:1 on its primary 5 fill", () => {
    expect(contrast(secondaryScale[2], primaryScale[5])).toBeGreaterThanOrEqual(
      GRAPHIC_MINIMUM,
    );
  });
});
