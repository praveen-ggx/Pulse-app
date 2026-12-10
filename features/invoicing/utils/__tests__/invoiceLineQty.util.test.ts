import type { InvoiceDraftModel } from "@/features/invoicing/services/invoicePreviewModel.service";
import type { InvoiceLineSnapshot } from "@/features/invoicing/services/invoiceDocumentSnapshot.service";
import { computeInvoiceTax } from "@/features/invoicing/services/invoiceTax.service";
import {
  applyInvoiceLineQtyEdits,
  invoiceIssueCheckAmounts,
  parseInvoiceLineQty,
} from "../invoiceLineQty.util";

const issuer = {
  orgId: "org-1",
  businessName: "Acme Logistics",
  addressLines: [],
  city: null,
  state: "Maharashtra",
  pincode: null,
  pan: null,
  gstin: "27AAAAA0000A1Z5",
  gstNotApplicable: false,
  logoUrl: null,
};

const client = {
  client_id: "client-1",
  legal_name: "Megha Engineering",
  display_name: "Megha Engineering",
  gstin: "27BBBBB0000B1Z5",
  pan: null,
  billing_address: null,
  state: "Maharashtra",
  email: null,
  contact_person: null,
  phone: null,
};

function freight(tripId: string, rate: number, qty = 1): InvoiceLineSnapshot {
  return {
    trip_id: tripId,
    trip_ref: null,
    description: "Base freight",
    qty,
    unit: "trip",
    rate,
    taxable_value: Math.round(qty * rate * 100) / 100,
    line_type: "freight",
    hsn_sac: null,
    tax_rate: 18,
  };
}

/** A saved trip draft with one freight line at 18% GST, intra-state. */
function draftWithOneTrip(rate: number): InvoiceDraftModel {
  const lines = [freight("trip-1", rate)];
  const tax = computeInvoiceTax({
    issuer: {
      org_id: issuer.orgId,
      gstin: issuer.gstin,
      gst_not_applicable: false,
      state: issuer.state,
    },
    clients: [{ client_id: client.client_id, gstin: client.gstin, state: client.state, organization_id: issuer.orgId }],
    includeGst: true,
    gstRate: 18,
    tripAmounts: [rate],
    includeFuel: false,
    fuelRate: 0,
    additionalCharges: [],
    invoiceOrgId: issuer.orgId,
    tripOrgIds: [issuer.orgId],
    hsn_sac: null,
  });
  return {
    document_kind: "draft",
    invoice_number_label: "Draft",
    preview_date: "10 Dec 2026",
    indicative_due_date: null,
    payment_terms: "Net 30",
    notes: null,
    shipment: { trips: [], trip_count: 1 } as unknown as InvoiceDraftModel["shipment"],
    issuer: issuer as InvoiceDraftModel["issuer"],
    client: client as InvoiceDraftModel["client"],
    lines,
    tax,
  } as InvoiceDraftModel;
}

describe("parseInvoiceLineQty", () => {
  it("accepts positive numbers and keeps the saved Qty otherwise", () => {
    expect(parseInvoiceLineQty("2", 1)).toBe(2);
    expect(parseInvoiceLineQty("", 1)).toBe(1);
    expect(parseInvoiceLineQty("0", 1)).toBe(1);
    expect(parseInvoiceLineQty("abc", 1)).toBe(1);
    expect(parseInvoiceLineQty(undefined, 3)).toBe(3);
  });
});

describe("applyInvoiceLineQtyEdits", () => {
  it("returns the same draft when there are no edits", () => {
    const draft = draftWithOneTrip(1000);
    expect(applyInvoiceLineQtyEdits(draft, {})).toBe(draft);
  });

  it("doubling Qty doubles the line amount, taxable base and total", () => {
    const draft = draftWithOneTrip(1000);
    const edited = applyInvoiceLineQtyEdits(draft, { "trip-1": "2" });

    expect(edited.lines[0]!.qty).toBe(2);
    expect(edited.lines[0]!.taxable_value).toBe(2000);
    expect(edited.tax.taxable_base).toBe(2000);
    expect(edited.tax.total_amount).toBeCloseTo(2360, 2);
    expect(edited.tax.cgst_amount + edited.tax.sgst_amount).toBeCloseTo(360, 2);
    // The original draft is not mutated.
    expect(draft.lines[0]!.taxable_value).toBe(1000);
    expect(draft.tax.taxable_base).toBe(1000);
  });

  it("an invalid Qty keeps the saved line and total", () => {
    const draft = draftWithOneTrip(1000);
    const edited = applyInvoiceLineQtyEdits(draft, { "trip-1": "" });
    expect(edited.tax.total_amount).toBe(draft.tax.total_amount);
    expect(edited.lines[0]!.taxable_value).toBe(1000);
  });
});

describe("invoiceIssueCheckAmounts", () => {
  it("accepts a Qty change because only the rate is tied to the trip price", () => {
    const lines = [freight("trip-1", 1000, 2), { ...freight("trip-1", 50), line_type: "additional" as const, trip_id: null }];
    const check = invoiceIssueCheckAmounts(lines, [{ id: "trip-1", amount: 1000 }]);
    expect(check.tripAmounts).toEqual([2000]);
    expect(check.extrasTotal).toBe(50);
  });

  it("rejects a freight rate that differs from the trip price", () => {
    const lines = [freight("trip-1", 900)];
    expect(() => invoiceIssueCheckAmounts(lines, [{ id: "trip-1", amount: 1000 }])).toThrow(
      /trip rate/i,
    );
  });

  it("fails issue when a freight line amount does not equal Qty × Rate", () => {
    const broken = { ...freight("trip-1", 1000, 2), taxable_value: 1500 };
    expect(() => invoiceIssueCheckAmounts([broken], [{ id: "trip-1", amount: 1000 }])).toThrow(
      /Refresh and try again/,
    );
  });

  it("rejects lines that do not cover every selected trip", () => {
    const lines = [freight("trip-1", 1000)];
    expect(() =>
      invoiceIssueCheckAmounts(lines, [
        { id: "trip-1", amount: 1000 },
        { id: "trip-2", amount: 500 },
      ]),
    ).toThrow(/no longer match/i);
  });
});
