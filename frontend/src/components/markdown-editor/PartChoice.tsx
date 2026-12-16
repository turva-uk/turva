/**
 * PartChoice Component
 *
 * The card a document part needs a decision in, after a save met a newer
 * version: `ClashPart` for a part both people changed, and
 * `CarriedChangePart` for one only the person changed. It is drawn as
 * `FieldClash` is for one field of a form, so every decision looks the
 * same: the info stripe, "Choose which to keep" with a sentence saying
 * why, and a radio choice for each version with the version whole in a
 * grey box under it.
 *
 * Choosing "edit" shows the editor's copy under the choices, lined up
 * with the boxes. It has no label of its own: the chosen option says what
 * it is, and names it for a screen reader. Choosing another option
 * changes the decision.
 *
 * Read-only, it shows each version and allows no choice. Turva's words
 * and choices cannot be typed into or selected with the document's text.
 *
 * @example
 * ```tsx
 * <PartChoice
 *   description="Nobody else changed this part, but check your change still fits."
 *   options={[
 *     { value: "mine", label: "Keep your change", detail: <PartVersion texts={mine} /> },
 *     { value: "theirs", label: "Undo your change", detail: <PartVersion texts={opened} /> },
 *   ]}
 *   choice={null}
 *   onChoose={choose}
 * />
 * ```
 */

import { Box, Stack } from "@mantine/core";
import type { ReactNode } from "react";

import { BaseCard } from "@/components/base-card";
import RadioField from "@/components/form/RadioField";
import { BodyText, BodyTextBold, MarkdownView } from "@/components/typography";
import classes from "./PartChoice.module.css";

/** Which version the person keeps, or "edit" to change their own. */
export type PartChoiceValue = "mine" | "theirs" | "edit";

export interface PartChoiceOption {
  value: PartChoiceValue;
  /** The option's words, such as "Keep your version" */
  label: string;
  /** The version it keeps, as `PartVersion` draws it */
  detail?: ReactNode;
}

export interface PartChoiceReadOnly {
  /** A bold heading, such as "You both changed this part" */
  heading: string;
  /** Why no choice can be made */
  text: string;
  /** Each version, under a bold label of its own */
  versions: readonly { label: string; content: ReactNode }[];
}

export interface PartChoiceProps {
  /** Under "Choose which to keep": what happened to the part */
  description: string;
  options: readonly PartChoiceOption[];
  /** The option chosen so far, or null */
  choice: PartChoiceValue | null;
  onChoose: (value: PartChoiceValue) => void;
  /** Read-only: shown instead of the choice */
  readOnly?: PartChoiceReadOnly;
  /** The editor's copy, while the person edits it */
  children?: ReactNode;
  /** For tests to find it */
  "data-testid"?: string;
}

function isPartChoiceValue(value: string): value is PartChoiceValue {
  return value === "mine" || value === "theirs" || value === "edit";
}

export default function PartChoice({
  description,
  options,
  choice,
  onChoose,
  readOnly,
  children,
  "data-testid": testId,
}: PartChoiceProps) {
  // Read-only: each version as text, since a disabled choice dims them
  // below a readable contrast.
  if (readOnly) {
    return (
      <BaseCard stripe="info" className={classes.card} data-testid={testId}>
        <Stack gap="xs" className={classes.turva} contentEditable={false}>
          <BodyTextBold>{readOnly.heading}</BodyTextBold>
          <BodyText>{readOnly.text}</BodyText>
          {readOnly.versions.map((version) => (
            <Stack key={version.label} gap="xs">
              <BodyTextBold>{version.label}</BodyTextBold>
              {version.content}
            </Stack>
          ))}
        </Stack>
      </BaseCard>
    );
  }

  const editing = options.find((option) => option.value === "edit");

  return (
    <BaseCard stripe="info" className={classes.card} data-testid={testId}>
      <Box className={classes.turva} contentEditable={false}>
        <RadioField
          label="Choose which to keep"
          description={description}
          value={choice}
          options={options.map((option) => ({ ...option }))}
          onChange={(next) => {
            if (isPartChoiceValue(next) && next !== choice) onChoose(next);
          }}
        />
      </Box>
      {/* The part to edit comes after the choices, never inside one, so a
          screen reader hears it as the text it is. */}
      {editing && choice === "edit" && (
        <Box className={classes.editor}>
          <Box className={classes.editing} role="group" aria-label={editing.label}>
            {children}
          </Box>
        </Box>
      )}
    </BaseCard>
  );
}

/** One version of a part, whole, in a grey box, as a reader shows it. */
export function PartVersion({
  texts,
  empty = "Deleted",
}: {
  /** The version's parts, as Markdown */
  texts: readonly string[];
  /** What to say when the version has no part here */
  empty?: string;
}) {
  return (
    <Box className={classes.value} data-testid="part-version">
      {texts.length === 0 ? (
        <BodyText>{empty}</BodyText>
      ) : (
        <Stack gap="xs">
          {texts.map((text, index) => (
            // Parts in a fixed order, never moved: the index is their name.
            <MarkdownView key={index} source={text} tables />
          ))}
        </Stack>
      )}
    </Box>
  );
}
