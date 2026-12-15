/**
 * The WCAG baseline every automated accessibility check runs against.
 *
 * Read by the Storybook a11y checks (`.storybook/preview.tsx`) and the
 * Storybook gate's own tests (`.storybook/a11y-gate.browser.test.ts`), so
 * every story is held to the same rules. No end-to-end test runs axe yet.
 */

import type { Check, CheckHelper, Rule, Spec } from "axe-core";

/** axe-core tags for WCAG 2.0, 2.1 and 2.2 at levels A and AA. */
export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const;

/**
 * Rules to switch on beyond the tags. axe ships `target-size` (WCAG
 * 2.5.8, Target size minimum) disabled, although it is AA.
 */
export const EXTRA_RULES: ReadonlyArray<{ id: string; enabled: boolean }> = [
  { id: "target-size", enabled: true },
];

/* ------------------------------------------------------------------ */
/*  Icon contrast                                                      */
/* ------------------------------------------------------------------ */

/**
 * WCAG 2.2 AA asks for 3:1 between a graphic and what is behind it
 * (success criterion 1.4.11, non-text contrast). axe's own
 * `color-contrast` rule measures text only, so an icon drawn in a fill
 * colour on the dark card passed every story. This rule measures every
 * visible `svg` instead.
 */
export const ICON_CONTRAST_MINIMUM = 3;

/** The id of the rule, and of the check it runs. */
export const ICON_CONTRAST_RULE_ID = "turva-icon-contrast";

/**
 * Turva's logo, the only icon left out. WCAG 1.4.11 does not cover a
 * logo, and `TurvaLogo` is the only component that may carry this marker,
 * which `axeConfig.test.ts` checks.
 */
export const LOGO_MARKER = "data-logo";

/**
 * `SortChevron`'s arrows, left out by Turva's own decision rather than by
 * WCAG. The direction that is not active is drawn faint on purpose, and
 * the sort order is also given by `aria-sort` and each column button's
 * name. Only `SortChevron` may carry this marker, which
 * `axeConfig.test.ts` checks.
 */
export const SORT_CHEVRON_MARKER = "data-sort-chevron";

/**
 * Checks one `svg`. Passes when every colour it draws with is at least
 * 3:1 against what is behind it, fails when one is not, and returns
 * `undefined` when what is behind cannot be worked out, such as an icon
 * over a picture. axe reports that as incomplete, never as passed.
 *
 * **It is self-contained, and must stay so.** axe is handed its source
 * text, not the function, because the Storybook accessibility panel sends
 * these settings through a channel that drops functions. So it refers to
 * nothing outside itself: no import, no constant from this file. The
 * gate test, `.storybook/a11y-gate.browser.test.ts`, runs it after a
 * round trip through JSON, which a reference to anything outside breaks.
 *
 * It uses axe's own colour helpers, from the axe running it, to read and
 * blend colours. When they cannot be found it throws, so a change in axe
 * fails every story rather than passing every icon.
 */
