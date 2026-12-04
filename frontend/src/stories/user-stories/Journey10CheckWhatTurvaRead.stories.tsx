/**
 * User story 10: CSO reads over import from DCB0129.
 *
 * Six pages Turva could have, made up in Storybook: the rows Turva read
 * from the supplier's hazard table, each checked beside the supplier's own
 * words and decided before anything enters the hazard log. The panel in
 * the bottom right steps through the story; it is not part of the app.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { CHECK_WHAT_TURVA_READ_STEPS } from "./checkWhatTurvaRead";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";
import { SUPPLIER_DOCUMENTS_PATH } from "./views/sampleSupplierDocument";
import { HAZARDS_PATH, SOURCE_PATH } from "./views/supplierHazardTable";

const TITLE = "User stories/10. CSO reads over import from DCB0129";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

// The side bar in each made-up page marks where the page would live: the
// supplier's document, then the hazard log.

export const Step01: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 0),
  name: "1. Your safety files",
};

export const Step02: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 1),
  name: "2. Supplier documents",
  parameters: { routerPath: SUPPLIER_DOCUMENTS_PATH },
};

export const Step03: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 2),
  name: "3. The supplier's document",
  parameters: { routerPath: `${SUPPLIER_DOCUMENTS_PATH}/SRC-001` },
};

export const Step04: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 3),
  name: "4. What Turva found",
  parameters: { routerPath: SOURCE_PATH },
};

export const Step05: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 4),
  name: "5. Each hazard beside its source",
  parameters: { routerPath: SOURCE_PATH },
};

export const Step06: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 5),
  name: "6. Add it, in the CSO's words",
  parameters: { routerPath: SOURCE_PATH },
};

export const Step07: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 6),
  name: "7. Leave one out, with a reason",
  parameters: { routerPath: SOURCE_PATH },
};

export const Step08: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 7),
  name: "8. The row Turva could not read",
  parameters: { routerPath: SOURCE_PATH },
};

export const Step09: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 8),
  name: "9. Reviewed, and in the hazard log",
  parameters: { routerPath: HAZARDS_PATH },
};
