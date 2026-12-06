/**
 * The steps of the journey's story 9, "The CSO uploads the supplier's
 * DCB0129".
 *
 * Turva cannot keep a supplier's document yet (issue #121), so every step
 * is a page made up in Storybook inside the app's own frame, signed in as
 * the lead CSO of the demo safety file, with red highlights on what to
 * press, do or read. Every name in them is made up, and none of it is
 * imported by the app.
 */

import type { Step } from "./steps";
import SafetyFileFrame from "./views/SafetyFileFrame";
import SupplierAuditTrailView from "./views/SupplierAuditTrailView";
import SupplierDocumentsView from "./views/SupplierDocumentsView";
import SupplierDocumentView from "./views/SupplierDocumentView";
import UploadSupplierDocumentView from "./views/UploadSupplierDocumentView";
import { SAMPLE_SUPPLIER_DOCUMENT } from "./views/sampleSupplierDocument";

const SUPPLIER_DOCUMENTS = { path: "supplier-documents", label: "Supplier documents" } as const;

export const UPLOAD_THE_DCB0129_STEPS: readonly Step[] = [
  {
    title: "Supplier documents",
    caption:
      "The CSO keeps the manufacturer's own safety case here, apart from the file's hazard log. The page is empty until the first one arrives.",
    plain: true,
    view: () => (
      <SafetyFileFrame trail={[SUPPLIER_DOCUMENTS]}>
        <SupplierDocumentsView highlighted />
      </SafetyFileFrame>
    ),
  },
  {
    title: "Choose the document",
    caption:
      "The CSO says whose document it is, which version, and why it belongs in this file, then chooses the supplier's Word copy.",
    plain: true,
    view: () => (
      <SafetyFileFrame trail={[SUPPLIER_DOCUMENTS]}>
        <UploadSupplierDocumentView highlights="upload" />
      </SafetyFileFrame>
    ),
  },
  {
    title: "A scan is refused",
    caption:
      "Had the CSO chosen a scanned copy, Turva would refuse it, since it could not read the hazards from a picture. It says what to upload instead and keeps everything else they entered.",
    plain: true,
    view: () => (
      <SafetyFileFrame trail={[SUPPLIER_DOCUMENTS]}>
        <UploadSupplierDocumentView refused highlights="another-file" />
      </SafetyFileFrame>
    ),
  },
  {
    title: "Kept as received",
    caption:
      "Turva stores the document unchanged, with who uploaded it and when. The supplier's date is the document's own claim, and the next step is to read its hazards.",
    plain: true,
    view: () => (
      <SafetyFileFrame
        trail={[
          SUPPLIER_DOCUMENTS,
          {
            path: `${SUPPLIER_DOCUMENTS.path}/${SAMPLE_SUPPLIER_DOCUMENT.id}`,
            label: SAMPLE_SUPPLIER_DOCUMENT.id,
          },
        ]}
      >
        <SupplierDocumentView highlighted />
      </SafetyFileFrame>
    ),
  },
  {
    title: "In the audit trail",
    caption:
      "The upload is a new entry in the file's audit trail, attributed to the CSO who made it, like every other change to the file.",
    plain: true,
    view: () => (
      <SafetyFileFrame trail={[{ path: "audit-trail", label: "Audit trail" }]}>
        <SupplierAuditTrailView highlighted />
      </SafetyFileFrame>
    ),
  },
];
