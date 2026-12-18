/**
 * RadioField Component
 *
 * Atomic radio group component for form selections. Wraps Mantine's
 * Radio.Group with consistent sizing, label styling, and dark-mode
 * compatible colours from the design system.
 */

import { Box, Radio, Stack } from "@mantine/core";
import { useId, type ReactNode } from "react";
import { ErrorMessage } from "@/components/typography";
import FieldDescription from "@/components/typography/FieldDescription";
import classes from "./RadioField.module.css";

interface RadioOption {
  /** Unique value for this option */
  value: string;
  /** Display label */
  label: string;
  /**
   * A line under the option's label, saying what choosing it means. A
   * screen reader reads it with the option.
   */
  description?: string;
  /**
   * Content shown under the option, such as the exact text choosing it
   * keeps. A screen reader reads it with the option. Unlike `description`,
   * it may hold a box of its own.
   */
  detail?: ReactNode;
}

interface RadioFieldProps {
  /** Field label displayed above the radio group */
  label?: ReactNode;
  /** Available options */
  options: RadioOption[];
  /** Currently selected value (controlled) */
  value: string | null;
  /** Called when selection changes */
  onChange: (value: string) => void;
  /** Whether the field is disabled */
  disabled?: boolean;
  /** Whether the field is required */
  required?: boolean;
  /** Optional description below the label */
  description?: string;
  /** Error message displayed below the radio group */
  error?: string;
}

const fieldStyles = {
  label: {
    fontSize: "var(--mantine-font-size-md)",
    color: "var(--mantine-color-text)",
    marginBottom: "0.25rem",
  },
};

const radioStyles = {
  label: {
    fontSize: "var(--mantine-font-size-md)",
    fontWeight: 500,
    color: "var(--mantine-color-text)",
  },
  // The dot is 3.41:1 on the checked radio's purple, primary 5, in both
  // schemes. Secondary 5 was 2.68:1, under WCAG 2.2 AA's 3:1 for a graphic.
  icon: {
    color: "var(--mantine-color-secondary-2)",
  },
  // At the body size and in the foundation colour, as every other text is.
  description: {
    fontSize: "var(--mantine-font-size-md)",
    color: "var(--mantine-color-text)",
  },
};

/**
 * RadioField renders a labelled group of radio buttons with consistent
 * sizing and dark-mode support.
 */
export default function RadioField({
  label,
  options,
  value,
  onChange,
  disabled = false,
  required = false,
  description,
  error,
}: RadioFieldProps) {
  const detailId = useId();

  return (
    <Radio.Group
      label={label}
      value={value ?? ""}
      onChange={onChange}
      required={required}
      description={description ? <FieldDescription>{description}</FieldDescription> : undefined}
      error={error ? <ErrorMessage>{error}</ErrorMessage> : undefined}
      styles={fieldStyles}
    >
      <Stack gap="sm" mt={label ? "xs" : undefined}>
        {options.map((opt) => (
          <div key={opt.value} className={classes.option} data-disabled={disabled || undefined}>
            <Radio
              value={opt.value}
              label={opt.label}
              description={opt.description}
              aria-describedby={opt.detail ? `${detailId}-${opt.value}` : undefined}
              disabled={disabled}
              styles={radioStyles}
              classNames={{
                radio: classes.radio,
                inner: classes.inner,
                label: classes.label,
              }}
            />
            {opt.detail && (
              <Box id={`${detailId}-${opt.value}`} className={classes.detail}>
                {opt.detail}
              </Box>
            )}
          </div>
        ))}
      </Stack>
    </Radio.Group>
  );
}

export type { RadioOption, RadioFieldProps };
