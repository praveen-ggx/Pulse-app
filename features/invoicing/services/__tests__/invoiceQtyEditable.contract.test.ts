import { readFileSync } from "fs";
import { join } from "path";

/**
 * Qty on the invoice paper is editable on drafts and on issued invoices in
 * revise mode. A Qty change must reach the lines, totals, saved draft, issue
 * and revision, so the amounts on the paper always add up.
 */
describe("Invoice paper Qty is editable and flows into totals", () => {
  const panelSrc = readFileSync(
    join(__dirname, "../../components/InvoicePreviewPanel.tsx"),
    "utf8",
  );
  const listSrc = readFileSync(
    join(__dirname, "../invoiceList.service.ts"),
    "utf8",
  );
  const invoicingSrc = readFileSync(
    join(__dirname, "../invoicing.service.ts"),
    "utf8",
  );

  it("the draft used everywhere is recalculated from the typed Qty", () => {
    expect(panelSrc).toMatch(/const draft = useMemo\(\s*\(\) => \(baseDraft \? applyInvoiceLineQtyEdits\(baseDraft, frozen \? \{\} : qtyEdits\)/);
  });

  it("Qty is editable on drafts, and on issued invoices only in revise mode", () => {
    expect(panelSrc).toMatch(/const paperEditable = revisingIssued \|\| \(!readOnly && !paperLocked\);/);
    expect(panelSrc).toMatch(/onLineQtyChange=\{\s*paperEditable/);
    expect(panelSrc).toMatch(/readOnly=\{paperReadOnly\}/);
  });

  it("the paper shows the typed Qty and the recalculated line amount", () => {
    expect(panelSrc).toMatch(/qty: qtyEdits\[id\] \?\? String\(line\.qty\)/);
    expect(panelSrc).toMatch(/amount: money\(line\.taxable_value\)/);
  });

  const docSrc = readFileSync(
    join(__dirname, "../../components/PulseInvoiceDocument.tsx"),
    "utf8",
  );

  it("on an issued invoice (including Revise) locked fields stay read-only while text corrections stay editable", () => {
    // Locked after issue: Qty, Bill to, invoice number/date, RCM, extra lines, tax/HSN settings.
    expect(panelSrc).toMatch(/onLineQtyChange=\{\s*paperEditable && !frozen/);
    expect(panelSrc).toMatch(/applyInvoiceLineQtyEdits\(baseDraft, frozen \? \{\} : qtyEdits\)/);
    expect(panelSrc).toMatch(/onBillToNameChange=\{paperEditable && !frozen \? setBillToNameEdit : undefined\}/);
    expect(panelSrc).toMatch(/onBillToDetailChange=\{paperEditable && !frozen \? setBillToDetailEdit : undefined\}/);
    expect(panelSrc).toMatch(/onInvoiceNumberChange=\{paperLocked \|\| readOnly \? undefined : handleInvoiceNumberChange\}/);
    expect(panelSrc).toMatch(/onInvoiceDateChange=\{paperLocked \|\| readOnly \? undefined : handleInvoiceDateChange\}/);
    expect(panelSrc).toMatch(/onReverseChargeChange=\{\s*paperLocked \|\| readOnly \? undefined : onPreferReverseChargeChange/);
    expect(panelSrc).toMatch(/settingsHidden=\{paperLocked\}/);
    expect(panelSrc).toMatch(/extraItems=\{\s*paperLocked \|\| readOnly \|\| externalDraft\s*\? null/);
    expect(docSrc).toMatch(/readOnly \|\| \(!onBillToNameChange && !onBillToDetailChange\)/);
    expect(panelSrc).not.toMatch(/totals: \{/);
    expect(listSrc).not.toMatch(/patch\.total_amount = /);
    expect(listSrc).not.toMatch(/patch\.client_snapshot = /);

    // Editable in Revise: Notes, Payment terms, Item description, Consignor/Consignee.
    expect(panelSrc).toMatch(/onNotes=\{paperEditable \? setNotes : undefined\}/);
    expect(panelSrc).toMatch(/onLineDescriptionChange=\{\s*paperEditable/);
    expect(panelSrc).toMatch(/onLinePartiesChange=\{\s*paperEditable/);
  });

  it("issue checks freight against the trip rate, allowing Qty to change", () => {
    expect(invoicingSrc).toMatch(/invoiceIssueCheckAmounts\(/);
    expect(invoicingSrc).toMatch(/includeFuel: false,\s*fuelRate: 0,/);
  });
});
