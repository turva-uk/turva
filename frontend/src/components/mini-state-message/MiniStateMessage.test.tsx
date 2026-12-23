import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Stack } from "@mantine/core";
import { renderWithMantine } from "@/test/test-utils";
import { Form, SubmitButton } from "@/components/form/Form";
import type { FormSubmitResult } from "@/components/form/Form";
import TextField from "@/components/form/TextField";
import MiniStateMessage, { TITLE_LINE_HEIGHT } from "./MiniStateMessage";

interface Values {
  name: string;
}

function TestForm({
  onSubmit,
  retainsDraft = false,
}: {
  onSubmit: () => Promise<FormSubmitResult>;
  retainsDraft?: boolean;
}) {
  return (
    <Form<Values>
      defaultValues={{ name: "" }}
      onSubmit={onSubmit}
      submitLabel="Save"
      submittingLabel="Saving…"
      blockNavigation={false}
    >
      <Stack>
        <MiniStateMessage retainsDraft={retainsDraft} />
        <TextField label="Name" />
        <SubmitButton />
      </Stack>
    </Form>
  );
}

function iconBox(): HTMLElement | null | undefined {
  return screen.getByTestId("mini-state-message-title").querySelector("svg")?.closest("div");
}

describe("MiniStateMessage", () => {
  describe("given a message", () => {
    it("shows a success as a status, in a green border round the tick and title", () => {
      renderWithMantine(
        <MiniStateMessage
          variant="success"
          title="Request sent"
          description="Check your email."
        />,
      );

      const line = screen.getByRole("status");
      const title = screen.getByTestId("mini-state-message-title");

      expect(line).toHaveAttribute("data-testid", "mini-state-message");
      expect(title).toHaveTextContent("Request sent");
      expect(title).not.toHaveTextContent("Check your email.");
      expect(title.style.border).toMatch(/solid var\(--success-text-color\)$/);
      expect(title.querySelector(".tabler-icon-check")).not.toBeNull();
      expect(iconBox()?.style.color).toBe("var(--success-text-color)");
      expect(screen.getByText("Request sent").style.color).toBe("");
      expect(line).toHaveTextContent("Check your email.");
    });

    it("shows a warning as a status, in the warning colour's border", () => {
      renderWithMantine(<MiniStateMessage variant="warning" title="Email delivery failed" />);

      const title = screen.getByTestId("mini-state-message-title");

      expect(screen.getByRole("status")).toBeInTheDocument();
      expect(title.style.border).toMatch(/solid var\(--warning-text-color\)$/);
      expect(title.querySelector(".tabler-icon-alert-triangle")).not.toBeNull();
      expect(screen.getByText("Email delivery failed").style.color).toBe("");
    });

    it("shows an error as an alert, with its icon, border and title in the one red", () => {
      renderWithMantine(
        <MiniStateMessage
          variant="error"
          title="This invitation cannot be used"
          description="Ask whoever invited you to send a new invitation."
        />,
      );

      const title = screen.getByTestId("mini-state-message-title");

      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(title.style.border).toMatch(/solid var\(--error-color\)$/);
      expect(title.querySelector(".tabler-icon-alert-circle")).not.toBeNull();
      expect(iconBox()?.style.color).toBe("var(--error-color)");
      expect(screen.getByText("This invitation cannot be used").style.color).toBe(
        "var(--error-color)",
      );
      expect(
        screen.getByText("Ask whoever invited you to send a new invitation.").style.color,
      ).toBe("");
    });

    it("sits its icon in a box one line of the title tall, so it is level with the first line", () => {
      renderWithMantine(
        <MiniStateMessage
          variant="warning"
          title="Account created, but email delivery failed"
        />,
      );

      expect(iconBox()?.style.height).toBe(TITLE_LINE_HEIGHT);
    });

    it("does not take focus, since nothing was sent", () => {
      renderWithMantine(
        <MiniStateMessage variant="error" title="The invitation token is missing" />,
      );

      expect(screen.getByRole("alert")).not.toHaveFocus();
      expect(screen.getByRole("alert")).not.toHaveAttribute("tabindex");
    });
  });

  describe("inside a form", () => {
    it("shows nothing before a send", () => {
      renderWithMantine(
        <TestForm onSubmit={async () => ({ state: "success", message: { title: "Saved" } })} />,
      );

      expect(screen.queryByTestId("mini-state-message")).not.toBeInTheDocument();
    });

    it("shows nothing while sending", async () => {
      const user = userEvent.setup();

      renderWithMantine(<TestForm onSubmit={() => new Promise(() => {})} />);
      await user.click(screen.getByTestId("submit-button"));

      expect(screen.queryByTestId("mini-state-message")).not.toBeInTheDocument();
    });

    it("shows nothing when the send works, since the page says its own success", async () => {
      const user = userEvent.setup();

      renderWithMantine(
        <TestForm onSubmit={async () => ({ state: "success", message: { title: "Saved" } })} />,
      );
      await user.click(screen.getByTestId("submit-button"));

      expect(screen.queryByText("Saved")).not.toBeInTheDocument();
      expect(screen.queryByTestId("mini-state-message")).not.toBeInTheDocument();
    });

    it("shows a failed send as one red alert, focused, with the reason beneath", async () => {
      const user = userEvent.setup();

      renderWithMantine(
        <TestForm
          retainsDraft
          onSubmit={async () => ({
            state: "error",
            message: { title: "Could not register", description: "That email is taken." },
          })}
        />,
      );
      await user.click(screen.getByTestId("submit-button"));

      const alert = await screen.findByRole("alert");
      const title = screen.getByTestId("mini-state-message-title");

      expect(screen.getAllByRole("alert")).toHaveLength(1);
      expect(alert).toHaveFocus();
      expect(title).toHaveTextContent("Could not register");
      expect(title.style.border).toMatch(/solid var\(--error-color\)$/);
      expect(alert).toHaveTextContent(
        "Could not register" + "That email is taken. Your entries have not been cleared.",
      );
    });

    it("shows the title alone when there is no reason and nothing was kept", async () => {
      const user = userEvent.setup();

      renderWithMantine(
        <TestForm
          onSubmit={async () => ({ state: "error", message: { title: "Could not save" } })}
        />,
      );
      await user.click(screen.getByTestId("submit-button"));

      expect(await screen.findByRole("alert")).toHaveTextContent(/^Could not save$/);
    });

    it("takes focus again on a second, different failure", async () => {
      const user = userEvent.setup();
      let count = 0;

      renderWithMantine(
        <TestForm
          onSubmit={async () => {
            count += 1;
            return { state: "error", message: { title: `Could not save, try ${count}` } };
          }}
        />,
      );
      await user.click(screen.getByTestId("submit-button"));
      await screen.findByText("Could not save, try 1");
      await user.click(screen.getByLabelText("Name"));
      await user.click(screen.getByTestId("submit-button"));

      expect(await screen.findByText("Could not save, try 2")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveFocus();
    });
  });
});
