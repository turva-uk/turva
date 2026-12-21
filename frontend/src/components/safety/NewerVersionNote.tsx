/**
 * NewerVersionNote Component
 *
 * The line beside Save that says somebody saved a newer version while this
 * one is open, found by a check in the background. It is a status message,
 * so a screen reader announces it as it appears without moving focus
 * (WCAG 2.2, 4.1.3 Status Messages). It renders nothing until there is
 * something to say, as `FormStatus` does, so an empty region never stands
 * beside a page's other status messages.
 *
 * @example
 * ```tsx
 * <NewerVersionNote message={newerSaved ? NEWER_BESIDE_RECORD_SAVE : undefined} />
 * ```
 */

import { Group } from "@mantine/core";

import { BodyText } from "@/components/typography";

export interface NewerVersionNoteProps {
  /** What to say, or nothing while no newer version has been found */
  message?: string;
}

export default function NewerVersionNote({ message }: NewerVersionNoteProps) {
  if (!message) return null;

  return (
    <Group role="status" justify="flex-end">
      <BodyText>{message}</BodyText>
    </Group>
  );
}
