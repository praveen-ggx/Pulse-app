import {
  clearManualInvoicePreview,
  peekManualInvoicePreview,
  stashManualInvoicePreview,
} from "../manualInvoicePreviewBridge.util";
import type { InvoiceDraftModel } from "@/features/invoicing/services/invoicePreviewModel.service";

function fakeDraft(id: string): InvoiceDraftModel {
  return {
    document_kind: "draft",
    invoice_number_label: "Draft",
    preview_date: "2026-12-07",
    indicative_due_date: "2027-01-06",
    payment_terms: "Net 30",
    notes: null,
    issuer: {
      orgId: "org",
      businessName: "Test",
      gstin: null,
      gstNotApplicable: false,
      state: null,
      pan: null,
      city: null,
      pincode: null,
      addressLines: [],
      logoUrl: null,
    },
    client: {
      client_id: id,
      legal_name: "Client",
      display_name: "Client",
      gstin: null,
      pan: null,
      billing_address: null,
      state: null,
      email: null,
      contact_person: null,
      phone: null,
    },
    shipment: {
      trip_count: 0,
      trips: [],
      origin_summary: null,
      destination_summary: null,
    },
    lines: [],
    tax: {
      status: "ok",
      supply_type: "gst_off",
      block_reason: null,
      taxable_base: 0,
      gst_rate: 0,
      cgst_amount: 0,
      sgst_amount: 0,
      igst_amount: 0,
      total_amount: 0,
      snapshot: null,
    },
  } as InvoiceDraftModel;
}

describe("manualInvoicePreviewBridge", () => {
  afterEach(() => {
    clearManualInvoicePreview();
  });

  it("stashes and peeks the manual draft for pdf-preview", () => {
    const draft = fakeDraft("c1");
    stashManualInvoicePreview(draft);
    expect(peekManualInvoicePreview()?.client.client_id).toBe("c1");
    clearManualInvoicePreview();
    expect(peekManualInvoicePreview()).toBeNull();
  });
});
