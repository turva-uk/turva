/**
 * WelcomeLayout Component
 *
 * The layout of every public page: sign-in, registration, email
 * confirmation, password reset and an invitation seen signed out. It shows
 * the public view whoever is signed in, with no side bar, burger, inbox
 * envelope or "Signed in as" footer, through `usePublicView`. A welcome panel with Turva's logo and a
 * few lines on what Turva does takes 60% of the width on the left, and the
 * page's form takes 40% on the right. The panel has no background of its
 * own, so it sits quietly on the page beside the form. It stays still,
 * its text centred in the window, while a long form such as registration
 * scrolls past it. The form keeps the same space from the right edge as
 * the panel's text keeps from the left. A form shorter than the window is
 * centred vertically, as the panel's text is; a longer one starts at the top
 * and scrolls.
 *
 * Below the theme's `md` breakpoint the panel is hidden and the form fills
 * the width from the top, so a phone shows only what the person came to do.
 * Anything that must show at every width, such as the intended-use line
 * under the sign-in form, belongs in the form's column, never in the panel.
 *
 * The form's column is too narrow for a message card. A page here says how
 * something went with `MiniStateMessage`, green for a success, cyan for a
 * warning and red for an error, a form's failed send included. Never
 * `StateMessage`, `ResultMessage` or `FormStatus`.
 * `expectNoMessageCard` in `src/test/test-utils.tsx` checks it.
 *
 * The form comes first in the page's order, so a screen reader or a keyboard
 * reaches it before the panel; the panel is placed on the left only visually.
 *
 * @example
 * ```tsx
 * <WelcomeLayout>
 *   <PageHeader title="Sign in" />
 *   <Form>...</Form>
 * </WelcomeLayout>
 * ```
 */

import { Box, Grid, Group, Stack } from "@mantine/core";
import type { ReactNode } from "react";

import { TurvaLogo } from "@/components/logo";
import { BodyText, Heading } from "@/components/typography";
import { usePublicView } from "./publicView";
import classes from "./WelcomeLayout.module.css";
import { WELCOME_HEADING, WELCOME_LINES } from "./welcomeText";

export interface WelcomeLayoutProps {
  /** The page itself: its header, form and links */
  children: ReactNode;
}

export default function WelcomeLayout({ children }: WelcomeLayoutProps) {
  usePublicView();

  return (
    <Grid columns={5} gap="xl" mt="md" className={classes.layout}>
      <Grid.Col span={{ base: 5, md: 2 }} order={{ base: 1, md: 2 }}>
        <Box maw={560} mx="auto" className={classes.form} data-testid="welcome-form">
          {/* One block, so the page's own spacing is kept as it is centred. */}
          <div>{children}</div>
        </Box>
      </Grid.Col>

      <Grid.Col
        span={3}
        order={{ base: 2, md: 1 }}
        visibleFrom="md"
        className={classes.column}
        data-testid="welcome-panel"
      >
        <Stack gap="lg" p="xl" className={classes.panel}>
          <Group gap="lg" wrap="nowrap">
            <TurvaLogo size={70} />
            <Heading>{WELCOME_HEADING}</Heading>
          </Group>
          {WELCOME_LINES.map((line) => (
            <BodyText key={line}>{line}</BodyText>
          ))}
        </Stack>
      </Grid.Col>
    </Grid>
  );
}
