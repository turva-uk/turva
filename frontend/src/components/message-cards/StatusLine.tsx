/**
 * StatusLine Component
 *
 * How something went, said as text rather than in a card: a small
 * coloured icon beside a bold title, then the explanation beneath. For a
 * modal, and for the narrow 60:40 pages such as sign-in and email
 * confirmation, where a full `PageStateMessage` or `FormStatus` card is too big.
 * It is a status, so a screen reader announces it when it appears. The
 * `info` variant says why nothing can be done yet, where nothing went
 * wrong, such as nobody being left to delegate a mitigation to.
 *
 * @example
 * ```tsx
 * <StatusLine
 *   variant="success"
 *   title="Email address confirmed"
 *   description="You can now open and create safety files."
 * />
 * ```
 */

import { Box, Group, Stack } from "@mantine/core";
import type { ReactElement, ReactNode } from "react";
import Icon from "@/components/icons";
import { IconAlertTriangle, IconCheck, IconInfoCircle } from "@/components/icons/appIcons";
import { BodyText, BodyTextBold } from "@/components/typography";
import { statusColours } from "@/styles/semanticColours";

/** What kind of outcome the line reports. */
export type StatusLineVariant = "success" | "warning" | "info";

const ICONS: Record<StatusLineVariant, ReactElement> = {
  success: <IconCheck />,
  warning: <IconAlertTriangle />,
  info: <IconInfoCircle />,
};

export interface StatusLineProps {
  /** Whether it went well, needs attention, or is only for information */
  variant: StatusLineVariant;
  /** What happened, in a few words */
  title: string;
  /** Why, or what to do next */
  description?: ReactNode;
}

export default function StatusLine({ variant, title, description }: StatusLineProps) {
  return (
    <Stack gap="xs" role="status" data-testid="status-line">
      <Group gap="sm" wrap="nowrap" align="flex-start">
        {/* `fg`, not `bg`: it follows the colour scheme, so the icon shows in both. */}
        <Box c={statusColours[variant].fg} lh={0} style={{ flexShrink: 0 }}>
          <Icon icon={ICONS[variant]} size="md" />
        </Box>
        <BodyTextBold>{title}</BodyTextBold>
      </Group>
      {description && <BodyText>{description}</BodyText>}
    </Stack>
  );
}
