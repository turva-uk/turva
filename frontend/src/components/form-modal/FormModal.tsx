/**
 * FormModal Component
 *
 * A short form in a modal, opened from a page without leaving it, such as
 * "Invite a member" from an organisation's invitations table. The person
 * fills it in and sends it; once it has arrived the form gives way to the
 * result and a Close button, so they see it worked before the modal goes.
 *
 * - **A full success** shows a green tick beside its title.
 * - **A partial success**, such as an invitation recorded but its email not
 *   sent, shows a warning triangle beside its title, with its explanation,
 *   so it is never mistaken for a plain success.
 * - **A failure** stays on the form, with the message above the buttons and
 *   the draft kept, so the person can correct it and send again.
 *
 * The result is text, never a filled card such as `ResultMessage` or
 * `StateMessage`, which is too big for a modal.
 *
 * The modal cannot be closed while a send is under way: not by Cancel,
 * Escape or anything else. The server may still be writing, and closing
 * would let the same thing be sent twice. A click outside never closes it,
 * so a typed draft is not lost by accident.
 *
 * Sending is the caller's `onSubmit`, so the modal knows nothing of the
 * network: the page passes its request, stories and tests pass a stub.
 *
 * @example
 * ```tsx
 * <FormModal<InviteValues>
 *   opened={opened}
 *   onClose={() => setOpened(false)}
 *   title="Invite a member"
 *   intro="An invitation grants membership only."
 *   defaultValues={{ email: "" }}
 *   onSubmit={invite}
 *   submitLabel="Send membership invitation"
 *   submittingLabel="Sending…"
 * >
 *   <InviteFields />
 * </FormModal>
 * ```
 */

import { Box, Group, Modal, Stack } from "@mantine/core";
import { useState, type ReactElement, type ReactNode } from "react";
import type { DefaultValues, FieldValues } from "react-hook-form";

import ButtonPair from "@/components/button/ButtonPair";
import { Form, FormStatusNarrow, SubmitButton } from "@/components/form/Form";
import type { FormStatusMessage, FormSubmitResult } from "@/components/form/Form";
import Icon from "@/components/icons";
import { IconAlertTriangle, IconCheck } from "@/components/icons/appIcons";
import { BodyText, BodyTextBold, Heading } from "@/components/typography";
import { statusColours } from "@/styles/semanticColours";

export interface FormModalProps<T extends FieldValues> {
  /** Whether the modal is open */
  opened: boolean;
  /** Called on Cancel, Close or Escape, never while a send is under way */
  onClose: () => void;
  /** The modal's heading, which also names the dialog */
  title: string;
  /** A sentence or two above the fields */
  intro?: ReactNode;
  /** The form's starting values */
  defaultValues: DefaultValues<T>;
  /** Sends the form, and says how it went */
  onSubmit: (data: T) => Promise<FormSubmitResult<T>>;
  /** The send button's label */
  submitLabel: string;
  /** The send button's label while sending (defaults to "Sending…") */
  submittingLabel?: string;
  /** The fields, which reach the form through `useFormContext` */
  children: ReactNode;
}

type Outcome = { variant: "success" | "warning"; message: FormStatusMessage };

const OUTCOME_ICONS: Record<Outcome["variant"], ReactElement> = {
  success: <IconCheck />,
  warning: <IconAlertTriangle />,
};

/** How the send went, as text: a small coloured icon, the title in bold, then why. */
function Result({ variant, message }: Outcome) {
  return (
    <Stack gap="xs" role="status" data-testid="form-modal-result">
      <Group gap="sm" wrap="nowrap" align="flex-start">
        {/* `fg`, not `bg`: it follows the colour scheme, so the icon shows in both. */}
        <Box c={statusColours[variant].fg} lh={0} style={{ flexShrink: 0 }}>
          <Icon icon={OUTCOME_ICONS[variant]} size="md" />
        </Box>
        <BodyTextBold>{message.title}</BodyTextBold>
      </Group>
      {message.description && <BodyText>{message.description}</BodyText>}
    </Stack>
  );
}

export default function FormModal<T extends FieldValues>({
  opened,
  onClose,
  title,
  intro,
  defaultValues,
  onSubmit,
  submitLabel,
  submittingLabel = "Sending…",
  children,
}: FormModalProps<T>) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [sending, setSending] = useState(false);

  function close() {
    if (sending) return;

    setOutcome(null);
    onClose();
  }

  async function submit(data: T): Promise<FormSubmitResult<T>> {
    setSending(true);

    try {
      const result = await onSubmit(data);

      if (result.state === "success") {
        setOutcome({ variant: "success", message: result.message });
      } else if (result.state === "partial_success") {
        setOutcome({ variant: "warning", message: result.message });
      }

      return result;
    } finally {
      setSending(false);
    }
  }

  // Closed, it renders nothing, so the next opening starts a fresh form.
  if (!opened) return null;

  return (
    <Modal
      opened={opened}
      onClose={close}
      closeOnClickOutside={false}
      closeOnEscape={!sending}
      withCloseButton={false}
      centered
      size="lg"
    >
      <Stack gap="md" py="md">
        {/*
          Mantine's modal title, so the dialog is named by it, drawn as a
          plain wrapper round our own heading, which stays the h2.
        */}
        <Modal.Title renderRoot={(props) => <div {...props} />}>
          <Heading>{title}</Heading>
        </Modal.Title>

        {outcome ? (
          <>
            <Result {...outcome} />
            <ButtonPair acceptLabel="Close" onAccept={close} />
          </>
        ) : (
          <>
            {intro && <BodyText>{intro}</BodyText>}
            <Form<T>
              defaultValues={defaultValues}
              onSubmit={submit}
              submitLabel={submitLabel}
              submittingLabel={submittingLabel}
              blockNavigation={false}
            >
              <Stack gap="md">
                {children}
                <FormStatusNarrow retainsDraft />
                <SubmitButton onCancel={close} />
              </Stack>
            </Form>
          </>
        )}
      </Stack>
    </Modal>
  );
}
