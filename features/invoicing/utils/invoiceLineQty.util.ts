import type { InvoiceLineSnapshot } from "@/features/invoicing/services/invoiceDocumentSnapshot.service";
import { computeInvoiceTax, type InvoiceTaxResult } from "@/features/invoicing/services/invoiceTax.service";

type QtyEditableDraft = {
  issuer: {
    orgId: string;
    gstin: string | null;
    gstNotApplicable: boolean;
    state: string | null;
  };
  client: {
    client_id: string | null;
    gstin: string | null;
    state: string | null;
  };
  lines: InvoiceLineSnapshot[];
  tax: InvoiceTaxResult;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Stable key for a line's Qty edit on the paper. Freight lines key on the trip,
 * other lines on their type and position.
 */
export function invoiceLineEditId(line: InvoiceLineSnapshot, index: number): string {
  return line.line_type === "freight"
    ? line.trip_id || line.trip_ref || `freight-${index}`
    : `${line.line_type}-${index}`;
}

/** Typed Qty must be a positive number; anything else keeps the saved Qty. */
export function parseInvoiceLineQty(text: string | undefined, fallback: number): number {
  if (text == null) return fallback;
  const parsed = Number(text);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function recomputeTaxForLines(draft: QtyEditableDraft, lines: InvoiceLineSnapshot[]) {
  const includeGst = draft.tax.snapshot.include_gst === true;
  return computeInvoiceTax({
    issuer: {
      org_id: draft.issuer.orgId,
      gstin: draft.issuer.gstin,
      gst_not_applicable: draft.issuer.gstNotApplicable,
      state: draft.issuer.state,
    },
    clients: [
      {
        client_id: draft.client.client_id,
        gstin: draft.client.gstin,
        state: draft.client.state,
        organization_id: draft.issuer.orgId,
      },
    ],
    includeGst,
    gstRate: includeGst ? draft.tax.gst_rate : 0,
    // Every line is already priced (freight, fuel, extra charges), so the lines
    // themselves are the taxable base.
    tripAmounts: lines.map((line) => line.taxable_value),
    includeFuel: false,
    fuelRate: 0,
    additionalCharges: [],
    invoiceOrgId: draft.issuer.orgId,
    tripOrgIds: [draft.issuer.orgId],
    hsn_sac: lines[0]?.hsn_sac ?? null,
  });
}

/**
 * Apply typed Qty edits to a draft. A line's amount is Qty × rate, and the
 * tax and total are recomputed from the lines, so the paper, the saved draft
 * and the issued invoice all show the same numbers.
 */
export function applyInvoiceLineQtyEdits<T extends QtyEditableDraft>(
  draft: T,
  qtyEdits: Record<string, string>,
): T {
  if (Object.keys(qtyEdits).length === 0) return draft;
  let changed = false;
  const lines = draft.lines.map((line, index) => {
    const text = qtyEdits[invoiceLineEditId(line, index)];
    if (text == null) return line;
    const qty = parseInvoiceLineQty(text, line.qty);
    const taxable = round2(qty * line.rate);
    if (qty === line.qty && taxable === line.taxable_value) return line;
    changed = true;
    return { ...line, qty, taxable_value: taxable };
  });
  if (!changed) return draft;
  return { ...draft, lines, tax: recomputeTaxForLines(draft, lines) };
}

/**
 * Issue-time check for a trip invoice. Each selected trip must appear once as a
 * freight line with the trip's own rate; only Qty may differ. Returns the
 * freight amounts after Qty and the total of all other lines.
 */
export function invoiceIssueCheckAmounts(
  lines: InvoiceLineSnapshot[],
  trips: Array<{ id: string; amount: number }>,
): { tripAmounts: number[]; extrasTotal: number } {
  const freight = lines.filter((line) => line.line_type === "freight");
  const mismatch = () =>
    new Error("The invoice lines no longer match the selected trips. Refresh and try again.");
  if (freight.length !== trips.length) throw mismatch();
  const tripAmounts = trips.map((trip) => {
    const matches = freight.filter(
      (line) => line.trip_id === trip.id || line.trip_ref === trip.id,
    );
    if (matches.length !== 1) throw mismatch();
    const line = matches[0]!;
    if (Math.abs((Number(line.rate) || 0) - trip.amount) > 0.02) {
      throw new Error("A trip rate on the invoice does not match its trip price. Refresh and try again.");
    }
    const amount = Number(line.taxable_value) || 0;
    const qty = Number(line.qty) || 0;
    const rate = Number(line.rate) || 0;
    // The amount must be Qty × Rate, so a stored line cannot carry an amount the Qty does not explain.
    if (Math.abs(amount - round2(qty * rate)) > 0.02) throw mismatch();
    return amount;
  });
  const extrasTotal = round2(
    lines
      .filter((line) => line.line_type !== "freight")
      .reduce((sum, line) => sum + (Number(line.taxable_value) || 0), 0),
  );
  return { tripAmounts, extrasTotal };
}
