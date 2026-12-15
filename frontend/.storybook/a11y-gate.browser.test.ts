import { afterEach, describe, expect, it } from "vitest";
import { afterEach as runA11y } from "@storybook/addon-a11y/preview";
import { ReporterAPI } from "storybook/preview-api";
import {
  AXE_CONFIG,
  ICON_CONTRAST_RULE_ID,
  WCAG_TAGS,
} from "../src/lib/accessibility/axeConfig";
import { assertA11yReports } from "./assert-a11y-reports";

afterEach(() => {
  document.body.replaceChildren();
});

// The settings as the Storybook accessibility panel sends them, through a
// channel that drops functions. The icon check must still run after this.
const channelConfig = JSON.parse(JSON.stringify(AXE_CONFIG)) as typeof AXE_CONFIG;

describe.each(["light", "dark"] as const)("real axe gate in %s mode", (scheme) => {
  function fixture(contrast = true) {
    const button = document.createElement("button");
    button.textContent = "Review hazard";
    button.style.cssText = `font-size: 19px; color: ${contrast ? "#111111" : "#999999"}; background: ${contrast ? "#ffffff" : "#777777"}`;
    document.body.append(button);
    return context();
  }

  /**
   * A 28px warning icon drawn in `colour` on Turva's dark card, `#2f2b4c`.
   * `wrap` puts it inside another element first, such as a disabled button.
   */
  function iconFixture(colour: string, wrap?: HTMLElement) {
    const card = document.createElement("div");
    card.style.cssText = "background: #2f2b4c; padding: 16px";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "28");
    svg.setAttribute("height", "28");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", colour);
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute(
      "d",
      "M12 9v4 M12 17h.01 M10.4 3.9 2.3 18a1.9 1.9 0 0 0 1.6 2.8h16.2a1.9 1.9 0 0 0 1.6-2.8L13.6 3.9a1.9 1.9 0 0 0-3.2 0z",
    );
    svg.append(path);
    if (wrap) {
      wrap.append(svg);
      card.append(wrap);
    } else {
      card.append(svg);
    }
    document.body.append(card);
    return context();
  }

  function context() {
    document.documentElement.dataset.mantineColorScheme = scheme;
    return {
      id: `gate-${scheme}`,
      viewMode: "story",
      reporting: new ReporterAPI(),
      globals: { a11y: { manual: false } },
      parameters: {
        a11y: {
          test: "error",
          options: { runOnly: { type: "tag", values: [...WCAG_TAGS] } },
          config: channelConfig,
        },
      },
    } as unknown as Parameters<typeof runA11y>[0];
  }

  it("requires a completed clean scan", async () => {
    const context = fixture();
    await runA11y(context);
    expect(() => assertA11yReports(context.id, context.reporting.reports)).not.toThrow();
    expect(context.reporting.reports).toHaveLength(1);
  });
  it("rejects known low contrast", async () => {
    const context = fixture(false);
    await expect(runA11y(context)).rejects.toThrow();
    expect(context.reporting.reports).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          status: "failed",
          result: expect.objectContaining({
            violations: expect.arrayContaining([
              expect.objectContaining({ id: "color-contrast" }),
            ]),
          }),
        }),
      ]),
    );
    expect(() => assertA11yReports(context.id, context.reporting.reports)).toThrow();
  });
  it("rejects real axe execution failure, not an empty violations list", async () => {
    const context = fixture();
    context.parameters.a11y.options.runOnly = { type: "rule", values: ["not-a-real-axe-rule"] };
    await expect(runA11y(context)).rejects.toThrow();
    expect(() => assertA11yReports(context.id, context.reporting.reports)).toThrow(
      /failed to execute/,
    );
  });
  it("rejects an icon drawn in a status fill on the dark card, at 2.39:1", async () => {
    const context = iconFixture("#0b7285");
    await expect(runA11y(context)).rejects.toThrow();
    expect(context.reporting.reports).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          status: "failed",
          result: expect.objectContaining({
            violations: expect.arrayContaining([
              expect.objectContaining({ id: ICON_CONTRAST_RULE_ID }),
            ]),
          }),
        }),
      ]),
    );
    expect(() => assertA11yReports(context.id, context.reporting.reports)).toThrow();
  });
  it("rejects it in a container the icon's own size too, as GuidanceNote draws it", async () => {
    const holder = document.createElement("div");
    holder.style.cssText = "display: inline-block; line-height: 0";
    const context = iconFixture("#0b7285", holder);
    await expect(runA11y(context)).rejects.toThrow();
    expect(context.reporting.reports).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          result: expect.objectContaining({
            violations: expect.arrayContaining([
              expect.objectContaining({ id: ICON_CONTRAST_RULE_ID }),
            ]),
          }),
        }),
      ]),
    );
  });
  it("passes an icon drawn in the status word colour on the dark card, at 8.06:1", async () => {
    const context = iconFixture("#66d9e8");
    await runA11y(context);
    expect(() => assertA11yReports(context.id, context.reporting.reports)).not.toThrow();
  });
  it("leaves out an icon inside a disabled control, as WCAG does", async () => {
    const button = document.createElement("button");
    button.disabled = true;
    button.setAttribute("aria-label", "Delete");
    button.style.cssText = "width: 44px; height: 44px; background: transparent; border: 0";
    const context = iconFixture("#0b7285", button);
    await runA11y(context);
    expect(() => assertA11yReports(context.id, context.reporting.reports)).not.toThrow();
  });
  it("leaves out the logo, as WCAG does", async () => {
    const logo = document.createElement("span");
    logo.setAttribute("data-logo", "");
    const context = iconFixture("#0b7285", logo);
    await runA11y(context);
    expect(() => assertA11yReports(context.id, context.reporting.reports)).not.toThrow();
  });
  it("leaves out a disabled checkbox's tick, drawn beside its input, not inside it", async () => {
    const inner = document.createElement("div");
    inner.style.cssText = "position: relative; width: 28px; height: 28px";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.disabled = true;
    input.setAttribute("aria-label", "Agree");
    input.style.cssText = "position: absolute; inset: 0; margin: 0";
    inner.append(input);
    const context = iconFixture("#0b7285", inner);
    await runA11y(context);
    expect(() => assertA11yReports(context.id, context.reporting.reports)).not.toThrow();
  });
  it("leaves out SortChevron's arrows, by Turva's own decision", async () => {
    const chevron = document.createElement("span");
    chevron.setAttribute("data-sort-chevron", "");
    const context = iconFixture("#0b7285", chevron);
    await runA11y(context);
    expect(() => assertA11yReports(context.id, context.reporting.reports)).not.toThrow();
  });
  it("reads the colour the paths draw with, not the svg's own default black", async () => {
    const context = iconFixture("none");
    const path = document.body.querySelector("svg path");
    path?.setAttribute("fill", "#66d9e8");
    await runA11y(context);
    expect(() => assertA11yReports(context.id, context.reporting.reports)).not.toThrow();
  });
  it("rejects a pale path whose svg sets no colour of its own", async () => {
    const context = iconFixture("none");
    const path = document.body.querySelector("svg path");
    path?.setAttribute("fill", "#0b7285");
    await expect(runA11y(context)).rejects.toThrow();
    expect(() => assertA11yReports(context.id, context.reporting.reports)).toThrow();
  });
  it("rejects a skipped scan when the gate still requires one", async () => {
    const context = fixture();
    context.globals.a11y.manual = true;
    await runA11y(context);
    expect(() => assertA11yReports(context.id, context.reporting.reports)).toThrow(
      /expected one/,
    );
  });
});
