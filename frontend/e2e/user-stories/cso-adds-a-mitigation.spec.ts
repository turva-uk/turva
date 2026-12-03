/**
 * Screenshots for the user story "CSO adds a mitigation".
 *
 * The demo file's Clinical Safety Officer (CSO) opens a hazard, records a
 * mitigation that controls it, and finds the mitigation listed among the
 * hazard's controls and in the file's mitigations.
 *
 * Everything is done through the screens, as a person would. Every name is
 * made up.
 */

import { expect, test } from "@playwright/test";
import { DEMO_FILE, signIn } from "./demoCso";
import { shot } from "./shot";

const STORY = "cso-adds-a-mitigation";

/** The demo hazard the story controls, which has only a leaflet so far. */
const HAZARD = {
  id: "HAZ-006",
  title: "Patient delays seeking urgent help, believing they are being monitored",
} as const;

const MITIGATION = {
  title: "The app says how to get urgent help after every reading",
  evidence:
    "After each reading, the app shows that nobody watches readings as they arrive, and to call NHS 111, or 999 in an emergency, for urgent symptoms. Checked on the supplier's test system on every supported phone before go-live.",
} as const;

test("CSO adds a mitigation", async ({ page }) => {
  await signIn(page);

  // The CSO opens a hazard that needs a control
  await page.goto(`/safety-files/${DEMO_FILE.slug}/hazards/${HAZARD.id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(HAZARD.title) }),
  ).toBeVisible();
  await shot(page, `${STORY}/01-the-hazard`);

  // and records a mitigation for it
  await page.getByRole("button", { name: "Record a mitigation for this hazard" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Record a mitigation" }),
  ).toBeVisible();
  await shot(page, `${STORY}/02-a-new-mitigation`);

  await page.getByLabel(/^Mitigation title/).fill(MITIGATION.title);
  await page.getByRole("combobox", { name: /^Control type/ }).click();
  await page.getByRole("option", { name: "Technical", exact: true }).click();
  await page.getByLabel(/^Implementation and verification evidence/).fill(MITIGATION.evidence);
  await shot(page, `${STORY}/03-describe-it`);

  await page.getByRole("button", { name: "Save mitigation" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(MITIGATION.title) }),
  ).toBeVisible();
  await shot(page, `${STORY}/04-saved`);

  // The hazard now lists it among its controls
  await page.goto(`/safety-files/${DEMO_FILE.slug}/hazards/${HAZARD.id}`);
  await expect(page.getByText(MITIGATION.title, { exact: true })).toBeVisible();
  await shot(page, `${STORY}/05-the-hazard-lists-it`);

  // and so do the file's mitigations
  await page.goto(`/safety-files/${DEMO_FILE.slug}/mitigations`);
  await expect(page.getByText(MITIGATION.title, { exact: true })).toBeVisible();
  await shot(page, `${STORY}/06-in-the-mitigations`);
});
