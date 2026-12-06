/**
 * The demo safety file's Clinical Safety Officer, whom `seed_demo` makes
 * on the throwaway stack, and a way to sign in as them.
 *
 * The demo is the made-up BP@Home file of the made-up Riverbank Health
 * Federation, from `demo/riverbank-bp-at-home.yaml`.
 */

import { expect, type Page } from "@playwright/test";

export const DEMO_CSO = {
  name: "Dr Anita Patel",
  email: "a.patel@riverbank.example.nhs.uk",
} as const;

/** The demo safety file's slug and name. */
export const DEMO_FILE = {
  slug: "demo-bp-at-home",
  name: "BP@Home remote blood pressure monitoring",
} as const;

/** The password `s/user-stories/screenshots` gave the demo account. */
function demoPassword(): string {
  const password = process.env["USER_STORY_DEMO_PASSWORD"];

  if (!password) {
    throw new Error("Run the stories with `just uss`, which sets the demo account's password.");
  }

  return password;
}

/**
 * Fills in the sign-in page as the demo CSO, leaving it unsubmitted, so a
 * story can photograph it first.
 */
export async function fillSignIn(page: Page): Promise<void> {
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await page.getByLabel(/^Email address/).fill(DEMO_CSO.email);
  await page.getByLabel(/^Password/).fill(demoPassword());
}

/** Signs in as the demo CSO, landing on their safety files. */
export async function signIn(page: Page): Promise<void> {
  await fillSignIn(page);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Your safety files" }),
  ).toBeVisible();
}
