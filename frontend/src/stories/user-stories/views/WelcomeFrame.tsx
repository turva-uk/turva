/**
 * WelcomeFrame
 *
 * The frame of a signed-out page drawn around a made-up one, so it looks
 * like a screenshot of the real app: the ribbon across the top, and the
 * real WelcomeLayout beneath it, with Turva's welcome panel on the left and
 * the page on the right. The ribbon takes the app's own height for it.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it does nothing when pressed.
 */

import { Box } from "@mantine/core";
import type { ReactNode } from "react";
import { WelcomeLayout } from "@/components/layouts";
import { LAYOUT_RIBBON_HEIGHT } from "@/components/layouts/layoutConstants";
import TopRibbon from "@/components/ribbon/TopRibbon";
import classes from "./WelcomeFrame.module.css";

type Props = {
  /** The made-up page */
  children: ReactNode;
};

export default function WelcomeFrame({ children }: Props) {
  return (
    <Box className={classes.frame}>
      <Box h={LAYOUT_RIBBON_HEIGHT}>
        <TopRibbon />
      </Box>
      <Box className={classes.page}>
        <WelcomeLayout>{children}</WelcomeLayout>
      </Box>
    </Box>
  );
}
