/**
 * The steps of the journey's story 10, "CSO reads over import from DCB0129".
 *
 * Turva reads the hazard table in the supplier's DCB0129 without AI or
 * text recognition (issue #57), and the CSO reviews each row beside the
 * supplier's own words before anything enters the hazard log. It starts
 * where signing in lands, the CSO's safety files, a screenshot taken by
 * `e2e/user-stories/cso-checks-what-turva-read.spec.ts`. Turva cannot do
 * the rest yet, so every other step is a page made up in Storybook inside
 * the app's own frame, following the storage proposal in
 * `specifications/supplier-input-storage.md`. Made up for the story, and
 * never imported by the app. Every name in them is made up.
 */

import type { Step } from "./steps";
import { SAMPLE_SUPPLIER_DOCUMENT } from "./views/sampleSupplierDocument";
import SafetyFileFrame from "./views/SafetyFileFrame";
import SupplierDocumentsView from "./views/SupplierDocumentsView";
import SupplierDocumentView from "./views/SupplierDocumentView";
import AddFromSourceView from "./views/AddFromSourceView";
import AppFrame from "./views/AppFrame";
import LeaveOutView from "./views/LeaveOutView";
import ReviewedHazardLogView from "./views/ReviewedHazardLogView";
import SourceComparisonView from "./views/SourceComparisonView";
import { HAZARDS_TRAIL, SOURCE_TRAIL } from "./views/supplierHazardTable";
import SupplierRowsView from "./views/SupplierRowsView";
import UnreadableRowView from "./views/UnreadableRowView";

const SIGNED_IN_AS = "the lead CSO";

const SUPPLIER_DOCUMENTS = { path: "supplier-documents", label: "Supplier documents" } as const;

export const CHECK_WHAT_TURVA_READ_STEPS: readonly Step[] = [
  {
    title: "Your safety files",
    caption:
      "Signing in lands the CSO on their safety files. They open the one the supplier's document belongs to.",
    image: "user-stories/cso-checks-what-turva-read/01-your-safety-files.png",
    highlight: { label: "Open this" },
  },
  {
    title: "Supplier documents",
    caption:
      "In the file, they choose Supplier documents beneath it in the side bar. The supplier's DCB0129 is there, as uploaded in story 9, and they open it.",
    plain: true,
    view: () => (
      <SafetyFileFrame trail={[SUPPLIER_DOCUMENTS]}>
        <SupplierDocumentsView listed />
      </SafetyFileFrame>
    ),
  },
  {
    title: "The supplier's document",
    caption:
      "The document's page says the next step is to read its hazards, and offers to show what Turva read.",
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
        <SupplierDocumentView readHazards />
      </SafetyFileFrame>
    ),
  },
  {
    title: "What Turva found",
    caption:
      "Turva lists every row it read from the supplier's hazard table, and the one it could not. Each waits for the CSO's decision.",
    plain: true,
    view: () => (
      <AppFrame signedInAs={SIGNED_IN_AS} sublink={SOURCE_TRAIL}>
        <SupplierRowsView />
      </AppFrame>
    ),
  },
  {
    title: "Each hazard beside its source",
    caption:
      "The CSO compares the supplier's row, exactly as written, with what Turva made of it, so a dropped or changed word shows.",
    plain: true,
    view: () => (
      <AppFrame signedInAs={SIGNED_IN_AS} sublink={SOURCE_TRAIL}>
        <SourceComparisonView />
      </AppFrame>
    ),
  },
  {
    title: "Add it, in the CSO's words",
    caption:
      "The CSO adds the hazard under their own title and scores it for this deployment. The supplier's scores are shown but not carried over, and Turva works out the risk level.",
    plain: true,
    view: () => (
      <AppFrame signedInAs={SIGNED_IN_AS} sublink={SOURCE_TRAIL}>
        <AddFromSourceView />
      </AppFrame>
    ),
  },
  {
    title: "Leave one out, with a reason",
    caption:
      "A hazard that does not apply to this deployment is left out, but only with a reason. The supplier's row stays in the file.",
    plain: true,
    view: () => (
      <AppFrame signedInAs={SIGNED_IN_AS} sublink={SOURCE_TRAIL}>
        <LeaveOutView />
      </AppFrame>
    ),
  },
  {
    title: "The row Turva could not read",
    caption:
      "Turva keeps the row it could not read and says why. The CSO checks it in the supplier's document and acknowledges it with a note.",
    plain: true,
    view: () => (
      <AppFrame signedInAs={SIGNED_IN_AS} sublink={SOURCE_TRAIL}>
        <UnreadableRowView />
      </AppFrame>
    ),
  },
  {
    title: "Reviewed, and in the hazard log",
    caption:
      "Every row now has a decision, and the hazards the CSO added are in the log, each scored for this deployment.",
    plain: true,
    view: () => (
      <AppFrame signedInAs={SIGNED_IN_AS} sublink={HAZARDS_TRAIL}>
        <ReviewedHazardLogView />
      </AppFrame>
    ),
  },
];
