/**
 * SafetyCaseTable Component Tests
 */

import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expectHoverHint, renderWithRouter } from "@/test/test-utils";
import SafetyCaseTable from "./SafetyCaseTable";
import { SAMPLE_FILE, SAMPLE_FILES, SAMPLE_UNAVAILABLE_FILE } from "@/test/safetyFile";

describe("SafetyCaseTable", () => {
  it("lists every file in the order given", () => {
    renderWithRouter(<SafetyCaseTable cases={SAMPLE_FILES} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("BP@Home remote blood pressure monitoring");
    expect(rows[1]).toHaveTextContent("Digital growth charts");
  });

  it("shows the organisation, standard, visibility and date made", async () => {
    const [, growthCharts] = SAMPLE_FILES;
    if (!growthCharts) throw new Error("No second sample file");
    renderWithRouter(<SafetyCaseTable cases={[growthCharts]} />);
    expect(screen.getByText("Riverbank Health Federation")).toBeInTheDocument();
    expect(screen.getByText("DCB0160")).toBeInTheDocument();
    expect(screen.getByText("Public")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Created/ })).toBeInTheDocument();
    const created = screen.getByText("1 Mar 2026");
    expect(created).toHaveAttribute("datetime", growthCharts.created_at);
    expect(screen.queryByText(/Invalid date/i)).not.toBeInTheDocument();
    await expectHoverHint(created, growthCharts.created_at);
  });

  it("marks a file under an NDA beside its name, and no other", () => {
    renderWithRouter(
      <SafetyCaseTable
        cases={[{ ...SAMPLE_FILE, under_nda: true }, ...SAMPLE_FILES.slice(1)]}
      />,
    );

    expect(screen.getAllByText("Under NDA: not shareable")).toHaveLength(1);
  });

  it("marks an unavailable file, with nothing known beyond its name and organisation", () => {
    renderWithRouter(<SafetyCaseTable cases={[SAMPLE_UNAVAILABLE_FILE]} />);
    const row = screen.getAllByRole("row")[1];

    expect(row).toHaveTextContent("Community pharmacy referrals");
    expect(row).toHaveTextContent("Unavailable");
    expect(row).toHaveTextContent("Riverbank Health Federation");
    expect(screen.getAllByText("Not known")).toHaveLength(3);
    expect(screen.queryByText(/Invalid date/i)).not.toBeInTheDocument();
  });

  it("cannot open an unavailable file, and opens the others", async () => {
    const onSelect = vi.fn();
    renderWithRouter(
      <SafetyCaseTable
        cases={[SAMPLE_UNAVAILABLE_FILE, ...SAMPLE_FILES]}
        onSelect={onSelect}
      />,
    );

    const unavailable = screen.getByText("Community pharmacy referrals");
    await userEvent.click(unavailable);

    expect(onSelect).not.toHaveBeenCalled();
    // No pointer says it is not a way in, as the other rows' pointer says they are.
    expect(unavailable.closest("tr")).not.toHaveStyle({ cursor: "pointer" });
    expect(screen.getByText("Digital growth charts").closest("tr")).toHaveStyle({
      cursor: "pointer",
    });
    expect(
      screen.queryByRole("button", { name: /Community pharmacy referrals/ }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Digital growth charts" }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(SAMPLE_FILES[1]);
  });

  it("has no status column, which Turva's files do not carry yet", () => {
    renderWithRouter(<SafetyCaseTable cases={SAMPLE_FILES} />);
    expect(screen.queryByRole("columnheader", { name: /Status/ })).not.toBeInTheDocument();
  });

  it("formats the creation instant in UTC, not its source date substring", () => {
    const file = { ...SAMPLE_FILES[0]!, created_at: "2026-03-01T00:30:00+02:00" };
    renderWithRouter(<SafetyCaseTable cases={[file]} />);
    expect(screen.getByRole("columnheader", { name: "Created" })).toBeInTheDocument();
    expect(screen.getByText("28 Feb 2026")).toHaveAttribute("datetime", file.created_at);
  });

  it("says so when there are none", () => {
    renderWithRouter(<SafetyCaseTable cases={[]} />);
    expect(screen.getByText("No safety files yet")).toBeInTheDocument();
  });

  it("reports the file chosen", async () => {
    const onSelect = vi.fn();
    renderWithRouter(<SafetyCaseTable cases={SAMPLE_FILES} onSelect={onSelect} />);
    await userEvent.click(screen.getByText("Digital growth charts"));
    expect(onSelect).toHaveBeenCalledWith(SAMPLE_FILES[1]);
  });

  it("shows the action given in the row above the table", () => {
    renderWithRouter(
      <SafetyCaseTable
        cases={SAMPLE_FILES}
        action={<button type="button">Add safety file</button>}
      />,
    );
    expect(screen.getByRole("button", { name: "Add safety file" })).toBeInTheDocument();
  });

  it("narrows the rows to the visibility chosen in the filter", async () => {
    const user = userEvent.setup();
    renderWithRouter(<SafetyCaseTable cases={SAMPLE_FILES} />);

    await user.click(screen.getByRole("button", { name: "Filter safety files" }));
    await user.click(screen.getByLabelText("Filter safety files", { selector: "input" }));
    await user.click(await screen.findByRole("option", { name: "Public" }));

    expect(screen.getByText("Digital growth charts")).toBeInTheDocument();
    expect(
      screen.queryByText("BP@Home remote blood pressure monitoring"),
    ).not.toBeInTheDocument();
  });

  it("offers each standard the files hold as a filter", async () => {
    const user = userEvent.setup();
    renderWithRouter(<SafetyCaseTable cases={SAMPLE_FILES} />);

    await user.click(screen.getByRole("button", { name: "Filter safety files" }));
    await user.click(screen.getByLabelText("Filter safety files", { selector: "input" }));

    expect(await screen.findByRole("option", { name: "DCB0160" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "DCB0129" })).not.toBeInTheDocument();
  });

  it("sorts the rows by a column heading", async () => {
    const user = userEvent.setup();
    renderWithRouter(<SafetyCaseTable cases={SAMPLE_FILES} />);

    await user.click(screen.getByRole("button", { name: "Sort by System" }));
    await user.click(screen.getByRole("button", { name: "Sort by System" }));

    const rows = screen.getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("Digital growth charts");
    expect(rows[1]).toHaveTextContent("BP@Home remote blood pressure monitoring");
  });

  it("narrows the rows to a search", async () => {
    renderWithRouter(<SafetyCaseTable cases={SAMPLE_FILES} />);
    await userEvent.click(screen.getByLabelText("Open search"));
    await userEvent.type(screen.getByLabelText("Search"), "growth");
    expect(screen.getByText("Digital growth charts")).toBeInTheDocument();
    expect(
      screen.queryByText("BP@Home remote blood pressure monitoring"),
    ).not.toBeInTheDocument();
  });
});
