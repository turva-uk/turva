import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";

import HazardStatusBadge from "./HazardStatusBadge";
import { HAZARD_STATUS_LABELS, hazardStatusLabel } from "./hazardStatus";

describe("HazardStatusBadge", () => {
  it.each([
    ["open", "Open"],
    ["closed", "Closed"],
    ["transferred", "Transferred"],
  ])("shows %s as %s", (status, label) => {
    renderWithMantine(<HazardStatusBadge status={status} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("shows a status Turva does not know as it came, not as another", () => {
    renderWithMantine(<HazardStatusBadge status="under review" />);

    expect(screen.getByText("under review")).toBeInTheDocument();
    expect(hazardStatusLabel("under review")).toBe("under review");
  });

  it("lists the known statuses' words for a filter", () => {
    expect(HAZARD_STATUS_LABELS).toEqual(["Open", "Transferred", "Closed"]);
  });
});
