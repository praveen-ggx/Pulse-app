import fs from "fs";
import path from "path";
import {
  getDriverTripExperience,
  isCommerceDriverTrip,
} from "@/features/trips/domain/driverTripExperience";

/**
 * Production Home keeps map+sheet for STANDARD_FTL and uses full-page only
 * for Commerce (`is_commerce` / execution_plan_id). PR #161 must not treat
 * every active mission as a full-page job.
 */
describe("Driver Home full-page job contract", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "..", "DriverHomeScreen.tsx"),
    "utf8",
  );

  it("gates full-page home jobs with isCommerceDriverTrip", () => {
    expect(src).toMatch(/import\s*\{\s*isCommerceDriverTrip\s*\}/);
    expect(src).toMatch(/activeMission && isCommerceDriverTrip\(activeMission\)/);
    expect(src).toMatch(/isCommerceDriverTrip\(effectiveFirstIncoming\)/);
  });

  it("does not promote every FTL activeMission to a full-page job", () => {
    expect(src).not.toMatch(/full-page job flow \(FTL \+ commerce\)/);
  });

  it("FTL stays STANDARD_FTL; Commerce stays COMMERCE_MULTI_ORDER", () => {
    expect(getDriverTripExperience({ source: "manual" } as never)).toBe("STANDARD_FTL");
    expect(isCommerceDriverTrip({ is_commerce: false, execution_plan_id: null })).toBe(false);
    expect(isCommerceDriverTrip({ is_commerce: true })).toBe(true);
  });
});
