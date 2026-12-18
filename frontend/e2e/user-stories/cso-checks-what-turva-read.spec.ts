/**
 * Screenshots for the journey's user story 10, "CSO reads over import
 * from DCB0129".
 *
 * The demo file's Clinical Safety Officer (CSO) has Turva read the hazard
 * table in the supplier's document that story 9 uploaded, checks which
 * column is which, and records the reading. They compare each row with the
 * supplier's own words, add one to the hazard log in their own words and
 * scores, leave one out with a reason, and acknowledge the row Turva could
 * not read. Turva works out every risk level; nobody enters one (TH-008),
 * and the supplier's scores are never carried over (TH-010).
 *
 * Uploads the document itself when story 9 has not run first. Like story 9,
 * it needs the clinical safety team that `cso-adds-a-colleague.spec.ts` gives the demo
 * file, so name that spec too when retaking this one alone. Everything is
 * done through the screens, as a person would. Every name is made up.
 */

import { expect, test, type Page } from "@playwright/test";
import { DEMO_FILE, signIn } from "./demoCso";
import { shot } from "./shot";
import { openSupplierDocument } from "./supplierDocument";

const STORY = "cso-checks-what-turva-read";

/** The hazard the CSO writes from the supplier's H-01, in their own words. */
const HAZARD = {
  title: "Another patient's record is shown to the practice team",
  cause:
    "Two patients registered with the practice share a name and date of birth, and the app matches readings on those alone.",
  effect: "The practice team reviews another patient's blood pressure readings.",
  harm: "A patient's severe hypertension is missed, or another patient is treated for readings that are not theirs.",
} as const;

/** Chooses *option* in the select labelled *label*. */
async function choose(page: Page, label: string, option: RegExp): Promise<void> {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).click();
}

/** Opens one row of the reading from "Supplier extractions". */
async function openRow(page: Page, item: string): Promise<void> {
  await page.getByRole("row", { name: new RegExp(`^${item}`) }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: new RegExp(`^${item}:`) }),
  ).toBeVisible();
}

test("CSO checks what Turva read, and decides each row", async ({ page }) => {
  // Signing in lands the CSO on their safety files
  await signIn(page);
  await shot(page, `${STORY}/01-your-safety-files`, {
    highlight: page.getByRole("row", { name: new RegExp(DEMO_FILE.name) }).first(),
  });

  // They open the supplier's document, uploaded in story 9
  await openSupplierDocument(page);
  const read = page.getByRole("button", { name: "Review the hazard extraction" });
  await shot(page, `${STORY}/02-the-suppliers-document`, { highlight: read });

  // Turva reads the table, and guesses which column feeds which field
  await read.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Review the hazard extraction" }),
  ).toBeVisible();
  const columns = page.getByRole("heading", { name: "Which column is which" });
  await expect(columns).toBeVisible();
  await shot(page, `${STORY}/03-which-column-is-which`, { highlight: columns });

  // The CSO records the reading, and sees every row Turva read and the one it could not
  await page.getByRole("button", { name: "Save this extraction" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Supplier extractions" }),
  ).toBeVisible();
  const found = page.url();
  await shot(page, `${STORY}/04-what-turva-found`, {
    highlight: page.getByRole("table", {
      name: "Rows extracted from the supplier's hazard table",
    }),
  });

  // Each field sits on one line with the supplier's cell it came from
  await openRow(page, "C-001");
  await expect(page.getByRole("img", { name: /^Risk level/ })).toBeVisible();
  await shot(page, `${STORY}/05-beside-its-source`, {
    highlight: page.getByRole("table", {
      name: "The supplier's data and Turva's extraction",
    }),
  });

  // The CSO adds it to the hazard log, in their own words and scores
  await page.getByLabel("Add it to the hazard log as a new hazard").check();
  await page.getByRole("button", { name: "Save hazard" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Add it to the hazard log" }),
  ).toBeVisible();
  await page.getByLabel(/^Hazard title/).fill(HAZARD.title);
  await page.getByLabel(/^Cause/).fill(HAZARD.cause);
  await page.getByLabel(/^Effect on the care pathway/).fill(HAZARD.effect);
  await page.getByLabel(/^Potential harm/).fill(HAZARD.harm);
  await choose(page, "Severity - initial", /^4/);
  await choose(page, "Likelihood - initial", /^3/);
  await choose(page, "Severity - residual", /^4/);
  await choose(page, "Likelihood - residual", /^2/);
  await shot(page, `${STORY}/06-in-the-csos-words`, {
    highlight: [
      page.getByRole("combobox", { name: "Severity - initial" }),
      page.getByRole("combobox", { name: "Likelihood - initial" }),
      page.getByRole("group", { name: "The supplier's scores, for comparison" }),
    ],
  });
  await page.getByRole("button", { name: "Save hazard" }).click();
  // Back on the list, which says the hazard was imported and links to it
  const imported = page.getByRole("status").filter({ hasText: "Hazard imported" });
  await expect(imported).toBeVisible();
  await imported.getByRole("link").click();
  await expect(page.getByRole("region", { name: "From a supplier's document" })).toBeVisible();

  // The reminder service is not used here, so the CSO leaves H-02 out, with a reason
  await page.goto(found);
  await openRow(page, "C-002");
  await page.getByLabel("Leave it out, with a reason").check();
  await page
    .getByLabel("Why it does not apply to this deployment")
    .fill(
      "BP@Home does not use the supplier's reminder service: the practice books every review.",
    );
  await shot(page, `${STORY}/07-leave-one-out`, {
    highlight: page.getByLabel("Why it does not apply to this deployment"),
  });
  await page.getByRole("button", { name: "Save this decision" }).click();
  await expect(
    page.getByText("C-002 was not imported. It was left out of the hazard log."),
  ).toBeVisible();

  // The CSO checks the merged row in the document, and leaves it out
  await page.goto(found);
  await openRow(page, "U-001");
  await page.getByLabel("Leave it out, with a reason").check();
  await page
    .getByLabel("Why it is left out")
    .fill(
      "H-03 and H-04 cover alert fatigue in the supplier's own alerts, which BP@Home turns off.",
    );
  await shot(page, `${STORY}/08-the-row-turva-could-not-read`, {
    highlight: page.getByLabel("Why it is left out"),
  });
  await page.getByRole("button", { name: "Save this decision" }).click();
  await expect(
    page.getByText("U-001 was not imported. It was left out of the hazard log."),
  ).toBeVisible();

  // Every row has a decision, and the hazard the CSO added is in the log
  await page.goto(found);
  await expect(page.getByText(/Review complete/)).toBeVisible();
  await shot(page, `${STORY}/09-reviewed`, {
    highlight: page.getByText(/Review complete/),
  });

  await page.goto(`/safety-files/${DEMO_FILE.slug}/hazards`);
  const added = page.getByRole("row", { name: new RegExp(HAZARD.title) });
  await expect(added).toBeVisible();
  await shot(page, `${STORY}/10-in-the-hazard-log`, { highlight: added });
});
