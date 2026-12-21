/**
 * Screenshots for the journey's user story 11, the team
 * getting the file ready as a DCB0160: a CSO adds a hazard.
 *
 * The demo file's Clinical Safety Officer (CSO) opens its hazard log, adds
 * a hazard with its cause, effect and harm, scores its severity and
 * likelihood before and after its controls, saves it, and finds it in the
 * log. Turva works out each risk level from the two scores; nobody enters
 * one (TH-008 in SAFETY.md).
 *
 * Everything is done through the screens, as a person would. Every name is
 * made up.
 */

import { expect, test, type Page } from "@playwright/test";
import { DEMO_FILE, signIn } from "./demoCso";
import { shot } from "./shot";

const STORY = "cso-adds-a-hazard";

const HAZARD = {
  title: "A reading taken while the cuff reports an error is accepted",
  cause:
    "The monitor shows an error code when the cuff is fitted badly, but the app still sends the reading it took.",
  effect:
    "The practice team sees a falsely low reading and does not ask the patient to come in.",
  harm: "Severe hypertension goes unnoticed, and the patient has a stroke or heart attack that treatment could have prevented.",
} as const;

/** Chooses *option* in the select labelled *label*. */
async function choose(page: Page, label: string, option: RegExp): Promise<void> {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).click();
}

test("CSO adds a hazard", async ({ page }) => {
  // The CSO signs in, which story 3 shows
  await signIn(page);

  // and opens the hazard log of their organisation's safety file
  await page.goto(`/safety-files/${DEMO_FILE.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: DEMO_FILE.name })).toBeVisible();
  await shot(page, `${STORY}/03-the-safety-file`, {
    highlight: page.getByRole("button", { name: "Open hazards" }),
  });

  await page.getByRole("button", { name: "Open hazards" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hazards" })).toBeVisible();
  await shot(page, `${STORY}/04-the-hazard-log`, {
    highlight: page.getByRole("table").first(),
  });

  // They add a hazard, from the button beside the log's search and filter
  const recordHazard = page.getByRole("button", { name: "Record a hazard" });
  await shot(page, `${STORY}/05-press-record-hazard`, { highlight: recordHazard });

  await recordHazard.click();
  await expect(page.getByRole("heading", { level: 1, name: "Record a hazard" })).toBeVisible();
  await page.getByLabel(/^Hazard title/).fill(HAZARD.title);
  await page.getByLabel(/^Cause/).fill(HAZARD.cause);
  await page.getByLabel(/^Effect on the care pathway/).fill(HAZARD.effect);
  await page.getByLabel(/^Potential harm/).fill(HAZARD.harm);
  await shot(page, `${STORY}/06-describe-it`, {
    highlight: [
      page.getByLabel(/^Hazard title/),
      page.getByLabel(/^Cause/),
      page.getByLabel(/^Effect on the care pathway/),
      page.getByLabel(/^Potential harm/),
    ],
  });

  // and score its risk, before and after its controls
  await choose(page, "Severity - initial", /^4/);
  await choose(page, "Likelihood - initial", /^3/);
  await choose(page, "Severity - residual", /^4/);
  await choose(page, "Likelihood - residual", /^1/);
  await shot(page, `${STORY}/07-score-its-risk`, {
    highlight: [
      page.getByRole("combobox", { name: "Severity - initial" }),
      page.getByRole("combobox", { name: "Likelihood - initial" }),
      page.getByRole("combobox", { name: "Severity - residual" }),
      page.getByRole("combobox", { name: "Likelihood - residual" }),
      page.getByRole("button", { name: /^Save/ }),
    ],
  });

  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(HAZARD.title) }),
  ).toBeVisible();
  const hazardsLink = page.getByRole("navigation").getByRole("link", { name: "Hazards" });
  await shot(page, `${STORY}/08-saved`, { highlight: hazardsLink });

  // and find it in the log, from Hazards in the side bar
  await hazardsLink.click();
  await expect(page.getByText(HAZARD.title)).toBeVisible();
  await shot(page, `${STORY}/09-in-the-log`, {
    highlight: page.getByRole("row", { name: new RegExp(HAZARD.title) }),
  });
});
