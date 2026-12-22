/**
 * FormModal Component Tests
 *
 * The modal is named by its title, sends the form, shows a success or a
 * partial success as its result, or closes on success when the page says
 * how it went, keeps a failure on the form, and cannot be closed while a
 * send is under way.
 */

import { describe, expect, it, vi } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { TextField } from "@/components/form";
import { useFormContext } from "@/components/form/Form";
import type { FormSubmitResult } from "@/components/form/Form";
import { renderWithMantine } from "@/test/test-utils";
import FormModal from "./FormModal";

type Values = { email: string };

function Fields() {
  const { methods } = useFormContext<Values>();

  return <TextField label="Email address" {...methods.register("email")} />;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

function renderModal(
  onSubmit: (data: Values) => Promise<FormSubmitResult<Values>>,
  onClose = vi.fn(),
  closeOnSuccess = false,
) {
  renderWithMantine(
    <FormModal<Values>
      opened
      onClose={onClose}
      closeOnSuccess={closeOnSuccess}
      title="Invite a member"
      intro="An invitation grants membership only."
      defaultValues={{ email: "" }}
      onSubmit={onSubmit}
      submitLabel="Send invitation"
    >
      <Fields />
    </FormModal>,
  );

  return { onClose };
}

async function send(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole("textbox", { name: "Email address" }), "a@example.org");
  await user.click(screen.getByRole("button", { name: "Send invitation" }));
}

