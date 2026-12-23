/**
 * FormModal Component
 *
 * A short form in a modal, opened from a page without leaving it, such as
 * "Invite a member" from an organisation's invitations table. The person
 * fills it in and sends it; once it has arrived the form gives way to the
 * result and a Close button, so they see it worked before the modal goes.
 *
 * - **A full success** shows a green tick beside its title. With
 *   `closeOnSuccess`, the modal closes instead, for a page that says how it
 *   went under its own title, as a mitigation's page does after delegating.
 * - **A partial success**, such as an invitation recorded but its email not
 *   sent, shows a warning triangle beside its title, with its explanation,
 *   so it is never mistaken for a plain success.
 * - **A failure** stays on the form, with the message at its top, under
 *   the modal's title and any intro, and the draft kept, so the person can
 *   correct it and send again. A press with a field empty or invalid puts
 *   focus on that message, and the person reads down into the fields.
 *
 * The result is text, never a filled card such as `ResultMessage` or
 * `PageStateMessage`, which is too big for a modal.
 *
 * Pressing Cancel leaves the focus where it was, as `SubmitButton` does
 * for both its buttons. The form checks a field when it is left, and the
 * first field has the focus as the modal opens, so otherwise an empty
 * required field would flash its error just before the modal went.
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

import { Stack } from "@mantine/core";
import { PopUpModal } from "@/components/page-message";
import { useState, type ReactNode } from "react";
import type { DefaultValues, FieldValues } from "react-hook-form";

import ButtonPair from "@/components/button/ButtonPair";
import { Form, FormStatusNarrow, SubmitButton } from "@/components/form/Form";
import type { FormStatusMessage, FormSubmitResult } from "@/components/form/Form";
import StatusLine from "@/components/message-cards/StatusLine";
import { BodyText, Heading } from "@/components/typography";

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
  /**
   * Close on a full success rather than show the result, because the page
   * says how it went. A partial success is still shown in the modal, so its
   * warning is not lost.
   */
  closeOnSuccess?: boolean;
}

type Outcome = { variant: "success" | "warning"; message: FormStatusMessage };

/** How the send went, as text: a small coloured icon, the title in bold, then why. */
function Result({ variant, message }: Outcome) {
  return (
    <StatusLine variant={variant} title={message.title} description={message.description} />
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
  closeOnSuccess = false,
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

      if (result.state === "success" && closeOnSuccess) {
        onClose();
      } else if (result.state === "success") {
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
    <PopUpModal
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
        <PopUpModal.Title renderRoot={(props) => <div {...props} />}>
          <Heading>{title}</Heading>
        </PopUpModal.Title>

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
                <FormStatusNarrow retainsDraft />
                {children}
                <SubmitButton onCancel={close} />
              </Stack>
            </Form>
          </>
        )}
      </Stack>
    </PopUpModal>
  );
}
