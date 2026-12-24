/**
 * FormStatus Component
 *
 * Displays a form's submission status always directly under the page's title,
 * wherever it is written on the page. Subscribes to Form context, or
 * takes its message as props. Inside a pop-up, it stays where it is
 * written, and inside `PageOutcomes` it draws in that group.
 *
 * - Renders nothing in idle/validating/submitting states
 * - Scrolls into view when status changes, unless `stayPut` is set for
 *   news that arrives while somebody is working further down the page
 * - Dismissible by the user, never auto-dismissed
 * - Uses role="status" for success, role="alert" for errors
 * - Can show one button, such as "Open latest version" after a refused
 *   save. It is white, with its words in the card's colour, and opens in a
 *   new tab, so a draft on this page stays open. Inside a <Form>, the
 *   result's `message.action` gives it
 *
 * @example
 * ```tsx
 * // Inside a <Form> wrapper - no props needed
 * <FormStatus />
 *
 * // In Storybook - prop-driven
 * <FormStatus variant="success" title="Saved" description="Settings updated" />
 *
 * // A refused save, with a way to see what changed
 * <FormStatus
 *   variant="error"
 *   title="Could not save the mitigation"
 *   description="This safety file changed after you opened it."
 *   retainsDraft
 *   action={{ label: "Open latest version", href: latest }}
 * />
 * ```
 */

import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Box,
  Button,
  CloseButton,
  Flex,
  Stack,
  Group,
  VisuallyHidden,
  useMantineTheme,
} from "@mantine/core";
import { useMediaQuery, useReducedMotion } from "@mantine/hooks";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCheck,
  IconClock,
} from "@/components/icons/appIcons";
import Icon from "@/components/icons";
import BaseCard from "@/components/base-card/BaseCard";
import { BodyTextInline, Heading } from "@/components/typography";
import { statusColours } from "@/styles/semanticColours";
import { useInPopUp } from "@/components/page-message/InPopUp";
import { usePageOutcomeSlot } from "@/components/page-message/PageMessageContext";
import { useInPageOutcomes } from "@/components/page-message/PageOutcomes";
import { MESSAGE_CARD_FOCUS } from "@/components/page-message/messageCardFocus";
import { scrollToTitle } from "@/components/page-message/scrollToTitle";
import { useFormContext } from "./FormContext";
import classes from "./FormStatus.module.css";

type FormStatusVariant =
  "success" | "partial_success" | "error" | "validation_error" | "timeout";

/**
 * The line a failure adds when `retainsDraft` is set. ADR 0004 needs a
 * refused save, such as one somebody else's save overtook, to say the draft
 * is still there.
 */
export const DRAFT_KEPT = "Your entries have not been cleared.";

/** The variants that report a failure: they take focus and can say the draft was kept. */
const FAILURES: ReadonlySet<FormStatusVariant> = new Set([
  "error",
  "timeout",
  "validation_error",
]);

/** A button beneath the message. It always opens in a new tab. */
export interface FormStatusAction {
  /** The button's words, such as "Open latest version" */
  label: string;
  /** Where the button goes */
  href: string;
}

interface FormStatusPropsFromContext {
  /** When used inside a <Form>, no props needed */
  variant?: never;
  title?: never;
  description?: never;
  onDismiss?: never;
  action?: never;
  takesFocus?: never;
  /** On a failure, add a line saying the entries have not been cleared */
  retainsDraft?: boolean;
  /**
   * A link that helps someone recover, such as one to the latest version,
   * shown straight after the card under the page's title. Give it only
   * while it applies, such as after a refused save.
   */
  recovery?: ReactNode;
}

