/**
 * MainLayout Component
 *
 * The frame around every page. Somebody signed in sees the ribbon, the
 * side bar on the left and the page beside it; on a narrow screen the side
 * bar folds away behind the ribbon's burger button and opens as a drawer.
 * Somebody signed in also sees the inbox envelope on the right of the
 * ribbon, and a footer saying who they are. Somebody signed out, on
 * sign-in, registration or password reset, sees the ribbon and the page
 * alone.
 *
 * The page goes in `main`, with the id `main-content`, which the app's
 * skip link targets.
 *
 * Every page has page messages from here: a message carried to the page as
 * `state.flash`, or shown with `showMessage`, appears under the page's
 * title, and above its content on a page with no `PageHeader`.
 *
 * @example
 * ```tsx
 * <MainLayout signedIn onSignOut={signOut} signingOut={false}>
 *   <Routes>...</Routes>
 * </MainLayout>
 * ```
 */

import { AppShell, Container, Group } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useEffect, type ReactNode } from "react";
import { useNavigate } from "react-router";

import NavigationDrawer from "@/components/drawers/NavigationDrawer";
import Footer from "@/components/footer/Footer";
import InboxButton from "@/components/inbox/InboxButton";
import NavSublinkProvider from "@/components/navigation/NavSublinkProvider";
import { PageMessageDisplay, PageMessageProvider } from "@/components/page-message";
import SideNav from "@/components/navigation/SideNav";
import TopRibbon from "@/components/ribbon/TopRibbon";
import {
  LAYOUT_CONTENT_MAX_WIDTH,
  LAYOUT_PADDING_X,
  LAYOUT_RIBBON_HEIGHT,
  LAYOUT_SIDEBAR_WIDTH,
} from "./layoutConstants";
import classes from "./MainLayout.module.css";
import { useNavCollapsed } from "./useNavCollapsed";
import KeyboardHelp from "./KeyboardHelp";
import { shellShortcutFor } from "./shellShortcuts";

/** The footer's height in pixels. */
const FOOTER_HEIGHT = 48;

export interface MainLayoutProps {
  /** Whether somebody is signed in. The side bar shows only then. */
  signedIn: boolean;
  /** Called when "Sign out" is pressed */
  onSignOut: () => void;
  /** Signing out is under way */
  signingOut?: boolean;
  /** The signed-in person's name, for the footer */
  signedInAs?: string;
  /** The page */
  children: ReactNode;
}

export default function MainLayout({
  signedIn,
  onSignOut,
  signingOut = false,
  signedInAs,
  children,
}: MainLayoutProps) {
  const navigate = useNavigate();
  const collapsed = useNavCollapsed();
  const [drawerOpen, drawer] = useDisclosure(false);
  const [helpOpen, help] = useDisclosure(false);
  const showSideBar = signedIn && !collapsed;
  const showBurger = signedIn && collapsed;

  const openHelp = help.open;
  const openDrawer = drawer.open;
  useEffect(() => {
    if (!signedIn) return;
    function onKeyDown(event: KeyboardEvent) {
      // Leave all modal interactions to their own focus/keyboard handling,
      // including unsaved-draft and in-progress-save confirmations.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const action = shellShortcutFor(event);
      if (action === "help") {
        event.preventDefault();
        openHelp();
      } else if (action === "navigation" && showBurger) {
        event.preventDefault();
        openDrawer();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [signedIn, showBurger, openHelp, openDrawer]);

  return (
    // The page and the side bar share the page's own sublink, such as an
    // organisation's name under "Organisations".
    <NavSublinkProvider>
      <AppShell
        header={{ height: LAYOUT_RIBBON_HEIGHT }}
        footer={signedIn && signedInAs ? { height: FOOTER_HEIGHT } : undefined}
        navbar={
          signedIn
            ? {
                width: LAYOUT_SIDEBAR_WIDTH,
                breakpoint: "md",
                collapsed: { mobile: true, desktop: !showSideBar },
              }
            : undefined
        }
        padding={LAYOUT_PADDING_X}
        classNames={{ root: classes.shell, footer: classes.footer, navbar: classes.navbar }}
      >
        <AppShell.Header>
          <TopRibbon
            showBurger={showBurger}
            navOpen={drawerOpen}
            onBurgerClick={drawer.toggle}
            end={
              signedIn ? (
                <Group gap="sm" wrap="nowrap">
                  <KeyboardHelp opened={helpOpen} onOpen={help.open} onClose={help.close} />
                  <InboxButton label="Inbox" onClick={() => void navigate("/inbox")} />
                </Group>
              ) : undefined
            }
          />
        </AppShell.Header>

        {showSideBar && (
          <AppShell.Navbar>
            <SideNav onSignOut={onSignOut} signingOut={signingOut} />
          </AppShell.Navbar>
        )}

        {showBurger && (
          <NavigationDrawer opened={drawerOpen} onClose={drawer.close}>
            <SideNav onSignOut={onSignOut} signingOut={signingOut} onNavigate={drawer.close} />
          </NavigationDrawer>
        )}

        <AppShell.Main id="main-content" tabIndex={-1}>
          <Container fluid maw={LAYOUT_CONTENT_MAX_WIDTH} px={0}>
            <PageMessageProvider>
              <PageMessageDisplay fallback />
              {children}
            </PageMessageProvider>
          </Container>
        </AppShell.Main>

        {signedIn && signedInAs && (
          // A plain slot: `Footer` is the page's one footer landmark.
          <AppShell.Footer component="div">
            <Footer text={`Signed in as ${signedInAs}`} />
          </AppShell.Footer>
        )}
      </AppShell>
    </NavSublinkProvider>
  );
}
