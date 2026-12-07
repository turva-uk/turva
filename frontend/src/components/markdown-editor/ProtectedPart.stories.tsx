/**
 * ProtectedPart Component Stories
 *
 * A part the editor keeps exactly as stored, under Turva's note. In a
 * document it is drawn inside the editor; a narrative locked whole shows
 * it in the form.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import ProtectedPart from "./ProtectedPart";
import { SAMPLE_DOCUMENT_BLOCKS, SAMPLE_HTML_PART } from "./sampleDocument";

const LOCKED = SAMPLE_DOCUMENT_BLOCKS[SAMPLE_HTML_PART];

const meta: Meta<typeof ProtectedPart> = {
  title: "Forms/Markdown editor/Protected part",
  component: ProtectedPart,
  parameters: { layout: "padded" },
  args: {
    text: LOCKED?.text ?? "",
    reading: LOCKED?.structure ?? [],
    onUnlock: fn(),
    onDelete: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof ProtectedPart>;

/** A locked part of a document: it can be unlocked or deleted. */
export const PartOfADocument: Story = {};

/** A whole narrative, locked: it can be unlocked, never deleted. */
export const WholeNarrative: Story = { args: { onDelete: undefined } };

/** Read-only: shown, and nothing offered. */
export const ReadOnly: Story = { args: { readOnly: true } };

/** With "Edit Markdown" offered, tucked into a More menu for technical people. */
export const WithMoreMenu: Story = { args: { onEditMarkdown: fn() } };

export const WithMoreMenuDarkMode: Story = {
  ...WithMoreMenu,
  globals: { colorScheme: "dark" },
};

export const PartOfADocumentDarkMode: Story = {
  ...PartOfADocument,
  globals: { colorScheme: "dark" },
};

export const ReadOnlyDarkMode: Story = { ...ReadOnly, globals: { colorScheme: "dark" } };
