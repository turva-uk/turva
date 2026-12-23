/**
 * Form Component
 *
 * Wrapper that owns form submission state and exposes it via context.
 * Builds on React Hook Form and extends it with Turva-specific states
 * (partial_success, timeout) and composite outcome modelling.
 *
 * See Form.mdx for registered fields, API error handling and the opened-version
 * contract. This wrapper does not itself save evidence or approve a safety case.
 */

import {
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  useForm,
  FormProvider,
  useFormState,
  type DefaultValues,
  type FieldValues,
  type FieldErrors,
  type FieldPath,
} from "react-hook-form";
import FormContext, {
  type FormState,
  type FormStatusMessage,
  type FormContextValue,
} from "./FormContext";
import { problemsMessage } from "./problemsMessage";
import ConfirmModal from "@/components/confirm-modal/ConfirmModal";
import { useDirtyFormNavigation } from "@/components/warnings";

export interface FormSubmitResult<T extends FieldValues = FieldValues> {
  /** Resulting state after submission */
  state: "success" | "partial_success" | "error" | "validation_error";
  /** Status message to display */
  message: FormStatusMessage;
  /**
   * Messages the server gave for particular fields, by field name. Each is
   * shown under its field, as a validation message would be, and the draft
   * is kept. See `apiFailure` in `@/lib/forms`.
   */
  fieldErrors?: Partial<Record<FieldPath<T>, string>>;
}

/** Whether a key of a result's `fieldErrors` names one of the form's fields. */
function isFieldPath<T extends FieldValues>(
  fieldErrors: Partial<Record<FieldPath<T>, string>>,
  key: string,
): key is FieldPath<T> {
  return Object.hasOwn(fieldErrors, key);
}

export interface FormConfirmConfig<T extends FieldValues = FieldValues> {
  /**
   * Ask only when this returns true for the values being saved; any other
   * save goes straight through. Without it, every save asks.
   */
  when?: (data: T) => boolean;
  /** Bold centred heading in the modal */
  title?: string;
  /** Message body, or a function of the values being saved, to say what will change */
  children: ReactNode | ((data: T) => ReactNode);
  /** Red action button label (defaults to "Confirm") */
  acceptLabel?: string;
  /** Label shown during submission (defaults to "Confirming…") */
  submittingLabel?: string;
  /** Outline button label (defaults to "Cancel") */
  cancelLabel?: string;
  /** Centred icon above title/message */
  icon?: ReactElement;
}

export interface FormProps<T extends FieldValues> {
  /** Default form values */
  defaultValues?: DefaultValues<T>;
  /**
   * Submit handler, sync or async: receives validated data, returns result.
   *
   * It is given no abort signal, on purpose. Cancelling a save only stops the
   * browser waiting; the server may still write. The form keeps the save
   * button held until this promise settles, so a second press cannot write
   * twice, and that only holds while the request runs to its real answer.
   */
  onSubmit: (data: T) => FormSubmitResult<T> | Promise<FormSubmitResult<T>>;
  /** Synchronous navigation after full success, only when no newer edits exist. */
  onSuccess?: (data: T) => void;
  /** Label for the submit button (defaults to "Save") */
  submitLabel?: string;
  /** Label shown during submission (defaults to "Saving…") */
  submittingLabel?: string;
  /** Timeout in milliseconds - triggers timeout state (defaults to 30000) */
  timeoutMs?: number;
  /** When true, submit button is disabled until the form is dirty (defaults to false) */
  disableWhenClean?: boolean;
  /** When provided, a confirmation modal gates submission after validation passes */
  confirm?: FormConfirmConfig<T>;
  /**
   * The error shown when the form is sent with nothing changed. When given,
   * such a press sends nothing and shows this under the page's title, so a
   * press that would save what is already recorded never reads as a save.
   * Without it, an unchanged form is sent like any other.
   */
  unchanged?: FormStatusMessage;
  /** Block navigation when form is dirty (defaults to true) */
  blockNavigation?: boolean;
  /** Form content (FormStatus, fields, SubmitButton) */
  children: ReactNode;
}

