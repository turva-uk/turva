import { createTheme, DEFAULT_THEME } from "@mantine/core";
import type { CSSVariablesResolver } from "@mantine/core";

import breakpoints from "./breakpoints.json";

/**
 * Turva's brand palette, taken from the identity used on turva.org.
 *
 * Both scales are derived from the logo mark itself: a purple curve on a
 * yellow ground. The two hexes in that SVG are the only colours that are
 * genuinely "the brand", and everything here is a tint or shade of them.
 *
 *   purple  #716c9e   the stroke        -> primaryScale[6]
 *   yellow  #dec55e   the ground        -> secondaryScale[6]
 *
 * **Shade 6 is not a free choice.** It is Mantine's default `primaryShade`
 * for the light scheme, so index 6 is what a filled button actually renders.
 * Putting the real brand colour there is what makes the interface look like
 * the brand rather than approximately like it.
 *
 * Contrast is checked rather than assumed, and the check is enforced by
 * `app/config/tests/test_palette.py` so that editing a hex here fails a test
 * rather than quietly degrading the interface. The notes below record what
 * the numbers actually are.
 */

/**
 * The primary scale, Turva's purple. Shade 6 is the logo stroke.
 *
 * White on shade 6 is 4.84:1 - AA for normal text, but with only a 0.34
 * margin, so shade 6 is for *fills* and not for text on a light background.
 * Primary-coloured text on a light background uses shade 8, which is 7.33:1
 * on the page background - AAA for body text - and 6.61:1 on the sunk panel.
 * Shade 6 as link text on the sunk panel measures 4.29:1 and fails.
 */
export const primaryScale = [
  "#f3f2ff",
  "#e3e2f0",
  "#c5c3d9",
  "#a5a2c2",
  "#8a86ae",
  "#7974a2",
  "#716c9e",
  "#5f5a8a",
  "#54507c",
  "#474470",
] as const;

/**
 * The secondary scale, Turva's yellow, generated from the logo's ground at
 * shade 6.
 *
 * **This is a dark-text colour.** Shades 0-8 all fail against white and all
 * pass comfortably against near-black; only shade 9 flips. turva.org gets
 * this right on its own call-to-action button, which sets black text on the
 * yellow explicitly - worth copying rather than rediscovering.
 */
export const secondaryScale = [
  "#faf9f5",
  "#f2eedf",
  "#ebe4c8",
  "#e5dbb0",
  "#e1d396",
  "#dfcb7b",
  "#dec55e",
  "#d4b32b",
  "#a18821",
  "#6e5d17",
] as const;

/** Mantine's grey, by the name the shared components use. */
export const greyScale = DEFAULT_THEME.colors.gray;

/**
 * The side bar's icon colour in each scheme, as `--nav-icon-color`. A grey,
 * so the side bar stays softer than the page, and the lightest of Mantine's
 * greys that is at least 3:1 on every surface an ordinary side bar link
 * sits on, plain and hovered: WCAG 2.2 AA's minimum for a graphic. The
 * current page's link sits on a purple wash, so it takes
 * `navIconCurrentColourValues` instead. `theme.test.tsx` checks both.
 */
export const navIconColourValues = {
  light: greyScale[6],
  dark: greyScale[5],
} as const;

/**
 * The current page's side bar icon colour in each scheme, as
 * `--nav-icon-current-color`. Its link sits on Mantine's purple wash,
 * where grey 6 is under 3:1, so light mode steps up to grey 7. Dark mode
 * keeps grey 5, which already passes on every dark side bar surface.
 * `SideNav.module.css` switches to it on the current link.
 */
export const navIconCurrentColourValues = {
  light: greyScale[7],
  dark: greyScale[5],
} as const;

/**
 * The brand colours by role, for the shared components and the colour
 * stories. Each is a shade of the two scales above, or the one ink that may
 * sit on the yellow, so nothing here is a new colour.
 */
