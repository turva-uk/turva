/**
 * Screenshots for the start of the journey's user story 10, "CSO reads
 * over import from DCB0129": signing in lands the demo file's Clinical
 * Safety Officer (CSO) on their safety files, where they open the file.
 *
 * The rest of the story is made up in Storybook, since Turva cannot read a
 * supplier's document yet. Everything here is done through the screens, as
 * a person would. Every name is made up.
 */

import { test } from "@playwright/test";
import { DEMO_FILE, signIn } from "./demoCso";
import { shot } from "./shot";

const STORY = "cso-checks-what-turva-read";

test("CSO opens the safety file to check what Turva read", async ({ page }) => {
  // Signing in lands the CSO on their safety files
  await signIn(page);
  await shot(page, `${STORY}/01-your-safety-files`, {
    highlight: page.getByRole("row", { name: new RegExp(DEMO_FILE.name) }).first(),
  });
});
