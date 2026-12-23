/**
 * Screenshots for the guide "Create a safety file", one for each step it
 * names, with a highlight on what the step asks the reader to read, press,
 * type into or choose.
 *
 * A safety file can be created only in an organisation where the person
 * holds a current Clinical Safety Officer (CSO) appointment. So the demo
 * file's CSO, whom the screenshot run makes the demo organisation's
 * administrator, first appoints themselves there, with no screenshot, as the
 * user stories show. Then they create a file for a made-up system.
 * Everything is done through the screens, as a person would. Every name is
 * made up.
 */

import { expect, test, type Page } from "@playwright/test";
import { DEMO_CSO, signIn } from "../user-stories/demoCso";
import { GUIDES, shot } from "../user-stories/shot";

const GUIDE = "create-a-safety-file";

/** The demo organisation the screenshot run provisions. */
const ORGANISATION = "Riverbank Health Federation";

const SYSTEM = {
  name: "WoundWatch community wound photography",
  intendedUse:
    "District nurses photograph and measure wounds at home visits, so the tissue viability team can review healing between visits.",
  reason:
    "Riverbank Health Federation appointed me to oversee clinical safety for this deployment.",
} as const;

/** Appoints the demo CSO as a CSO of the demo organisation, which they administer. */
async function appointThemselves(page: Page): Promise<void> {
  await page.goto("/organisations");
  await page.getByRole("link", { name: ORGANISATION }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: ORGANISATION })).toBeVisible();

  const member = page.getByRole("group", { name: DEMO_CSO.name });
  await member.getByRole("checkbox", { name: "Appointed Clinical Safety Officer" }).check();
  await member.getByRole("button", { name: `Save roles for ${DEMO_CSO.name}` }).click();
  await expect(member.getByText(/^Current CSO appointment/)).toBeVisible();
}

test("Create a safety file", async ({ page }) => {
  await signIn(page);
  await appointThemselves(page);

  // Start a new file
  await page.goto("/safety-files");
  await expect(
    page.getByRole("heading", { level: 1, name: "Your safety files" }),
  ).toBeVisible();
  const start = page.getByRole("button", { name: "Create safety file" }).first();
  await shot(page, `${GUIDE}/01-start-a-new-file`, {
    folder: GUIDES,
    highlight: { on: start, action: "press" },
  });

  await start.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Create a safety file" }),
  ).toBeVisible();

  // System name
  const name = page.getByRole("textbox", { name: "System name" });
  await name.fill(SYSTEM.name);
  await shot(page, `${GUIDE}/02-system-name`, {
    folder: GUIDES,
    highlight: { on: name, action: "type" },
  });

  // Standard
  const standard = page.getByRole("combobox", { name: "Standard" });
  await shot(page, `${GUIDE}/03-standard`, {
    folder: GUIDES,
    highlight: { on: standard, action: "choose" },
  });

  // Organisation, chosen from the CSO's current appointments
  const organisation = page.getByRole("combobox", { name: "Organisation" });
  await organisation.click();
  await page.getByRole("option", { name: ORGANISATION }).click();
  await expect(organisation).toHaveValue(ORGANISATION);
  await shot(page, `${GUIDE}/04-organisation`, {
    folder: GUIDES,
    highlight: { on: organisation, action: "choose" },
  });

  // Reason for this team decision
  const reason = page.getByRole("textbox", { name: "Reason for this team decision" });
  await reason.fill(SYSTEM.reason);
  await shot(page, `${GUIDE}/05-reason`, {
    folder: GUIDES,
    highlight: { on: reason, action: "type" },
  });

  // Intended use
  const intendedUse = page.getByRole("textbox", { name: "Intended use" });
  await intendedUse.fill(SYSTEM.intendedUse);
  await shot(page, `${GUIDE}/06-intended-use`, {
    folder: GUIDES,
    highlight: { on: intendedUse, action: "type" },
  });

  // Check whose name the file is recorded in
  const note = page.getByTestId("guidance-note").filter({ hasText: "Recorded in your name:" });
  await shot(page, `${GUIDE}/07-recorded-in-your-name`, {
    folder: GUIDES,
    highlight: { on: note, action: "read" },
  });

  // Create the file
  const create = page.getByRole("button", { name: "Create safety file" });
  await shot(page, `${GUIDE}/08-create-the-file`, {
    folder: GUIDES,
    highlight: { on: create, action: "press" },
  });

  await create.click();
  await expect(page.getByRole("heading", { level: 1, name: SYSTEM.name })).toBeVisible();
  const created = page.getByRole("status").filter({ hasText: "Safety file created" });
  await expect(created).toBeVisible();
  await shot(page, `${GUIDE}/09-file-created`, {
    folder: GUIDES,
    highlight: { on: created, action: "read" },
  });
});