export const brandColours = {
  /** The logo purple. Fills that carry white text. */
  primary: primaryScale[6],
  /** The logo yellow. Only `accentInk` may sit on it. */
  secondary: secondaryScale[6],
  background: "#ffffff",
  mark: primaryScale[6],
  /** The only text colour permitted on the yellow. */
  accentInk: "#1a1a2e",
} as const;

export type BrandColours = typeof brandColours;

/**
 * Status colours, used as filled backgrounds: badges, alerts and buttons.
 *
 * Registered as CSS variables (`var(--success-color)` and so on) by
 * `cssVariablesResolver`, and the same in both colour schemes. Every fill
 * that takes white text is dark enough for WCAG AA, 4.5:1; `neutral` and
 * `update` take dark text instead. Ported unchanged from the shared
 * component library, where `theme.test.tsx` holds them to it.
 */
export const statusColourValues = {
  success: "#087f5b", // teal.9, 5.0:1 with white
  warning: "#0b7285", // cyan.9, 5.6:1 with white
  outstanding: "#d6336c", // pink.7, 4.6:1 with white
  info: "#1971c2", // blue.8, 5.0:1 with white
  neutral: "#ffd43b", // yellow.4, dark text
  accent: "#7950f2", // violet.6, 5.0:1 with white
  alert: "#c92a2a", // red.9, 5.5:1 with white
  update: "#e7f5ff", // blue.0, a pale wash with dark text
} as const;

/**
 * The sets of colours a risk badge can be drawn in. One is chosen for the
 * whole deployment by `RISK_COLOURS` in Django's settings, which the
 * session sends to the page (see `lib/riskColourSet.ts`).
 */
export const RISK_COLOUR_SETS = ["colour-blind", "nhs"] as const;

/** One set of risk colours, by its name in `RISK_COLOURS`. */
export type RiskColourSet = (typeof RISK_COLOUR_SETS)[number];

/** The set drawn until the session says otherwise, and whenever it cannot. */
export const DEFAULT_RISK_COLOUR_SET: RiskColourSet = "colour-blind";

const DARK_TEXT = "#1a1a1a";

/**
 * Each set's fill and text for each derived risk level, 1 to 5. No level
 * carries a border in either set: on 15 December 2026 Mark Bailey removed
 * the go-live border from levels 4 and 5.
 *
 * `colour-blind`, the default, runs like a traffic light: sage green,
 * yellow, light orange, orange and red. It was chosen on 15 December 2026
 * by searching for the green-to-red set whose closest pair of levels stays
 * furthest apart (CIELAB colour difference) for normal vision and under
 * deuteranopia, protanopia and tritanopia, simulated with Machado, Oliveira
 * and Fernandes (2009). Its closest pair is 27 or more apart, against 13
 * for the NHS set, where under about 20 looks the same. Red-green colour
 * blindness keeps the levels apart mainly by how dark they are, so the
 * green is a muted sage and the colours darken from yellow to red. Level 5
 * is `#bd0000`, chosen by eye. White text goes on level 5, dark on 1 to 4.
 *
 * `nhs` is exactly as NHS Digital publishes it: Table 9, the example
 * clinical risk matrix, in the DCB0160 implementation guidance, version 4.2,
 * 2 May 2018, PDF page 35 (page 37 in the DCB0129 guidance, version 3.2),
 * SHA-256 4e2cff49e717e9344d7922fce4b47faaa47f80691663f84bab6733f6ac28462b.
 * Read from the PDF's drawing instructions, in its sRGB IEC61966-2.1 colour
 * space, not from a screenshot (GitHub #65, roadmap R15). Dark text on all
 * five, since white fails on every one. Its levels 3 and 4 look alike, and
 * its levels 1 and 3 under red-green colour blindness.
 *
 * Never swap a fill for a Mantine colour. Each set uses the same fills in
 * both colour schemes. Every badge also shows its level's number and words,
 * so colour is never the only signal. `theme.test.tsx` holds every text to
 * 4.5:1 on its fill and the colour-blind set's levels apart.
 */
