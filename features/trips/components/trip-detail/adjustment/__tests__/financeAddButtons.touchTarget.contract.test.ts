import fs from "fs";
import path from "path";

/** Mobile "+ Sale" / "+ Cost" buttons must keep a ≥44pt touch target (CLAUDE.md). */
describe("Trip finance add buttons touch target", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "..", "TripFinanceAdjustmentsPanel.tsx"),
    "utf8",
  );

  it.each(["addBtnSale", "addBtnCost"])("%s is at least 44pt tall on mobile", (name) => {
    const block = src.match(new RegExp(`\\n  ${name}: \\{([\\s\\S]*?)\\n  \\}`));
    expect(block).not.toBeNull();
    const height = Number(block![1].match(/\bheight:\s*(\d+)/)?.[1]);
    expect(height).toBeGreaterThanOrEqual(44);
  });
});
