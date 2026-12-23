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
  UNASSESSED_HAZARD,
  NO_NARRATIVE_READING,
  RICH_NARRATIVE_READING,
  SAMPLE_NARRATIVE_READING,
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
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
        options={SAMPLE_HAZARD_OPTIONS}
      />,
    );
    const initial = screen.getByRole("group", { name: "Initial hazard scores" });
    const residual = screen.getByRole("group", { name: "Residual hazard scores" });

    // Severity is unchanged by mitigation, so it reads the same twice.
    for (const card of [initial, residual]) {
      expect(within(card).getByTestId("hazard-score-severity")).toHaveTextContent(
        /^Severity:\s*4\s*Major$/,
      );
    }
    expect(within(initial).getByTestId("hazard-score-likelihood")).toHaveTextContent(
      /^Likelihood:\s*3\s*Medium$/,
    );
    expect(within(residual).getByTestId("hazard-score-likelihood")).toHaveTextContent(
      /^Likelihood:\s*1\s*Very low$/,
    );
    expect(screen.getByRole("img", { name: /^Risk level 3, Undesirable/ })).toHaveTextContent(
      /^3\s*Undesirable$/,
    );
  });

  it("shows each score as its number without the options", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    const initial = screen.getByRole("group", { name: "Initial hazard scores" });

    expect(within(initial).getByTestId("hazard-score-severity")).toHaveTextContent(
      /^Severity:\s*4$/,
    );
    expect(within(initial).getByTestId("hazard-score-likelihood")).toHaveTextContent(
      /^Likelihood:\s*3$/,
    );
  });

  it("lists the mitigations it relies on as a table", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    const table = screen.getByRole("table", { name: "Mitigations this hazard relies on" });
    expect(within(table).getByText("MIT-001")).toBeInTheDocument();
    expect(within(table).getByText(/Same-day automated flagging/)).toBeInTheDocument();
  });

  it("shows the status as a badge and the responsible person on its own line", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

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
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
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
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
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

    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );
    expect(screen.queryByText("Version:")).not.toBeInTheDocument();
  });

  it("labels when the hazard was created and last updated, each on its own line", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    expect(screen.getByText("Created:").closest(".mantine-Group-root")).toHaveTextContent(
      /^Created:\s*\d{1,2} \w{3} \d{4}$/,
    );
    expect(screen.getByText("Updated:").closest(".mantine-Group-root")).toHaveTextContent(
      /^Updated:\s*\d{1,2} \w{3} \d{4}$/,
    );
  });

  it("gives each description, the justification, the mitigations and the narrative a heading", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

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

  it("says the residual is not yet assessed, and that it blocks go-live (layout rule 14)", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={UNASSESSED_HAZARD}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    expect(screen.getByText("Residual risk not yet assessed")).toBeInTheDocument();
    expect(
      screen.getByText(
        /^Not yet assessed\. Score it once this hazard's mitigations are in place/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/derived residual risk level is/)).not.toBeInTheDocument();
  });

  it("warns when the residual level blocks go-live", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={BLOCKING}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );
    expect(screen.getByText("Residual risk requires elimination")).toBeInTheDocument();
    expect(
      screen.getByText(
        `The derived residual risk level is ${BLOCKING.residual?.risk_level}. A closed or transferred status does not by itself reduce that assessment.`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("No linked mitigations recorded.")).toBeInTheDocument();
  });

  it("does not warn for a hazard reduced to an acceptable level", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );
    expect(screen.queryByText("Residual risk requires elimination")).not.toBeInTheDocument();
    expect(screen.queryByText("Residual risk higher than initial")).toBeNull();
  });

  it("says when its CSO judged the residual risk higher than the initial one", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={RAISED_HAZARD}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    expect(screen.getByText("Residual risk higher than initial")).toBeInTheDocument();
    expect(screen.getByText(RAISED_HAZARD.justification)).toBeInTheDocument();
  });

  it("puts the higher residual warning at the top, before the hazard's details and scores", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={RAISED_HAZARD}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    const warning = screen.getByText("Residual risk higher than initial");
    const cause = screen.getByRole("heading", { name: "Cause" });
    const scores = screen.getByRole("group", { name: "Initial hazard scores" });

    expect(warning.compareDocumentPosition(cause)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(warning.compareDocumentPosition(scores)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("puts the higher residual warning straight after the go-live warning when both apply", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={{ ...RAISED_HAZARD, requires_elimination: true }}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    const goLive = screen.getByText("Residual risk requires elimination");
    const raised = screen.getByText("Residual risk higher than initial");
    const cause = screen.getByRole("heading", { name: "Cause" });

    expect(goLive.compareDocumentPosition(raised)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(raised.compareDocumentPosition(cause)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("renders the recorded narrative's Markdown rather than showing its source", async () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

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
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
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

  describe("the card for a first mitigation", () => {
    const card = <button type="button">Record the first mitigation</button>;
    const icon = <button type="button">Record a mitigation for this hazard</button>;

    it("takes the place of the table and the action when no mitigation is recorded", () => {
      renderWithRouter(
        <HazardDetail
          hazard={RAISED_HAZARD}
          mitigations={SAMPLE_MITIGATIONS}
          narrative={SAMPLE_NARRATIVE_READING}
          slug="bp-at-home"
          mitigationAction={icon}
          mitigationEmptyAction={card}
        />,
      );

      expect(
        screen.getByRole("button", { name: "Record the first mitigation" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Record a mitigation for this hazard" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText("No linked mitigations recorded.")).not.toBeInTheDocument();
    });

    it("is not shown once a mitigation is linked", () => {
      renderWithRouter(
        <HazardDetail
          hazard={REDUCED}
          mitigations={SAMPLE_MITIGATIONS}
          narrative={SAMPLE_NARRATIVE_READING}
          slug="bp-at-home"
          mitigationAction={icon}
          mitigationEmptyAction={card}
        />,
      );

      expect(
        screen.queryByRole("button", { name: "Record the first mitigation" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Record a mitigation for this hazard" }),
      ).toBeInTheDocument();
    });

    it("is not shown when a recorded mitigation's details were not supplied", () => {
      renderWithRouter(
        <HazardDetail
          hazard={REDUCED}
          mitigations={[]}
          narrative={SAMPLE_NARRATIVE_READING}
          slug="bp-at-home"
          mitigationAction={icon}
          mitigationEmptyAction={card}
        />,
      );

      expect(screen.getByRole("alert")).toHaveTextContent("Linked mitigation unavailable");
      // The one recorded is named, and no empty table says there are none.
      expect(screen.getByText("Not available: MIT-001.")).toBeInTheDocument();
      expect(screen.queryByText("No linked mitigations recorded.")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("table", { name: "Mitigations this hazard relies on" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Record the first mitigation" }),
      ).not.toBeInTheDocument();
    });
  });

  it("leaves the title to the page header when asked", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
        showTitle={false}
      />,
    );

    expect(
      screen.queryByRole("heading", { name: `${REDUCED.id}: ${REDUCED.title}` }),
    ).not.toBeInTheDocument();
  });

  it("uses the page's words for the effect and the justification", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    expect(screen.getByText("Effect on the care pathway")).toBeInTheDocument();
    expect(screen.getByText("Risk justification")).toBeInTheDocument();
  });

  it("names the supplier's rows it came from, and opens one", async () => {
    const onSelectSource = vi.fn();
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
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
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    expect(screen.queryByRole("region", { name: "From a supplier's document" })).toBeNull();
  });

  it("draws the narrative from the server's reading: a list, a link and a callout", () => {
    renderWithRouter(
      <HazardDetail
        narrative={RICH_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    const narrative = screen.getByRole("region", { name: "Recorded narrative" });
    expect(
      within(narrative)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Check the threshold", "Replay the pilot"]);
    expect(
      within(narrative).getByRole("link", { name: "risk management plan" }),
    ).toHaveAttribute("href", "/safety-files/bp-at-home/documents/risk-management-plan/");
    expect(
      within(narrative).getByRole("complementary", { name: "Fictional check" }),
    ).toBeVisible();
  });

  it("says beside the narrative what it leaves out, and marks where", () => {
    renderWithRouter(
      <HazardDetail
        narrative={RICH_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    const narrative = screen.getByRole("region", { name: "Recorded narrative" });
    expect(within(narrative).getByText("Some content is not shown")).toBeInTheDocument();
    expect(within(narrative).getByText(/This narrative contains 1 item/)).toBeInTheDocument();
    expect(within(narrative).getByRole("note")).toHaveTextContent(
      "[Not shown: An image (A fictional chart).]",
    );
  });

  it("draws the reading, not the hazard's own Markdown", () => {
    renderWithMantine(
      <HazardDetail
        narrative={SAMPLE_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={{ ...REDUCED, body: "## Not drawn" }}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    expect(screen.getByRole("heading", { name: "Notes" })).toBeInTheDocument();
    expect(screen.queryByText("Not drawn")).toBeNull();
  });

  it("shows no narrative section when there is no narrative", () => {
    renderWithMantine(
      <HazardDetail
        narrative={NO_NARRATIVE_READING}
        slug="bp-at-home"
        hazard={REDUCED}
        mitigations={SAMPLE_MITIGATIONS}
      />,
    );

    expect(screen.queryByRole("heading", { name: "Recorded narrative" })).toBeNull();
  });
});