interface FormStatusPropsManual {
  /** Visual variant - for Storybook or standalone use */
  variant: FormStatusVariant;
  /** Status title */
  title: string;
  /** Optional description */
  description?: ReactNode;
  /** Called when dismiss button is clicked */
  onDismiss?: () => void;
  /** A button beneath the message, opening in a new tab so a draft stays open */
  action?: FormStatusAction;
  /** On a failure, add a line saying the entries have not been cleared */
  retainsDraft?: boolean;
  recovery?: never;
  /**
   * A failure takes focus as it appears, so it is heard. False leaves the
   * focus alone, for a failure shown beneath a louder alert that has taken
   * focus already. Defaults to true.
   */
  takesFocus?: boolean;
  /**
   * Leave the page where it is as the card appears. For news that arrives
   * on its own, such as a newer version saved while somebody types further
   * down: scrolling to it would take them away from their work. Not for a
   * failure, which takes focus so it is heard.
   */
  stayPut?: boolean;
}

export type FormStatusProps = FormStatusPropsFromContext | FormStatusPropsManual;

const VARIANT_CONFIG: Record<
  FormStatusVariant,
  {
    bg: string;
    icon: React.ReactElement;
    role: "status" | "alert";
    live: "polite" | "assertive";
  }
> = {
  success: {
    bg: statusColours.success.bg,
    icon: <IconCheck />,
    role: "status",
    live: "polite",
  },
  partial_success: {
    bg: statusColours.warning.bg,
    icon: <IconAlertTriangle />,
    role: "status",
    live: "polite",
  },
  error: {
    bg: statusColours.alert.bg,
    icon: <IconAlertCircle />,
    role: "alert",
    live: "assertive",
  },
  timeout: {
    bg: statusColours.warning.bg,
    icon: <IconClock />,
    role: "alert",
    live: "assertive",
  },
  validation_error: {
    bg: statusColours.warning.bg,
    icon: <IconAlertTriangle />,
    role: "alert",
    live: "assertive",
  },
};

function isManualProps(props: FormStatusProps): props is FormStatusPropsManual {
  return "variant" in props && props.variant !== undefined;
}

/**
 * The card itself, always called with resolved props, hooks safe.
 * `PageMessageDisplay` draws it directly, since it is in the page's slot
 * already.
 */
