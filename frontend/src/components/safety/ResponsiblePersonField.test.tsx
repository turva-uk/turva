import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { renderWithMantine } from "@/test/test-utils";
import { SAMPLE_RESPONSIBLE, SAMPLE_RESPONSIBLE_PEOPLE } from "@/test/safetyFile";

import ResponsiblePersonField, {
  LEFT_THE_TEAM,
  NOBODY_TO_NAME,
  RECORDS_RESPONSIBILITY,
  type ResponsiblePersonFieldProps,
} from "./ResponsiblePersonField";

function renderField(props: Partial<ResponsiblePersonFieldProps> = {}) {
  const onChange = vi.fn();
  renderWithMantine(
    <ResponsiblePersonField
      choices={SAMPLE_RESPONSIBLE}
      value="cso@riverbank.example.nhs.uk"
      onChange={onChange}
      {...props}
    />,
  );

  return { onChange, field: screen.getByRole("combobox", { name: "Responsible person" }) };
}

describe("ResponsiblePersonField", () => {
  it("shows the chosen person by name and address", () => {
    const { field } = renderField();

    expect(field).toHaveValue("Dr Anita Patel (cso@riverbank.example.nhs.uk)");
    expect(field).toBeRequired();
    expect(field).toHaveAccessibleDescription(RECORDS_RESPONSIBILITY);
  });

  it("matches the recorded address ignoring case, as the server does", () => {
    const { field } = renderField({ value: "CSO@Riverbank.example.nhs.uk" });

    expect(field).toHaveValue("Dr Anita Patel (cso@riverbank.example.nhs.uk)");
  });

  it("offers only the file's team, and hands back the address chosen", async () => {
    const user = userEvent.setup();
    const { field, onChange } = renderField({ value: "" });

    await user.click(field);
    const options = await screen.findAllByRole("option");

    expect(options.map((option) => option.textContent)).toEqual([
      "Dr Anita Patel (cso@riverbank.example.nhs.uk)",
      "Sam Whitlock (it.lead@riverbank.example.nhs.uk)",
    ]);
    await user.click(options[1] ?? field);
    expect(onChange).toHaveBeenCalledWith("it.lead@riverbank.example.nhs.uk");
  });

  it("narrows the list by a typed name", async () => {
    const user = userEvent.setup();
    const { field } = renderField({ value: "" });

    await user.type(field, "whit");

    expect(await screen.findAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option", { name: /Sam Whitlock/ })).toBeInTheDocument();
  });

  it("keeps a person who has left the team, and marks them in the box", async () => {
    const user = userEvent.setup();
    const { field, onChange } = renderField({ value: "j.okafor@riverbank.example.nhs.uk" });

    expect(field).toHaveValue(`j.okafor@riverbank.example.nhs.uk ${LEFT_THE_TEAM}`);
    expect(field).toHaveAccessibleDescription(RECORDS_RESPONSIBILITY);
    expect(onChange).not.toHaveBeenCalled();

    await user.click(field);
    expect(await screen.findAllByRole("option")).toHaveLength(
      SAMPLE_RESPONSIBLE_PEOPLE.length + 1,
    );
    expect(
      screen.getByRole("option", {
        name: `j.okafor@riverbank.example.nhs.uk ${LEFT_THE_TEAM}`,
      }),
    ).toBeInTheDocument();
  });

  it("shows an account with no name by its address alone", async () => {
    const user = userEvent.setup();
    const { field } = renderField({
      value: "",
      choices: {
        state: "ready",
        people: [{ name: "", email: "no.name@riverbank.example.nhs.uk" }],
      },
    });

    await user.click(field);

    expect(
      await screen.findByRole("option", { name: "no.name@riverbank.example.nhs.uk" }),
    ).toBeVisible();
  });

  it("shows the server's message on the field", () => {
    const { field } = renderField({
      error: "Choose someone on this file's clinical safety team.",
    });

    expect(field).toHaveAccessibleDescription(
      /Choose someone on this file's clinical safety team\./,
    );
  });

  it("waits while the team loads, without saying anyone has left", () => {
    const { field } = renderField({
      choices: { state: "loading" },
      value: "j.okafor@riverbank.example.nhs.uk",
    });

    expect(field).toBeDisabled();
    expect(field).toHaveValue("j.okafor@riverbank.example.nhs.uk");
  });

  it("says why the team could not load, rather than offering an empty list", () => {
    const { field } = renderField({
      choices: { state: "failed", message: "Could not reach Turva." },
    });

    expect(field).toBeDisabled();
    expect(field).toHaveAccessibleDescription(/Could not reach Turva\./);
  });

  it("says when the file may name nobody", () => {
    const { field } = renderField({ choices: { state: "ready", people: [] }, value: "" });

    expect(field).toHaveAccessibleDescription(new RegExp(NOBODY_TO_NAME));
  });

  it("cannot be changed when read only", () => {
    const { field } = renderField({ readOnly: true });

    expect(field).not.toBeDisabled();
    expect(field).toHaveAttribute("aria-readonly", "true");
  });
});
