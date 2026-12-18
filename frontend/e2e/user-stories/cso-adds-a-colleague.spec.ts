/**
 * Screenshots for the journey's user stories 5 to 8: the organisation
 * gets an administrator, who invites a colleague, the colleague joins, and
 * the administrator appoints the CSO.
 *
 * The demo organisation already exists, made by the screenshot run as an
 * operator would, with the demo file's Clinical Safety Officer (CSO) as its
 * administrator; the journey's story 4 shows that as a made-up view. The
 * CSO invites a colleague, who creates an account, confirms their email,
 * declares the role and accepts. The CSO appoints them both as the
 * organisation's CSOs, adopts the demo file into the organisation, and
 * names the colleague on the file's team.
 *
 * Everything else is done through the screens, as a person would, the
 * colleague in a browser of their own. Every name is made up.
 */

import { expect, test, type Locator, type Page } from "@playwright/test";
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

/** A tick box with its label, to point at the whole row rather than the box alone. */
function checkboxRow(checkbox: Locator): Locator {
  return checkbox.locator("xpath=ancestor::*[contains(@class, 'mantine-Checkbox-root')][1]");
}

/** The CSO appointment tick box in *name*'s roles, then their save button. */
function appointmentControls(page: Page, name: string): Locator[] {
  const member = page.getByRole("group", { name });

  return [
    checkboxRow(member.getByRole("checkbox", { name: "Appointed Clinical Safety Officer" })),
    member.getByRole("button", { name: `Save roles for ${name}` }),
  ];
}

/** Saves *name*'s roles. Adding a role saves at once; only taking one away asks first. */
async function saveRoles(page: Page, name: string): Promise<void> {
  const member = page.getByRole("group", { name });

  await member.getByRole("button", { name: `Save roles for ${name}` }).click();
  await expect(member.getByText(/^Current CSO appointment/)).toBeVisible();
}

