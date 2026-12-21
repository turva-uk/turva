/**
 * NewerSaveNotice Storybook Stories
 *
 * The message below a page's title once a check in the background finds a
 * newer save of what is being edited: by somebody else, or by the person
 * themselves in another tab.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";

import type { SavedChange } from "@/api/types";

import NewerSaveNotice from "./NewerSaveNotice";

const PATEL: SavedChange = {
  short_sha: "0123abcd",
  subject: "feat(HAZ-001): update hazard - Fictional delayed review",
  author_name: "Dr Anita Patel",
  author_email: "a.patel@riverbank.example.nhs.uk",
  committed_at: "2026-12-15T05:59:00Z",
  by_you: false,
};

const meta: Meta<typeof NewerSaveNotice> = {
  title: "Safety/Newer save notice",
  component: NewerSaveNotice,
  parameters: { layout: "padded" },
  args: {
    save: PATEL,
    what: "the hazard",
    onSave: "record",
    latestHref: "/safety-files/bp-at-home/hazards/HAZ-001",
    onDismiss: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof NewerSaveNotice>;

/** Somebody else saved the hazard being edited. */
export const SomebodyElse: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      /Dr Anita Patel saved the hazard/,
    );
  },
};

/** The person saved it themselves, in another tab: it says "you". */
export const SavedByYou: Story = {
  args: { save: { ...PATEL, by_you: true } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      /You saved the hazard elsewhere, such as in another tab/,
    );
  },
};

/** A safety document, whose parts are decided one by one on save. */
export const Document: Story = {
  args: {
    what: "the Clinical safety case report",
    onSave: "document",
    latestHref: "/safety-files/bp-at-home/documents/clinical-safety-case-report",
  },
};

export const DarkMode: Story = { ...SomebodyElse, globals: { colorScheme: "dark" } };

export const SavedByYouDarkMode: Story = { ...SavedByYou, globals: { colorScheme: "dark" } };
