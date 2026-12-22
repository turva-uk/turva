/**
 * SubmitButton Component
 *
 * Subscribes to Form context to reflect submission state.
 * Composes ButtonPair for consistent sizing, layout, and cancel-button styling.
 *
 * The button can be pressed whenever the person can act, even with a field
 * empty or invalid: the press saves nothing, shows each field's error and the
 * form's "Please check the highlighted fields" message, and moves focus to
 * that message. It is unavailable only while a save is in progress, so
 * nothing is sent twice, or when the caller's `disabled` says the person
 * cannot act at all, such as an inactive member. A greyed-out button cannot
 * say what is missing.
 *
 * @example
 * ```tsx
 * // Inside a <Form> wrapper - no props needed
 * <SubmitButton />
 *
 * // With cancel button
 * <SubmitButton onCancel={() => navigate(-1)} cancelLabel="Back" />
 * ```
 */

import { Box, Loader } from "@mantine/core";
import type { MouseEvent } from "react";
import { useFormState } from "react-hook-form";
import ButtonPair from "@/components/button/ButtonPair";
import { useFormContext } from "./FormContext";

/**
 * Keeps the focus where it is when either button is pressed. A press moves
 * the focus before the click lands, so the field it leaves would be checked
 * first. On the save button, that field's error pushes the button down the
 * page before the press is released, and the click lands on nothing: the
 * person presses and nothing happens. On Cancel, an empty required field
 * would flash its error just before the form goes. Pressing save checks
 * every field anyway, and the keyboard is untouched.
 */
function keepFocusOnPress(event: MouseEvent<HTMLDivElement>) {
  const { target } = event;

  if (target instanceof Element && target.closest("button")) event.preventDefault();
}

interface SubmitButtonProps {
  /** Cancel button handler - if provided, renders a cancel button */
  onCancel?: () => void;
  /** Cancel button label (defaults to "Cancel") */
  cancelLabel?: string;
  /**
   * The person cannot act at all, such as a read-only record or an inactive
   * member. Never for a field that is empty or invalid: the press explains
   * that. OR'd with the checks for a save in progress.
   */
  disabled?: boolean;
}

export default function SubmitButton({
  onCancel,
  cancelLabel,
  disabled = false,
}: SubmitButtonProps) {
  const {
    formState,
    submitLabel,
    submittingLabel,
    disableWhenClean,
    methods,
    submissionPending,
  } = useFormContext();

  const { isDirty } = useFormState({ control: methods.control });
  const isDisabled =
    disabled ||
    submissionPending ||
    formState === "validating" ||
    formState === "submitting" ||
    (disableWhenClean && !isDirty);
  const isLoading = formState === "submitting";

  const effectiveCancelLabel =
    cancelLabel ??
    (formState === "success" || formState === "partial_success" ? "Back" : "Cancel");

  return (
    <Box onMouseDown={keepFocusOnPress}>
      <ButtonPair
        // 32px here, with the form's 16px gap, keeps the submit button 48px
        // below the last field, so it reads as the end of the form.
        mt="xl"
        acceptType="submit"
        acceptDisabled={isDisabled}
        cancelDisabled={
          submissionPending || formState === "validating" || formState === "submitting"
        }
        acceptTestId="submit-button"
        onCancel={onCancel}
        cancelLabel={effectiveCancelLabel}
        acceptChildren={
          <span style={{ display: "grid", placeItems: "center" }}>
            <span
              style={{
                gridArea: "1/1",
                visibility: isLoading ? "hidden" : "visible",
              }}
            >
              {submitLabel}
            </span>
            <span
              style={{
                gridArea: "1/1",
                visibility: isLoading ? "visible" : "hidden",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              <Loader size="xs" color="white" aria-hidden="true" />
              {submittingLabel}
            </span>
          </span>
        }
      />
    </Box>
  );
}
