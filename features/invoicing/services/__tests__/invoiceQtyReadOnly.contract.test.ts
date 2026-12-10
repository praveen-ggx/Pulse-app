import { readFileSync } from "fs";
import { join } from "path";

/**
 * Qty on the invoice paper is read-only. Editing it used to change only the
 * displayed line amount, while subtotal, tax, total, the saved draft and the
 * issued invoice kept the original amount. Until Qty is wired through the
 * totals and the issue path, the paper must not offer it as editable.
 */
describe("Invoice paper Qty is read-only (totals stay in agreement)", () => {
  const panelSrc = readFileSync(
    join(__dirname, "../../components/InvoicePreviewPanel.tsx"),
    "utf8",
  );

  it("does not keep a Qty edit state that bypasses totals", () => {
    expect(panelSrc).not.toMatch(/qtyEdits|setQtyEdits/);
  });

  it("does not wire an inline Qty change handler into the paper", () => {
    expect(panelSrc).not.toMatch(/onLineQtyChange/);
  });

  it("line amount is the saved line amount, not a locally recomputed one", () => {
    expect(panelSrc).toMatch(/amount:\s*money\(line\.taxable_value\)/);
    expect(panelSrc).toMatch(/qty:\s*String\(line\.qty\)/);
  });
});
