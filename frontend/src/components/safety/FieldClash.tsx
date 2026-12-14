/**
 * FieldClash Component
 *
 * One field of a hazard or mitigation form that the person and somebody
 * else both changed, after the form reopened on the newer version (#260).
 * It shows both values and who saved theirs, and offers three choices:
 * keep your version, keep the newer saved version, or edit your version.
 * The form will not save until each clash is chosen. It stands in the
 * field's place until the form is saved.
 *
 * Editing is for when neither version is right as it stands. The field
 * itself, passed as `editor`, shows inside the card only once that choice
 * is made, holding the person's own version to change as they like.
 * It is lined up with the value boxes above it, and its own label is
 * hidden, since the same label is above the card, though a screen reader
 * still hears it.
 *
 * Each value is drawn in a box of its own, so the exact words that would
 * be kept stand apart from the sentence round them, with each line as it
 * was typed, so the choice shows the text as it would be saved. When the newer save
 * was the person's own, such as from another tab, it says "you" rather
 * than their name.
 *
 * The field's own label sits above the card, as every other field's does,
 * and the card asks "Choose which to keep". A screen reader hears the
 * field's name with the question, as the group is named by both.
 *
 * The card has `GuidanceNote`'s thin info stripe down its left edge, so
 * it reads the same way: a gentle note of what to do, not an error.
 *
 * It holds no value of its own: the form passes both values as text to
 * show, and the field to edit, and sets its field from the choice.
 * Without an `editor`, only the two versions are offered. Read-only, it
 * shows both values and allows no choice. A score's risk level is never worked out
 * or shown here (TH-008): the hazard page shows the level the server
 * derives once the choice is saved.
 *
 * @example
 * <FieldClash
 *   label="Cause"
 *   mine="Batch review"
 *   theirs="Overnight batch review"
 *   by={commit}
 *   choice={null}
 *   onChoose={setChoice}
 * />
 */

import { Box, Input, Stack, VisuallyHidden } from "@mantine/core";
import { useId, type ReactNode } from "react";

import type { SavedChange } from "@/api/types";
import BaseCard from "@/components/base-card/BaseCard";
import RadioField, { type RadioOption } from "@/components/form/RadioField";
import { savedAt } from "@/components/markdown-editor/conflictEditing";
import { BodyText, BodyTextBold } from "@/components/typography";
import { statusColours } from "@/styles/semanticColours";
import classes from "./FieldClash.module.css";

/** The stripe down the card's left edge, in the info colour's `fg`, as `GuidanceNote`'s. */
const stripe = { "--field-clash-stripe": statusColours.info.fg };

/** Which value the person keeps, or "edit" to change their own in the field. */
export type ClashChoice = "mine" | "theirs" | "edit";

export interface FieldClashProps {
  /** The field's label on the form, such as "Cause" */
  label: string;
  /** The person's own value, as text to show */
  mine: string;
  /** The newer version's value, as text to show */
  theirs: string;
  /** The save that last changed the field, or null where Turva could not say */
  by: SavedChange | null;
  /** The value chosen so far, or null before a choice */
  choice: ClashChoice | null;
  onChoose: (choice: ClashChoice) => void;
  /** The field itself, shown in the card once the person chooses to edit their version */
  editor?: ReactNode;
  /** Shown under the choice, such as when a save was tried before choosing */
  error?: string;
  /** No choice can be made, as when editing rights have gone */
  readOnly?: boolean;
}

function isClashChoice(value: string): value is ClashChoice {
  return value === "mine" || value === "theirs" || value === "edit";
}

/** A value as the choice shows it: an empty one says so, rather than showing nothing. */
function shown(value: string): string {
  return value.trim() ? value : "Left blank";
}

/**
 * One value, in its own box, so it reads as the text kept and not as part
 * of a sentence. Its lines are kept, as the field and the record's page
 * keep them, so two lines never show as one.
 */
function Value({ value }: { value: string }) {
  return (
    <Box className={classes.value} data-testid="clash-value">
      <BodyText preserveLines>{shown(value)}</BodyText>
    </Box>
  );
}

/** What the clash says, for a save by somebody else or by the person themselves. */
function wording(by: SavedChange | null) {
  const when = by ? ` on ${savedAt(by)}` : "";

  if (by?.by_you) {
    return {
      readOnlyHeading: "You changed this in two places",
      mineLabel: "This form's version",
      theirsLabel: "The version you saved",
      keepMine: "Keep this form's version",
      keepTheirs: "Keep the version you saved",
      edit: "Edit this form's version",
      ask: `You changed this here, and you also saved a different change to it elsewhere${when}, after you opened this form.`,
      readOnly: `You saved a different change to it elsewhere${when}, after you opened this form. Editing is no longer available, so no choice can be made.`,
    };
  }

  const who = by?.author_name.trim() || "Somebody else";

  return {
    readOnlyHeading: "You both changed this",
    mineLabel: "Your version",
    theirsLabel: by ? `${who}'s version` : "The newer version",
    keepMine: "Keep your version",
    keepTheirs: by ? `Keep ${who}'s version` : "Keep the newer version",
    edit: "Edit your version",
    ask: `You changed this, and ${who} saved a change to it${when}, after you opened the form.`,
    readOnly: `${who} saved a change to it${when}, after you opened the form. Editing is no longer available, so no choice can be made.`,
  };
}

export default function FieldClash({
  label,
  mine,
  theirs,
  by,
  choice,
  onChoose,
  editor,
  error,
  readOnly = false,
}: FieldClashProps) {
  const words = wording(by);
  const labelId = useId();

  /** The field's label above the card, then the card, named by the label. */
  function framed(card: ReactNode) {
    return (
      <div role="group" aria-labelledby={labelId}>
        <Input.Label
          id={labelId}
          labelElement="div"
          required={!readOnly}
          className={classes.fieldLabel}
          classNames={{ required: classes.required }}
        >
          {label}
        </Input.Label>
        {card}
      </div>
    );
  }

  // Read-only: both values as text, since a disabled choice dims them
  // below a readable contrast.
  if (readOnly) {
    return framed(
      <BaseCard className={classes.card} __vars={stripe} data-testid="field-clash">
        <Stack gap="xs">
          <BodyTextBold>{words.readOnlyHeading}</BodyTextBold>
          <BodyText>{words.readOnly}</BodyText>
          <BodyTextBold>{words.mineLabel}</BodyTextBold>
          <Value value={mine} />
          <BodyTextBold>{words.theirsLabel}</BodyTextBold>
          <Value value={theirs} />
        </Stack>
      </BaseCard>,
    );
  }

  const options: RadioOption[] = [
    { value: "mine", label: words.keepMine, detail: <Value value={mine} /> },
    { value: "theirs", label: words.keepTheirs, detail: <Value value={theirs} /> },
  ];
  if (editor) options.push({ value: "edit", label: words.edit });

  return framed(
    <BaseCard className={classes.card} __vars={stripe} data-testid="field-clash">
      <RadioField
        label={
          <>
            <VisuallyHidden>{label}:</VisuallyHidden> Choose which to keep
          </>
        }
        description={words.ask}
        value={choice}
        options={options}
        onChange={(next) => {
          if (isClashChoice(next)) onChoose(next);
        }}
        error={error}
      />
      {/* The field comes after the choices, never inside one, so a screen
          reader hears it as the field it is, with its own label. */}
      {editor && choice === "edit" && <Box className={classes.editor}>{editor}</Box>}
    </BaseCard>,
  );
}
