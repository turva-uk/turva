/**
 * VersionChoice Component
 *
 * A `VersionCard` the person decides in, after somebody saved a newer
 * version of what they were editing: a field both changed, a part of a
 * document both changed, or a part only the person changed, to check it
 * still fits. Every decision looks the same, so a field's and a
 * document's read as one kind of thing.
 *
 * It asks "Choose which to keep" in bold, with a sentence saying why, and
 * offers a radio choice for each version, with the version whole in a
 * `QuotedText` under it. Each radio is the full 24px target WCAG 2.2 AA
 * asks for, since inside the editor the text round it counts as a target
 * too. One decision is for this card alone, and choosing another option
 * changes it.
 *
 * Choosing "edit" shows the part or field to edit, passed as children,
 * under the choices, lined up with the boxes. Inside the document editor
 * (`inDocument`) the part sits in a bordered box named by the edit
 * option, and Turva's question and choices can never be typed into or
 * selected with the document's text.
 *
 * Once a save was tried with no choice made, `error` says so in red under
 * the choices, and a screen reader hears it with the question, until a
 * choice is made. Read-only, it shows each version under a bold label and
 * allows no choice, since a disabled choice dims the text below a
 * readable contrast.
 *
 * @example
 * ```tsx
 * <VersionChoice
 *   description="You changed this, and Joseph Okafor saved a change to it."
 *   options={[
 *     { value: "mine", label: "Keep your version", detail: <QuotedText>{mine}</QuotedText> },
 *     { value: "theirs", label: "Keep Joseph Okafor's version", detail: <QuotedText>{theirs}</QuotedText> },
 *     { value: "edit", label: "Edit your version" },
 *   ]}
 *   choice={null}
 *   onChoose={choose}
 * >
 *   {field}
 * </VersionChoice>
 * ```
 */

import { Box, Stack } from "@mantine/core";
import type { ReactNode } from "react";

import RadioField from "@/components/form/RadioField";
import { BodyText, BodyTextBold } from "@/components/typography";
import VersionCard from "./VersionCard";
import classes from "./VersionChoice.module.css";

/** Which version the person keeps, or "edit" to change their own. */
export type VersionChoiceValue = "mine" | "theirs" | "edit";

export interface VersionChoiceOption {
  value: VersionChoiceValue;
  /** The option's words, such as "Keep your version" */
  label: string;
  /** The version it keeps, in a `QuotedText` */
  detail?: ReactNode;
}

export interface VersionChoiceReadOnly {
  /** A bold title, such as "You both changed this part" */
  heading: string;
  /** Why no choice can be made */
  text: string;
  /** Each version, under a bold label of its own */
  versions: readonly { label: string; content: ReactNode }[];
}

export interface VersionChoiceProps {
  /**
   * The question, "Choose which to keep" unless given. A form field puts
   * its own name before it, heard but not shown.
   */
  label?: ReactNode;
  /** Under the question: what happened, and who saved the newer version */
  description: string;
  options: readonly VersionChoiceOption[];
  /** The option chosen so far, or null */
  choice: VersionChoiceValue | null;
  onChoose: (value: VersionChoiceValue) => void;
  /** Shown under the choices, such as when a save was tried before choosing */
  error?: string;
  /** Read-only: shown instead of the choice */
  readOnly?: VersionChoiceReadOnly;
  /** Inside the document editor: Turva's words are never part of the text */
  inDocument?: boolean;
  /** The part or field to edit, shown once "edit" is chosen */
  children?: ReactNode;
  /** For tests to find it */
  "data-testid"?: string;
}

function isVersionChoiceValue(value: string): value is VersionChoiceValue {
  return value === "mine" || value === "theirs" || value === "edit";
}

export default function VersionChoice({
  label = "Choose which to keep",
  description,
  options,
  choice,
  onChoose,
  error,
  readOnly,
  inDocument = false,
  children,
  "data-testid": testId,
}: VersionChoiceProps) {
  const fixed = inDocument ? false : undefined;

  if (readOnly) {
    return (
      <VersionCard title={readOnly.heading} inDocument={inDocument} data-testid={testId}>
        <Stack gap="xs" className={classes.turva} contentEditable={fixed}>
          <BodyText>{readOnly.text}</BodyText>
          {readOnly.versions.map((version) => (
            <Stack key={version.label} gap="xs">
              <BodyTextBold>{version.label}</BodyTextBold>
              {version.content}
            </Stack>
          ))}
        </Stack>
      </VersionCard>
    );
  }

  const editing = options.find((option) => option.value === "edit");

  return (
    <VersionCard inDocument={inDocument} data-testid={testId}>
      <Box className={classes.choice} data-in-document={inDocument || undefined}>
        <Box className={classes.turva} contentEditable={fixed}>
          <RadioField
            label={label}
            description={description}
            value={choice}
            options={options.map((option) => ({ ...option }))}
            onChange={(next) => {
              if (isVersionChoiceValue(next) && next !== choice) onChoose(next);
            }}
            error={error}
          />
        </Box>
        {/* The part to edit comes after the choices, never inside one, so a
            screen reader hears it as the text or field it is. */}
        {editing && choice === "edit" && (
          <Box className={classes.editor}>
            {inDocument ? (
              <Box className={classes.editing} role="group" aria-label={editing.label}>
                {children}
              </Box>
            ) : (
              children
            )}
          </Box>
        )}
      </Box>
    </VersionCard>
  );
}
