/**
 * Screenshots for the journey's user story 9, "The CSO uploads the
 * supplier's DCB0129".
 *
 * The demo file's Clinical Safety Officer (CSO) opens the file, which has
 * no supplier documents yet, so its card goes straight to the upload. They
 * fill in the upload form, have a legacy Word document refused,
 * and uploads the supplier's Word copy, which Turva keeps privately by its
 * checksum. The upload is in the file's audit trail.
 *
 * A supplier document needs a file team, so this runs after
 * `cso-adds-a-colleague.spec.ts`, which adopts the demo file into its
 * organisation, and before story 10, which reads the document this uploads.
 * To retake it alone, name both: `just uss cso-adds-a-colleague
 * cso-adds-the-suppliers-dcb0129`. The documents are the fictional ones the
 * storage layer's tests use. Everything is done through the screens, as a
 * person would. Every name is made up.
 */

import { expect, test } from "@playwright/test";
import { DEMO_FILE, signIn } from "./demoCso";
import { shot } from "./shot";
import { fillUpload, openTheDocumentFromTheReading, supplierFixture } from "./supplierDocument";

const STORY = "cso-adds-the-suppliers-dcb0129";

test("CSO uploads the supplier's DCB0129", async ({ page }) => {
  // The CSO signs in, which story 3 shows, and opens their safety file
  await signIn(page);
  await page.goto(`/safety-files/${DEMO_FILE.slug}`);
  // With no supplier documents yet, the card offers the upload straight away
  const upload = page.getByRole("button", { name: "Upload a supplier document" });
  await expect(upload).toBeVisible();
  await shot(page, `${STORY}/01-the-safety-file`, { highlight: upload });

  // The CSO says whose document it is, and chooses a legacy Word file first
  await upload.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Upload a supplier document" }),
  ).toBeVisible();
  await fillUpload(page, supplierFixture("renamed-legacy.docx"));
  await shot(page, `${STORY}/02-describe-it`, {
    highlight: [
      page.getByLabel(/^Document title/),
      page.getByRole("textbox", { name: "Supplier", exact: true }),
      page.getByLabel(/^Why it is in this file/),
      page.getByLabel("This document holds no patient data"),
    ],
  });

  // Turva reads the file's bytes, finds an old binary Word document, and refuses it
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  const refused = page.getByText("Document not uploaded");
  await expect(refused).toBeVisible();
  await shot(page, `${STORY}/03-refused`, { highlight: refused });

  // The CSO chooses the supplier's Word copy, which is kept as received
  await page
    .locator('input[type="file"]')
    .setInputFiles(supplierFixture("example-dcb0129.docx"));
  await page.getByRole("button", { name: "Upload", exact: true }).click();

  // Turva opens the reading straight away, which story 10 follows. Here the
  // CSO opens the document they kept, from the side bar.
  await openTheDocumentFromTheReading(page);
  await shot(page, `${STORY}/04-kept-as-received`, {
    highlight: page.getByRole("button", { name: "Download the original" }),
  });

  // The upload is in the file's audit trail, attributed to the CSO
  await page.goto(`/safety-files/${DEMO_FILE.slug}/audit-trail`);
  const entry = page.getByRole("row", { name: /SRC-001/ }).first();
  await expect(entry).toBeVisible();
  await shot(page, `${STORY}/05-in-the-audit-trail`, { highlight: entry });
});
