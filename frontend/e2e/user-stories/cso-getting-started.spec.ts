/**
 * Screenshots for the user story "CSO getting started".
 *
 * A Clinical Safety Officer (CSO) comes to Turva for the first time: they
 * create an account, confirm their email address, declare themselves a
 * CSO on their profile, and create their first safety file.
 *
 * Everything is done through the screens, as a person would. Every name is
 * made up, and the email domain is the reserved `.example`, as the demo
 * safety file's are, so it cannot reach anybody.
 */

import { expect, test } from "@playwright/test";
import { latestLinkPath } from "./consoleEmail";
import { shot } from "./shot";

const STORY = "cso-getting-started";

const CSO = {
  firstName: "Sam",
  lastName: "Okafor",
  email: "sam.okafor@northgate-health.example",
  organisation: "Northgate Community Health",
  password: "Northgate-safety-2026",
  jobRole: "Clinical Safety Officer",
  registration: "7654321",
} as const;

const SYSTEM = {
  name: "Northgate Remote Monitoring",
  intendedUse:
    "Patients at home record their blood pressure, and the practice team reviews the readings each week.",
} as const;

/** The path of the confirmation link in Turva's email to the new account. */
const VERIFY_LINK = /\/accounts\/verify\/[0-9a-f-]{36}\/[^\s/"<>]+\//;

test("CSO getting started", async ({ page }) => {
  // The CSO creates an account
  await page.goto("/register");
  await expect(
    page.getByRole("heading", { level: 1, name: "Create your account" }),
  ).toBeVisible();
  await page.getByLabel("Email address").fill(CSO.email);
  await page.getByLabel("First name").fill(CSO.firstName);
  await page.getByLabel("Last name").fill(CSO.lastName);
  await page.getByLabel("Organisation").fill(CSO.organisation);
  await page.getByLabel(/^Password/).fill(CSO.password);
  await page.getByLabel("Confirm password").fill(CSO.password);
  await shot(page, `${STORY}/01-create-an-account`);

  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Confirm your email address" }),
  ).toBeVisible();
  await shot(page, `${STORY}/02-check-your-email`);

  // and confirms their email address, from the link Turva sent
  await page.goto(latestLinkPath(VERIFY_LINK));
  await expect(
    page.getByRole("heading", { level: 1, name: "Confirm the email address in this link" }),
  ).toBeVisible();
  await shot(page, `${STORY}/03-confirm-the-address`);

  await page.getByRole("button", { name: "Confirm email address" }).click();
  await expect(page.getByText("Email address confirmed")).toBeVisible();
  await shot(page, `${STORY}/04-email-confirmed`);

  // They declare themselves a CSO on their profile, a form in three steps
  const next = page.getByRole("button", { name: "Next", exact: true });

  await page.goto("/settings/profile");
  await expect(page.getByRole("heading", { level: 1, name: "Your profile" })).toBeVisible();
  await page.getByLabel("Job role").fill(CSO.jobRole);
  await shot(page, `${STORY}/05-identity`);

  await next.click();
  await page.getByRole("combobox", { name: "Professional regulator" }).click();
  await page.getByRole("option", { name: "General Medical Council (GMC)" }).click();
  await page.getByLabel("Registration number").fill(CSO.registration);
  await shot(page, `${STORY}/06-registration`);

  await next.click();
  await page.getByLabel("I act as a Clinical Safety Officer").check();
  await page.getByLabel("I meet the criteria for a Clinical Safety Officer").check();
  await shot(page, `${STORY}/07-declaration`);

  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText(/Self-declared on/)).toBeVisible();
  await shot(page, `${STORY}/08-profile-saved`);

  // and create their first safety file
  await page.goto("/safety-files");
  await expect(
    page.getByRole("heading", { level: 1, name: "Your safety files" }),
  ).toBeVisible();
  await shot(page, `${STORY}/09-no-safety-files-yet`);

  await page.goto("/safety-files/new");
  await expect(
    page.getByRole("heading", { level: 1, name: "Create a safety file" }),
  ).toBeVisible();
  await page.getByLabel("System name").fill(SYSTEM.name);
  await page.getByRole("combobox", { name: "Standard" }).click();
  await page.getByRole("option", { name: "DCB0160 - deploying a system" }).click();
  await page.getByLabel("Intended use").fill(SYSTEM.intendedUse);
  await shot(page, `${STORY}/10-create-a-safety-file`);

  await page.getByRole("button", { name: "Create safety file" }).click();
  await expect(page.getByRole("heading", { level: 1, name: SYSTEM.name })).toBeVisible();
  await shot(page, `${STORY}/11-the-new-safety-file`);
});
