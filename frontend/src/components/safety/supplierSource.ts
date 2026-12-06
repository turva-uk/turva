/**
 * Helpers for the supplier document components: how a file is described
 * to a reader, and what an upload still needs before it is sent.
 */

import type { SupplierSourceInput } from "@/lib/safety";

/** "48,213 bytes" as "47 KB", for a reader rather than a disk. */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A Word document or a PDF, named as a person would. */
export function fileKind(mediaType: string): string {
  return mediaType === "application/pdf" ? "PDF" : "Word document";
}

/** What still needs filling in before the form can be sent. */
export function supplierSourceProblems(
  input: SupplierSourceInput,
  file: File | null,
): Partial<Record<keyof SupplierSourceInput | "file", string>> {
  const problems: Partial<Record<keyof SupplierSourceInput | "file", string>> = {};

  if (!input.title.trim()) problems.title = "Give the document's title.";
  if (!input.supplier.trim()) problems.supplier = "Name the supplier.";
  if (!input.reason.trim()) problems.reason = "Say why the document is in this file.";
  if (!file) problems.file = "Choose the document to upload.";
  if (!input.no_patient_data) {
    problems.no_patient_data = "Confirm the document holds no patient data.";
  }

  return problems;
}
