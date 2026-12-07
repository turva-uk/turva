/**
 * The fictional supplier document the user stories upload and read, and a
 * way to fill in the upload form with it.
 *
 * The files are the storage layer's own fictional fixtures, in
 * `safety_file/tests/fixtures/supplier/`. Every name in them is made up.
 */

import path from "path";
import { expect, type Page } from "@playwright/test";
import { DEMO_FILE } from "./demoCso";

/** What the CSO says about the supplier's document. Not checked by Turva. */
export const SUPPLIER_DOCUMENT = {
  title: "ExampleRecord clinical safety case report",
  supplier: "Example Supplier Ltd",
  reference: "EXR-CSCR-0042",
  version: "3.1",
  reason: "The supplier's DCB0129 for the release BP@Home is deploying.",
} as const;

/** The path of one fictional supplier fixture. Playwright runs from `frontend/`. */
export function supplierFixture(name: string): string {
  return path.join(process.cwd(), "..", "safety_file", "tests", "fixtures", "supplier", name);
}

/** Fills in the upload form with *file*, leaving it unsent. */
export async function fillUpload(page: Page, file: string): Promise<void> {
  await page.getByLabel(/^Document title/).fill(SUPPLIER_DOCUMENT.title);
  await page
    .getByRole("textbox", { name: "Supplier", exact: true })
    .fill(SUPPLIER_DOCUMENT.supplier);
  await page.getByLabel(/^Document reference/).fill(SUPPLIER_DOCUMENT.reference);
  await page.getByLabel(/^Version/).fill(SUPPLIER_DOCUMENT.version);
  await page.getByLabel(/^Why it is in this file/).fill(SUPPLIER_DOCUMENT.reason);
  await page.getByLabel("This document holds no patient data").check();
  await page.locator('input[type="file"]').setInputFiles(file);
}

/**
 * Goes from the reading page, where a successful upload lands, to the
 * document's own page, by its link in the side bar.
 */
export async function openTheDocumentFromTheReading(page: Page): Promise<void> {
  await expect(
    page.getByRole("heading", { level: 1, name: "Review the hazard extraction" }),
  ).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "SRC-001" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(SUPPLIER_DOCUMENT.title) }),
  ).toBeVisible();
}

/**
 * Opens the supplier's document, uploading it first when this run has not,
 * so a story about reading it can run on its own. With no documents yet,
 * the list sends the file's team straight on to the upload form.
 */
export async function openSupplierDocument(page: Page): Promise<void> {
  await page.goto(`/safety-files/${DEMO_FILE.slug}/sources`);
  const list = page.getByRole("heading", { level: 1, name: "Supplier documents" });
  const upload = page.getByRole("heading", { level: 1, name: "Upload a supplier document" });
  await expect(list.or(upload)).toBeVisible();

  if (await upload.isVisible()) {
    await fillUpload(page, supplierFixture("example-dcb0129.docx"));
    await page.getByRole("button", { name: "Upload", exact: true }).click();
    await openTheDocumentFromTheReading(page);
    return;
  } else {
    await page
      .getByRole("row", { name: new RegExp(SUPPLIER_DOCUMENT.title) })
      .first()
      .click();
  }

  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(SUPPLIER_DOCUMENT.title) }),
  ).toBeVisible();
}