export function iconContrastCheck(this: CheckHelper, node: Element): boolean | undefined {
  const minimum = 3;

  // WCAG leaves out a logo and a control that cannot be used, and so does
  // this check. Mantine marks a disabled control with `data-disabled`, and
  // draws a checkbox's tick beside its input rather than inside it.
  const disabled = ':disabled, [aria-disabled="true"], [data-disabled]';
  if (node.closest("[data-logo]")) return true;
  if (node.closest(disabled)) return true;
  if (node.parentElement?.querySelector(`:scope > input:is(${disabled})`)) return true;

  // Turva's own decision, not WCAG's: the sort arrows' faint direction.
  if (node.closest("[data-sort-chevron]")) return true;

  interface Colour {
    alpha: number;
  }
  interface Helpers {
    Color: new (
      red?: number,
      green?: number,
      blue?: number,
      alpha?: number,
    ) => Colour & { parseString(colour: string): Colour };
    getOwnBackgroundColor(style: CSSStyleDeclaration): Colour;
    flattenColors(source: Colour, backdrop: Colour): Colour;
    getContrast(background: Colour, foreground: Colour): number | null;
  }
  // How a colour is named in the report, so a finding says what it measured.
  const named = (colour: Colour): string => {
    const part = (name: string): number => Math.round(Number(Reflect.get(colour, name)));
    return `rgb(${part("red")}, ${part("green")}, ${part("blue")})`;
  };
  const isHelpers = (value: unknown): value is Helpers =>
    typeof value === "object" &&
    value !== null &&
    "Color" in value &&
    typeof value.Color === "function" &&
    "getOwnBackgroundColor" in value &&
    typeof value.getOwnBackgroundColor === "function" &&
    "flattenColors" in value &&
    typeof value.flattenColors === "function" &&
    "getContrast" in value &&
    typeof value.getContrast === "function";
  const isVisibility = (value: unknown): value is (element: Element) => boolean =>
    typeof value === "function";
  const field = (from: unknown, name: string): unknown =>
    typeof from === "object" && from !== null ? Reflect.get(from, name) : undefined;

  const commons = field(Reflect.get(globalThis, "axe"), "commons");
  const helpers = field(commons, "color");
  const isVisibleOnScreen = field(field(commons, "dom"), "isVisibleOnScreen");
  if (!isHelpers(helpers) || !isVisibility(isVisibleOnScreen)) {
    throw new Error("turva-icon-contrast: axe's colour and visibility helpers were not found");
  }

  // An icon hidden from screen readers is still seen, so the rule asks axe
  // for every `svg`, and leaves out here only one nobody can see.
  if (!isVisibleOnScreen(node)) return true;

  const box = node.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return true;

  // What is behind the icon, from the nearest layer down to the first
  // solid one: each element it sits in, and before that each earlier
  // sibling drawn under its centre, such as the input under a select's
  // chevron. An earlier element in the page is drawn first, so underneath.
  // This reads the page, not the window, so an icon scrolled out of view
  // is measured too. axe's own background finder is built for text, and
  // reads an icon's shapes, drawn over its `svg`, as something covering it.
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const underCentre = (element: Element): boolean => {
    const rect = element.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      x >= rect.left &&
      x <= rect.right &&
      y >= rect.top &&
      y <= rect.bottom
    );
  };
  const layers: Colour[] = [];
  let unreadable = false;

  // Adds one element's own background. True once a solid one is reached.
  const addLayer = (element: Element): boolean => {
    const style = window.getComputedStyle(element);
    if (style.backgroundImage !== "none") {
      unreadable = true;
      return true;
    }

    const own = helpers.getOwnBackgroundColor(style);
    if (own.alpha > 0) layers.push(own);

    return own.alpha >= 1;
  };

  let child: Element = node;
  let solid = false;

  for (
    let parent = node.parentElement;
    parent && !solid;
    child = parent, parent = parent.parentElement
  ) {
    for (
      let sibling = child.previousElementSibling;
      sibling && !solid;
      sibling = sibling.previousElementSibling
    ) {
      // Within the sibling, a later element is drawn over an earlier one.
      const hits = [sibling, ...Array.from(sibling.querySelectorAll("*"))]
        .filter(underCentre)
        .reverse();
      for (const hit of hits) {
        solid = addLayer(hit);
        if (solid) break;
      }
    }

    if (!solid) solid = addLayer(parent);
  }

  if (unreadable) {
    this.data({ reason: "a background image is behind the icon" });
    return undefined;
  }

  // With nothing solid behind it, the page shows white, as axe assumes too.
  let background: Colour = new helpers.Color(255, 255, 255, 1);
  for (const layer of [...layers].reverse()) {
    background = helpers.flattenColors(layer, background);
  }

  // How see-through the icon is, counting every element it sits inside.
  let opacity = 1;
  for (let at: Element | null = node; at; at = at.parentElement) {
    opacity *= parseFloat(window.getComputedStyle(at).opacity);
  }

  // An icon faded out completely, such as an unticked checkbox's tick, is
  // not seen, so there is nothing to measure.
  if (opacity === 0) return true;

  // The colour each shape draws with: its stroke, or its fill without one.
  // Only the shapes are read, not the `svg` itself: its own fill is black
  // unless set, and draws nothing when its paths set their own. A shape
  // inside a definition, such as a mask, is not drawn as it stands.
  const shapes = "path, circle, ellipse, line, polyline, polygon, rect, text, use";
  const notDrawn = "defs, clipPath, mask, pattern, symbol, marker";
  const drawn = Array.from(node.querySelectorAll(shapes)).filter(
    (shape) => !shape.closest(notDrawn),
  );
  const colours = new Set<string>();

  for (const shape of drawn) {
    const style = window.getComputedStyle(shape);
    if (style.stroke && style.stroke !== "none" && parseFloat(style.strokeWidth) > 0) {
      colours.add(style.stroke);
    } else if (style.fill && style.fill !== "none") {
      colours.add(style.fill);
    }
  }

  // A gradient or pattern is `url(...)`, which cannot be measured.
  if (Array.from(colours).some((colour) => colour.startsWith("url("))) return undefined;

  let lowest: number | null = null;
  let faintest = "";

  for (const colour of colours) {
    const foreground = new helpers.Color().parseString(colour);
    foreground.alpha *= opacity;

    const contrast = helpers.getContrast(background, foreground);
    if (contrast === null) return undefined;
    if (lowest === null || contrast < lowest) {
      lowest = contrast;
      faintest = colour;
    }
  }

  if (lowest === null) return true;

  this.data({
    contrast: Math.round(lowest * 100) / 100,
    minimum,
    colour: faintest,
    opacity,
    background: named(background),
  });

  return lowest >= minimum;
}

const ICON_CONTRAST_CHECK: Check = {
  id: ICON_CONTRAST_RULE_ID,
  // Its source text: see `iconContrastCheck` for why.
  evaluate: iconContrastCheck.toString(),
  metadata: {
    impact: "serious",
    messages: {
      pass: "Icon has at least 3:1 contrast against what is behind it",
      fail: "Icon has less than 3:1 contrast against what is behind it",
      incomplete: "Could not work out what is behind the icon",
    },
  },
};

const ICON_CONTRAST_RULE: Rule = {
  id: ICON_CONTRAST_RULE_ID,
  selector: "svg",
  // axe leaves out anything hidden from screen readers by default, which
  // is most icons, as they sit beside words that say the same thing. They
  // are still seen, so the check tests whether each is on screen instead.
  excludeHidden: false,
  // 1.4.11 is a WCAG 2.1 AA criterion, so the WCAG tags pick this up.
  tags: ["wcag21aa", "wcag1411"],
  impact: "serious",
  any: [ICON_CONTRAST_RULE_ID],
  metadata: {
    description: "Ensures every icon has at least 3:1 contrast against what is behind it",
    help: "Icons must have sufficient contrast (WCAG 1.4.11, non-text contrast)",
    helpUrl: "https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html",
  },
};

/**
 * What every axe run is configured with: the extra rules switched on,
 * and Turva's own icon contrast rule and its check.
 */
export const AXE_CONFIG: Spec = {
  checks: [ICON_CONTRAST_CHECK],
  rules: [...EXTRA_RULES, ICON_CONTRAST_RULE],
};
