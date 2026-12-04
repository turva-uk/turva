/**
 * AppFrame
 *
 * The app's own page frame drawn around a made-up page, so the page looks
 * like a screenshot of the real app: the ribbon with the inbox, the side
 * bar with the page's place marked, and the footer saying who is signed
 * in. It uses the real TopRibbon, SideNav, InboxButton and Footer.
 *
 * Not MainLayout itself: that pins the ribbon and side bar to the browser
 * window, so inside a story step it would cover the step's heading. This
 * frame sits in the page like a picture.
 *
 * The side bar marks the link for the story's router path, which the step's
 * story sets with the `routerPath` parameter, and shows `sublink` beneath
 * its parent, or a trail of them, as a real page names its own with
 * `usePageSublink`.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it does nothing when pressed.
 */

import { Box } from "@mantine/core";
import type { ReactNode } from "react";
import Footer from "@/components/footer/Footer";
import InboxButton from "@/components/inbox/InboxButton";
import {
  LAYOUT_RIBBON_HEIGHT,
  LAYOUT_SIDEBAR_WIDTH,
} from "@/components/layouts/layoutConstants";
import NavSublinkProvider from "@/components/navigation/NavSublinkProvider";
import { usePageSublink, type PageSublink } from "@/components/navigation/pageSublink";
import SideNav from "@/components/navigation/SideNav";
import TopRibbon from "@/components/ribbon/TopRibbon";
import classes from "./AppFrame.module.css";

type Props = {
  /** Who the footer says is signed in, by their job: "the operator" */
  signedInAs: string;
  /** The page's own link in the side bar, or a trail of them, outermost first */
  sublink?: PageSublink | readonly PageSublink[];
  /** The made-up page */
  children: ReactNode;
};

function doNothing(): void {}

/** Names the page's own sublink, inside the provider the side bar reads. */
function PageSublinkFor({
  sublink,
}: {
  sublink: PageSublink | readonly PageSublink[] | undefined;
}) {
  usePageSublink(sublink ?? null);

  return null;
}

export default function AppFrame({ signedInAs, sublink, children }: Props) {
  return (
    <NavSublinkProvider>
      <PageSublinkFor sublink={sublink} />

      <Box
        className={classes.frame}
        style={{
          gridTemplateRows: `${LAYOUT_RIBBON_HEIGHT}px 1fr auto`,
          gridTemplateColumns: `${LAYOUT_SIDEBAR_WIDTH}px 1fr`,
        }}
      >
        <Box className={classes.ribbon}>
          <TopRibbon end={<InboxButton label="Inbox" onClick={doNothing} />} />
        </Box>

        <Box className={classes.sideBar}>
          <SideNav onSignOut={doNothing} />
        </Box>

        <Box className={classes.page}>{children}</Box>

        <Box className={classes.footer}>
          <Footer text={`Signed in as ${signedInAs}`} />
        </Box>
      </Box>
    </NavSublinkProvider>
  );
}
