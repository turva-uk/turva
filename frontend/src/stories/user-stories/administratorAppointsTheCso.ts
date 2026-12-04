/**
 * The steps of the journey's story 8, "The administrator appoints the
 * CSO".
 *
 * Dr Patel appoints Ruth Adeyemi and herself as the organisation's
 * Clinical Safety Officers (CSOs), adopts the demo file into the
 * organisation and names Ruth Adeyemi on its team.
 *
 * Each image is taken by `e2e/user-stories/cso-adds-a-colleague.spec.ts`.
 * Every name in them is made up.
 */

import type { Step } from "./steps";

const FOLDER = "user-stories/cso-adds-a-colleague";

export const ADMINISTRATOR_APPOINTS_THE_CSO: readonly Step[] = [
  {
    title: "Open the organisation",
    caption:
      "The administrator opens Organisations in the side bar, and chooses the organisation from the list.",
    image: `${FOLDER}/13-open-the-organisation.png`,
    highlight: { label: "Open this" },
  },
  {
    title: "A new member",
    caption:
      "On the organisation's page, the administrator sees the new member, with no appointment.",
    image: `${FOLDER}/14-a-new-member.png`,
    highlight: { label: "The new member" },
  },
  {
    title: "Appoint the colleague",
    caption:
      "The administrator appoints the colleague as a CSO. An appointment is the organisation's decision: Turva does not check the professional register.",
    image: `${FOLDER}/15-appoint-the-colleague.png`,
    highlight: [{ label: "1. Tick to appoint" }, { label: "2. Press to save" }],
  },
  {
    title: "Appoint themselves",
    caption:
      "The administrator, the organisation's lead CSO, appoints themselves too. Being the administrator does not make them a CSO, and only an appointed CSO can be named on a file's team.",
    image: `${FOLDER}/16-appoint-themselves.png`,
    highlight: [{ label: "1. Tick to appoint" }, { label: "2. Press to save" }],
  },
  {
    title: "Both appointed",
    caption:
      "Both are now the organisation's appointed CSOs. Next, the lead CSO presses Safety files in the side bar.",
    image: `${FOLDER}/17-both-appointed.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "Open the safety file",
    caption:
      "The lead CSO opens Safety files in the side bar, and chooses the file to bring into the organisation.",
    image: `${FOLDER}/18-open-the-safety-file.png`,
    highlight: { label: "Open this" },
  },
  {
    title: "Open the file's team",
    caption:
      "The file's page has a Team card. While the file belongs to no organisation, it offers to adopt it into one.",
    image: `${FOLDER}/19-open-the-file-team.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "Adopt the file",
    caption:
      "On the safety file's team page, nothing is chosen yet, so adopting the file is always a deliberate choice. The lead CSO chooses the organisation; adopting the file into it names them as its accountable CSO.",
    image: `${FOLDER}/20-adopt-the-file.png`,
    highlight: { label: "Choose the organisation" },
  },
  {
    title: "Name the team",
    caption:
      "With the organisation chosen, Turva fills in the accountable CSO with the lead CSO and locks it, because whoever adopts a file is named its first accountable CSO. Its other appointed CSOs are listed, none of them named yet. The lead CSO ticks the colleague to name them as a collaborator, and says why.",
    image: `${FOLDER}/21-name-the-team.png`,
    highlight: [{ label: "1. Tick the colleague" }, { label: "2. Say why" }],
  },
  {
    title: "Name the colleague",
    caption:
      "The colleague is ticked and the reason given. Adopting the file names them as a collaborator, who can then read and edit the whole file. A team change does not change any risk score.",
    image: `${FOLDER}/22-name-the-colleague.png`,
    highlight: { label: "Press to adopt" },
  },
  {
    title: "The file team",
    caption:
      "The file records its organisation, its accountable CSO and its collaborator, as a new version in the lead CSO's name.",
    image: `${FOLDER}/23-the-file-team.png`,
  },
];
