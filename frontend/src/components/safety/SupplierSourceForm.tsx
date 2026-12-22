/**
 * SupplierSourceForm Component
 *
 * Uploads a supplier's DCB0129 safety case to a safety file. The CSO says
 * whose document it is and which version, chooses a Word document or a PDF,
 * and confirms it holds no patient data. Nothing is uploaded without that
 * confirmation.
 *
 * The supplier's details are what the document says about itself: Turva
 * records them as given and marks them as not verified. The file's type
 * is checked here by the browser, and again by the server from the file's
 * own bytes, so a renamed file is still refused.
 *
 * A failed upload is reported by the page, directly below its title, with
 * `FormStatus`. The entries stay as they were. When the server says another
 * document already states the same reference and version, the page passes
 * `clashWith`, and the CSO may confirm that both are kept.
 *
 * The fields stay editable while the upload is sent. `onDraftChange` tells
 * the page, on every change, whether anything differs from the blank form,
 * so it can guard leaving with `useDirtyFormNavigation`. `readOnly` holds
 * the form once an upload has answered after more was changed: that draft
 * belongs to the upload already made, and is never sent again.
 *
 * @example
 * ```tsx
 * <SupplierSourceForm
 *   onSubmit={(input, file, confirmClash) => void upload(input, file, confirmClash)}
 *   onCancel={() => void navigate(listPath)}
 *   saving={saving}
 *   fieldErrors={fieldErrors}
 * />
 * ```
 */

import { Stack } from "@mantine/core";
import { useEffect, useRef, useState, type FormEvent } from "react";

import ButtonPair from "@/components/button/ButtonPair";
import { CheckboxField, DateField, TextField } from "@/components/form";
import MediaDropzone from "@/components/media-dropzone";
import { BodyText, BodyTextBold, ErrorMessage } from "@/components/typography";
import { SUPPLIER_DOCUMENT_TYPES, type SupplierSourceInput } from "@/lib/safety";

import { supplierSourceProblems } from "./supplierSource";

export interface SupplierSourceFormProps {
  /** Called with the details, the chosen file, and whether a clash was confirmed */
  onSubmit: (input: SupplierSourceInput, file: File, confirmClash: boolean) => void;
  onCancel: () => void;
  /** True while the upload is under way */
  saving?: boolean;
  /** Messages the server gave for particular fields */
  fieldErrors?: Partial<Record<string, string>>;
  /** Sources that already state this reference and version, which the CSO may confirm keeping beside */
  clashWith?: string[];
  /**
   * Called after every change with whether the form differs from the blank
   * one: a detail entered, a file chosen or the tick set. Not called as it opens.
   */
  onDraftChange?: (changed: boolean) => void;
  /** Holds the form: shown as it is, with nothing to change and no Upload */
  readOnly?: boolean;
  /**
   * Called on every press of Upload that finds problems, with how many
   * fields need attention, so the page can say so directly below its title.
   * Each problem also shows beside its own field.
   */
  onProblems?: (count: number) => void;
}

const BLANK: SupplierSourceInput = {
  title: "",
  supplier: "",
  supplier_reference: "",
  supplier_version: "",
  supplier_date: "",
  no_patient_data: false,
};

