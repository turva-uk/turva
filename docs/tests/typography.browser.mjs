// Optional rendered-browser gate using the frontend's existing Playwright.
// With a docs preview running: node --test docs/tests/typography.browser.mjs
// Override the preview address with TURVA_DOCS_URL. No application is started.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const { chromium } = require("playwright");
const base = process.env.TURVA_DOCS_URL ?? "http://127.0.0.1:8030/";

test("the closed desktop search button and its pseudo-element hint are at least 19px", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    for (const route of ["", "self-hosting/", "documentation/"]) {
      await page.goto(new URL(route, base).href, { waitUntil: "networkidle" });
      const sizes = await page.locator(".md-search__button").evaluate((button) => ({
        label: parseFloat(getComputedStyle(button).fontSize),
        hint: parseFloat(getComputedStyle(button, "::after").fontSize),
        content: getComputedStyle(button, "::after").content,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
      }));
      assert.ok(sizes.label >= 19, `${route}: Search label is ${sizes.label}px`);
      assert.match(sizes.content, /[Kk]/, "Check the actual shortcut, not an absent pseudo-element");
      assert.ok(sizes.hint >= 19, `${route}: shortcut hint is ${sizes.hint}px`);
      assert.equal(sizes.overflow, false);
    }
  } finally {
    await browser.close();
  }
});

test("open search retains the 19px brand typography inside its shadow root", async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.goto(base, { waitUntil: "networkidle" });
      if (width < 1220) {
        await page.locator('.md-header label[for="__search"]').click();
      } else {
        await page.locator(".md-search__button").click();
      }
      const input = page.getByRole("combobox", { name: "Search", exact: true });
      await input.fill("backup");
      await page.locator('dialog a[href*="backup-and-recovery"]').first().waitFor();
      const metrics = await input.evaluate((element) => {
        const root = element.getRootNode();
        return {
          inputSize: parseFloat(getComputedStyle(element).fontSize),
          font: getComputedStyle(element).fontFamily,
          small: [...root.querySelectorAll("dialog *")]
            .filter((node) => node.checkVisibility() && node.textContent.trim())
            .filter((node) => parseFloat(getComputedStyle(node).fontSize) < 19)
            .map((node) => ({ tag: node.tagName, size: getComputedStyle(node).fontSize })),
        };
      });
      assert.ok(metrics.inputSize >= 19);
      assert.match(metrics.font, /Atkinson Hyperlegible Next/);
      assert.deepEqual(metrics.small, []);
      await page.keyboard.press("Escape");
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
