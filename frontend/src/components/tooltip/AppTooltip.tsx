/**
 * AppTooltip Component
 *
 * Design-system tooltip wrapper around Mantine's Tooltip, and the only
 * tooltip: ESLint refuses Mantine's directly and the browser's `title` one.
 * Drawn on the page's own colour with a line and a shadow, as a drop-down
 * is, in the normal text colour with BodyTextInline typography.
 * Keyboard focus opens the hint at every screen width.
 *
 * On mobile, enables touch events and stops event propagation
 * so tooltips work correctly in tappable containers.
 */

import type { ReactElement, ReactNode } from "react";
import { Tooltip, useMantineTheme, type FloatingPosition } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import BodyTextInline from "@/components/typography/BodyTextInline";
import classes from "./AppTooltip.module.css";

export interface AppTooltipProps {
  /** Content to wrap - the tooltip target */
  children: ReactElement;
  /** Text to display in the tooltip */
  label: ReactNode;
  /** Delay before opening (ms). Default: 400 */
  openDelay?: number;
  /**
   * Which side of the target the tooltip opens on. Default: "top".
   * The icons above a table use "bottom", so the hint sits over the
   * table rather than over the page title.
   */
  position?: FloatingPosition;
}

/**
 * Renders a tooltip on the page's own colour, with the theme's normal text.
 * Automatically adapts for mobile (touch-friendly).
 */
export default function AppTooltip({
  children,
  label,
  openDelay = 400,
  position = "top",
}: AppTooltipProps) {
  const theme = useMantineTheme();
  const isMobile = useMediaQuery(`(max-width: ${theme.breakpoints.sm})`);

  const tooltipLabel = <BodyTextInline c="var(--mantine-color-text)">{label}</BodyTextInline>;
  const tooltip = (
    <Tooltip
      label={tooltipLabel}
      openDelay={openDelay}
      classNames={{ tooltip: classes.tooltip }}
      position={position}
      events={{ hover: true, focus: true, touch: isMobile }}
    >
      {children}
    </Tooltip>
  );

  if (isMobile) {
    return (
      // Not an interaction of its own: stops a tap that opens the tooltip
      // from also triggering a clickable parent. Keyboard focus shows the
      // tooltip without a click, so there is no key event to mirror.
      <span onClick={(e) => e.stopPropagation()}>{tooltip}</span>
    );
  }

  return tooltip;
}
