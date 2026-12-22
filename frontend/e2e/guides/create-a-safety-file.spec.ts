/**
 * Screenshots for the guide "Create a safety file", one for each step it
 * names, with a highlight on what the step asks the reader to read, press,
 * type into or choose.
 *
 * A fictional Clinical Safety Officer (CSO) creates an account with no
 * safety files, confirms their email, then creates a file for a made-up
 * system. Everything is done through the screens, as a person would.
 * Every name is made up.
 */

import { expect, test, type Page } from "@playwright/test";
import { latestLinkPath } from "../user-stories/consoleEmail";
import { GUIDES, shot } from "../user-stories/shot";

const GUIDE = "create-a-safety-file";

const CSO = {
  firstName: "Sam",
  lastName: "Okafor",
  email: "s.okafor@hillside.example.nhs.uk",
  password: "Hillside-guide-2026",
  organisation: "Hillside Community Health",
} as const;

const SYSTEM = {
  name: "WoundWatch community wound photography",
  intendedUse:
    "District nurses photograph and measure wounds at home visits, so the tissue viability team can review healing between visits.",
} as const;

/** The path of the email confirmation link, from the throwaway stack's log. */
const VERIFY_LINK = /\/accounts\/verify\/[0-9a-f-]{36}\/[^\s/"<>]+\//;

/** Creates the CSO's account and confirms its email, landing signed in. */
async function createAccount(page: Page): Promise<void> {
  await page.goto("/register");
  await page.getByLabel(/^Email address/).fill(CSO.email);
  await page.getByLabel(/^First name/).fill(CSO.firstName);
  await page.getByLabel(/^Last name/).fill(CSO.lastName);
  await page.getByLabel(/^Organisation/).fill(CSO.organisation);
  await page.getByLabel(/^Password/).fill(CSO.password);
  await page.getByLabel(/^Confirm password/).fill(CSO.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Confirm your email address" }),
  ).toBeVisible();

  await page.goto(latestLinkPath(VERIFY_LINK));
  await page.getByRole("button", { name: "Confirm email address" }).click();
  await expect(page.getByText("Email address confirmed")).toBeVisible();
}

test("Create a safety file", async ({ page }) => {
  await createAccount(page);

  // Start a new file
  await page.goto("/safety-files");
  await expect(page.getByText("You have no safety files yet")).toBeVisible();
  const start = page.getByRole("button", { name: "Create safety file" }).last();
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

  // Organisation, filled in from the account
  const organisation = page.getByRole("textbox", { name: "Organisation" });
  await expect(organisation).toHaveValue(CSO.organisation);
  await shot(page, `${GUIDE}/04-organisation`, {
    folder: GUIDES,
    highlight: { on: organisation, action: "type" },
  });

  // Intended use
  const intendedUse = page.getByRole("textbox", { name: "Intended use" });
  await intendedUse.fill(SYSTEM.intendedUse);
  await shot(page, `${GUIDE}/05-intended-use`, {
    folder: GUIDES,
    highlight: { on: intendedUse, action: "type" },
  });

  // Check whose name the file is recorded in
  const note = page.getByTestId("guidance-note").filter({ hasText: "Recorded in your name:" });
  await shot(page, `${GUIDE}/06-recorded-in-your-name`, {
    folder: GUIDES,
    highlight: { on: note, action: "read" },
  });

  // Create the file
  const create = page.getByRole("button", { name: "Create safety file" });
  await shot(page, `${GUIDE}/07-create-the-file`, {
    folder: GUIDES,
    highlight: { on: create, action: "press" },
  });

  await create.click();
  await expect(page.getByRole("heading", { level: 1, name: SYSTEM.name })).toBeVisible();
  const created = page.getByRole("status").filter({ hasText: "Safety file created" });
  await expect(created).toBeVisible();
  await shot(page, `${GUIDE}/08-file-created`, {
    folder: GUIDES,
    highlight: { on: created, action: "read" },
  });
});
