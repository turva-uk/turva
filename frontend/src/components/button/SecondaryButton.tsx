/**
 * SecondaryButton Component
 *
 * A button for the less important of two actions, or one that changes
 * nothing, such as "Cancel" or "Check again": an outline in the primary
 * colour, at the same size as the filled buttons beside it.
 *
 * Words too long for the space wrap onto another line, and the button grows
 * to fit them, so none are cut off. With one line, it keeps its usual size.
 *
 * While `disabled`, it says so to a screen reader and ignores presses, but
 * keeps the ordinary pointer, as every disabled control here does. While
 * `loading`, it shows a spinner in place of its words and ignores presses,
 * for something that takes a few seconds, such as preparing a PDF. With
 * `busy`, it keeps its own words, such as "Signing out…", and tells a
 * screen reader that what it started is under way; pair it with
 * `disabled` so a second press is ignored.
 *
 * Give `aria-label` when several buttons in one list show the same words,
 * such as "Revoke" on each row of a table, so a screen reader can tell
 * them apart. It must begin with the words shown, so someone using voice
 * control can still say them.
 *
 * @example
 * ```tsx
 * <SecondaryButton onClick={refresh}>Check again</SecondaryButton>
 * ```
 */

import { Button } from "@mantine/core";
import type { ReactNode } from "react";

import classes from "./SecondaryButton.module.css";

export interface SecondaryButtonProps {
  /** The button's words */
  children: ReactNode;
  /** Called when the button is pressed */
  onClick: () => void;
  /** The button cannot be pressed just now */
  disabled?: boolean;
  /**
   * A fuller name for a screen reader, beginning with the words shown, such
   * as "Revoke invitation to a.patel@example.org" for a button showing
   * "Revoke"
   */
  "aria-label"?: string;
  /** What the button started is under way, shown with a spinner in place of its words */
  loading?: boolean;
  /** What the button started is under way, said to a screen reader while its own words stay */
  busy?: boolean;
  /** For tests to find it */
  "data-testid"?: string;
}

export default function SecondaryButton({
  children,
  onClick,
  disabled = false,
  "aria-label": ariaLabel,
  loading = false,
  busy = false,
  "data-testid": testId,
}: SecondaryButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      size="md"
      loading={loading}
      onClick={disabled ? (event) => event.preventDefault() : onClick}
      aria-disabled={disabled || undefined}
      aria-label={ariaLabel}
      aria-busy={busy || undefined}
      className={disabled ? classes.disabled : undefined}
      classNames={{ root: classes.root, label: classes.label }}
      data-testid={testId}
    >
      {children}
    </Button>
  );
}
