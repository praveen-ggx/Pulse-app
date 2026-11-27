import { SELF_ACCOUNTING_NOTE_MARKER } from "@/features/drivers/utils/dcoTripPartyTag.util";
import {
  driverAssignmentAuthorityLabel,
  driverTripCardKindLabel,
  driverTripCardTypeLabel,
  isTrustedMarketplaceTrip,
  resolveDriverTripCardType,
  resolveDriverAssignmentAuthority,
  resolveDriverTripCategory,
  resolveDriverTripOperatingMode,
} from "../driverTripDimensions";

describe("resolveDriverAssignmentAuthority", () => {
  it("employer dispatch is FLEET_ASSIGNED", () => {
    expect(
      resolveDriverAssignmentAuthority(
        { source: "indent", operating_mode: "FLEET", notes: null },
        true,
      ),
    ).toBe("FLEET_ASSIGNED");
  });

  it("non-fleet tracked trip is SHIPPER_ASSIGNED", () => {
    expect(
      resolveDriverAssignmentAuthority(
        { source: "indent", operating_mode: "FLEET", supplier_id: "sup-1", notes: null },
        false,
      ),
    ).toBe("SHIPPER_ASSIGNED");
  });

  it("self-accounting tip is DRIVER_INITIATED even when fleet flag is passed", () => {
    expect(
      resolveDriverAssignmentAuthority(
        {
          source: "manual",
          operating_mode: "FLEET",
          notes: SELF_ACCOUNTING_NOTE_MARKER,
        },
        true,
      ),
    ).toBe("DRIVER_INITIATED");
  });

  it("marketplace award without fleet dispatch is not a Fleet Trip", () => {
    expect(
      resolveDriverAssignmentAuthority(
        { source: "market_bid", operating_mode: "DCO", source_market_bid_id: "bid-1" },
        false,
      ),
    ).toBe("SHIPPER_ASSIGNED");
    expect(
      resolveDriverTripCategory({
        source: "market_bid",
        operating_mode: "DCO",
        source_market_bid_id: "bid-1",
      }),
    ).toBe("MARKETPLACE");
  });

  it("driver input cannot forge marketplace entitlement", () => {
    const fake = {
      source: "manual",
      operating_mode: "FLEET",
      notes: SELF_ACCOUNTING_NOTE_MARKER,
    };
    expect(isTrustedMarketplaceTrip(fake)).toBe(false);
    expect(resolveDriverTripCategory(fake)).not.toBe("MARKETPLACE");
    expect(resolveDriverAssignmentAuthority(fake)).toBe("DRIVER_INITIATED");
  });
});

describe("labels", () => {
  it("uses the three driver-facing names", () => {
    expect(driverAssignmentAuthorityLabel("SHIPPER_ASSIGNED")).toBe("Shipper-Assigned");
    expect(driverAssignmentAuthorityLabel("FLEET_ASSIGNED")).toBe("Fleet Trip");
    expect(driverAssignmentAuthorityLabel("DRIVER_INITIATED")).toBe("Self-Managed");
  });

  it("card kind keeps Marketplace as a category", () => {
    expect(
      driverTripCardKindLabel({
        source: "market_bid",
        operating_mode: "DCO",
        notes: null,
      }),
    ).toBe("Shipper-Assigned · Marketplace");
    expect(
      driverTripCardKindLabel(
        { source: "indent", operating_mode: "FLEET", notes: null },
        true,
      ),
    ).toBe("Fleet Trip");
    expect(
      driverTripCardKindLabel({
        source: "manual",
        operating_mode: "FLEET",
        notes: SELF_ACCOUNTING_NOTE_MARKER,
      }),
    ).toBe("Self-Managed");
  });
});

describe("card type chip", () => {
  it("maps self, marketplace, fleet, and offline", () => {
    expect(
      resolveDriverTripCardType({
        source: "manual",
        notes: SELF_ACCOUNTING_NOTE_MARKER,
      }),
    ).toBe("self");
    expect(resolveDriverTripCardType({ source: "market_bid" })).toBe("marketplace");
    expect(
      resolveDriverTripCardType({ source: "indent", operating_mode: "FLEET" }, true),
    ).toBe("fleet");
    expect(resolveDriverTripCardType({ source: "indent" })).toBe("offline");
    expect(driverTripCardTypeLabel("self")).toBe("Self-Managed");
    expect(driverTripCardTypeLabel("offline")).toBe("Offline");
  });
});

describe("DCO isolation", () => {
  it("operating_mode === DCO stays DCO", () => {
    expect(resolveDriverTripOperatingMode({ operating_mode: "DCO" })).toBe("DCO");
    expect(resolveDriverTripOperatingMode({ operating_mode: "FLEET" })).toBe("NON_DCO");
  });
});
