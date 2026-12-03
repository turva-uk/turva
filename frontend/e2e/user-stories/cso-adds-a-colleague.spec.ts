/**
 * Screenshots for the user story "CSO adds a colleague".
 *
 * The demo organisation already exists, made by the screenshot run as an
 * operator would, with the demo file's Clinical Safety Officer (CSO) as its
 * administrator; the story's first step shows that as a made-up view. The
 * CSO invites a colleague, who creates an account, confirms their email,
 * declares the role and accepts. The CSO appoints them both as the
 * organisation's CSOs, adopts the demo file into the organisation, and
 * names the colleague on the file's team.
 *
 * Everything else is done through the screens, as a person would, the
 * colleague in a browser of their own. Every name is made up.
 */

import { expect, test, type Page } from "@playwright/test";
import { latestLinkPath } from "./consoleEmail";
import { DEMO_CSO, DEMO_FILE, signIn } from "./demoCso";
import { shot } from "./shot";

const STORY = "cso-adds-a-colleague";

const ORGANISATION = "Riverbank Health Federation";

const COLLEAGUE = {
  firstName: "Ruth",
  lastName: "Adeyemi",
  name: "Ruth Adeyemi",
  email: "r.adeyemi@riverbank.example.nhs.uk",
  password: "Riverbank-colleague-2026",
  jobRole: "Clinical Safety Officer",
  registration: "1234567",
} as const;

/** The paths of the links in Turva's emails, from the throwaway stack's log. */
const VERIFY_LINK = /\/accounts\/verify\/[0-9a-f-]{36}\/[^\s/"<>]+\//;
const INVITATION_LINK = /\/organisations\/invitations\/[0-9a-f-]{36}#[^\s"<>]+/;

/** Opens the organisation's page from the CSO's organisations. */
async function openOrganisation(page: Page): Promise<void> {
  await page.goto("/organisations");
  await page.getByRole("link", { name: ORGANISATION }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: ORGANISATION })).toBeVisible();
}

/** Ticks the CSO appointment in *name*'s roles, unsaved. */
async function tickAppointment(page: Page, name: string): Promise<void> {
  await page
    .getByRole("group", { name })
    .getByRole("checkbox", { name: "Appointed Clinical Safety Officer" })
    .check();
}

/** Saves *name*'s roles. Adding a role saves at once; only taking one away asks first. */
async function saveRoles(page: Page, name: string): Promise<void> {
  const member = page.getByRole("group", { name });

  await member.getByRole("button", { name: `Save roles for ${name}` }).click();
  await expect(member.getByText(/^Current CSO appointment/)).toBeVisible();
}

