/**
 * MiniStateMessage Component
 *
 * The small form of `StateMessage`, for a welcome page: a page in
 * `WelcomeLayout`, such as sign-in or password reset, whose form has 40% of
 * the width, where a filled card would be the loudest thing on the page. It
 * says how something went in one bordered line: the icon and the bold title
 * inside a thin border as wide as the column, with the description beneath
 * in the foundation text colour.
 *
 * - A success is green, a warning cyan, Turva's warning colour, and an
 *   error red. A success's and a warning's icon and border take their
 *   status colour's `fg`, a line's colour, with the title in the
 *   foundation text colour. An error's icon,
 *   border and title all take `--error-color`, the red `ErrorMessage` draws
 *   an error in, so an error never shows two reds.
 * - A success or a warning is a status, announced in its turn. An error is
 *   an alert, announced at once.
 *
 * It has two uses, as `FormStatus` has:
 *
 * - **Given a message**, it shows it, such as "Request sent" in place of a
 *   form, or an invitation link that cannot be used.
 * - **Inside a `<Form>`, given no message**, it reads the form. It shows
 *   nothing until a send fails, then the form's title in the red border
 *   with the reason beneath, and `retainsDraft` adds that the entries were
 *   kept. It takes focus on every failed press, so a keyboard or screen
 *   reader user lands on it rather than on the button they pressed. A
 *   form's success is not shown this way: the page says its own.
 *
 * A pop-up keeps `FormStatusNarrow`'s plain red line, and a page in
 * `MainLayout` keeps its cards.
 *
 * @example
 * ```tsx
 * <MiniStateMessage variant="success" title="Request sent" description={reply} />
 *
 * // Inside a <Form>, first, below the page's title
 * <MiniStateMessage retainsDraft />
 * ```
 */

import { Box, Group, Stack } from "@mantine/core";
import { useEffect, useRef, type ReactElement, type ReactNode } from "react";
import { DRAFT_KEPT } from "@/components/form/Form/FormStatus";
import { useFormContext } from "@/components/form/Form";
import Icon from "@/components/icons";
import { IconAlertCircle, IconAlertTriangle, IconCheck } from "@/components/icons/appIcons";
import { BodyText, BodyTextBold } from "@/components/typography";
import { statusColours } from "@/styles/semanticColours";
import classes from "./MiniStateMessage.module.css";

/** Whether it went well, needs attention or went wrong. */
export type MiniStateMessageVariant = "success" | "warning" | "error";

const ICONS: Record<MiniStateMessageVariant, ReactElement> = {
  success: <IconCheck />,
  warning: <IconAlertTriangle />,
  error: <IconAlertCircle />,
};

/**
 * One line of the bold title: the icon's box is this tall, with the icon
 * centred in it, so the icon sits level with the title's first line, however
 * many lines the title wraps onto.
 */
export const TITLE_LINE_HEIGHT =
  "calc(var(--mantine-font-size-md) * var(--mantine-line-height-md))";

const COLOURS: Record<MiniStateMessageVariant, string> = {
  success: statusColours.success.fg,
  warning: statusColours.warning.fg,
  error: "var(--error-color)",
};

interface MiniStateMessageGiven {
  /** Whether it went well, needs attention or went wrong */
  variant: MiniStateMessageVariant;
  /** What happened, in a few words, shown in bold inside the border */
  title: string;
  /** Why, or what to do next, shown beneath the border */
  description?: ReactNode;
  retainsDraft?: never;
}

interface MiniStateMessageFromForm {
  variant?: never;
  title?: never;
  description?: never;
  /** Add "Your entries have not been cleared." to a failed send */
  retainsDraft?: boolean;
}

export type MiniStateMessageProps = MiniStateMessageGiven | MiniStateMessageFromForm;

interface LineProps {
  variant: MiniStateMessageVariant;
  title: string;
  description?: ReactNode;
  /** Set for a form's failed send, which takes focus as it appears */
  takesFocus?: boolean;
}

function Line({ variant, title, description, takesFocus = false }: LineProps) {
  const ref = useRef<HTMLDivElement>(null);
  const colour = COLOURS[variant];

  useEffect(() => {
    // At once, as the line appears, as `FormStatus` does. Waiting for the
    // next frame let a person click back into a field first, and then the
    // late focus pulled the rest of their typing out of it.
    if (takesFocus) ref.current?.focus();
  }, [takesFocus]);

  return (
    <Stack
      ref={ref}
      gap="xs"
      role={variant === "error" ? "alert" : "status"}
      tabIndex={takesFocus ? -1 : undefined}
      className={classes.line}
      data-testid="mini-state-message"
    >
      <Group
        gap="sm"
        wrap="nowrap"
        align="flex-start"
        // A line's colour, never a `bg` fill, which is too faint for a border.
        bd={`1px solid ${colour}`}
        bdrs="md"
        px="sm"
        py="xs"
        data-testid="mini-state-message-title"
      >
        <Box c={colour} lh={0} h={TITLE_LINE_HEIGHT} className={classes.icon}>
          <Icon icon={ICONS[variant]} size="md" />
        </Box>
        <BodyTextBold c={variant === "error" ? colour : undefined}>{title}</BodyTextBold>
      </Group>
      {description && <BodyText>{description}</BodyText>}
    </Stack>
  );
}

function FromForm({ retainsDraft = false }: { retainsDraft?: boolean }) {
  const { formState, statusMessage } = useFormContext();

  if (formState !== "error" && formState !== "validation_error" && formState !== "timeout") {
    return null;
  }

  if (!statusMessage) return null;

  const { title, description } = statusMessage;
  const reason =
    description || retainsDraft ? (
      <>
        {description}
        {description && retainsDraft ? " " : null}
        {retainsDraft ? DRAFT_KEPT : null}
      </>
    ) : undefined;

  // Keyed by the message, so a second, different failure mounts a new line
  // and takes focus again.
  return (
    <Line
      key={`${formState}:${title}`}
      variant="error"
      title={title}
      description={reason}
      takesFocus
    />
  );
}

export default function MiniStateMessage(props: MiniStateMessageProps) {
  if (props.variant !== undefined) {
    return <Line variant={props.variant} title={props.title} description={props.description} />;
  }

  return <FromForm retainsDraft={props.retainsDraft} />;
}
