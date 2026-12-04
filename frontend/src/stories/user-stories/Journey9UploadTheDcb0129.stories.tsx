/**
 * User story 9: The CSO uploads the supplier's DCB0129.
 *
 * Pages made up in Storybook, inside the app's own frame, for something
 * Turva cannot do yet: keeping the supplier's safety case in the file as
 * received. The panel in the bottom right steps through the story; it is
 * not part of the app.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { stepStory } from "./stepStory";
import { UPLOAD_THE_DCB0129_STEPS } from "./uploadTheDcb0129";
import UserStoryStep from "./UserStoryStep";
import { SUPPLIER_DOCUMENTS_PATH, SAMPLE_FILE_PATH } from "./views/sampleSupplierDocument";

const TITLE = "User stories/9. The CSO uploads the supplier's DCB0129";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

// Each step's router path is where its page would live, so the side bar in
// the made-up page marks it.

export const Step01: Story = {
  ...stepStory(TITLE, UPLOAD_THE_DCB0129_STEPS, 0),
  name: "1. Supplier documents",
  parameters: { routerPath: SUPPLIER_DOCUMENTS_PATH },
};

export const Step02: Story = {
  ...stepStory(TITLE, UPLOAD_THE_DCB0129_STEPS, 1),
  name: "2. Choose the document",
  parameters: { routerPath: `${SUPPLIER_DOCUMENTS_PATH}/new` },
};

export const Step03: Story = {
  ...stepStory(TITLE, UPLOAD_THE_DCB0129_STEPS, 2),
  name: "3. A scan is refused",
  parameters: { routerPath: `${SUPPLIER_DOCUMENTS_PATH}/new` },
};

export const Step04: Story = {
  ...stepStory(TITLE, UPLOAD_THE_DCB0129_STEPS, 3),
  name: "4. Kept as received",
  parameters: { routerPath: `${SUPPLIER_DOCUMENTS_PATH}/SRC-001` },
};

export const Step05: Story = {
  ...stepStory(TITLE, UPLOAD_THE_DCB0129_STEPS, 4),
  name: "5. In the audit trail",
  parameters: { routerPath: `${SAMPLE_FILE_PATH}/audit-trail` },
};