test("CSO adds a colleague", async ({ page, browser }) => {
  // Step 1 is the made-up view of the operator creating the organisation.
  await signIn(page);

  // The CSO finds the organisation the operator made for them
  await page.goto("/organisations");
  await expect(page.getByRole("heading", { level: 1, name: "Organisations" })).toBeVisible();
  await shot(page, `${STORY}/02-organisations`);

  await openOrganisation(page);
  await shot(page, `${STORY}/03-the-organisation`);

  // and invites a colleague
  await page.getByRole("button", { name: "Invite a member" }).click();
  const invite = page.getByRole("dialog", { name: "Invite a member" });
  await invite.getByLabel(/^Invitee's email address/).fill(COLLEAGUE.email);
  await shot(page, `${STORY}/04-invite-a-colleague`);

  await invite.getByRole("button", { name: "Send membership invitation" }).click();
  await expect(invite.getByRole("status")).not.toBeEmpty();
  await shot(page, `${STORY}/05-invitation-sent`);

  await invite.getByRole("button", { name: "Close" }).click();
  await expect(invite).toBeHidden();
  await expect(
    page.getByRole("table", { name: "Invitations" }).getByText(COLLEAGUE.email),
  ).toBeVisible();

  // The colleague opens the invitation, in a browser of their own
  const invitation = latestLinkPath(INVITATION_LINK);
  const theirs = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const colleague = await theirs.newPage();

  await colleague.goto(invitation);
  await expect(
    colleague.getByRole("heading", { level: 1, name: "Join an organisation" }),
  ).toBeVisible();
  await shot(colleague, `${STORY}/06-the-invitation`);

  // creates an account with the invited address, and confirms it
  await colleague.goto("/register");
  await colleague.getByLabel(/^Email address/).fill(COLLEAGUE.email);
  await colleague.getByLabel(/^First name/).fill(COLLEAGUE.firstName);
  await colleague.getByLabel(/^Last name/).fill(COLLEAGUE.lastName);
  await colleague.getByLabel(/^Organisation/).fill(ORGANISATION);
  await colleague.getByLabel(/^Password/).fill(COLLEAGUE.password);
  await colleague.getByLabel(/^Confirm password/).fill(COLLEAGUE.password);
  await shot(colleague, `${STORY}/07-create-an-account`);

  await colleague.getByRole("button", { name: "Create account" }).click();
  await expect(
    colleague.getByRole("heading", { level: 1, name: "Confirm your email address" }),
  ).toBeVisible();
  await colleague.goto(latestLinkPath(VERIFY_LINK));
  await colleague.getByRole("button", { name: "Confirm email address" }).click();
  await expect(colleague.getByText("Email address confirmed")).toBeVisible();
  await shot(colleague, `${STORY}/08-email-confirmed`);

  // declares the role on their profile
  const next = colleague.getByRole("button", { name: "Next", exact: true });

  await colleague.goto("/settings/profile");
  await colleague.getByLabel("Job role").fill(COLLEAGUE.jobRole);
  await next.click();
  await colleague.getByRole("combobox", { name: "Professional regulator" }).click();
  await colleague.getByRole("option", { name: "Nursing and Midwifery Council (NMC)" }).click();
  await colleague.getByLabel("Registration number").fill(COLLEAGUE.registration);
  await next.click();
  await colleague.getByLabel("I act as a Clinical Safety Officer").check();
  await colleague.getByLabel("I meet the criteria for a Clinical Safety Officer").check();
  await shot(colleague, `${STORY}/09-declare-the-role`);

  await colleague.getByRole("button", { name: "Save profile" }).click();
  await expect(colleague.getByText(/Self-declared on/)).toBeVisible();

  // and accepts the invitation
  await colleague.goto(invitation);
  await expect(colleague.getByRole("button", { name: "Accept invitation" })).toBeVisible();
  await shot(colleague, `${STORY}/10-accept-the-invitation`);

  await colleague.getByRole("button", { name: "Accept invitation" }).click();
  await expect(colleague.getByText("Membership accepted")).toBeVisible();
  await shot(colleague, `${STORY}/11-membership-accepted`);
  await theirs.close();

  // The CSO appoints the colleague, and themselves, as CSOs
  await openOrganisation(page);
  await expect(page.getByText(COLLEAGUE.name).first()).toBeVisible();
  await shot(page, `${STORY}/12-a-new-member`);

  await tickAppointment(page, COLLEAGUE.name);
  await shot(page, `${STORY}/13-appoint-the-colleague`);
  await saveRoles(page, COLLEAGUE.name);

  await tickAppointment(page, DEMO_CSO.name);
  await shot(page, `${STORY}/14-appoint-themselves`);
  await saveRoles(page, DEMO_CSO.name);

  await shot(page, `${STORY}/15-both-appointed`);

  // and names the colleague on the demo file's team
  await page.goto(`/safety-files/${DEMO_FILE.slug}/team`);
  await expect(page.getByRole("heading", { level: 1, name: "File team" })).toBeVisible();
  await page.getByRole("combobox", { name: /^Organisation for this file/ }).click();
  await page.getByRole("option", { name: new RegExp(ORGANISATION) }).click();
  await shot(page, `${STORY}/16-adopt-the-file`);

  await page.getByRole("checkbox", { name: new RegExp(COLLEAGUE.name) }).check();
  await page
    .getByLabel(/^Reason for this team decision/)
    .fill("Ruth Adeyemi joins as a second CSO, to review the hazard log with Dr Patel.");
  await shot(page, `${STORY}/17-name-the-colleague`);

  await page.getByRole("button", { name: "Adopt file into this organisation" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Your safety files" }),
  ).toBeVisible();

  await page.goto(`/safety-files/${DEMO_FILE.slug}/team`);
  await expect(
    page.getByText(new RegExp(`CSO collaborators:.*${COLLEAGUE.name}`)),
  ).toBeVisible();
  await expect(page.getByText(new RegExp(`Accountable CSO: ${DEMO_CSO.name}`))).toBeVisible();
  await shot(page, `${STORY}/18-the-file-team`);
});
