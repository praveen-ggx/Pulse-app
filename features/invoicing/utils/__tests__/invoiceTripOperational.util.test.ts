jest.mock("@/features/trips/services/tripDocumentLrPod.service", () => ({
  loadLrPodIndexByTripIds: jest.fn(async (ids: string[]) => {
    const map = new Map();
    if (ids.includes("t-missing")) {
      map.set("t-missing", { lrNumbers: ["LR-DOC-9"] });
    }
    return map;
  }),
}));

import { loadLrPodIndexByTripIds } from "@/features/trips/services/tripDocumentLrPod.service";
import {
  displayOperationalField,
  fillMissingInvoiceTripLrNumbers,
  invoiceTripOperationalSeedFromView,
  invoiceTripVehicleLabel,
  resolveInvoiceTripDriverName,
  resolveInvoiceTripLrNumber,
  resolveInvoiceTripSupplierName,
  invoiceTripSearchIncludesDisplayedNumber,
  invoiceTripSearchIncludesTripId,
  tripListLrLabel,
} from "../invoiceTripOperational.util";

describe("invoiceTripOperational.util", () => {
  it("formats trip list LR labels without inventing ids or LR# prefix", () => {
    expect(
      tripListLrLabel({ id: "uuid-1", lr_number: "1015", trip_number: "T-9" }),
    ).toBe("1015");
    expect(
      tripListLrLabel({ id: "uuid-1", lr_number: null, trip_number: "T-9" }),
    ).toBe("T-9");
    expect(
      tripListLrLabel({ id: "uuid-1", lr_number: "uuid-1", trip_number: null }),
    ).toBe("uuid-1");
    expect(tripListLrLabel({ id: "uuid-1", lr_number: null, trip_number: null })).toBe(
      "—",
    );
  });

  it("matches the operational trip id when the row id is the booking ref", () => {
    const trip = {
      id: "AH268S",
      trip_number: null,
      trip_operational_code: null,
      trip_code: null,
      display_trip_id: "SAT812GOGTRIP001",
    };
    expect(invoiceTripSearchIncludesTripId(trip, "SAT812GOGTRIP001")).toBe(true);
    expect(invoiceTripSearchIncludesTripId(trip, "sat812 gogtrip 001")).toBe(true);
    expect(invoiceTripSearchIncludesTripId(trip, "AH268S")).toBe(true);
    expect(invoiceTripSearchIncludesTripId(trip, "OTHERTRIP")).toBe(false);
  });

  it("matches booking_ref when id is the operational trip id", () => {
    const trip = {
      id: "SAT812GOGTRIP001",
      booking_ref: "AH268S",
      trip_number: null,
      trip_operational_code: null,
      trip_code: null,
      display_trip_id: "SAT812GOGTRIP001",
    };
    expect(invoiceTripSearchIncludesTripId(trip, "SAT812GOGTRIP001")).toBe(true);
    expect(invoiceTripSearchIncludesTripId(trip, "AH268S")).toBe(true);
    expect(invoiceTripSearchIncludesTripId(trip, "OTHERTRIP")).toBe(false);
  });

  it("matches the serial trip number shown when a trip has no LR", () => {
    const trip = { id: "uuid-1", lr_number: null, trip_number: "INV-T-OPEN" };
    expect(invoiceTripSearchIncludesDisplayedNumber(trip, "INV-T-OPEN")).toBe(true);
    expect(invoiceTripSearchIncludesDisplayedNumber(trip, "lr# inv-t-open")).toBe(true);
    expect(invoiceTripSearchIncludesDisplayedNumber(trip, "INV-T-FUEL")).toBe(false);
  });

  it("uses Core driver display name when present", () => {
    expect(
      resolveInvoiceTripDriverName({
        displayName: "Vincent",
        lookupName: null,
      }),
    ).toBe("Vincent");
  });

  it("falls back to batched driver lookup, never Unknown Driver", () => {
    expect(
      resolveInvoiceTripDriverName({
        displayName: "",
        lookupName: "Kumar",
      }),
    ).toBe("Kumar");
    expect(
      resolveInvoiceTripDriverName({
        displayName: "Unknown Driver",
        lookupName: "",
      }),
    ).toBeNull();
  });

  it("prefers document LR, then booking_ref, else null", () => {
    expect(
      resolveInvoiceTripLrNumber({
        bookingRef: "BR-1",
        documentLrNumbers: ["LR23134"],
      }),
    ).toBe("LR23134");
    expect(
      resolveInvoiceTripLrNumber({
        bookingRef: "LR23134",
        documentLrNumbers: [],
      }),
    ).toBe("LR23134");
    expect(
      resolveInvoiceTripLrNumber({
        bookingRef: "",
        documentLrNumbers: [],
      }),
    ).toBeNull();
  });

  it("does not fabricate supplier names", () => {
    expect(resolveInvoiceTripSupplierName({ lookupName: "Fleet Co" })).toBe(
      "Fleet Co",
    );
    expect(
      resolveInvoiceTripSupplierName({ lookupName: "Unknown Supplier" }),
    ).toBeNull();
  });

  it("maps Invoice trip rows into Log POD seed data", () => {
    const seed = invoiceTripOperationalSeedFromView({
      internal_id: "t1",
      id: "GOD-1",
      client: "Nvidia a",
      client_id: "c1",
      supplier_name: "Vincent Fleet",
      driver_name: "Vincent",
      lr_number: "LR23134",
      route: "Chennai ➔ Hyderabad",
    });
    expect(seed).toMatchObject({
      driver_name: "Vincent",
      lr_number: "LR23134",
      from: "Chennai",
      to: "Hyderabad",
    });
  });

  it("shows em dash when a field is missing", () => {
    expect(displayOperationalField(null)).toBe("—");
    expect(displayOperationalField("  ")).toBe("—");
    expect(displayOperationalField("LR23134")).toBe("LR23134");
  });

  it("builds vehicle subtitle without trip notes or BISIM", () => {
    expect(
      invoiceTripVehicleLabel({
        vehicle_number: "TN29AW6349",
        load_type: "24 Ton Open Body",
      }),
    ).toBe("TN29AW6349 · 24 Ton Open Body");
    expect(
      invoiceTripVehicleLabel({ vehicle_number: "TN29AW6349", load_type: null }),
    ).toBe("TN29AW6349");
    expect(
      invoiceTripVehicleLabel({ vehicle_number: null, load_type: "Open" }),
    ).toBe("Open");
    expect(
      invoiceTripVehicleLabel({ vehicle_number: null, load_type: null }),
    ).toBe("");
  });

  it("fills missing LR with one batched document read, not the POD list", async () => {
    const next = await fillMissingInvoiceTripLrNumbers([
      {
        internal_id: "t-has",
        id: "GOD-1",
        client: "Nvidia a",
        supplier_name: "Fleet",
        lr_number: "LR23134",
      },
      {
        internal_id: "t-missing",
        id: "GOD-2",
        client: "Nvidia a",
        supplier_name: "Fleet",
        lr_number: null,
      },
    ]);
    expect(loadLrPodIndexByTripIds).toHaveBeenCalledWith(["t-missing"]);
    expect(next[0]?.lr_number).toBe("LR23134");
    expect(next[1]?.lr_number).toBe("LR-DOC-9");
  });
});