describe("FormModal", () => {
  it("is a dialog named by its title, with the intro and the fields", () => {
    renderModal(vi.fn());

    expect(screen.getByRole("dialog", { name: "Invite a member" })).toBeInTheDocument();
    expect(screen.getByText("An invitation grants membership only.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Email address" })).toBeInTheDocument();
  });

  it("sends the values, then shows the result and a Close button", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async (): Promise<FormSubmitResult<Values>> => ({
      state: "success",
      message: { title: "Invitation sent", description: "It expires in seven days." },
    }));
    const { onClose } = renderModal(onSubmit);

    await send(user);

    expect(onSubmit).toHaveBeenCalledWith({ email: "a@example.org" });
    expect(await screen.findByText("Invitation sent")).toBeInTheDocument();
    expect(screen.getByText("It expires in seven days.")).toBeInTheDocument();
    expect(screen.getByRole("status").querySelector("svg.tabler-icon-check")).not.toBeNull();
    expect(screen.queryByRole("textbox", { name: "Email address" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes on success without showing the result, when the page says how it went", async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal(
      async () => ({
        state: "success",
        message: { title: "Invitation sent", description: "It expires in seven days." },
      }),
      vi.fn(),
      true,
    );

    await send(user);

    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(screen.queryByText("Invitation sent")).not.toBeInTheDocument();
  });

  it("still shows a partial success when it closes on success", async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal(
      async () => ({
        state: "partial_success",
        message: { title: "Invitation recorded", description: "Its email was not sent." },
      }),
      vi.fn(),
      true,
    );

    await send(user);

    expect(await screen.findByText("Invitation recorded")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows a partial success as a warning, not a plain success", async () => {
    const user = userEvent.setup();
    renderModal(async () => ({
      state: "partial_success",
      message: { title: "Invitation recorded, email not sent" },
    }));

    await send(user);

    expect(await screen.findByText("Invitation recorded, email not sent")).toBeInTheDocument();
    const result = screen.getByRole("status");
    expect(result.querySelector("svg.tabler-icon-alert-triangle")).not.toBeNull();
    expect(result.querySelector("svg.tabler-icon-check")).toBeNull();
  });

  it.each(["success", "partial_success"] as const)(
    "shows a %s as text, not in a card, which is too big for a modal",
    async (state) => {
      const user = userEvent.setup();
      renderModal(async () => ({ state, message: { title: "How it went" } }));

      await send(user);

      const result = await screen.findByRole("status");
      expect(result).toHaveTextContent("How it went");
      expect(screen.queryByTestId("result-message")).not.toBeInTheDocument();
      expect(screen.queryByTestId("state-message")).not.toBeInTheDocument();
    },
  );

  it("names the modal by its title, not by the result's", async () => {
    const user = userEvent.setup();
    renderModal(async () => ({ state: "success", message: { title: "Invitation sent" } }));

    await send(user);
    await screen.findByText("Invitation sent");

    expect(screen.getByRole("dialog", { name: "Invite a member" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Invitation sent" })).toBeNull();
  });

  it("keeps a failure on the form, with the draft", async () => {
    const user = userEvent.setup();
    renderModal(async () => ({
      state: "error",
      message: { title: "Could not invite this member" },
    }));

    await send(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not invite this member.");
    expect(screen.getByRole("textbox", { name: "Email address" })).toHaveValue("a@example.org");
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  });

  it("puts the message under the title, above the fields, and focuses it on every failed press", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    function RequiredField() {
      const { methods } = useFormContext<Values>();

      return (
        <TextField
          label="Email address"
          error={methods.formState.errors.email?.message}
          {...methods.register("email", { required: "Enter an email address." })}
        />
      );
    }

    renderWithMantine(
      <FormModal<Values>
        opened
        onClose={vi.fn()}
        title="Invite a member"
        intro="An invitation grants membership only."
        defaultValues={{ email: "" }}
        onSubmit={onSubmit}
        submitLabel="Send invitation"
      >
        <RequiredField />
      </FormModal>,
    );

    const button = screen.getByRole("button", { name: "Send invitation" });
    await user.click(button);

    const problems = await screen.findByTestId("form-status-narrow");
    const field = screen.getByRole("textbox", { name: "Email address" });
    expect(problems).toHaveTextContent(
      "Please check the highlighted fields. 1 field needs attention.",
    );
    expect(screen.getByText("Enter an email address.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(
      screen
        .getByText("An invitation grants membership only.")
        .compareDocumentPosition(problems) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      problems.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await waitFor(() => expect(problems).toHaveFocus());

    await user.click(button);

    await waitFor(() => expect(screen.getByTestId("form-status-narrow")).toHaveFocus());
  });

  it("cannot be closed by Cancel or Escape while a send is under way", async () => {
    const user = userEvent.setup();
    const pending = deferred<FormSubmitResult<Values>>();
    const { onClose } = renderModal(() => pending.promise);

    await send(user);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.keyboard("{Escape}");

    expect(onClose).not.toHaveBeenCalled();

    await act(async () => pending.resolve({ state: "success", message: { title: "Sent" } }));
    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes on Cancel without first marking an empty required field wrong", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    function RequiredField() {
      const { methods } = useFormContext<Values>();
      const message = methods.formState.errors.email?.message;

      return (
        <TextField
          label="Email address"
          error={message}
          {...methods.register("email", { required: "Enter an email address." })}
        />
      );
    }

    renderWithMantine(
      <FormModal<Values>
        opened
        onClose={onClose}
        title="Invite a member"
        defaultValues={{ email: "" }}
        onSubmit={vi.fn()}
        submitLabel="Send invitation"
      >
        <RequiredField />
      </FormModal>,
    );

    const field = screen.getByRole("textbox", { name: "Email address" });
    await user.click(field);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    // Pressing Cancel never takes the focus from the field, so the field is
    // not checked, and the modal goes without an error flashing up first.
    expect(onClose).toHaveBeenCalledOnce();
    expect(field).toHaveFocus();
    expect(screen.queryByText("Enter an email address.")).not.toBeInTheDocument();
  });

  it("renders nothing while closed", () => {
    renderWithMantine(
      <FormModal<Values>
        opened={false}
        onClose={vi.fn()}
        title="Invite a member"
        defaultValues={{ email: "" }}
        onSubmit={vi.fn()}
        submitLabel="Send invitation"
      >
        <Fields />
      </FormModal>,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