test("CSO adds a colleague", async ({ page, browser }) => {
  // Story 4 is the made-up view of the operator creating the organisation.
  await signIn(page);

  // The CSO finds the organisation the operator made for them
  await page.goto("/organisations");
  await expect(page.getByRole("heading", { level: 1, name: "Organisations" })).toBeVisible();
  await shot(page, `${STORY}/02-organisations`, {
    highlight: page.getByRole("row", { name: new RegExp(ORGANISATION) }).first(),
  });

  await openOrganisation(page);
  await shot(page, `${STORY}/03-the-organisation`);

  // Later, to invite a colleague, the administrator opens the organisation
  // from the list again
  await page.goto("/organisations");
  await expect(page.getByRole("heading", { level: 1, name: "Organisations" })).toBeVisible();
  await shot(page, `${STORY}/04-open-the-organisation`, {
    highlight: page.getByRole("row", { name: new RegExp(ORGANISATION) }).first(),
  });
  await openOrganisation(page);

  // and invites a colleague
  const inviteAMember = page.getByRole("button", { name: "Invite a member" });
  await shot(page, `${STORY}/05-press-invite-a-member`, { highlight: inviteAMember });

  await inviteAMember.click();
  const invite = page.getByRole("dialog", { name: "Invite a member" });
  await invite.getByLabel(/^Invitee's email address/).fill(COLLEAGUE.email);
  await shot(page, `${STORY}/06-invite-a-colleague`, {
    highlight: invite.getByRole("button", { name: "Send membership invitation" }),
  });

  await invite.getByRole("button", { name: "Send membership invitation" }).click();
  await expect(invite.getByRole("status")).not.toBeEmpty();
  await shot(page, `${STORY}/07-invitation-sent`, {
    highlight: invite.getByRole("button", { name: "Close" }),
  });

  await invite.getByRole("button", { name: "Close" }).click();
  await expect(invite).toBeHidden();
  await expect(
    page.getByRole("table", { name: "Invitations" }).getByText(COLLEAGUE.email),
  ).toBeVisible();

  // The colleague opens the invitation, in a browser of their own. Story 7
  // shows a better way to join as made-up pages, so only declaring the role
  // is photographed here; the rest runs so the colleague can be appointed.
  const invitation = latestLinkPath(INVITATION_LINK);
  const theirs = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const colleague = await theirs.newPage();

  await colleague.goto(invitation);
  await expect(
    colleague.getByRole("heading", { level: 1, name: "Join an organisation" }),
  ).toBeVisible();

  // creates an account with the invited address, and confirms it
  await colleague.goto("/register");
  await colleague.getByLabel(/^Email address/).fill(COLLEAGUE.email);
  await colleague.getByLabel(/^First name/).fill(COLLEAGUE.firstName);
  await colleague.getByLabel(/^Last name/).fill(COLLEAGUE.lastName);
  await colleague.getByLabel(/^Organisation/).fill(ORGANISATION);
  await colleague.getByLabel(/^Password/).fill(COLLEAGUE.password);
  await colleague.getByLabel(/^Confirm password/).fill(COLLEAGUE.password);

  await colleague.getByRole("button", { name: "Create account" }).click();
  await expect(
    colleague.getByRole("heading", { level: 1, name: "Confirm your email address" }),
  ).toBeVisible();
  await colleague.goto(latestLinkPath(VERIFY_LINK));
  await colleague.getByRole("button", { name: "Confirm email address" }).click();
  await expect(colleague.getByText("Email address confirmed")).toBeVisible();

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
  await shot(colleague, `${STORY}/11-declare-the-role`, {
    highlight: [
      checkboxRow(colleague.getByLabel("I act as a Clinical Safety Officer")),
      checkboxRow(colleague.getByLabel("I meet the criteria for a Clinical Safety Officer")),
      colleague.getByRole("button", { name: "Save profile" }),
    ],
  });

  await colleague.getByRole("button", { name: "Save profile" }).click();
  await expect(colleague.getByText(/Self-declared on/)).toBeVisible();

  // and accepts the invitation
  await colleague.goto(invitation);
  await expect(colleague.getByRole("button", { name: "Accept invitation" })).toBeVisible();

  await colleague.getByRole("button", { name: "Accept invitation" }).click();
  await expect(colleague.getByText("Membership accepted")).toBeVisible();
  await theirs.close();

  // The CSO opens the organisation from the list
  await page.goto("/organisations");
  await expect(page.getByRole("heading", { level: 1, name: "Organisations" })).toBeVisible();
  await shot(page, `${STORY}/13-open-the-organisation`, {
    highlight: page.getByRole("row", { name: new RegExp(ORGANISATION) }).first(),
  });

  // and appoints the colleague, and themselves, as CSOs
  await openOrganisation(page);
  await expect(page.getByText(COLLEAGUE.name).first()).toBeVisible();
  await shot(page, `${STORY}/14-a-new-member`, {
    highlight: page.getByRole("group", { name: COLLEAGUE.name }),
  });

  await tickAppointment(page, COLLEAGUE.name);
  await shot(page, `${STORY}/15-appoint-the-colleague`, {
    highlight: appointmentControls(page, COLLEAGUE.name),
  });
  await saveRoles(page, COLLEAGUE.name);

  await tickAppointment(page, DEMO_CSO.name);
  await shot(page, `${STORY}/16-appoint-themselves`, {
    highlight: appointmentControls(page, DEMO_CSO.name),
  });
  await saveRoles(page, DEMO_CSO.name);

  await shot(page, `${STORY}/17-both-appointed`, {
    highlight: page.getByRole("navigation").getByRole("link", { name: "Safety files" }),
  });

  // then opens the demo file from Safety files
  await page.goto("/safety-files");
  await expect(
    page.getByRole("heading", { level: 1, name: "Your safety files" }),
  ).toBeVisible();
  const demoFile = page.getByRole("row", { name: new RegExp(DEMO_FILE.name) }).first();
  await shot(page, `${STORY}/18-open-the-safety-file`, { highlight: demoFile });

  await demoFile.click();
  const adopt = page.getByRole("button", { name: "Adopt into an organisation" });
  await expect(adopt).toBeVisible();
  await shot(page, `${STORY}/19-open-the-file-team`, { highlight: adopt });

  // and names the colleague on the file's team
  await adopt.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Clinical safety team" }),
  ).toBeVisible();
  // The organisation starts unchosen, so adopting is always deliberate
  const organisationChoice = page.getByRole("combobox", {
    name: /^Organisation for this file/,
  });
  await shot(page, `${STORY}/20-adopt-the-file`, { highlight: organisationChoice });

  await organisationChoice.click();
  await page.getByRole("option", { name: new RegExp(ORGANISATION) }).click();

  // With the organisation chosen, nobody is named and no reason given yet
  const colleagueChoice = page.getByRole("checkbox", { name: new RegExp(COLLEAGUE.name) });
  const reason = page.getByLabel(/^Reason for this team decision/);
  await expect(colleagueChoice).not.toBeChecked();
  await shot(page, `${STORY}/21-name-the-team`, {
    highlight: [checkboxRow(colleagueChoice), reason],
  });

  await colleagueChoice.check();
  await reason.fill(
    "Ruth Adeyemi joins as a second CSO, to review the hazard log with Dr Patel.",
  );
  await shot(page, `${STORY}/22-name-the-colleague`, {
    highlight: page.getByRole("button", { name: "Adopt file into this organisation" }),
  });

  await page.getByRole("button", { name: "Adopt file into this organisation" }).click();
  // Back on the file's own page, which says what was saved.
  await expect(page.getByText("Adopted into the organisation")).toBeVisible();

  await page.goto(`/safety-files/${DEMO_FILE.slug}/team`);
  await expect(
    page.getByText(new RegExp(`CSO collaborators:.*${COLLEAGUE.name}`)),
  ).toBeVisible();
  await expect(page.getByText(new RegExp(`Accountable CSO: ${DEMO_CSO.name}`))).toBeVisible();
  await shot(page, `${STORY}/23-the-file-team`);
});
