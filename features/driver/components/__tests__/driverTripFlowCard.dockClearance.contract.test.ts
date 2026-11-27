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

describe("DriverTripFlowCard completed page layout", () => {
  it("does not render the empty page ScrollView once the trip is completed", () => {
    expect(src).toMatch(/\{pageMode \? \([\s\S]{0,300}step === 'completed' \? null : \(\s*<ScrollView/);
  });
});