export function FormStatusCard({
  variant,
  title,
  description,
  onDismiss,
  action,
  retainsDraft = false,
  stayPut = false,
  takesFocus = true,
}: {
  variant: FormStatusVariant;
  title: string;
  description?: ReactNode;
  onDismiss?: () => void;
  action?: FormStatusAction;
  retainsDraft?: boolean;
  stayPut?: boolean;
  takesFocus?: boolean;
}) {
  const config = VARIANT_CONFIG[variant];
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const theme = useMantineTheme();
  const narrow = useMediaQuery(`(max-width: ${theme.breakpoints.sm})`, false, {
    getInitialValueInEffect: false,
  });
  const failure = FAILURES.has(variant);
  const detail =
    failure && retainsDraft ? (
      <>
        {description}
        {description ? " " : null}
        {DRAFT_KEPT}
      </>
    ) : (
      description
    );

  // Scroll into view whenever the card appears (mounts) or the message
  // changes. A failure also takes focus, so a keyboard or screen reader user
  // lands on it rather than on the button they pressed.
  useEffect(() => {
    // Focus at once, as the card appears, so nothing else is focused in
    // between; the scroll waits for the layout to settle.
    if (failure && takesFocus) ref.current?.focus({ preventScroll: true });
    if (stayPut && !failure) return;

    // Under the page's title, the page scrolls up to the title, so the
    // title and the card both show; anywhere else, to the card.
    const id = requestAnimationFrame(() => {
      if (ref.current) scrollToTitle(ref.current, reducedMotion ? "instant" : "smooth");
    });
    return () => cancelAnimationFrame(id);
  }, [reducedMotion, failure, stayPut, takesFocus]);

  return (
    // The role sits on the element that takes focus, so a screen reader
    // lands on the alert itself rather than on a box around it.
    <div
      ref={ref}
      tabIndex={failure ? -1 : undefined}
      className={MESSAGE_CARD_FOCUS}
      role={config.role}
      aria-live={config.live}
      data-testid="form-status"
      style={{
        // Clear of a fixed header, such as the app's ribbon: Mantine's
        // AppShell sets its height here. Without it the card's title
        // scrolled under the ribbon.
        scrollMarginTop: "calc(var(--app-shell-header-offset, 0rem) + 1.25rem)",
      }}
    >
      <BaseCard bg={config.bg}>
        <Group gap="md" wrap="nowrap" align="flex-start" justify="space-between">
          {/* Free to shrink, so a long button label wraps on a narrow phone
              rather than pushing the card wider than the page. */}
          {/* On a narrow phone the icon sits above the title, so the title
              has the card's width and keeps each word whole. */}
          <Flex
            direction={narrow ? "column" : "row"}
            gap="md"
            wrap="nowrap"
            align="flex-start"
            miw={0}
          >
            <Box
              style={{
                flexShrink: 0,
                position: "relative",
                top: narrow ? undefined : "-0.625rem",
              }}
            >
              <Icon icon={config.icon} size="lg" />
            </Box>
            <Stack gap={4} miw={0}>
              <Heading c="white">{title}</Heading>
              {detail && <BodyTextInline c="white">{detail}</BodyTextInline>}
              {action && (
                <Box mt="xs">
                  <Button
                    component="a"
                    href={action.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="white"
                    color={config.bg}
                    size="md"
                    classNames={{ root: classes.action, label: classes.actionLabel }}
                  >
                    {action.label}
                    <VisuallyHidden> (opens in a new tab)</VisuallyHidden>
                  </Button>
                </Box>
              )}
            </Stack>
          </Flex>
          {onDismiss && (
            <CloseButton
              onClick={onDismiss}
              aria-label="Dismiss"
              c="white"
              variant="transparent"
              style={{ flexShrink: 0 }}
            />
          )}
        </Group>
      </BaseCard>
    </div>
  );
}

/**
 * Context-aware wrapper - reads from Form context. It draws under the
 * page's title, in the slot `PageHeader` holds, wherever the form is on
 * the page. Inside a pop-up, or with no slot, it draws where it is
 * written.
 */
function FormStatusFromContext({
  retainsDraft,
  recovery,
}: {
  retainsDraft?: boolean;
  recovery?: ReactNode;
}) {
  const ctx = useFormContext();
  const slot = usePageOutcomeSlot();
  const inPopUp = useInPopUp();
  const grouped = useInPageOutcomes();

  if (
    ctx.formState === "idle" ||
    ctx.formState === "validating" ||
    ctx.formState === "submitting" ||
    !ctx.statusMessage
  ) {
    return null;
  }

  const card = (
    <>
      <FormStatusCard
        variant={ctx.formState}
        title={ctx.statusMessage.title}
        description={ctx.statusMessage.description}
        onDismiss={ctx.dismissStatus}
        action={ctx.statusMessage.action}
        retainsDraft={retainsDraft && !ctx.statusMessage.nothingSent}
      />
      {recovery}
    </>
  );

  return slot && !inPopUp && !grouped ? createPortal(card, slot) : card;
}

/**
 * A card given its message, drawn under the page's title wherever it is
 * written, as a form's own status is. Inside a pop-up, or with no slot, it
 * draws where it is written.
 */
function FormStatusFromProps(props: FormStatusPropsManual) {
  const slot = usePageOutcomeSlot();
  const inPopUp = useInPopUp();
  const grouped = useInPageOutcomes();
  const card = (
    <FormStatusCard
      variant={props.variant}
      title={props.title}
      description={props.description}
      onDismiss={props.onDismiss}
      action={props.action}
      retainsDraft={props.retainsDraft}
      stayPut={props.stayPut}
      takesFocus={props.takesFocus}
    />
  );

  return slot && !inPopUp && !grouped ? createPortal(card, slot) : card;
}

export default function FormStatus(props: FormStatusProps) {
  if (isManualProps(props)) {
    return <FormStatusFromProps {...props} />;
  }

  return <FormStatusFromContext retainsDraft={props.retainsDraft} recovery={props.recovery} />;
}
