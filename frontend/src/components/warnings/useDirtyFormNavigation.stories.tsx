/**
 * useDirtyFormNavigation stories
 *
 * The dialogs the one leave-page process shows: "Leave this page?" for a
 * link or the back button, in its ordinary and save-in-progress words, and
 * "Discard your changes?" for a cancel button. Each story opens its dialog
 * and leaves it open, so the accessibility check reads the dialog itself.
 * The dialog fades in, so each waits until it is fully shown.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { createMemoryRouter, RouterProvider, useNavigate } from "react-router";
import { expect, userEvent, waitFor, within } from "storybook/test";

import ActionCardButton from "@/components/button/ActionCardButton";
import { StoryNote } from "@/stories/variants";

import { SAVE_IN_PROGRESS_MESSAGE } from "./messages";
import useDirtyFormNavigation from "./useDirtyFormNavigation";

interface DemoProps {
  unsaved: boolean;
  saving: boolean;
}

function Demo({ unsaved, saving }: DemoProps) {
  const navigate = useNavigate();
  const leaving = useDirtyFormNavigation({ unsaved, saving });

  return (
    <>
      <ActionCardButton
        label="Go to another page"
        onClick={() => void navigate("/elsewhere")}
      />
      <ActionCardButton label="Cancel" onClick={() => leaving.confirmDiscard(() => {})} />
      <StoryNote>
        {saving ? "A save is being sent." : unsaved ? "This page has unsaved changes." : ""}
      </StoryNote>
      {leaving.guard}
    </>
  );
}

/**
 * The hook blocks a link only inside a data router, so each story brings
 * its own. Storybook's preview still wraps it in the theme, in the chosen
 * colour scheme.
 */
function WithRouter(props: DemoProps) {
  const router = createMemoryRouter(
    [
      { path: "/edit", element: <Demo {...props} /> },
      { path: "/elsewhere", element: <StoryNote>Another page</StoryNote> },
    ],
    { initialEntries: ["/edit"] },
  );

  return <RouterProvider router={router} />;
}

const meta = {
  title: "Warnings/Use dirty form navigation",
  component: WithRouter,
  parameters: { layout: "padded", disableDefaultRouter: true },
} satisfies Meta<typeof WithRouter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A link or the back button, with unsaved changes. */
export const LeaveThisPage: Story = {
  args: { unsaved: true, saving: false },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Go to another page" }),
    );

    const shown = await within(document.body).findByRole("dialog", {
      name: "Leave this page?",
    });

    await waitFor(() => expect(shown).toBeVisible());
  },
};

/** A link or the back button, while a save is still being sent. */
export const SaveInProgress: Story = {
  args: { unsaved: false, saving: true },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Go to another page" }),
    );

    const shown = await within(document.body).findByText(SAVE_IN_PROGRESS_MESSAGE);

    await waitFor(() => expect(shown).toBeVisible());
  },
};

/** A cancel button, with unsaved changes. */
export const DiscardYourChanges: Story = {
  args: { unsaved: true, saving: false },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Cancel" }));

    const shown = await within(document.body).findByRole("dialog", {
      name: "Discard your changes?",
    });

    await waitFor(() => expect(shown).toBeVisible());
  },
};
