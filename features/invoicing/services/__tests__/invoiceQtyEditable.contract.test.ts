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

  it("on an issued invoice Qty is read-only and a revision never sends totals", () => {
    expect(panelSrc).toMatch(/onLineQtyChange=\{\s*paperEditable && !frozen/);
    expect(panelSrc).toMatch(/applyInvoiceLineQtyEdits\(baseDraft, frozen \? \{\} : qtyEdits\)/);
    expect(panelSrc).not.toMatch(/totals: \{/);
    expect(listSrc).not.toMatch(/patch\.total_amount = /);
  });

  it("issue checks freight against the trip rate, allowing Qty to change", () => {
    expect(invoicingSrc).toMatch(/invoiceIssueCheckAmounts\(/);
    expect(invoicingSrc).toMatch(/includeFuel: false,\s*fuelRate: 0,/);
  });
});
