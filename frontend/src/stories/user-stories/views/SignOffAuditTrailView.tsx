/**
 * SignOffAuditTrailView
 *
 * A view made up for the journey's user story 13, "CSO signs off the DCB0160":
 * the safety file's audit trail just after the sign-off, its newest row
 * the approval, attributed to the CSO, naming the version approved.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports. It uses Turva's real `AuditTrailTable` with sample commits. The
 * table draws its own rows, so the story's highlights are placed on the
 * newest row's change and author by measuring where their text sits, and
 * show once it has been measured.
 */

import { Box, Stack } from "@mantine/core";
import { useLayoutEffect, useRef, useState } from "react";
import AuditTrailTable from "@/components/safety/AuditTrailTable";
import SafetyStatusBadge from "@/components/safety/SafetyStatusBadge";
import { PageHeader } from "@/components/typography";
import { Highlight } from "@/components/highlight";
import type { HighlightBox } from "../highlights";
import { SAMPLE_FILE, SIGNED_OFF_HISTORY } from "./signOffSample";

/** The newest row's cells to point at: its change, then who made it. */
const CELLS = [
  { column: 2, label: "1. The approval" },
  { column: 3, label: "2. In the CSO's name" },
] as const;

/**
 * How far each box stands out round its text, in pixels, so the card's
 * thick border clears the text without reaching the next cell's card.
 */
const ROOM = 4;

/** Where *element*'s content sits, with room round it, as fractions of *areaBox*. */
function boxOf(element: Element, areaBox: DOMRect): HighlightBox | null {
  const range = document.createRange();
  range.selectNodeContents(element);

  // jsdom draws nothing, and has no size for a range.
  if (typeof range.getBoundingClientRect !== "function") {
    return null;
  }

  const content = range.getBoundingClientRect();

  if (content.width === 0 || content.height === 0) {
    return null;
  }

  return {
    x: (content.left - ROOM - areaBox.left) / areaBox.width,
    y: (content.top - ROOM - areaBox.top) / areaBox.height,
    width: (content.width + 2 * ROOM) / areaBox.width,
    height: (content.height + 2 * ROOM) / areaBox.height,
  };
}

/** Where each of the newest row's cells sits in *area*; none until it is laid out. */
function newestRowBoxes(area: HTMLElement): (HighlightBox | null)[] {
  const areaBox = area.getBoundingClientRect();
  const row = area.querySelector("tbody tr");

  return CELLS.map(({ column }) => {
    const cell = row?.querySelector(`td:nth-child(${column})`);

    if (!cell || areaBox.width === 0 || areaBox.height === 0) {
      return null;
    }

    return boxOf(cell, areaBox);
  });
}

/** The audit trail, with highlights on its newest row once it is measured. */
function HighlightedTrail() {
  const area = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<(HighlightBox | null)[]>([]);

  useLayoutEffect(() => {
    const element = area.current;

    if (!element) return;

    function place(): void {
      if (!element) return;

      setBoxes(newestRowBoxes(element));
    }

    place();

    const observer = new ResizeObserver(place);
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return (
    <Box ref={area} pos="relative">
      <AuditTrailTable history={SIGNED_OFF_HISTORY} label="Change history" />
      {CELLS.map(({ label }, index) => {
        const box = boxes[index];

        return box ? <Highlight key={label} box={box} label={label} /> : null;
      })}
    </Box>
  );
}

export default function SignOffAuditTrailView() {
  return (
    <Stack gap="lg">
      <PageHeader
        title="Audit trail"
        subtitle={SAMPLE_FILE.name}
        action={<SafetyStatusBadge status="approved" />}
        actionAlign="center"
      />

      <HighlightedTrail />
    </Stack>
  );
}
