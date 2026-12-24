/**
 * MitigationDetail Component Tests
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { expectHoverHint, renderWithMantine, renderWithRouter } from "@/test/test-utils";
import {
  FLAGGING_MITIGATION,
  NO_NARRATIVE_READING,
  REFUSED_NARRATIVE_READING,
  RICH_NARRATIVE_READING,
  SAMPLE_HAZARDS,
} from "@/test/safetyFile";

import MitigationDetail from "./MitigationDetail";

describe("MitigationDetail", () => {
  it.each([
    ["Status:", "Implemented"],
    ["Control type:", "technical"],
    ["Responsible person:", FLAGGING_MITIGATION.owner],
    ["Created:", "18 Feb 2026"],
    ["Updated:", "2 Mar 2026"],
  ])("shows %s on its own line, with its value", (label, value) => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    // Each label and its value share one row, apart from the others.
    expect(screen.getByText(label).parentElement).toHaveTextContent(
      new RegExp(`^${label}\\s*${value}$`),
    );
  });

  it("lists the responsible person second and the control type third", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
        version="2"
      />,
    );

    const labels = screen
      .getAllByText(/^(Status|Responsible person|Control type|Version|Created|Updated):$/)
      .map((label) => label.textContent);

    expect(labels).toEqual([
      "Status:",
      "Responsible person:",
      "Control type:",
      "Version:",
      "Created:",
      "Updated:",
    ]);
  });

  it("says when the status, control type or responsible person is not recorded", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={{ ...FLAGGING_MITIGATION, status: "", control_type: "", owner: "" }}
        hazards={[]}
      />,
    );

    for (const label of ["Status:", "Control type:", "Responsible person:"]) {
      expect(screen.getByText(label).parentElement).toHaveTextContent("Not recorded");
    }
  });

  it("names the hazards withheld from a member, without calling them missing", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={[]}
        hazardsWithheld
      />,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(
      screen.getByText(`Recorded against ${FLAGGING_MITIGATION.hazards.join(", ")}.`),
    ).toBeInTheDocument();
    expect(screen.queryByText(/the hazards are not shown/)).not.toBeInTheDocument();
  });

  it("shows the recorded evidence", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    expect(screen.getByText(FLAGGING_MITIGATION.evidence)).toBeInTheDocument();
  });

  it("can name the evidence section for a member, with a line saying what it is", () => {
    const note = "What the safety file holds for MIT-001 now.";
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={[]}
        hazardsWithheld
        evidenceHeading="Evidence on record"
        evidenceNote={note}
      />,
    );

    expect(screen.getByRole("heading", { name: "Evidence on record" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Implementation and verification evidence" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByText(FLAGGING_MITIGATION.evidence)).toBeInTheDocument();
  });

  it("says a proposed control without evidence is not evidence of risk reduction", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={{ ...FLAGGING_MITIGATION, status: "proposed", evidence: "" }}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    expect(
      screen.getByText(/A proposed control is not evidence of risk reduction\./),
    ).toBeInTheDocument();
  });

  it("shows the responsible person's name with their address when it is known", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
        ownerName="Joseph Okafor"
      />,
    );

    expect(
      screen.getByText(`Joseph Okafor (${FLAGGING_MITIGATION.owner})`),
    ).toBeInTheDocument();
  });

  it("shows the version and short reference, in full on hover, only when given", async () => {
    const reference = "c".repeat(40);
    const { unmount } = renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
        version="3"
        reference={reference}
      />,
    );

    const line = screen.getByText("Version:").closest(".mantine-Group-root");
    expect(line).toHaveTextContent(/^Version:\s*3, reference c{8}$/);
    expect(line?.querySelector("code")).toBeNull();
    await expectHoverHint(screen.getByText("cccccccc"), `Saved version ${reference}`);
    unmount();

    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
      />,
    );
    expect(screen.queryByText("Version:")).not.toBeInTheDocument();
  });

  it("draws the narrative from the server's reading, not from its Markdown", () => {
    renderWithRouter(
      <MitigationDetail
        narrative={RICH_NARRATIVE_READING}
        slug="bp-at-home"
        // The Markdown says something else: the page must draw the reading.
        mitigation={{ ...FLAGGING_MITIGATION, body: "## Not drawn\n\nOnly the reading is." }}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    const narrative = screen.getByRole("region", { name: "Recorded narrative" });
    expect(within(narrative).getByText("Check the threshold").tagName).toBe("LI");
    expect(
      within(narrative).getByRole("link", { name: "risk management plan" }),
    ).toHaveAttribute("href", "/safety-files/bp-at-home/documents/risk-management-plan/");
    expect(
      within(narrative).getByRole("complementary", { name: "Fictional check" }),
    ).toBeVisible();
    expect(within(narrative).getByText(/This narrative contains 1 item/)).toBeInTheDocument();
    expect(screen.queryByText("Not drawn")).toBeNull();
  });

  it("shows formatting Turva cannot draw as read-only text, never as HTML", () => {
    renderWithRouter(
      <MitigationDetail
        narrative={REFUSED_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    expect(screen.getByText("Formatted view unavailable")).toBeInTheDocument();
    expect(screen.getByText(/<div style="color: red">/)).toBeInTheDocument();
    expect(document.querySelector('[style*="red"]')).toBeNull();
  });

  it("shows no narrative section when there is no narrative", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    expect(screen.queryByRole("heading", { name: "Recorded narrative" })).toBeNull();
  });

  it("shows only the linked hazards, in a table", () => {
    const hazard = SAMPLE_HAZARDS.find(({ id }) => id === "HAZ-001")!;
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    const table = screen.getByRole("table", { name: "Hazards this mitigation addresses" });
    expect(within(table).getByText("HAZ-001")).toBeInTheDocument();
    expect(within(table).getByText(hazard.title)).toBeInTheDocument();
    expect(within(table).getByText(hazard.status, { exact: false })).toBeInTheDocument();
    expect(within(table).getByText(hazard.owner)).toBeInTheDocument();
    expect(within(table).queryByText("HAZ-002")).not.toBeInTheDocument();
  });

  it("opens a linked hazard from its row, by mouse or keyboard", async () => {
    const user = userEvent.setup();
    const hazard = SAMPLE_HAZARDS.find(({ id }) => id === "HAZ-001")!;
    const select = vi.fn();
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
        onSelectHazard={select}
      />,
    );

    await user.click(screen.getByText(hazard.title));
    expect(select).toHaveBeenLastCalledWith(hazard);

    screen.getByRole("button", { name: "HAZ-001" }).focus();
    await user.keyboard("{Enter}");
    expect(select).toHaveBeenCalledTimes(2);
  });

  it("says when a linked hazard's details were not supplied", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={{ ...FLAGGING_MITIGATION, hazards: ["HAZ-001", "HAZ-099"] }}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "HAZ-099 is recorded against this mitigation, but its details were not supplied.",
    );
  });

  it("never says none are recorded when every linked hazard is unavailable", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={{ ...FLAGGING_MITIGATION, hazards: ["HAZ-099"] }}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("HAZ-099");
    expect(screen.queryByText("No linked hazards recorded.")).not.toBeInTheDocument();
  });

  it("says when nothing is linked", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={{ ...FLAGGING_MITIGATION, hazards: [] }}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    expect(screen.getByText("No linked hazards recorded.")).toBeInTheDocument();
  });

  it("does not end with a reminder of how Turva works", () => {
    // The CSO decided on 22 December 2026 that the page says what it is for,
    // so the reminder that status and links never change a risk assessment
    // is gone. The rule itself is unchanged: a risk level is always derived.
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
      />,
    );

    expect(screen.queryByText(/never change a risk assessment/)).not.toBeInTheDocument();
    expect(screen.queryByText(/not certification by Turva/)).not.toBeInTheDocument();
  });

  it("can leave the title to the page header", () => {
    renderWithMantine(
      <MitigationDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        mitigation={FLAGGING_MITIGATION}
        hazards={SAMPLE_HAZARDS}
        showTitle={false}
      />,
    );

    expect(
      screen.queryByRole("heading", { name: `MIT-001: ${FLAGGING_MITIGATION.title}` }),
    ).not.toBeInTheDocument();
  });
});
