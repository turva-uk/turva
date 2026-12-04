/**
 * Screenshots for the journey's user story 14, "Download the signed off
 * DCB0160".
 *
 * The demo file's Clinical Safety Officer (CSO) opens the safety file and
 * downloads it as one PDF, then the story shows the PDF's cover page. Turva
 * has no sign-off yet, so the PDF is a draft and says so (ADR 0005).
 *
 * A headless browser cannot show a PDF, so the run saves the download,
 * turns its first page into a picture with `pdftoppm`, which
 * `s/user-stories/screenshots` checks for, and photographs that picture on
 * a plain white page like every other step. Every name is made up.
 */

import { execFileSync } from "child_process";
import fs from "fs";
import { expect, test } from "@playwright/test";
import { DEMO_FILE, signIn } from "./demoCso";
import { shot } from "./shot";

const STORY = "someone-downloads-the-file";

/** The first build of a PDF is slow, so the download may take a while. */
const DOWNLOAD_TIMEOUT = 90_000;

/** The resolution page 1 is drawn at: a little over the width of the window. */
const RESOLUTION = "110";

/**
 * Draws page 1 of the PDF at *pdf* as a PNG beside it, and hands back the
 * picture as a data URL.
 */
function coverPage(pdf: string): string {
  const prefix = pdf.replace(/\.pdf$/, "");

  execFileSync("pdftoppm", [
    "-png",
    "-f",
    "1",
    "-l",
    "1",
    "-r",
    RESOLUTION,
    "-singlefile",
    pdf,
    prefix,
  ]);
  const png = fs.readFileSync(`${prefix}.png`);

  return `data:image/png;base64,${png.toString("base64")}`;
}

test("Download the signed off DCB0160", async ({ page }, testInfo) => {
  test.setTimeout(180_000);

  // The CSO opens the safety file
  await signIn(page);
  await page.goto(`/safety-files/${DEMO_FILE.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: DEMO_FILE.name })).toBeVisible();

  const button = page.getByRole("button", { name: "Download draft safety file (PDF)" });
  await expect(button).toBeVisible();
  await shot(page, `${STORY}/01-the-safety-file`, { highlight: button });

  // and downloads it as one PDF
  const downloading = page.waitForEvent("download", { timeout: DOWNLOAD_TIMEOUT });
  await button.click();
  const download = await downloading;

  // Said directly below the title, as well as beneath the card
  const prepared = page
    .getByRole("status")
    .filter({ hasText: /^PDF prepared/ })
    .first();
  await expect(prepared).toBeVisible({ timeout: DOWNLOAD_TIMEOUT });
  await shot(page, `${STORY}/02-download-the-draft`, { highlight: prepared });

  // whose cover page says it is a draft and names its version
  const pdf = testInfo.outputPath("safety-file.pdf");
  await download.saveAs(pdf);
  const cover = coverPage(pdf);

  await page.setContent(`
    <!doctype html>
    <html lang="en-GB">
      <body style="margin: 0; padding: 32px 0; background: #ffffff">
        <img
          src="${cover}"
          alt="Page 1 of the downloaded PDF"
          style="display: block; margin: 0 auto; border: 1px solid #b1b4b6"
        />
      </body>
    </html>
  `);
  await expect(page.getByRole("img", { name: "Page 1 of the downloaded PDF" })).toBeVisible();
  await shot(page, `${STORY}/03-the-cover-page`);
});
