/**
 * OpenableCell
 *
 * A cell's content, drawn as the keyboard way into its row when given
 * `onOpen`. A row opens on a mouse click anywhere along it, but a row is
 * not something a keyboard can reach, so the first cell's text becomes a
 * button that opens the same row. It looks like the text it wraps, so no
 * table changes layout, and its name is the cell's own text, such as a
 * patient's name, which is what a screen reader user listens for.
 *
 * Only text is wrapped: a control in the first cell, such as a badge
 * with a menu, is left as it is, because a button cannot hold another
 * control.
 *
 * In a row still waiting on its person, the text is drawn heavy, and the
 * row's first cell starts with "To do: " for a screen reader alone, so
 * the row's button is named with it.
 *
 * Tabbing to it draws a focus ring round the text, in a colour that shows
 * on the dark page too; see `OpenableCell.module.css`.
 *
 * @example
 * ```tsx
 * <OpenableCell
 *   content={user.name}
 *   onOpen={() => navigate(`/users/${user.id}`)}
 * />
 * ```
 */

import type { ReactNode } from "react";
import { UnstyledButton, VisuallyHidden } from "@mantine/core";
import CellContent from "./CellContent";
import { isTextContent } from "./cellText";
import classes from "./OpenableCell.module.css";
import { TO_DO } from "./toDo";

export interface OpenableCellProps {
  /** What the column's render function returned */
  content: ReactNode;
  /** Opens the row; when given, text content becomes a button */
  onOpen?: () => void;
  /** Whether the row still waits on its person: its text is drawn heavy */
  toDo?: boolean;
  /** Whether its person can no longer act on the row: its text is the muted colour */
  muted?: boolean;
  /** Whether this cell says so to a screen reader: the row's first cell, so it is said once */
  announce?: boolean;
}

export default function OpenableCell({
  content,
  onOpen,
  toDo = false,
  muted = false,
  announce = false,
}: OpenableCellProps) {
  const cell = (
    <>
      {/* The space sits outside the hidden words, where a name keeps it;
          on screen it starts the line, so it takes no room. */}
      {toDo && announce && (
        <>
          <VisuallyHidden component="span">{`${TO_DO}:`}</VisuallyHidden>{" "}
        </>
      )}
      <CellContent toDo={toDo} muted={muted}>
        {content}
      </CellContent>
    </>
  );

  if (!onOpen || !isTextContent(content)) {
    return cell;
  }

  return (
    <UnstyledButton className={classes.open} onClick={onOpen}>
      {cell}
    </UnstyledButton>
  );
}
