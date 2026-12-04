/**
 * InboxLine
 *
 * One line of an email's inbox header, such as "From: Turva". The name
 * keeps its width, so a long subject wraps beside it on a phone. For
 * Storybook only.
 */

import { Box, Group } from "@mantine/core";
import { BodyText, BodyTextBold } from "@/components/typography";

interface Props {
  /** What the line is: "From:", "To:" or "Subject:" */
  name: string;
  value: string;
}

export default function InboxLine({ name, value }: Props) {
  return (
    <Group gap="xs" wrap="nowrap" align="flex-start">
      <Box style={{ flexShrink: 0 }}>
        <BodyTextBold>{name}</BodyTextBold>
      </Box>
      <BodyText>{value}</BodyText>
    </Group>
  );
}
