import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  expectDirectlyBelowTitle,
  renderWithMantine,
  renderWithRouter,
} from "@/test/test-utils";
import { PopUpModal } from "@/components/page-message";
import { BodyText, PageHeader } from "@/components/typography";
import { Stack } from "@mantine/core";
import { Form, FormStatus, SubmitButton, useFormContext } from "./index";
import { DRAFT_KEPT } from "./FormStatus";
import type { FormSubmitResult } from "./Form";
import TextField from "../TextField";
import EmailField from "../EmailField";
import { EMAIL_PATTERN } from "../emailPattern";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface TestFormValues {
  name: string;
}

function TestForm({
  onSubmit,
  timeoutMs,
}: {
  onSubmit: (data: TestFormValues) => Promise<FormSubmitResult>;
  timeoutMs?: number;
}) {
  return (
    <Form<TestFormValues>
      defaultValues={{ name: "" }}
      onSubmit={onSubmit}
      submitLabel="Save"
      submittingLabel="Saving…"
      timeoutMs={timeoutMs}
    >
      <Stack gap="md">
        <FormStatus />
        <TextField label="Name" />
        <SubmitButton />
      </Stack>
    </Form>
  );
}

describe("Form", () => {
  describe("Initial state", () => {
    it("renders submit button with label", () => {
      renderWithMantine(
        <TestForm
          onSubmit={async () => ({
            state: "success",
            message: { title: "OK" },
          })}
        />,
      );
      expect(screen.getByTestId("submit-button")).toHaveTextContent("Save");
    });

    it("does not render FormStatus in idle state", () => {
      renderWithMantine(
        <TestForm
          onSubmit={async () => ({
            state: "success",
            message: { title: "OK" },
          })}
        />,
      );
      expect(screen.queryByTestId("form-status")).not.toBeInTheDocument();
    });
  });

  describe("Submission", () => {
    it("shows submitting label during submission", async () => {
      const user = userEvent.setup();
      let resolveSubmit: (value: FormSubmitResult) => void;
      const submitPromise = new Promise<FormSubmitResult>((resolve) => {
        resolveSubmit = resolve;
      });

      renderWithMantine(<TestForm onSubmit={() => submitPromise} />);

      await user.click(screen.getByTestId("submit-button"));

      await waitFor(() => {
        expect(screen.getByTestId("submit-button")).toHaveAttribute("aria-disabled", "true");
      });

      // Resolve the submission
      resolveSubmit!({ state: "success", message: { title: "Saved" } });

      await waitFor(() => {
        expect(screen.getByTestId("form-status")).toBeInTheDocument();
      });
    });

    it("shows the result's action in its status, opening in a new tab", async () => {
      const user = userEvent.setup();

      renderWithMantine(
        <TestForm
          onSubmit={async () => ({
            state: "error",
            message: {
              title: "Not sent",
              description: "It changed.",
              action: { label: "Open latest version", href: "/latest" },
            },
          })}
        />,
      );
      await user.click(screen.getByTestId("submit-button"));

      const status = await screen.findByRole("alert");
      const link = within(status).getByRole("link", { name: /Open latest version/ });
      expect(link).toHaveAttribute("href", "/latest");
      expect(link).toHaveAttribute("target", "_blank");
    });

    it("shows success status after successful submission", async () => {
      const user = userEvent.setup();
      const handleSubmit = async (): Promise<FormSubmitResult> => ({
        state: "success",
        message: { title: "Settings saved", description: "Changes applied." },
      });

      renderWithMantine(<TestForm onSubmit={handleSubmit} />);

      await user.click(screen.getByTestId("submit-button"));

      await waitFor(() => {
        const status = screen.getByTestId("form-status");
        expect(status).toBeInTheDocument();
        expect(status).toHaveAttribute("role", "status");
      });
      expect(screen.getByText("Settings saved")).toBeInTheDocument();
      expect(screen.getByText("Changes applied.")).toBeInTheDocument();
    });

    it("shows error status after failed submission", async () => {
      const user = userEvent.setup();
      const handleSubmit = async (): Promise<FormSubmitResult> => ({
        state: "error",
        message: { title: "Failed to save", description: "Server error." },
      });

      renderWithMantine(<TestForm onSubmit={handleSubmit} />);

      await user.click(screen.getByTestId("submit-button"));

      await waitFor(() => {
        const status = screen.getByTestId("form-status");
        expect(status).toBeInTheDocument();
        expect(status).toHaveAttribute("role", "alert");
      });
      expect(screen.getByText("Failed to save")).toBeInTheDocument();
    });

    it("shows partial_success status", async () => {
      const user = userEvent.setup();
      const handleSubmit = async (): Promise<FormSubmitResult> => ({
        state: "partial_success",
        message: {
          title: "Partially saved",
          description: "Notification pending.",
        },
      });

      renderWithMantine(<TestForm onSubmit={handleSubmit} />);

      await user.click(screen.getByTestId("submit-button"));

      await waitFor(() => {
        const status = screen.getByTestId("form-status");
        expect(status).toBeInTheDocument();
        expect(status).toHaveAttribute("role", "status");
      });
      expect(screen.getByText("Partially saved")).toBeInTheDocument();
    });

    it("handles thrown errors gracefully", async () => {
      const user = userEvent.setup();
      const handleSubmit = async (): Promise<FormSubmitResult> => {
        throw new Error("Network failure");
      };

      renderWithMantine(<TestForm onSubmit={handleSubmit} />);

      await user.click(screen.getByTestId("submit-button"));

      await waitFor(() => {
        const status = screen.getByTestId("form-status");
        expect(status).toBeInTheDocument();
        expect(status).toHaveAttribute("role", "alert");
      });
      expect(screen.getByText("Something went wrong")).toBeInTheDocument();
      expect(
        screen.getByText(
          "Turva could not confirm the outcome. Your entries are still here. Check whether the change took effect before trying again.",
        ),
      ).toBeInTheDocument();
    });
  });

  describe("Timeout", () => {
    it("shows timeout status when submission exceeds timeout", async () => {
      const user = userEvent.setup();

      const handleSubmit = async (): Promise<FormSubmitResult> => {
        await delay(2000);
        return { state: "success", message: { title: "OK" } };
      };

      renderWithMantine(<TestForm onSubmit={handleSubmit} timeoutMs={50} />);

      await user.click(screen.getByTestId("submit-button"));

      await waitFor(() => {
        expect(screen.getByTestId("form-status")).toBeInTheDocument();
      });
      expect(screen.getByText("Request timed out")).toBeInTheDocument();
    });
  });

  describe("Validation error", () => {
    function ValidatedField() {
      const { methods } = useFormContext();
      const {
        register,
        formState: { errors },
      } = methods;
      return (
        <TextField
          label="Name"
          {...register("name", { required: "Name is required" })}
          error={errors.name?.message as string | undefined}
        />
      );
    }

    function ValidatedTestForm({
      onSubmit = async () => ({ state: "success", message: { title: "OK" } }),
    }: {
      onSubmit?: (data: TestFormValues) => Promise<FormSubmitResult>;
    }) {
      return (
        <Form<TestFormValues>
          defaultValues={{ name: "" }}
          onSubmit={onSubmit}
          submitLabel="Save"
          submittingLabel="Saving…"
        >
          <Stack gap="md">
            <FormStatus />
            <ValidatedField />
            <SubmitButton />
          </Stack>
        </Form>
      );
    }

    it("leaves the save button available while a required field is empty", () => {
      renderWithMantine(<ValidatedTestForm />);

      expect(screen.getByTestId("submit-button")).not.toHaveAttribute("aria-disabled", "true");
    });

    it("a press with a field empty sends nothing, shows the error and focuses the count", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn(async (): Promise<FormSubmitResult> => ({
        state: "success",
        message: { title: "OK" },
      }));

      renderWithMantine(<ValidatedTestForm onSubmit={onSubmit} />);
      await user.click(screen.getByTestId("submit-button"));

      const status = await screen.findByTestId("form-status");
      expect(status).toHaveAttribute("role", "alert");
      expect(status).toHaveTextContent("Please check the highlighted fields");
      expect(status).toHaveTextContent("1 field needs attention.");
      expect(status).toHaveFocus();
      expect(screen.getByText("Name is required")).toBeInTheDocument();
      expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("moves focus back to the message on a second failed press", async () => {
      const user = userEvent.setup();

      renderWithMantine(<ValidatedTestForm />);
      await user.click(screen.getByTestId("submit-button"));
      await waitFor(() => expect(screen.getByTestId("form-status")).toHaveFocus());

      await user.click(screen.getByTestId("submit-button"));

      await waitFor(() => expect(screen.getByTestId("form-status")).toHaveFocus());
      expect(screen.getByTestId("form-status")).toHaveTextContent("1 field needs attention.");
    });

    it("sends the form once the required field is filled", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn(async (): Promise<FormSubmitResult> => ({
        state: "success",
        message: { title: "OK" },
      }));

      renderWithMantine(<ValidatedTestForm onSubmit={onSubmit} />);
      await user.type(screen.getByLabelText("Name"), "Dr Smith");
      await user.click(screen.getByTestId("submit-button"));

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    });
  });

  describe("Disable when clean", () => {
    function RegisteredField() {
      const { methods } = useFormContext();
      const { register } = methods;
      return <TextField label="Name" {...register("name")} />;
    }

    function DisableWhenCleanForm() {
      return (
        <Form<TestFormValues>
          defaultValues={{ name: "Dr Smith" }}
          onSubmit={async () => ({
            state: "success",
            message: { title: "OK" },
          })}
          submitLabel="Save"
          submittingLabel="Saving…"
          disableWhenClean
        >
          <Stack gap="md">
            <FormStatus />
            <RegisteredField />
            <SubmitButton />
          </Stack>
        </Form>
      );
    }

    it("disables submit button when form is clean", () => {
      renderWithMantine(<DisableWhenCleanForm />);

      expect(screen.getByTestId("submit-button")).toHaveAttribute("aria-disabled", "true");
    });

    it("enables submit button when form is dirty", async () => {
      const user = userEvent.setup();

      renderWithMantine(<DisableWhenCleanForm />);

      expect(screen.getByTestId("submit-button")).toHaveAttribute("aria-disabled", "true");

      await user.clear(screen.getByLabelText("Name"));
      await user.type(screen.getByLabelText("Name"), "New name");

      expect(screen.getByTestId("submit-button")).not.toHaveAttribute("aria-disabled", "true");
    });
  });

  describe("Sent with nothing changed", () => {
    function RegisteredField() {
      const { methods } = useFormContext();
      const { register } = methods;
      return <TextField label="Name" {...register("name")} />;
    }

    function UnchangedForm({
      onSubmit,
      retainsDraft = false,
    }: {
      onSubmit: (data: TestFormValues) => Promise<FormSubmitResult>;
      retainsDraft?: boolean;
    }) {
      return (
        <Form<TestFormValues>
          defaultValues={{ name: "Dr Smith" }}
          onSubmit={onSubmit}
          unchanged={{ title: "Nothing saved", description: "No detail was changed." }}
        >
          <Stack gap="md">
            <FormStatus retainsDraft={retainsDraft} />
            <RegisteredField />
            <SubmitButton />
          </Stack>
        </Form>
      );
    }

    const saved = async (): Promise<FormSubmitResult> => ({
      state: "success",
      message: { title: "Saved" },
    });

    it("sends nothing, and says so in an error that takes focus", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn(saved);

      renderWithMantine(<UnchangedForm onSubmit={onSubmit} />);
      // The button stays available: a press is how the person finds out.
      expect(screen.getByTestId("submit-button")).not.toHaveAttribute("aria-disabled", "true");
      await user.click(screen.getByTestId("submit-button"));

      const nothing = await screen.findByRole("alert");
      expect(nothing).toHaveTextContent("Nothing saved");
      expect(nothing).toHaveTextContent("No detail was changed.");
      await waitFor(() => expect(nothing).toHaveFocus());
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("leaves out the kept-entries line, which a refused save still has", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn(async (): Promise<FormSubmitResult> => ({
        state: "error",
        message: { title: "Could not save", description: "The server refused it." },
      }));

      renderWithMantine(<UnchangedForm onSubmit={onSubmit} retainsDraft />);
      await user.click(screen.getByTestId("submit-button"));

      // Nothing was sent, so there was nothing the entries could be lost to.
      const nothing = await screen.findByRole("alert");
      expect(nothing).toHaveTextContent("No detail was changed.");
      expect(nothing).not.toHaveTextContent(DRAFT_KEPT);

      await user.type(screen.getByLabelText("Name"), "e");
      await user.click(screen.getByTestId("submit-button"));

      const refused = await screen.findByText("Could not save");
      expect(refused.closest("[role='alert']")).toHaveTextContent(DRAFT_KEPT);
      expect(onSubmit).toHaveBeenCalledOnce();
    });

    it("counts a change made and undone as nothing changed", async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn(saved);

      renderWithMantine(<UnchangedForm onSubmit={onSubmit} />);
      await user.type(screen.getByLabelText("Name"), "e");
      await user.type(screen.getByLabelText("Name"), "{Backspace}");
      await user.click(screen.getByTestId("submit-button"));

      expect(await screen.findByText("Nothing saved")).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("sends a change, then counts what was saved as the new starting point", async () => {
      const user = userEvent.setup();
      // Typed as a form's save, so the values it was sent can be read.
      const onSubmit = vi.fn<(values: TestFormValues) => Promise<FormSubmitResult>>(saved);

      renderWithMantine(<UnchangedForm onSubmit={onSubmit} />);
      await user.type(screen.getByLabelText("Name"), " Jones");
      await user.click(screen.getByTestId("submit-button"));

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0]![0]).toEqual({ name: "Dr Smith Jones" });
      expect(await screen.findByText("Saved")).toBeInTheDocument();

      await user.click(screen.getByTestId("submit-button"));
      expect(await screen.findByText("Nothing saved")).toBeInTheDocument();
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
  });
});

describe("FormStatus (prop-driven)", () => {
  it("shows its action inside the alert, opening in a new tab", () => {
    renderWithMantine(
      <FormStatus
        variant="error"
        title="Could not save"
        retainsDraft
        action={{ label: "Open latest version", href: "/latest" }}
      />,
    );

    // jsdom drops the space, as for `ExternalTextLink`. The story checks the
    // exact name in a real browser.
    const alert = screen.getByRole("alert");
    const link = within(alert).getByRole("link", {
      name: /^Open latest version\s?\(opens in a new tab\)$/,
    });
    expect(link).toHaveAttribute("href", "/latest");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(alert).toHaveFocus();
  });

  it("has no link without an action", () => {
    renderWithMantine(<FormStatus variant="error" title="Could not save" />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("renders success variant with role=status", () => {
    renderWithMantine(<FormStatus variant="success" title="Saved" description="Done." />);
    const status = screen.getByTestId("form-status");
    expect(status).toHaveAttribute("role", "status");
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(screen.getByText("Done.")).toBeInTheDocument();
  });

  it("renders error variant with role=alert", () => {
    renderWithMantine(<FormStatus variant="error" title="Error" />);
    expect(screen.getByTestId("form-status")).toHaveAttribute("role", "alert");
  });

  it("renders timeout variant with role=alert", () => {
    renderWithMantine(<FormStatus variant="timeout" title="Timed out" />);
    expect(screen.getByTestId("form-status")).toHaveAttribute("role", "alert");
  });

  it("scrolls to itself as it appears, but not with stayPut, unless it reports a failure", async () => {
    const scrolled = vi.spyOn(HTMLElement.prototype, "scrollIntoView");

    try {
      const { unmount } = renderWithMantine(
        <FormStatus variant="partial_success" title="News" />,
      );

      await waitFor(() => expect(scrolled).toHaveBeenCalledOnce());
      unmount();

      scrolled.mockClear();
      const quiet = renderWithMantine(
        <FormStatus variant="partial_success" title="News" stayPut />,
      );

      await delay(50);
      expect(scrolled).not.toHaveBeenCalled();
      quiet.unmount();

      renderWithMantine(<FormStatus variant="error" title="Could not save" stayPut />);
      await waitFor(() => expect(scrolled).toHaveBeenCalledOnce());
      expect(screen.getByRole("alert")).toHaveFocus();
    } finally {
      scrolled.mockRestore();
    }
  });

  it("renders partial_success variant with role=status", () => {
    renderWithMantine(<FormStatus variant="partial_success" title="Partial" />);
    expect(screen.getByTestId("form-status")).toHaveAttribute("role", "status");
  });

  it("renders validation_error variant with role=alert", () => {
    renderWithMantine(<FormStatus variant="validation_error" title="Check fields" />);
    expect(screen.getByTestId("form-status")).toHaveAttribute("role", "alert");
  });

  it("calls onDismiss when close button is clicked", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();

    renderWithMantine(<FormStatus variant="success" title="Saved" onDismiss={onDismiss} />);

    await user.click(screen.getByLabelText("Dismiss"));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("does not render dismiss button without onDismiss", () => {
    renderWithMantine(<FormStatus variant="success" title="Saved" />);
    expect(screen.queryByLabelText("Dismiss")).not.toBeInTheDocument();
  });

  it("renders without description", () => {
    renderWithMantine(<FormStatus variant="success" title="Saved" />);
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });
});

describe("SubmitButton", () => {
  it("sits well below the last field, with extra-large space above it", () => {
    renderWithMantine(
      <TestForm onSubmit={async () => ({ state: "success", message: { title: "OK" } })} />,
    );

    const group = screen.getByTestId("submit-button").parentElement;

    expect(group?.getAttribute("style")).toContain("--mantine-spacing-xl");
  });

  it("renders cancel button when onCancel is provided", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    renderWithMantine(
      <TestForm onSubmit={async () => ({ state: "success", message: { title: "OK" } })} />,
    );

    // The TestForm doesn't have onCancel, so let's test directly
    // by rendering within a Form context with cancel
    const { unmount } = renderWithMantine(
      <Form
        defaultValues={{ name: "" }}
        onSubmit={async () => ({
          state: "success" as const,
          message: { title: "OK" },
        })}
      >
        <SubmitButton onCancel={onCancel} cancelLabel="Back" />
      </Form>,
    );

    const backButton = screen.getByText("Back");
    expect(backButton).toBeInTheDocument();

    await user.click(backButton);
    expect(onCancel).toHaveBeenCalledOnce();

    unmount();
  });
});

describe("Form with confirm prop", () => {
  function ValidatedNameField() {
    const { methods } = useFormContext();
    const {
      register,
      formState: { errors },
    } = methods;
    return (
      <TextField
        label="Name"
        {...register("name", { required: "Name is required" })}
        error={errors.name?.message as string | undefined}
      />
    );
  }

  function ConfirmTestForm({
    onSubmit,
  }: {
    onSubmit: (data: TestFormValues) => Promise<FormSubmitResult>;
  }) {
    return (
      <Form<TestFormValues>
        defaultValues={{ name: "Dr Smith" }}
        onSubmit={onSubmit}
        submitLabel="Send"
        submittingLabel="Sending…"
        confirm={{
          title: "Confirm send",
          children: "Are you sure you want to send this?",
          acceptLabel: "Confirm send",
          submittingLabel: "Sending…",
        }}
      >
        <Stack gap="md">
          <FormStatus />
          <SubmitButton />
        </Stack>
      </Form>
    );
  }

  it("opens confirm modal after validation passes", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({
      state: "success",
      message: { title: "Sent" },
    });

    renderWithMantine(<ConfirmTestForm onSubmit={onSubmit} />);

    await user.click(screen.getByTestId("submit-button"));

    await waitFor(() => {
      expect(screen.getByText("Are you sure you want to send this?")).toBeInTheDocument();
    });

    // onSubmit should NOT have been called yet
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits when user confirms in modal", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({
      state: "success",
      message: { title: "Sent" },
    });

    renderWithMantine(<ConfirmTestForm onSubmit={onSubmit} />);

    await user.click(screen.getByTestId("submit-button"));

    await waitFor(() => {
      expect(screen.getByText("Are you sure you want to send this?")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Confirm send" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledOnce();
    });

    await waitFor(() => {
      expect(screen.getByTestId("form-status")).toBeInTheDocument();
    });
    expect(screen.getByText("Sent")).toBeInTheDocument();
  });

  it("does not submit when user cancels in modal", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({
      state: "success",
      message: { title: "Sent" },
    });

    renderWithMantine(<ConfirmTestForm onSubmit={onSubmit} />);

    await user.click(screen.getByTestId("submit-button"));

    await waitFor(() => {
      expect(screen.getByText("Are you sure you want to send this?")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByText("Are you sure you want to send this?")).not.toBeInTheDocument();
    });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryByTestId("form-status")).not.toBeInTheDocument();
  });

  it("shows validation error without opening modal when form is invalid", async () => {
    function ValidatedConfirmForm() {
      return (
        <Form<TestFormValues>
          defaultValues={{ name: "" }}
          onSubmit={async () => ({
            state: "success",
            message: { title: "OK" },
          })}
          submitLabel="Send"
          submittingLabel="Sending…"
          confirm={{
            title: "Confirm",
            children: "Are you sure?",
            acceptLabel: "Yes",
          }}
        >
          <Stack gap="md">
            <FormStatus />
            <ValidatedNameField />
            <SubmitButton />
          </Stack>
        </Form>
      );
    }

    const user = userEvent.setup();
    renderWithMantine(<ValidatedConfirmForm />);

    // The button can be pressed with the required field empty: the press
    // shows the problem and never asks for confirmation.
    await user.click(screen.getByTestId("submit-button"));

    expect(await screen.findByText("Please check the highlighted fields")).toBeInTheDocument();
    expect(screen.queryByText("Are you sure?")).not.toBeInTheDocument();
  });

  describe("asking only when a change needs it", () => {
    function RenameForm({
      onSubmit,
    }: {
      onSubmit: (data: TestFormValues) => Promise<FormSubmitResult>;
    }) {
      return (
        <Form<TestFormValues>
          defaultValues={{ name: "Dr Smith" }}
          onSubmit={onSubmit}
          submitLabel="Send"
          submittingLabel="Sending…"
          confirm={{
            when: (data) => data.name !== "Dr Smith",
            title: "Confirm rename",
            children: (data) => `Rename Dr Smith to ${data.name}?`,
            acceptLabel: "Rename",
          }}
        >
          <Stack gap="md">
            <FormStatus />
            <ValidatedNameField />
            <SubmitButton />
          </Stack>
        </Form>
      );
    }

    it("saves straight away when the change does not need asking about", async () => {
      const user = userEvent.setup();
      const onSubmit = vi
        .fn()
        .mockResolvedValue({ state: "success", message: { title: "Sent" } });
      renderWithMantine(<RenameForm onSubmit={onSubmit} />);

      await user.click(screen.getByTestId("submit-button"));

      await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("asks when it does, with a message saying what will change", async () => {
      const user = userEvent.setup();
      const onSubmit = vi
        .fn()
        .mockResolvedValue({ state: "success", message: { title: "Sent" } });
      renderWithMantine(<RenameForm onSubmit={onSubmit} />);

      await user.clear(screen.getByLabelText("Name"));
      await user.type(screen.getByLabelText("Name"), "Dr Jones");
      await user.click(screen.getByTestId("submit-button"));

      expect(await screen.findByText("Rename Dr Smith to Dr Jones?")).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Rename" }));

      await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    });
  });
});

describe("Server messages for fields", () => {
  function RegisteredName() {
    const { methods } = useFormContext<TestFormValues>();

    return (
      <TextField
        label="Name"
        {...methods.register("name")}
        error={methods.formState.errors.name?.message}
      />
    );
  }

  it("shows each message under its field and keeps the draft", async () => {
    const user = userEvent.setup();
    renderWithMantine(
      <Form<TestFormValues>
        defaultValues={{ name: "" }}
        onSubmit={async () => ({
          state: "error",
          message: { title: "Could not save" },
          fieldErrors: { name: "That name is already taken." },
        })}
      >
        <Stack gap="md">
          <FormStatus />
          <RegisteredName />
          <SubmitButton />
        </Stack>
      </Form>,
    );

    await user.type(screen.getByLabelText("Name"), "Riverbank");
    await user.click(screen.getByTestId("submit-button"));

    expect(await screen.findByText("That name is already taken.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Riverbank");
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
  });
});

describe("FormStatus focus and the kept draft", () => {
  it.each(["error", "timeout", "validation_error"] as const)(
    "moves focus to the %s card, so a keyboard user hears it",
    async (variant) => {
      renderWithMantine(<FormStatus variant={variant} title="Could not save" />);

      await waitFor(() => expect(screen.getByTestId("form-status")).toHaveFocus());
    },
  );

  it("leaves focus alone for a success", async () => {
    renderWithMantine(<FormStatus variant="success" title="Saved" />);

    await delay(50);
    expect(document.body).toHaveFocus();
  });

  it("says the entries were kept when asked to, on a failure", () => {
    renderWithMantine(
      <FormStatus
        variant="error"
        title="Could not save"
        description="Somebody saved first."
        retainsDraft
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Somebody saved first. Your entries have not been cleared.",
    );
  });

  it("does not say so on a success", () => {
    renderWithMantine(<FormStatus variant="success" title="Saved" retainsDraft />);

    expect(screen.getByRole("status")).not.toHaveTextContent(
      "Your entries have not been cleared.",
    );
  });
});

describe("When a field is checked", () => {
  const MESSAGE = "Enter a valid email address";

  function EmailForm() {
    return (
      <Form<{ email: string }>
        defaultValues={{ email: "" }}
        onSubmit={async () => ({ state: "success", message: { title: "Signed in" } })}
      >
        <Stack gap="md">
          <EmailFieldUnderTest />
          <SubmitButton />
        </Stack>
      </Form>
    );
  }

  function EmailFieldUnderTest() {
    const { methods } = useFormContext<{ email: string }>();

    return (
      <EmailField
        label="Email address"
        {...methods.register("email", {
          required: MESSAGE,
          pattern: { value: EMAIL_PATTERN.value, message: MESSAGE },
        })}
        error={methods.formState.errors.email?.message}
      />
    );
  }

  async function typePartOfAnAddress(): Promise<ReturnType<typeof userEvent.setup>> {
    const user = userEvent.setup();
    renderWithMantine(<EmailForm />);

    await user.type(screen.getByLabelText("Email address"), "outsider@");

    return user;
  }

  it("shows no error while somebody is still typing a field for the first time", async () => {
    await typePartOfAnAddress();

    await delay(50);
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).not.toHaveAttribute("aria-invalid", "true");
  });

  it("leaves the save button available while the entry is not yet valid, and a press shows why", async () => {
    const user = await typePartOfAnAddress();
    const button = screen.getByTestId("submit-button");

    expect(button).not.toHaveAttribute("aria-disabled", "true");
    await user.click(button);

    expect(await screen.findByText(MESSAGE)).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText("Signed in")).not.toBeInTheDocument();
  });

  it("keeps the field focused while the save button is pressed, so its error cannot move the button", async () => {
    const user = await typePartOfAnAddress();
    const field = screen.getByLabelText("Email address");

    // Pressing down on the button would otherwise leave the field, show its
    // error and push the button down the page before the press is released,
    // so the click would land on nothing.
    await user.pointer({ keys: "[MouseLeft>]", target: screen.getByTestId("submit-button") });

    expect(field).toHaveFocus();
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();

    await user.pointer({ keys: "[/MouseLeft]", target: screen.getByTestId("submit-button") });

    expect(await screen.findByText(MESSAGE)).toBeInTheDocument();
  });

  it("shows the error once somebody leaves the field", async () => {
    const user = await typePartOfAnAddress();

    await user.tab();

    expect(await screen.findByText(MESSAGE)).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveAttribute("aria-invalid", "true");
  });

  it("clears the error as soon as the entry is fixed, without leaving the field again", async () => {
    const user = await typePartOfAnAddress();
    const field = screen.getByLabelText("Email address");

    await user.tab();
    await screen.findByText(MESSAGE);
    await user.type(field, "example.org");

    await waitFor(() => expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument());
    expect(field).toHaveFocus();
    expect(screen.getByTestId("submit-button")).not.toHaveAttribute("aria-disabled", "true");
  });

  it("checks a field on every change once it has been left", async () => {
    const user = userEvent.setup();
    renderWithMantine(<EmailForm />);
    const field = screen.getByLabelText("Email address");

    await user.type(field, "outsider@example.org");
    await user.tab();
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();

    await user.click(field);
    await user.type(field, "{Backspace>12/}");

    expect(await screen.findByText(MESSAGE)).toBeInTheDocument();
    expect(field).toHaveFocus();
  });

  describe("Where the status shows", () => {
    const refuse = async (): Promise<FormSubmitResult> => ({
      state: "error",
      message: { title: "Could not save", description: "Somebody saved first." },
    });

    it("shows under the page's title, wherever the form is, with focus on a failure", async () => {
      const user = userEvent.setup();
      renderWithRouter(
        <>
          <PageHeader title="Organisation" />
          <BodyText>The organisation&apos;s members.</BodyText>
          <TestForm onSubmit={refuse} />
        </>,
        { routePath: "/" },
      );

      await user.type(screen.getByRole("textbox", { name: "Name" }), "Fictional");
      await user.click(screen.getByTestId("submit-button"));

      const status = await screen.findByTestId("form-status");
      expectDirectlyBelowTitle(status);
      expect(status).toHaveFocus();
    });

    it("shows a recovery link straight after the status, under the title", async () => {
      const user = userEvent.setup();
      renderWithRouter(
        <>
          <PageHeader title="Clinical safety team" />
          <BodyText>The team.</BodyText>
          <Form<TestFormValues>
            defaultValues={{ name: "Fictional" }}
            onSubmit={refuse}
            submitLabel="Save"
            submittingLabel="Saving…"
          >
            <Stack gap="md">
              <FormStatus recovery={<a href="/latest">Open the latest team</a>} />
              <TextField label="Name" />
              <SubmitButton />
            </Stack>
          </Form>
        </>,
        { routePath: "/" },
      );

      await user.click(screen.getByTestId("submit-button"));

      const status = await screen.findByTestId("form-status");
      expectDirectlyBelowTitle(status);
      expect(status.nextElementSibling).toBe(
        screen.getByRole("link", { name: "Open the latest team" }),
      );
    });

    it("stays in a pop-up, where the page's title is behind it", async () => {
      const user = userEvent.setup();
      renderWithRouter(
        <>
          <PageHeader title="Organisation" />
          <PopUpModal opened onClose={() => {}} title="Invite a member">
            <TestForm onSubmit={refuse} />
          </PopUpModal>
        </>,
        { routePath: "/" },
      );

      const dialog = await screen.findByRole("dialog", { name: "Invite a member" });
      await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Fictional");
      await user.click(within(dialog).getByTestId("submit-button"));

      expect(await within(dialog).findByTestId("form-status")).toHaveTextContent(
        "Could not save",
      );
    });
  });
});
