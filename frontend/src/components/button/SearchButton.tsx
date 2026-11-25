/**
 * SearchButton Component
 *
 * Transparent icon button for the search toggle. On the top ribbon, the
 * default, it is a white magnifying glass on a lighter navy hover area.
 * In a table's bar, `variant="light"`, it takes the theme's own colours,
 * so it matches the add and filter icons beside it in light and dark mode.
 * 34px, or 44px below the sm breakpoint for a finger; the icon is a
 * fixed 30px either way.
 */

import { ActionIcon, useMantineTheme } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconSearch } from "@/components/icons/appIcons";
import AppTooltip from "@/components/tooltip/AppTooltip";

interface SearchButtonProps {
  /** Click handler to toggle the search field */
  onClick: () => void;
  /** Visual variant: "dark" for dark backgrounds, "light" for light backgrounds */
  variant?: "dark" | "light";
}

export default function SearchButton({ onClick, variant = "dark" }: SearchButtonProps) {
  const isDark = variant === "dark";
  const theme = useMantineTheme();
  const isMobile = useMediaQuery(`(max-width: ${theme.breakpoints.sm})`, false, {
    getInitialValueInEffect: false,
  });

  return (
    <AppTooltip label="Search" position="bottom">
      <ActionIcon
        variant="subtle"
        color="primary"
        size={isMobile ? 44 : "lg"}
        onClick={onClick}
        aria-label="Open search"
        style={
          isDark
            ? {
                color: "white",
                "--ai-hover": "var(--mantine-color-primary-6)",
                "--ai-hover-color": "white",
              }
            : undefined
        }
      >
        <IconSearch size={30} stroke={2.5} />
      </ActionIcon>
    </AppTooltip>
  );
}