export default function SupplierSourceForm({
  onSubmit,
  onCancel,
  saving = false,
  fieldErrors = {},
  clashWith = [],
  onDraftChange,
  readOnly = false,
  onProblems,
}: SupplierSourceFormProps) {
  const [value, setValue] = useState<SupplierSourceInput>(BLANK);
  const [file, setFile] = useState<File | null>(null);
  const [refusedType, setRefusedType] = useState(false);
  const [confirmClash, setConfirmClash] = useState(false);
  const [tried, setTried] = useState(false);
  // The latest callback, so the effect below runs on a change to the draft alone.
  const draftChanged = useRef(onDraftChange);
  const opened = useRef(true);

  useEffect(() => {
    draftChanged.current = onDraftChange;
  });

  useEffect(() => {
    // The first run is the form opening, which changes nothing.
    if (opened.current) {
      opened.current = false;
      return;
    }

    const changed =
      file !== null ||
      (Object.keys(BLANK) as (keyof SupplierSourceInput)[]).some(
        (key) => value[key] !== BLANK[key],
      );

    draftChanged.current?.(changed);
  }, [value, file]);

  const problems = supplierSourceProblems(value, file);
  const shown = (key: keyof typeof problems) =>
    (tried ? problems[key] : undefined) ?? fieldErrors[key];

  function set<K extends keyof SupplierSourceInput>(key: K, next: SupplierSourceInput[K]) {
    setValue((current) => ({ ...current, [key]: next }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (saving || readOnly) return;

    const unconfirmed = clashWith.length > 0 && !confirmClash ? 1 : 0;
    const count = Object.keys(problems).length + unconfirmed;
    if (count > 0 || !file) {
      onProblems?.(Math.max(count, 1));
      return;
    }

    onSubmit(value, file, confirmClash);
  }

  return (
    <form onSubmit={submit} noValidate>
      <Stack gap="lg">
        <TextField
          label="Document title as per the supplier"
          required
          maxLength={200}
          value={value.title}
          readOnly={readOnly}
          onChange={(event) => set("title", event.currentTarget.value)}
          error={shown("title")}
        />
        <TextField
          label="Supplier"
          required
          maxLength={200}
          value={value.supplier}
          readOnly={readOnly}
          onChange={(event) => set("supplier", event.currentTarget.value)}
          error={shown("supplier")}
        />
        <TextField
          label="Document reference"
          description="The supplier's own reference for the document, if it gives one."
          maxLength={100}
          value={value.supplier_reference}
          readOnly={readOnly}
          onChange={(event) => set("supplier_reference", event.currentTarget.value)}
          error={fieldErrors["supplier_reference"]}
        />
        <TextField
          label="Version"
          description="The version the document gives itself, if any."
          maxLength={50}
          value={value.supplier_version}
          readOnly={readOnly}
          onChange={(event) => set("supplier_version", event.currentTarget.value)}
          error={fieldErrors["supplier_version"]}
        />
        <DateField
          label="Supplier's date"
          description="The date the document gives itself, if any."
          value={value.supplier_date || null}
          readOnly={readOnly}
          onChange={(next) => set("supplier_date", next ?? "")}
          error={fieldErrors["supplier_date"]}
        />

        <Stack gap="xs">
          <BodyTextBold>Document</BodyTextBold>
          <BodyText>
            The Word version, or a PDF. A scanned PDF is kept, but Turva cannot read text from
            it, so its hazards would need copying by hand.
          </BodyText>
          <MediaDropzone
            accept={[...SUPPLIER_DOCUMENT_TYPES]}
            label={
              file
                ? "Drop another file, or click to choose one"
                : "Drop a Word document or PDF, or click to browse"
            }
            disabled={saving || readOnly}
            onDrop={(chosen) => {
              setFile(chosen);
              setRefusedType(false);
            }}
            onReject={() => setRefusedType(true)}
          />
          {/* The name on its own line, where a long one can wrap: the drop
              zone's label cannot, and would push it off a phone's screen. */}
          {file && <BodyText>Chosen: {file.name}</BodyText>}
          {refusedType && (
            <ErrorMessage>
              That file is not a Word document or a PDF. Choose another.
            </ErrorMessage>
          )}
          {shown("file") && <ErrorMessage>{shown("file")}</ErrorMessage>}
        </Stack>

        <CheckboxField
          label="This document holds no patient data"
          description="A supplier's safety case should never contain patient data. If it does, do not upload it."
          checked={value.no_patient_data}
          disabled={readOnly}
          onChange={(event) => set("no_patient_data", event.currentTarget.checked)}
          error={shown("no_patient_data")}
        />

        {clashWith.length > 0 && (
          <CheckboxField
            label={`Keep it beside ${clashWith.join(", ")}`}
            description="Another document already states this reference and version, but its contents differ. Confirm both should be kept."
            checked={confirmClash}
            disabled={readOnly}
            onChange={(event) => setConfirmClash(event.currentTarget.checked)}
            error={
              tried && !confirmClash
                ? "Confirm keeping both, or change the details."
                : undefined
            }
          />
        )}

        <ButtonPair
          acceptLabel="Upload"
          acceptType="submit"
          acceptLoading={saving}
          acceptDisabled={readOnly}
          onCancel={onCancel}
          cancelDisabled={saving}
        />
      </Stack>
    </form>
  );
}
