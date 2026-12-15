/**
 * BurgerButton Component
 *
 * Hamburger menu toggle for opening/closing the mobile navigation drawer.
 * Renders an accessible ActionIcon with aria-controls and aria-expanded.
 * 34px, or 44px below the sm breakpoint for a finger; the icon is a
 * fixed 32px either way.
 */

import { ActionIcon, useMantineTheme } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconMenu2 } from "@/components/icons/appIcons";
import AppTooltip from "@/components/tooltip/AppTooltip";

interface BurgerButtonProps {
  /** Whether the navigation is currently open */
  navOpen: boolean;
  /** Callback when the button is clicked */
  onClick: () => void;
  /** Stroke width of the menu icon (default: 2.5) */
  stroke?: number;
}

export default function BurgerButton({ navOpen, onClick, stroke = 2.5 }: BurgerButtonProps) {
  const theme = useMantineTheme();
  const isMobile = useMediaQuery(`(max-width: ${theme.breakpoints.sm})`, false, {
    getInitialValueInEffect: false,
  });
  return (
    <AppTooltip
      label={navOpen ? "Close navigation" : "Open navigation (Alt + Shift + M)"}
      position="bottom"
    >
      <ActionIcon
        variant="subtle"
        size={isMobile ? 44 : "lg"}
        onClick={onClick}
        aria-controls="app-navbar"
        aria-label={navOpen ? "Close navigation" : "Open navigation"}
        aria-expanded={navOpen}
        aria-keyshortcuts="Alt+Shift+M"
        // The theme's secondary 4 as a variable, not a value read when this
        // file loads, so the icon follows the brand of the theme around it.
        // Shade 4 is 3.22:1 on the purple ribbon, where shade 5 was 2.99:1,
        // under WCAG 2.2 AA's 3:1 for a graphic.
        style={{
          color: "var(--mantine-color-secondary-4)",
          "--ai-hover": "var(--burger-hover-bg)",
          "--ai-hover-color": "var(--mantine-color-secondary-4)",
        }}
      >
        <IconMenu2 size={32} stroke={stroke} />
      </ActionIcon>
    </AppTooltip>
  );
}
