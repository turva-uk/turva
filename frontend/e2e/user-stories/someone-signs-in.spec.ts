/**
 * Screenshots for the journey's story 3: someone who already has an
 * account signs in to Turva from the start, and lands on their safety
 * files.
 *
 * It signs in as the demo safety file's Clinical Safety Officer (CSO), whom
 * the screenshot run sets up. Everything is done through the screens, as a
 * person would. Every name is made up.
 */

import { expect, test } from "@playwright/test";
import { DEMO_FILE, fillSignIn } from "./demoCso";
import { shot } from "./shot";

const STORY = "someone-signs-in";

test("Someone signs in", async ({ page }) => {
  // They open Turva, which asks them to sign in
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await shot(page, `${STORY}/01-the-sign-in-page`, {
    highlight: [page.getByLabel(/^Email address/), page.getByLabel(/^Password/)],
  });

  // and enter their email address and password
  await fillSignIn(page);
  const signIn = page.getByRole("button", { name: "Sign in" });
  await shot(page, `${STORY}/02-enter-your-details`, { highlight: signIn });

  // Signing in takes them to their safety files
  await signIn.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Your safety files" }),
  ).toBeVisible();
  await expect(page.getByText(DEMO_FILE.name)).toBeVisible();
  await shot(page, `${STORY}/03-your-safety-files`);
});
