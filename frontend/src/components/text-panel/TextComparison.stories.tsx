/**
 * TextComparison Component Stories
 *
 * The original of a part above the copy being edited, the tick box a
 * person ticks once they have checked the two, and a button that puts the
 * original back.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import MarkdownEditor from "@/components/markdown-editor";
import { opened } from "@/components/markdown-editor/sampleDocument";
import { BodyText } from "@/components/typography";
import TextComparison from "./TextComparison";

const ORIGINAL = "Readings are reviewed by the duty clinician each working day.";
const EDITED = "Readings are reviewed by the duty clinician every day, weekends included.";
const UNTICKED = "Check this part against the original, then tick the box.";

interface ComparisonProps {
  ticked?: boolean;
  error?: string;
}

/** A comparison that keeps its own state, as the editor's part will. */
function Comparison({ ticked = false, error }: ComparisonProps) {
  const [checked, setChecked] = useState(ticked);
  const [text, setText] = useState(EDITED);
  const [opening, setOpening] = useState(0);

  return (
    <TextComparison
      original={<BodyText>{ORIGINAL}</BodyText>}
      edited={
        <MarkdownEditor
          key={opening}
          label="Part 3"
          blocks={[opened(0, text)]}
          onDraftChange={() => undefined}
        />
      }
      checked={checked}
      onCheckedChange={setChecked}
      error={checked ? undefined : error}
      onPutBack={() => {
        setText(ORIGINAL);
        setChecked(false);
        setOpening((count) => count + 1);
      }}
    />
  );
}

const meta: Meta<typeof Comparison> = {
  title: "Text panels/Text comparison",
  component: Comparison,
  parameters: { layout: "padded" },
};
export default meta;

type Story = StoryObj<typeof Comparison>;

/** As it first opens: the box is never ticked for the person. */
export const Unticked: Story = {};

/** Once the person has checked the part and ticked the box. */
export const Ticked: Story = {
  args: { ticked: true },
};

/** A save tried with the box unticked shows why nothing was saved. */
export const UntickedWithError: Story = {
  args: { error: UNTICKED },
};

/** "Put back the original" restores the stored text and unticks the box. */
export const PutBackTheOriginal: Story = {
  args: { ticked: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Put back the original" }));

    await expect(
      canvas.getByRole("checkbox", { name: "I have checked this part" }),
    ).not.toBeChecked();
    await expect(
      within(canvas.getByRole("group", { name: "Edited text" })).getByRole("textbox", {
        name: "Part 3",
      }),
    ).toHaveTextContent(ORIGINAL);
  },
};

export const DarkModeUnticked: Story = {
  ...Unticked,
  globals: { colorScheme: "dark" },
};

export const DarkModeTicked: Story = {
  ...Ticked,
  globals: { colorScheme: "dark" },
};

export const DarkModeUntickedWithError: Story = {
  ...UntickedWithError,
  globals: { colorScheme: "dark" },
};
