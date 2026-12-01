import fs from "fs";
import path from "path";

/**
 * Driver Home: every active / accepted mission (STANDARD_FTL and Commerce)
 * runs as a full-page job card. The map opens on demand via "View map";
 * the map shell is only for pre-accept assignment, OTP claim and feedback.
 * (Owner decision 2026-11-27, replaces the Commerce-only gate from b2f204000.)
 */
describe("Driver Home full-page job contract", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "..", "DriverHomeScreen.tsx"),
    "utf8",
  );

  it("promotes any active mission to the full-page job surface", () => {
    expect(src).toMatch(/const fullPageJobTrip =\s*activeMission\s*\?\s*activeMission/);
    expect(src).not.toMatch(/activeMission && isCommerceDriverTrip\(activeMission\)/);
  });

  it("keeps the map shell off while a full-page job owns Home", () => {
    expect(src).toMatch(/const shouldShowMap = Boolean\(\s*!fullPageJobTrip &&/);
    expect(src).toMatch(/!shouldShowMap && !fullPageJobOnHome && Boolean\(driver\)/);
  });

  it("renders the mission card as a page variant, not the map sheet", () => {
    expect(src).toMatch(/variant: "page" as const/);
    expect(src).toMatch(/fullPageJobOnHome \? \(/);
  });
});