export const riskColourSets = {
  "colour-blind": {
    fills: {
      1: "#64966f", // sage green
      2: "#fefe08", // yellow
      3: "#febc7c", // light orange
      4: "#fd700a", // orange
      5: "#bd0000", // red
    },
    text: { 1: DARK_TEXT, 2: DARK_TEXT, 3: DARK_TEXT, 4: DARK_TEXT, 5: "#ffffff" },
  },
  nhs: {
    fills: {
      1: "#9efeb5", // mint green
      2: "#ffff66", // yellow
      3: "#fabf8f", // peach
      4: "#d99594", // dusky pink
      5: "#e36c0a", // dark orange
    },
    text: { 1: DARK_TEXT, 2: DARK_TEXT, 3: DARK_TEXT, 4: DARK_TEXT, 5: DARK_TEXT },
  },
} as const satisfies Record<
  RiskColourSet,
  {
    fills: Record<1 | 2 | 3 | 4 | 5, string>;
    text: Record<1 | 2 | 3 | 4 | 5, string>;
  }
>;

const RISK_LEVELS = [1, 2, 3, 4, 5] as const;

/**
 * Every set's values as CSS variables, `--risk-<set>-<level>-color` and
 * `-text`, for the resolver. `styles/risk-colours.css` points the names the
 * badge draws with, `--risk-<level>-color` and `-text`, at one set, chosen
 * by the page's `data-risk-colours` attribute.
 */
function riskColourVariables(): Record<string, string> {
  const variables: Record<string, string> = {};

  for (const set of RISK_COLOUR_SETS) {
    for (const level of RISK_LEVELS) {
      variables[`--risk-${set}-${level}-color`] = riskColourSets[set].fills[level];
      variables[`--risk-${set}-${level}-text`] = riskColourSets[set].text[level];
    }
  }

  return variables;
}

/**
 * The gentle wash behind a `FieldNotice`, one for each colour scheme. Its
 * text is the foundation colour, the title's, so the wash changes with the
 * scheme as that text does: pale yellow under the dark purple, and a muted
 * dark yellow under dark mode's grey. `theme.test.tsx` holds both to 4.5:1.
 */
export const noticeColourValues = {
  light: "#fff3bf", // yellow.1
  dark: "#3d3314",
} as const;

/**
 * Status colours used as words on the page, with no fill behind them, and
 * for icons and lines drawn on the page: a word needs 4.5:1, so these pass
 * the 3:1 a graphic needs with room to spare.
 *
 * A fill takes white text, so it must be dark; a word sits on the page, so
 * in dark mode it must be light. Light values pass 4.5:1 on white and on
 * `gray.2`; dark values are Mantine's shade 3, which pass on the dark body.
 */
export const statusTextColourValues = {
  light: {
    success: "#07704f",
    warning: "#0b6b7a",
    outstanding: "#a61e4d",
    info: "#1864ab",
    accent: "#6741d9",
    alert: "#b02525",
  },
  // Each at least 4.5:1 on the dark body, cards and inputs, and on a
  // hovered menu item, `#5c496e`: the deep purple surfaces are lighter
  // than Mantine's grey, so the paler words needed one step lighter.
  dark: {
    success: "#63e6be",
    warning: "#66d9e8",
    outstanding: "#fbacc8",
    info: "#8acafc",
    accent: "#cbb9fd",
    alert: "#ffafaf",
  },
} as const;

/**
 * Paler text for a row its person no longer has access to, such as an inbox
 * row whose delegation was removed, as `--muted-text-color`. It carries a
 * meaning, which `AGENTS.md` allows a colour other than the foundation's
 * for, and never alone: the row says "Access removed" too.
 *
 * Each is at least 4.5:1 on the page, the card and a table's stripe and
 * hover, in its scheme. In dark mode a muted row hovers to the stripe's
 * shade 9, since nothing paler than the text passes on shade 8.
 * `theme.test.tsx` checks both.
 */
