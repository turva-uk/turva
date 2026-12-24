/**
 * CellContent
 *
 * What a table cell or card field holds, styled as body text only when
 * it is text.
 *
 * Every cell used to be wrapped in `BodyTextInline`, a line of text. A
 * control in that line, a badge, a menu or a drop zone, then sat on the
 * text's baseline like a word, and the room kept below the baseline for
 * letters such as "g" lifted it above the middle of the row. So a
 * control is now rendered as it is, and only text gets the line.
 *
 * Text here means a string or number, a fragment, which is how cells
 * mix words with a date, or `FormattedDate`, a component that renders
 * bare text and would otherwise lose the body style.
 *
 * Text in a row still waiting on its person is drawn heavy, as an
 * email client draws unread mail, and text in a row its person can no
 * longer act on is drawn in the muted text colour. A control is left as
 * it is.
 */

import type { ReactNode } from "react";
import { BodyTextInline } from "@/components/typography";
import { isTextContent } from "./cellText";

export interface CellContentProps {
  /** What the column's render function returned */
  children: ReactNode;
  /** Whether the row still waits on its person */
  toDo?: boolean;
  /** Whether its person can no longer act on the row: its text is the muted colour */
  muted?: boolean;
}

export default function CellContent({
  children,
  toDo = false,
  muted = false,
}: CellContentProps) {
  return isTextContent(children) ? (
    <BodyTextInline heavy={toDo} c={muted ? "var(--muted-text-color)" : undefined}>
      {children}
    </BodyTextInline>
  ) : (
    <>{children}</>
  );
}
