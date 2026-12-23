/**
 * A safety file's workshops, read apart from the file (ADR 0019), for the
 * overview's card and the Workshops page.
 */

import { useEffect, useState } from "react";

import { ApiError } from "@/api/client";
import type { WorkshopRecord } from "@/api/types";

import { getWorkshops } from "./api";

export interface Workshops {
  /** The workshops and whether the reader may record one, or null until read. */
  record: WorkshopRecord | null;
  /** Why they could not be read, or null. */
  error: string | null;
}

/**
 * Reads the workshops once for the file. A file whose repository is missing
 * has none to read, so `skip` leaves both null.
 */
export function useWorkshops(slug: string, skip = false): Workshops {
  const [record, setRecord] = useState<WorkshopRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (skip) return;
    const controller = new AbortController();

    getWorkshops(slug, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setRecord(loaded);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof ApiError ? reason.message : "Something went wrong.");
      });

    return () => controller.abort();
  }, [slug, skip]);

  return { record, error };
}