export const mutedTextColourValues = {
  light: "#6b6799",
  dark: "#b8b6d0",
} as const;

/** `--success-text-color` and the rest, for one colour scheme. */
function statusTextVariables(
  values: Record<keyof typeof statusTextColourValues.light, string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [`--${name}-text-color`, value]),
  );
}

/**
 * Typography tokens: the one place font sizes are set.
 *
 * Fixed at every screen width. Body text is 19px, the GOV.UK and NHS
 * minimum, because people often read Turva while something has gone wrong.
 * Nothing is smaller: `xs` and `sm` are 19px too, so a component given a
 * small size by Mantine, or by a `size` prop, still meets the minimum.
 */
export const typographyTokens = {
  fontWeights: {
    body: 500,
    bold: 700,
    // A whole row not yet opened, as an email client shows unread mail:
    // far enough above bold that the row stands out from its neighbours.
    heavy: 800,
  },
  fontSizes: {
    xs: "1.1875rem", // 19px, the minimum
    sm: "1.1875rem", // 19px, the minimum
    md: "1.1875rem", // 19px, body text
    lg: "1.5rem", // 24px
    xl: "2rem", // 32px
  },
  headings: {
    h1: { fontSize: "2rem", lineHeight: "1.3" }, // 32px
    h2: { fontSize: "1.75rem", lineHeight: "1.35" }, // 28px
    h3: { fontSize: "1.5rem", lineHeight: "1.4" }, // 24px
    h4: { fontSize: "1.1875rem", lineHeight: "1.5" }, // 19px
    h5: { fontSize: "1.1875rem", lineHeight: "1.5" }, // 19px, the minimum
    h6: { fontSize: "1.1875rem", lineHeight: "1.5" }, // 19px, the minimum
  },
} as const;

/** The body font: Atkinson Hyperlegible Next, from the Braille Institute. */
export const BODY_FONT = "'Atkinson Hyperlegible Next Variable', sans-serif";

/**
 * The display font, Cormorant Garamond, for the few large public titles that
 * ask for it by name. Headings use the body font, as in the shared library.
 */
export const DISPLAY_FONT = "'Cormorant Garamond Variable', serif";

/**
 * Link colours for each colour scheme. Mantine's `Anchor` reads
 * `--mantine-color-anchor`, which points at `--link-color`.
 *
 * In light mode it is primary shade 7, one step paler than primary shade 8, so
 * a link stands apart from the primary shade 9 body text: 6.33:1 on white and
 * 5.61:1 on the sunk panel, AA rather than AAA. Against the text it is only
 * 1.42:1, so the underline `TextLink` always draws is what marks a link. On
 * hover it darkens to shade 8, stopping short of the text's own shade.
 *
 * In dark mode it is purple shade 1, with shade 0 on hover, which are light
 * enough to read on Mantine's dark body; shade 8 was 2.1:1 there.
 */
export const linkColourVariables = {
  light: {
    "--link-color": primaryScale[7],
    "--link-hover-color": primaryScale[8],
    "--mantine-color-anchor": "var(--link-color)",
  },
  dark: {
    "--link-color": primaryScale[1],
    "--link-hover-color": primaryScale[0],
    "--mantine-color-anchor": "var(--link-color)",
  },
} as const;

/**
 * The surfaces of dark mode: deep purples beneath the brand's, so a page
 * reads as Turva's in the dark rather than as Mantine's grey. The body is
 * the darkest, cards one step lighter, and inputs a step lighter again,
 * with near-black borders. Separate from `primaryScale`, which
 * `app/config/tests/test_palette.py` pins and which stays as it is.
 */
export const DARK_SURFACES = {
  body: "#1e1b34",
  card: "#2f2b4c",
  input: "#46416b",
  inputBorder: "#0f0d1d",
} as const;

