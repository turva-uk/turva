import type { SourceFile } from "@/guides/registry";

/**
 * What a link that downloads a file says after its title, such as
 * " (PDF, 501 KB, downloads)", so nobody is surprised by a download.
 */
export function fileNote(file: SourceFile): string {
  const kilobytes = file.bytes / 1024;
  const size =
    kilobytes < 1024
      ? `${Math.max(1, Math.round(kilobytes))} KB`
      : `${(kilobytes / 1024).toFixed(1)} MB`;

  return ` (${file.format}, ${size}, downloads)`;
}
