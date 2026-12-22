/**
 * The "Please check the highlighted fields" message for a form that keeps
 * its own draft, such as `HazardForm`, rather than using `Form`. The form
 * reports how many fields need attention on every press that finds a
 * problem, and the page shows this hook's message directly below its title.
 *
 * Each report mounts the message afresh, so it takes focus again on every
 * failed press, even when the same count is already showing. A save, or
 * dismissing it, clears it.
 *
 * @example
 * ```tsx
 * const problems = useProblemsStatus();
 *
 * <PageHeader title="Record a hazard" />
 * {problems.status}
 * <HazardForm onProblems={(count) => problems.report(count)} onSubmit={(input) => { problems.clear(); save(input); }} />
 * ```
 */

import { useCallback, useRef, useState, type ReactNode } from "react";

import FormStatus from "./FormStatus";
import { problemsMessage, type ProblemNoun } from "./problemsMessage";

interface Shown {
  count: number;
  /** Counts the failed presses, so each one mounts the message again */
  press: number;
  takesFocus: boolean;
}

export interface ProblemsStatus {
  /**
   * Says how many fields need attention, after a press that found problems.
   * The message takes focus as it appears, unless `takesFocus` is false,
   * for when a louder alert above it, such as `EditorIntegrityAlert`, took
   * focus in the same press.
   */
  report: (count: number, options?: { takesFocus?: boolean }) => void;
  /** Takes the message away, as a save does */
  clear: () => void;
  /** The message, or null when there is none */
  status: ReactNode;
}

export default function useProblemsStatus(noun: ProblemNoun = "field"): ProblemsStatus {
  const [shown, setShown] = useState<Shown | null>(null);
  // Never reset, so a press after a clear still mounts a new message.
  const presses = useRef(0);

  const report = useCallback(
    (count: number, { takesFocus = true }: { takesFocus?: boolean } = {}) => {
      presses.current += 1;
      setShown(count > 0 ? { count, press: presses.current, takesFocus } : null);
    },
    [],
  );
  const clear = useCallback(() => setShown(null), []);

  const status: ReactNode = shown ? (
    <FormStatus
      key={shown.press}
      variant="validation_error"
      {...problemsMessage(shown.count, noun)}
      onDismiss={clear}
      takesFocus={shown.takesFocus}
    />
  ) : null;

  return { report, clear, status };
}
