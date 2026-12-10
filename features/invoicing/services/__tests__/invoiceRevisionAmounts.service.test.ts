/**
 * Revise on an issued invoice saves narrative, party and presentation fields only.
 * It must never write the amount columns, so a paid invoice's total cannot change.
 */
const mockUpdate = jest.fn();
jest.mock("@/lib/supabase", () => {
  const chain: Record<string, unknown> = {};
  chain.eq = () => chain;
  chain.in = () => Promise.resolve({ error: null });
  return {
    supabase: () => ({
      from: () => ({
        update: (patch: unknown) => {
          mockUpdate(patch);
          return chain;
        },
      }),
    }),
  };
});

import { saveIssuedInvoiceRevision } from "@/features/invoicing/services/invoiceList.service";

const LOCKED_COLUMNS = [
  "subtotal",
  "cgst_amount",
  "sgst_amount",
  "igst_amount",
  "total_amount",
  "gst_rate",
  "client_snapshot",
  "client_name",
  "invoice_number",
  "invoice_date",
];

describe("Revise on an issued invoice", () => {
  beforeEach(() => mockUpdate.mockReset());

  it("Revise on an issued invoice can't change Qty, total, Bill to, tax, or invoice number/date", async () => {
    const result = await saveIssuedInvoiceRevision({
      orgId: "org-1",
      invoiceId: "inv-1",
      reason: "Consignee address corrected",
      notes: "",
      paymentTerms: "Net 30",
      document: {
        lines: [{ description: "Base freight", qty: 1, rate: 50000, taxable_value: 50000 }],
        issuer: { legal_name: "Acme" },
        client: { legal_name: "Changed Client" },
        tax: {},
      },
    });

    expect(result.error).toBeNull();
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    const patch = mockUpdate.mock.calls[0]![0] as Record<string, unknown>;
    for (const column of LOCKED_COLUMNS) {
      expect(patch).not.toHaveProperty(column);
    }
    expect(patch).toHaveProperty("notes");
    expect(patch).toHaveProperty("payment_terms");
  });
});
