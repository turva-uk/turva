/**
 * HazardDetail Component Tests
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { renderWithMantine, renderWithRouter } from "@/test/test-utils";
import {
  PROMOTED_HAZARD,
  BLOCKING_HAZARD,
  MITIGATED_HAZARD,
  RAISED_HAZARD,
  SAMPLE_HAZARD_OPTIONS,
  SAMPLE_MITIGATIONS,
} from "@/test/safetyFile";

import HazardDetail from "./HazardDetail";

/** Reduced to an acceptable level. */
const REDUCED = MITIGATED_HAZARD;
/** Its residual level blocks go-live. */
const BLOCKING = BLOCKING_HAZARD;

describe("HazardDetail", () => {
  it("spells out both assessments, in the options' words, and the levels the server gave", () => {
    renderWithMantine(
      <HazardDetail
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
        options={SAMPLE_HAZARD_OPTIONS}
      />,
    );
    // Severity is unchanged by mitigation, so it reads the same twice.
    expect(screen.getAllByText("Severity: 4 - Major")).toHaveLength(2);
    expect(screen.getByText("Likelihood: 3 - Medium")).toBeInTheDocument();
    expect(screen.getByText("Likelihood: 1 - Very low")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /^Risk level 4, Mandatory elimination/ }),
    ).toHaveTextContent(/^4\s*Mandatory elimination$/);
  });

  it("shows each score as its number without the options", () => {
    renderWithMantine(<HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} />);

    expect(screen.getAllByText("Severity: 4")).toHaveLength(2);
    expect(screen.getByText("Likelihood: 3")).toBeInTheDocument();
  });

  it("lists the mitigations it relies on as a table", () => {
    renderWithMantine(<HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} />);

    const table = screen.getByRole("table", { name: "Mitigations this hazard relies on" });
    expect(within(table).getByText("MIT-001")).toBeInTheDocument();
    expect(within(table).getByText(/Same-day automated flagging/)).toBeInTheDocument();
  });

  it("shows the status as a badge and the responsible person on its own line", () => {
    renderWithMantine(<HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} />);

    const badge = screen.getByText("Open").closest<HTMLElement>(".mantine-Badge-root");
    expect(badge).not.toBeNull();
    expect(badge?.closest(".mantine-Group-root")).toHaveTextContent(/^Status:\s*Open$/);
    expect(screen.getByText(REDUCED.owner).closest(".mantine-Group-root")).toHaveTextContent(
      `Responsible person:${REDUCED.owner}`,
    );
  });

  it("names the responsible person, with their address in brackets, when it is known", () => {
    renderWithMantine(
      <HazardDetail
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
        ownerName="Anita Patel"
      />,
    );

    expect(screen.getByText(`Anita Patel (${REDUCED.owner})`)).toBeInTheDocument();
  });

  it("shows the version with its short reference, and leaves it out when not given", () => {
    const { unmount } = renderWithMantine(
      <HazardDetail
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
        version="3"
        reference={"c".repeat(40)}
      />,
    );
    expect(screen.getByText("Version:").closest(".mantine-Group-root")).toHaveTextContent(
      /^Version:\s*3, reference c{8}$/,
    );
    unmount();

    renderWithMantine(<HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} />);
    expect(screen.queryByText("Version:")).not.toBeInTheDocument();
  });

  it("labels when the hazard was created and last updated, each on its own line", () => {
    renderWithMantine(<HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} />);

    expect(screen.getByText("Created:").closest(".mantine-Group-root")).toHaveTextContent(
      /^Created:\s*\d{1,2} \w{3} \d{4}$/,
    );
    expect(screen.getByText("Updated:").closest(".mantine-Group-root")).toHaveTextContent(
      /^Updated:\s*\d{1,2} \w{3} \d{4}$/,
    );
  });

  it("gives each description, the justification, the mitigations and the narrative a heading", () => {
    renderWithMantine(<HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} />);

    for (const name of [
      "Cause",
      "Effect on the care pathway",
      "Potential harm",
      "Risk justification",
      "Linked mitigations",
      "Recorded narrative",
    ]) {
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    }
  });

  it("warns when the residual level blocks go-live", () => {
    renderWithMantine(<HazardDetail hazard={BLOCKING} mitigations={SAMPLE_MITIGATIONS} />);
    expect(screen.getByText("Residual risk requires elimination")).toBeInTheDocument();
    expect(
      screen.getByText(
        `The derived residual risk level is ${BLOCKING.residual.risk_level}. A closed or transferred status does not by itself reduce that assessment.`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("No linked mitigations recorded.")).toBeInTheDocument();
  });

  it("does not warn for a hazard reduced to an acceptable level", () => {
    renderWithMantine(<HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} />);
    expect(screen.queryByText("Residual risk requires elimination")).not.toBeInTheDocument();
    expect(screen.queryByText("Residual risk higher than initial")).toBeNull();
  });

  it("says when its CSO judged the residual risk higher than the initial one", () => {
    renderWithMantine(<HazardDetail hazard={RAISED_HAZARD} mitigations={SAMPLE_MITIGATIONS} />);

    expect(screen.getByText("Residual risk higher than initial")).toBeInTheDocument();
    expect(screen.getByText(RAISED_HAZARD.justification)).toBeInTheDocument();
  });

  it("renders the recorded narrative's Markdown rather than showing its source", async () => {
    renderWithMantine(<HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} />);

    const narrative = screen.getByRole("region", { name: "Recorded narrative" });
    expect(
      await within(narrative).findByRole("heading", { name: "Notes" }),
    ).toBeInTheDocument();
    expect(within(narrative).queryByText(/^## Notes/)).not.toBeInTheDocument();
    expect(
      within(narrative).getByText(/Identified during the pathway walkthrough/),
    ).toBeVisible();
  });

  it("opens a mitigation when its row is chosen, and shows the action given", async () => {
    const select = vi.fn();
    renderWithRouter(
      <HazardDetail
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
        onSelectMitigation={select}
        mitigationAction={<button type="button">Record a mitigation for this hazard</button>}
      />,
    );

    await userEvent.setup().click(screen.getByText("technical"));

    expect(select).toHaveBeenCalledWith(expect.objectContaining({ id: "MIT-001" }));
    expect(
      screen.getByRole("button", { name: "Record a mitigation for this hazard" }),
    ).toBeInTheDocument();
  });

  it("leaves the title to the page header when asked", () => {
    renderWithMantine(
      <HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} showTitle={false} />,
    );

    expect(
      screen.queryByRole("heading", { name: `${REDUCED.id}: ${REDUCED.title}` }),
    ).not.toBeInTheDocument();
  });

  it("uses the page's words for the effect and the justification", () => {
    renderWithMantine(<HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} />);

    expect(screen.getByText("Effect on the care pathway")).toBeInTheDocument();
    expect(screen.getByText("Risk justification")).toBeInTheDocument();
  });

  it("names the supplier's rows it came from, and opens one", async () => {
    const onSelectSource = vi.fn();
    renderWithMantine(
      <HazardDetail
        hazard={PROMOTED_HAZARD}
        mitigations={SAMPLE_MITIGATIONS}
        onSelectSource={onSelectSource}
      />,
    );

    const table = screen.getByRole("table", { name: "Supplier items this hazard covers" });
    expect(
      within(table).getByRole("row", { name: /SRC-001\/EXT-001\/C-001 dGC-49/ }),
    ).toBeVisible();
    await userEvent.click(within(table).getByText("SRC-001/EXT-001/C-001"));
    expect(onSelectSource).toHaveBeenCalledWith(PROMOTED_HAZARD.source?.[0]);
    // The reference's three parts are spelled out, for a reader who never saw the reading.
    expect(
      within(screen.getByRole("region", { name: "From a supplier's document" })).getByText(
        "The supplier document (SRC), the reading of it (EXT) and the row (C) this hazard came from.",
      ),
    ).toBeVisible();
  });

  it("has no supplier section for a hazard written in Turva", () => {
    renderWithMantine(<HazardDetail hazard={REDUCED} mitigations={SAMPLE_MITIGATIONS} />);

    expect(screen.queryByRole("region", { name: "From a supplier's document" })).toBeNull();
  });
});