/** Readable validation text and invalid fields in both colour schemes. */
export const errorColourVariables = {
  light: {
    "--mantine-color-error": "var(--error-color)",
    // 5.5:1 on white, 4.7:1 on gray.2; distinct from the brand colour.
    "--error-color": "#c4320a",
    "--error-focus-color": "#ffb3b3",
  },
  dark: {
    "--mantine-color-error": "var(--error-color)",
    // A light coral: at least 4.5:1 on the dark body, cards and inputs,
    // since an invalid field's typed text takes this colour too.
    "--error-color": "#ff9979",
    "--error-focus-color": "#ffb3b3",
  },
} as const;

/**
 * Turva's CSS variables, layered on Mantine's.
 *
 * The shared components read these by name. Each value is a Turva brand
 * colour or a status colour above; none changes Turva's palette.
 *
 * All text is the foundation text colour, the title's, unless it carries a
 * meaning, such as red for an error or a link's colour. So `dimmed`, which
 * Mantine draws as a grey, is the text colour too, in both schemes: every
 * subtitle, field description and `c="dimmed"` matches the title without
 * each being changed. Placeholders keep their own grey.
 */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {
    "--brand-primary": brandColours.primary,
    "--brand-secondary": brandColours.secondary,
    "--brand-background": brandColours.background,
    "--brand-mark": brandColours.mark,
    // Text on the yellow accent fill: the only ink permitted on it.
    "--button-text-dark": brandColours.accentInk,
    "--button-active-bg": secondaryScale[7],
    "--typo-xs": typographyTokens.fontSizes.xs,
    "--typo-sm": typographyTokens.fontSizes.sm,
    "--typo-md": typographyTokens.fontSizes.md,
    "--typo-lg": typographyTokens.fontSizes.lg,
    "--typo-xl": typographyTokens.fontSizes.xl,
    // An empty field's hint while the field is in error: part transparent,
    // so it does not read as something typed wrong.
    "--error-placeholder-color": "color-mix(in srgb, var(--error-color) 55%, transparent)",
    "--success-color": statusColourValues.success,
    "--warning-color": statusColourValues.warning,
    "--alert-color": statusColourValues.alert,
    "--info-color": statusColourValues.info,
    "--neutral-color": statusColourValues.neutral,
    "--accent-color": statusColourValues.accent,
    "--outstanding-color": statusColourValues.outstanding,
    "--update-color": statusColourValues.update,
    "--status-text-dark": "#1a1a1a",
    ...riskColourVariables(),
  },
  light: {
    "--mantine-color-dimmed": "var(--mantine-color-text)",
    "--mantine-color-placeholder": "var(--mantine-color-gray-6)",
    ...errorColourVariables.light,
    ...linkColourVariables.light,
    "--card-bg": "var(--mantine-color-white)",
    "--card-border": "var(--mantine-color-gray-3)",
    "--card-border-color": "var(--mantine-color-gray-3)",
    // The ribbon carries the brand purple in light mode.
    "--ribbon-bg": brandColours.primary,
    "--notice-color": noticeColourValues.light,
    "--muted-text-color": mutedTextColourValues.light,
    ...statusTextVariables(statusTextColourValues.light),
    // Side bar icons: grey 6, at least 3:1 on white and on an ordinary
    // link's grey 0 hover. The current link's purple wash needs grey 7,
    // where grey 6 is 2.59:1, and 1.93:1 hovered.
    "--nav-icon-color": navIconColourValues.light,
    "--nav-icon-current-color": navIconCurrentColourValues.light,
  },
  dark: {
    // `c="dimmed"` is the foundation text colour here too, as in light mode.
    "--mantine-color-dimmed": "var(--mantine-color-text)",
    ...errorColourVariables.dark,
    ...linkColourVariables.dark,
    "--mantine-color-body": DARK_SURFACES.body,
    "--card-bg": DARK_SURFACES.card,
    "--card-border": DARK_SURFACES.input,
    "--card-border-color": "transparent",
    // Inputs, and the other surfaces Mantine draws from `dark-6`.
    "--mantine-color-default": DARK_SURFACES.input,
    "--mantine-color-dark-6": DARK_SURFACES.input,
    // Input borders.
    "--mantine-color-dark-4": DARK_SURFACES.inputBorder,
    // The ribbon is the page's own colour in dark mode: the brand purple
    // would sit as a pale bar over a dark page.
    "--ribbon-bg": DARK_SURFACES.body,
    "--notice-color": noticeColourValues.dark,
    "--muted-text-color": mutedTextColourValues.dark,
    ...statusTextVariables(statusTextColourValues.dark),
    // Side bar icons: grey 5, at least 3:1 on the body, the card, the
    // current link's wash, and the input surface Mantine hovers a link
    // to, where grey 6 is 2.84:1. The same grey on the current link.
    "--nav-icon-color": navIconColourValues.dark,
    "--nav-icon-current-color": navIconCurrentColourValues.dark,
  },
});