/**
 * Form wrapper that owns submission state and provides it via context.
 */
export default function Form<T extends FieldValues>({
  defaultValues,
  onSubmit,
  onSuccess,
  submitLabel = "Save",
  submittingLabel = "Saving\u2026",
  timeoutMs = 30_000,
  disableWhenClean = false,
  confirm,
  unchanged,
  blockNavigation = true,
  children,
}: FormProps<T>) {
  // A field is first checked when somebody leaves it, never while they are
  // still typing it, as GOV.UK and NHS guidance ask: an error before they
  // have finished reads as a mistake they made. Once left, it is checked on
  // every change, so a fixed error clears at once. `SubmitButton` can be
  // pressed on an incomplete form: the press checks every field, shows each
  // error beside its field, and the status message under the title says how
  // many need attention. Focus goes to that message, not to the first field
  // with an error, so React Hook Form is told not to move it. The message
  // shows nothing while a press is being checked, so every failed press
  // mounts it afresh and it takes focus again.
  const methods = useForm<T>({ defaultValues, mode: "onTouched", shouldFocusError: false });
  const [formState, setFormState] = useState<FormState>("idle");
  const [statusMessage, setStatusMessage] = useState<FormStatusMessage | null>(null);
  // True from the moment a save is sent until its handler settles.
  const inFlightRef = useRef(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(false);
  const [submissionPending, setSubmissionPending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const pendingDataRef = useRef<T | null>(null);
  const [confirmMessage, setConfirmMessage] = useState<ReactNode>(null);
  const { isDirty } = useFormState({ control: methods.control });
  const hasPendingOperation = useCallback(() => busyRef.current, []);

  // Dirty values and unresolved requests stay protected whatever the last
  // status message says. Only an explicit onSuccess may move on, and never
  // over newer edits.
  const leaving = useDirtyFormNavigation({
    unsaved: isDirty,
    saving: submissionPending || formState === "validating" || confirmOpen,
    isBusy: hasPendingOperation,
    onLeave: () => methods.reset(),
    enabled: blockNavigation,
  });
  const { noteEdit, startSave, editedSinceSave, leaveWithoutAsking } = leaving;

  useEffect(
    () =>
      methods.subscribe({
        formState: { values: true },
        callback: noteEdit,
      }),
    [methods, noteEdit],
  );
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const dismissStatus = useCallback(() => {
    setStatusMessage(null);
    if (
      formState === "success" ||
      formState === "error" ||
      formState === "partial_success" ||
      formState === "validation_error" ||
      formState === "timeout"
    ) {
      setFormState("idle");
    }
  }, [formState]);

  const handleSubmit = useCallback(
    async (data: T) => {
      setFormState("submitting");
      setSubmissionPending(true);
      setStatusMessage(null);

      inFlightRef.current = true;

      // The timeout only says the outcome is unknown. It never cancels the
      // request, which the server may still be writing.
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        if (!mountedRef.current) return;
        setFormState("timeout");
        setStatusMessage({
          title: "Request timed out",
          description:
            "Turva has not confirmed the outcome. Your entries are still here. The request may have saved; wait for it to finish and check the recorded version before retrying.",
        });
      }, timeoutMs);

      try {
        const result = await onSubmit(data);

        clearTimeout(timeoutId);
        // A late answer cannot turn an uncertain outcome into a fresh save.
        if (!mountedRef.current || timedOut) return;
        const newerEdits = editedSinceSave();
        setFormState(result.state);
        setStatusMessage(result.message);

        const fieldErrors: Partial<Record<FieldPath<T>, string>> = result.fieldErrors ?? {};
        for (const name of Object.keys(fieldErrors)) {
          if (!isFieldPath<T>(fieldErrors, name)) continue;

          const message = fieldErrors[name];
          if (message) methods.setError(name, { type: "server", message });
        }

        if (result.state === "success" || result.state === "partial_success") {
          const currentValues = methods.getValues();
          methods.reset(data, { keepValues: true });
          methods.reset(currentValues, { keepDefaultValues: true });
        }
        if (result.state === "success" && !newerEdits && onSuccess) {
          try {
            leaveWithoutAsking(() => onSuccess(data));
          } catch {
            setFormState("partial_success");
            setStatusMessage({
              title: "Saved, but could not open the next page",
              description:
                "Your submitted entries were saved. You can navigate manually; do not resubmit them to open the page.",
            });
          }
        }
      } catch {
        clearTimeout(timeoutId);
        if (!mountedRef.current || timedOut) return;
        setFormState("error");
        setStatusMessage({
          title: "Something went wrong",
          description:
            "Turva could not confirm the outcome. Your entries are still here. Check whether the change took effect before trying again.",
        });
      } finally {
        clearTimeout(timeoutId);
        inFlightRef.current = false;
        busyRef.current = false;
        if (mountedRef.current) setSubmissionPending(false);
      }
    },
    [onSubmit, onSuccess, timeoutMs, methods, editedSinceSave, leaveWithoutAsking],
  );

  const handleInvalid = useCallback((errors: FieldErrors<T>) => {
    busyRef.current = false;
    const count = Object.keys(errors).length;

    setFormState("validation_error");
    setStatusMessage(problemsMessage(count));
  }, []);

  const handleValidated = useCallback(
    (data: T) => {
      if (!mountedRef.current) {
        busyRef.current = false;
        return;
      }

      // Nothing differs from what the form opened with, or last saved, so
      // there is nothing to send.
      if (unchanged && !isDirty) {
        busyRef.current = false;
        setFormState("error");
        setStatusMessage({ ...unchanged, nothingSent: true });
        return;
      }

      if (confirm && (confirm.when?.(data) ?? true)) {
        pendingDataRef.current = data;
        setConfirmMessage(
          typeof confirm.children === "function" ? confirm.children(data) : confirm.children,
        );
        setConfirmOpen(true);
        setFormState("idle");
      } else {
        void handleSubmit(data);
      }
    },
    [confirm, handleSubmit, unchanged, isDirty],
  );

  const handleConfirmAccept = useCallback(async () => {
    setConfirmOpen(false);
    if (pendingDataRef.current) {
      await handleSubmit(pendingDataRef.current);
      pendingDataRef.current = null;
    }
  }, [handleSubmit]);

  const handleConfirmClose = useCallback(() => {
    setConfirmOpen(false);
    pendingDataRef.current = null;
    // ConfirmModal's completion also calls this; never unlock an active write.
    if (!inFlightRef.current) busyRef.current = false;
  }, []);

  const contextValue: FormContextValue = {
    formState,
    statusMessage,
    dismissStatus,
    methods: methods as unknown as FormContextValue["methods"],
    submitLabel,
    submittingLabel,
    disableWhenClean,
    submissionPending,
  };

  return (
    <FormContext.Provider value={contextValue}>
      <FormProvider {...methods}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (busyRef.current) return;
            busyRef.current = true;
            startSave();
            setFormState("validating");
            void methods
              .handleSubmit(
                handleValidated,
                handleInvalid,
              )(event)
              .catch(() => {
                busyRef.current = false;
                if (!mountedRef.current) return;
                setFormState("error");
                setStatusMessage({
                  title: "Could not validate the form",
                  description: "Your entries are still here. Please try again.",
                });
              });
          }}
          noValidate
        >
          {children}
        </form>
        {leaving.guard}
        {confirm && (
          <ConfirmModal
            opened={confirmOpen}
            onClose={handleConfirmClose}
            onAccept={handleConfirmAccept}
            title={confirm.title}
            acceptLabel={confirm.acceptLabel}
            submittingLabel={confirm.submittingLabel}
            cancelLabel={confirm.cancelLabel}
            icon={confirm.icon}
          >
            {confirmMessage}
          </ConfirmModal>
        )}
      </FormProvider>
    </FormContext.Provider>
  );
}
