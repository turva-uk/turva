/**
 * UnderConstruction
 *
 * The page a story of the journey shows until it is written: that it is
 * under construction, and what it will show. For Storybook only: it lives
 * in src/stories/, which app code never imports.
 */

import { Stack } from "@mantine/core";
import { BodyText, Heading } from "@/components/typography";

/** What the page's heading says. */
export const UNDER_CONSTRUCTION = "Under construction";

type Props = {
  /** What the story will show, and why it is not written yet */
  about: string;
};

export default function UnderConstruction({ about }: Props) {
  return (
    <Stack gap="sm" maw="80rem">
      <Heading>{UNDER_CONSTRUCTION}</Heading>
      <BodyText>{about}</BodyText>
    </Stack>
  );
}
