import { SELF_ACCOUNTING_NOTE_MARKER } from "@/features/drivers/utils/dcoTripPartyTag.util";
import { isDcoOperatingTrip } from "@/features/trips/domain/tripDcoOperating";
import { driverHistoryLaneLabel, driverHistoryTabLabel } from "../driverOperatingMode";
import {
  isTrustedMarketplaceTrip,
  resolveDriverAssignmentAuthority,
  resolveDriverTripCategory,
  resolveDriverTripOperatingMode,
} from "../driverTripDimensions";

describe("three-way NON-DCO authority", () => {
  it("employer assignment is Fleet Trip, never Shipper-Assigned", () => {
    const trip = { source: "indent", operating_mode: "FLEET", notes: null };
    expect(resolveDriverAssignmentAuthority(trip, true)).toBe("FLEET_ASSIGNED");
    expect(resolveDriverAssignmentAuthority(trip, true)).not.toBe("SHIPPER_ASSIGNED");
  });

  it("shipper/supplier tracked trip is Shipper-Assigned, never Fleet", () => {
    const trip = {
      source: "manual",
      operating_mode: "FLEET",
      supplier_id: "shipper-supplier",
      notes: null,
    };
    expect(resolveDriverAssignmentAuthority(trip, false)).toBe("SHIPPER_ASSIGNED");
    expect(resolveDriverTripCategory(trip, false)).not.toBe("FLEET");
  });

  it("driver-created tip is Self-Managed and does not become fleet or shipper owned", () => {
    const tip = {
      source: "manual",
      operating_mode: "FLEET",
      notes: SELF_ACCOUNTING_NOTE_MARKER,
    };
    expect(resolveDriverAssignmentAuthority(tip, false)).toBe("DRIVER_INITIATED");
    expect(resolveDriverAssignmentAuthority(tip, true)).toBe("DRIVER_INITIATED");
  });

  it("same driver can hold all three authorities without collision", () => {
    const fleet = resolveDriverAssignmentAuthority(
      { source: "indent", operating_mode: "FLEET" },
      true,
    );
    const shipper = resolveDriverAssignmentAuthority(
      { source: "indent", operating_mode: "FLEET", supplier_id: "s1" },
      false,
    );
    const self = resolveDriverAssignmentAuthority({
      source: "manual",
      notes: SELF_ACCOUNTING_NOTE_MARKER,
    });
    expect(new Set([fleet, shipper, self]).size).toBe(3);
  });

  it("marketplace link stays trusted and is not a forged driver category", () => {
    const linked = {
      source: "market_bid",
      source_market_bid_id: "bid-verified",
      operating_mode: "DCO",
    };
    expect(isTrustedMarketplaceTrip(linked)).toBe(true);
    expect(resolveDriverTripCategory(linked)).toBe("MARKETPLACE");
    expect(resolveDriverAssignmentAuthority(linked, false)).toBe("SHIPPER_ASSIGNED");
  });
});

describe("DCO unchanged", () => {
  it("does not infer DCO from payout or source", () => {
    expect(isDcoOperatingTrip({ operating_mode: "DCO" })).toBe(true);
    expect(
      resolveDriverTripOperatingMode({ operating_mode: "FLEET", source: "market_bid" }),
    ).toBe("NON_DCO");
  });

  it("DCO history chips stay Offline / Marketplace", () => {
    expect(driverHistoryTabLabel("offline", true)).toBe("Offline");
    expect(driverHistoryTabLabel("marketplace", true)).toBe("Marketplace");
    expect(driverHistoryLaneLabel("offline", true)).toBe("Offline trip");
  });
});

describe("NON-DCO history labels", () => {
  it("tabs are Fleet Trips and Shipper-Assigned", () => {
    expect(driverHistoryTabLabel("fleet", false)).toBe("Fleet Trips");
    expect(driverHistoryTabLabel("offline", false)).toBe("Shipper-Assigned");
    expect(driverHistoryLaneLabel("fleet", false)).toBe("Fleet Trip");
    expect(driverHistoryLaneLabel("offline", false)).toBe("Shipper-Assigned");
  });
});
