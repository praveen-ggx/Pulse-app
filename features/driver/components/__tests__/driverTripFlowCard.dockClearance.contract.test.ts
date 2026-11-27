import fs from "fs";
import path from "path";

// Full-page driver jobs sit above the floating tab dock: the stage CTA must keep
// flowBodyFlushBottom in page mode too (prod: `edgeToEdge || variant === 'page'`).
const src = fs.readFileSync(path.join(__dirname, "..", "DriverTripFlowCard.tsx"), "utf8");

describe("DriverTripFlowCard dock clearance", () => {
  it("applies flowBodyFlushBottom in page mode as well as edge-to-edge", () => {
    expect(src).toContain("edgeToEdge || pageMode ? styles.flowBodyFlushBottom : null");
    expect(src).not.toContain("!pageMode && edgeToEdge ? styles.flowBodyFlushBottom");
  });
});
