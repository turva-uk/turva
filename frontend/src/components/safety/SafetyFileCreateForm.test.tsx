/**
 * SafetyFileCreateForm tests: the organisation is chosen from the person's
 * current CSO appointments, the opened appointment and a reason go with it,
 * and a failed or empty list says why nothing can be chosen.
 */

import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { FormSubmitResult } from "@/components/form/Form";
import type { SafetyFileInput } from "@/lib/safety";
import {
  SAMPLE_APPOINTED_ORGANISATION,
  SAMPLE_CREATION_ORGANISATIONS,
  SAMPLE_UNAPPOINTED_ORGANISATION,
} from "@/test/safetyFile";
import { renderWithRouter } from "@/test/test-utils";
import SafetyFileCreateForm, { type CreationOrganisations } from "./SafetyFileCreateForm";

function renderForm(organisations: Partial<CreationOrganisations> = {}) {
  const onSubmit = vi.fn(async (): Promise<FormSubmitResult<SafetyFileInput>> => ({
    state: "success",
    message: { title: "Safety file created" },
  }));
  renderWithRouter(
    <SafetyFileCreateForm
      organisations={{
        data: SAMPLE_CREATION_ORGANISATIONS,
        loading: false,
        error: null,
        ...organisations,
      }}
      recordedName="Dr Anita Patel"
      onSubmit={onSubmit}
      onSuccess={vi.fn()}
      onCancel={vi.fn()}
    />,
    { routePath: "/" },
  );

  return { onSubmit, actor: userEvent.setup() };
}

describe("SafetyFileCreateForm", () => {
  it("offers only the organisations with a current CSO appointment, with nothing chosen", async () => {
    const { actor } = renderForm();
    const organisation = screen.getByRole("combobox", { name: "Organisation" });

    expect(organisation).toHaveValue("");
    await actor.click(organisation);

    expect(
      await screen.findByRole("option", { name: "Riverbank Health Federation" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Hillside Fictional Practice" })).toBeNull();
  });

  it("never offers an organisation the person is not a member of", async () => {
    const { actor } = renderForm({
      data: [
        ...SAMPLE_CREATION_ORGANISATIONS,
        {
          id: "meadow-lane",
          name: "Meadow Lane Fictional Surgery",
          standards: ["DCB0160"],
          activated: false,
          membership: null,
          administrator_invitation: null,
        },
      ],
    });

    await actor.click(screen.getByRole("combobox", { name: "Organisation" }));

    expect(
      await screen.findByRole("option", { name: "Riverbank Health Federation" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Meadow Lane Fictional Surgery" })).toBeNull();
  });

  it("tells two organisations with the same name apart", async () => {
    const first = SAMPLE_APPOINTED_ORGANISATION;
    const twin = { ...first, id: "f0e1d2c3-0000-4000-8000-000000000009" };
    const { actor } = renderForm({ data: [first, twin] });

    await actor.click(screen.getByRole("combobox", { name: "Organisation" }));

    expect(
      await screen.findByRole("option", { name: `${first.name} (${first.id.slice(0, 8)})` }),
    ).toBeInTheDocument();
    expect(screen.getByRole("option", { name: `${twin.name} (f0e1d2c3)` })).toBeInTheDocument();
  });

  it("sends the chosen organisation's appointment and the reason", async () => {
    const { actor, onSubmit } = renderForm();
    await actor.type(screen.getByRole("textbox", { name: "System name" }), "Demo");
    await actor.click(screen.getByRole("combobox", { name: "Organisation" }));
    await actor.click(
      await screen.findByRole("option", { name: "Riverbank Health Federation" }),
    );
    await actor.type(
      screen.getByRole("textbox", { name: "Reason for this team decision" }),
      "The deploying organisation's CSO is accountable.",
    );
    await actor.type(
      screen.getByRole("textbox", { name: "Intended use" }),
      "Fictional remote monitoring.",
    );
    await actor.click(screen.getByRole("button", { name: "Create safety file" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]).toEqual([
      {
        name: "Demo",
        standard: "DCB0160",
        organisation_id: SAMPLE_APPOINTED_ORGANISATION.id,
        expected_appointment: SAMPLE_APPOINTED_ORGANISATION.membership.appointment_id,
        reason: "The deploying organisation's CSO is accountable.",
        intended_use: "Fictional remote monitoring.",
      },
    ]);
  });

  it("says the file becomes theirs and cannot move", () => {
    renderForm();

    expect(
      screen.getByText(
        "Turva does not move a safety file between organisations. You become its accountable CSO, and can add colleagues on its clinical safety team page.",
      ),
    ).toBeInTheDocument();
  });

  it("says so beside the field when the organisations cannot be read", () => {
    renderForm({ data: null, error: "The server did not answer." });

    expect(
      screen.getByText(
        "Could not load your organisations. The server did not answer. Reload the page to try again.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Organisation" })).toBeDisabled();
  });

  it("says so when no organisation can be chosen", () => {
    renderForm({ data: [SAMPLE_UNAPPOINTED_ORGANISATION] });

    expect(
      screen.getByText(
        "You do not hold a current CSO appointment in any organisation, so you cannot create a safety file. Reload the page.",
      ),
    ).toBeInTheDocument();
  });

  it("says it is loading while the organisations are read", () => {
    renderForm({ data: null, loading: true });

    const organisation = screen.getByRole("combobox", { name: "Organisation" });
    expect(organisation).toBeDisabled();
    expect(organisation).toHaveAttribute("placeholder", "Loading your organisations…");
  });
});
