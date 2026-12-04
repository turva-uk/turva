/**
 * Screenshots for the journey's user story 12, the team
 * getting the file ready as a DCB0160: a CSO adds a mitigation.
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
  // Signing in lands the CSO on their safety files, where they open the file
  await signIn(page);
  const demoFile = page.getByRole("row", { name: new RegExp(DEMO_FILE.name) }).first();
  await shot(page, `${STORY}/01-your-safety-files`, { highlight: demoFile });

  await demoFile.click();
  await expect(page.getByRole("heading", { level: 1, name: DEMO_FILE.name })).toBeVisible();
  const openHazards = page.getByRole("button", { name: "Open hazards" });
  await shot(page, `${STORY}/02-the-safety-file`, { highlight: openHazards });

  // then the hazard log, and the hazard that needs a control
  await openHazards.click();
  await expect(page.getByRole("heading", { level: 1, name: "Hazards" })).toBeVisible();
  const hazardRow = page.getByRole("row", { name: new RegExp(HAZARD.title) }).first();
  await shot(page, `${STORY}/03-the-hazard-log`, { highlight: hazardRow });

  await hazardRow.click();
  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(HAZARD.title) }),
  ).toBeVisible();
  await shot(page, `${STORY}/04-the-hazard`, {
    highlight: page.getByRole("button", { name: "Record a mitigation for this hazard" }),
  });

  // and records a mitigation for it
  await page.getByRole("button", { name: "Record a mitigation for this hazard" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Record a mitigation" }),
  ).toBeVisible();
  await shot(page, `${STORY}/05-a-new-mitigation`, {
    highlight: page.locator(".mantine-InputWrapper-root", {
      has: page.getByText("Linked hazards", { exact: true }),
    }),
  });

  await page.getByLabel(/^Mitigation title/).fill(MITIGATION.title);
  await page.getByRole("combobox", { name: /^Control type/ }).click();
  await page.getByRole("option", { name: "Technical", exact: true }).click();
  await page.getByLabel(/^Implementation and verification evidence/).fill(MITIGATION.evidence);
  await shot(page, `${STORY}/06-describe-it`, {
    highlight: [
      page.getByLabel(/^Mitigation title/),
      page.getByRole("combobox", { name: /^Control type/ }),
      page.getByLabel(/^Implementation and verification evidence/),
      page.getByRole("button", { name: "Save mitigation" }),
    ],
  });

  await page.getByRole("button", { name: "Save mitigation" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(MITIGATION.title) }),
  ).toBeVisible();
  const linkedHazard = page.getByRole("row", { name: new RegExp(HAZARD.id) }).first();
  await shot(page, `${STORY}/07-saved`, { highlight: linkedHazard });

  // The hazard, opened from the mitigation's linked hazards, now lists it
  await linkedHazard.click();
  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(HAZARD.title) }),
  ).toBeVisible();
  await expect(page.getByText(MITIGATION.title, { exact: true })).toBeVisible();
  const fileLink = page.getByRole("navigation").getByRole("link", { name: DEMO_FILE.name });
  await shot(page, `${STORY}/08-the-hazard-lists-it`, {
    highlight: [page.getByText(MITIGATION.title, { exact: true }), fileLink],
  });

  // and so do the file's mitigations, from the file's page
  await fileLink.click();
  const openMitigations = page.getByRole("button", { name: "Open mitigations" });
  await expect(openMitigations).toBeVisible();
  await shot(page, `${STORY}/09-back-to-the-file`, { highlight: openMitigations });

  await openMitigations.click();
  await expect(page.getByText(MITIGATION.title, { exact: true })).toBeVisible();
  await shot(page, `${STORY}/10-in-the-mitigations`, {
    highlight: page.getByRole("row", { name: new RegExp(MITIGATION.title) }),
  });
});
