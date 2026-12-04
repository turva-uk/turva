/**
 * The sample safety file and supplier document that the journey's story 9,
 * "The CSO uploads the supplier's DCB0129", shows on each of its pages.
 *
 * Made up for the story, and never imported by the app. The file and the
 * lead CSO are the demo ones the earlier stories use; the supplier and its
 * document are invented, as no real supplier's safety case may appear in
 * this repository. It also builds the side bar's trail to each page.
 */

import type { PageSublink } from "@/components/navigation/pageSublink";

/** The demo safety file, as the side bar and page subtitles name it. */
export const SAMPLE_FILE = {
  slug: "demo-bp-at-home",
  shortName: "BP@Home",
  name: "BP@Home remote blood pressure monitoring",
} as const;

/** The demo file's lead CSO, who uploads the document. */
export const SAMPLE_CSO = {
  name: "Dr Anita Patel",
  email: "a.patel@riverbank.example.nhs.uk",
} as const;

/** The supplier's safety case, as the CSO enters it and Turva keeps it. */
export const SAMPLE_SUPPLIER_DOCUMENT = {
  id: "SRC-001",
  title: "BP@Home clinical safety case",
  supplier: "Example Supplier Ltd",
  reference: "EXR-CSCR-0042",
  version: "4.2",
  /** The date the document gives itself, as `YYYY-MM-DD` */
  supplierDate: "2026-05-01",
  supplierDateText: "1 May 2026",
  reason: "Supplier's DCB0129 for the release being deployed",
  fileName: "BP at Home CSCR v4.2 FINAL.docx",
  fileType: "Word document (.docx)",
  fileSize: "1.4 MB",
  /** When Turva received it, in ISO 8601 */
  uploadedAt: "2026-12-04T10:42:00Z",
  uploadedAtText: "4 December 2026 at 10:42",
} as const;

/** A scanned copy of the same document, which Turva cannot read. */
export const SAMPLE_SCANNED_FILE_NAME = "BP at Home CSCR v4.2 signed scan.pdf";

/** What Turva says when it cannot read the text of a document. */
export const UNREADABLE_DOCUMENT =
  "Turva could not read this document. Upload the Word version, or a PDF with text in it.";

/** The file's own address, which the side bar's trail starts from. */
export const SAMPLE_FILE_PATH = `/safety-files/${SAMPLE_FILE.slug}`;

/** The address of the file's supplier documents page. */
export const SUPPLIER_DOCUMENTS_PATH = `${SAMPLE_FILE_PATH}/supplier-documents`;

/** One link of the side bar's trail beneath the file. */
export type TrailLink = {
  /** Its address beneath the file's own: "supplier-documents" */
  path: string;
  /** What the side bar calls it: "Supplier documents" */
  label: string;
};

/** The whole trail, from the file beneath "Safety files" to the open page. */
export function fileTrail(trail: readonly TrailLink[]): PageSublink[] {
  const links: PageSublink[] = [
    { parent: "/safety-files", to: SAMPLE_FILE_PATH, label: SAMPLE_FILE.shortName },
  ];

  for (const { path, label } of trail) {
    const parent = links[links.length - 1]?.to ?? SAMPLE_FILE_PATH;
    links.push({ parent, to: `${SAMPLE_FILE_PATH}/${path}`, label });
  }

  return links;
}