export const theme = createTheme({
  /**
   * Default text colour - primary shade 9 instead of pure black. Mantine uses
   * `black` for light-mode body text and headings, and for anything else it
   * draws in black, such as a default button's label. 9.02:1 on white and
   * 7.99:1 on the sunk panel. Dark mode keeps Mantine's grey text. With
   * `autoContrast` off, Mantine never puts it on the yellow, whose text is
   * `brandColours.accentInk`.
   */
  black: primaryScale[9],
  fontFamily: BODY_FONT,
  fontFamilyMonospace:
    "'SF Mono', SFMono-Regular, ui-monospace, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  colors: {
    // Read by the shared components as `var(--mantine-color-primary-6)` and
    // `var(--mantine-color-secondary-6)`. Shade 6 is the logo colour.
    primary: [...primaryScale],
    secondary: [...secondaryScale],
  },
  primaryColor: "primary",
  // Stated rather than left to the default. It is load-bearing - it decides
  // which shade a filled button uses - and a future Mantine major changing
  // the default should not silently restyle the interface.
  primaryShade: { light: 6, dark: 7 },
  // A focus ring on keyboard focus only, and no animation for anyone whose
  // system asks for reduced motion. Mantine defaults the second to false.
  focusRing: "auto",
  respectReducedMotion: true,
  headings: {
    sizes: typographyTokens.headings,
  },
  // From breakpoints.json, which postcss.config.cjs reads too, so
  // `theme.breakpoints.sm` and `$mantine-breakpoint-sm` cannot disagree.
  breakpoints,
  components: {
    // Semantic alert fills still distinguish warnings/errors, but their small
    // headings need normal text contrast (the default yellow heading fails AA).
    // No fixed colour on Anchor: `--mantine-color-anchor` is `--link-color`,
    // primary shade 7 in light mode and a pale purple in dark, where shade 8
    // would be 2.1:1 on the dark body.
    //
    // Buttons, fields and cards set no radius, so they all take Mantine's
    // default, `md`, and share one rounded corner.
    // Mantine's close button is an icon with no accessible name. "Close
    // dialog" rather than "Close", so it differs from a text button that
    // says "Close" in the same modal.
    Modal: { defaultProps: { closeButtonProps: { "aria-label": "Close dialog" } } },
    // Keep full status labels at 19px. Short badges keep their usual size;
    // long labels wrap rather than truncating or widening a narrow page.
    Badge: {
      defaultProps: { size: "lg" },
      styles: {
        root: {
          minWidth: 0,
          maxWidth: "100%",
          flexShrink: 0,
          height: "auto",
          minHeight: "var(--badge-height)",
          lineHeight: 1.2,
          overflow: "visible",
        },
        label: {
          fontSize: typographyTokens.fontSizes.md,
          whiteSpace: "normal",
          overflowWrap: "anywhere",
          overflow: "visible",
          textOverflow: "clip",
        },
      },
    },
  },
});
