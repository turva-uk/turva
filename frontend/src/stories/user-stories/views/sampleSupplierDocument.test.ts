import { describe, expect, it } from "vitest";
import {
  fileTrail,
  SAMPLE_CSO,
  SAMPLE_FILE_PATH,
  SAMPLE_SUPPLIER_DOCUMENT,
  SUPPLIER_DOCUMENTS_PATH,
} from "./sampleSupplierDocument";

describe("the story's sample supplier document", () => {
  it("uses only made-up names and addresses", () => {
    expect(SAMPLE_CSO.email).toMatch(/\.example\.nhs\.uk$/);
    expect(SAMPLE_SUPPLIER_DOCUMENT.supplier).toMatch(/^Example /);
  });

  it("gives the supplier's date the same day in both forms", () => {
    const date = new Date(`${SAMPLE_SUPPLIER_DOCUMENT.supplierDate}T00:00:00Z`);
    const text = date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });

    expect(text).toBe(SAMPLE_SUPPLIER_DOCUMENT.supplierDateText);
  });

  it("places the supplier documents beneath the demo file", () => {
    expect(SUPPLIER_DOCUMENTS_PATH).toBe(`${SAMPLE_FILE_PATH}/supplier-documents`);
  });

  it("chains each link of the trail beneath the one before, from the file", () => {
    const trail = fileTrail([
      { path: "supplier-documents", label: "Supplier documents" },
      { path: "supplier-documents/SRC-001", label: "SRC-001" },
    ]);

    expect(trail).toEqual([
      { parent: "/safety-files", to: "/safety-files/demo-bp-at-home", label: "BP@Home" },
      {
        parent: "/safety-files/demo-bp-at-home",
        to: "/safety-files/demo-bp-at-home/supplier-documents",
        label: "Supplier documents",
      },
      {
        parent: "/safety-files/demo-bp-at-home/supplier-documents",
        to: "/safety-files/demo-bp-at-home/supplier-documents/SRC-001",
        label: "SRC-001",
      },
    ]);
  });
});
