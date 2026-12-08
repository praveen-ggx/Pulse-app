import type { ComplianceTripSummary } from "@/features/tripCompliance/tripCompliance.types";
import {
  listBulkPodParties,
  listBulkPodTripsByIds,
  listBulkPodTripsByLr,
  listBulkPodTripsForParty,
  tripNeedsHardCopyPod,
} from "@/features/tripCompliance/utils/bulkHardCopyPod.util";

function summary(partial: {
  id: string;
  supplierId?: string;
  supplierName?: string;
  driverId?: string;
  driverName?: string;
  received?: boolean;
  client?: string;
  lrNumbers?: string[];
}): ComplianceTripSummary {
  return {
    trip: {
      id: partial.id,
      supplier_id: partial.supplierId ?? null,
      supplier_name: partial.supplierName ?? null,
      driver_id: partial.driverId ?? null,
      driver_display_name: partial.driverName ?? null,
      client_name: partial.client ?? "Sunflag",
      pickup_area: "Pune",
      drop_location: "Nagpur",
      vehicle_display_number: "MH12AB1234",
    },
    stage: "hard_copy_pod_received",
    documents: [],
    balance: null,
    hardCopyPod: {
      received: partial.received === true,
      receivedAt: partial.received ? "2026-10-25" : null,
      courier: null,
      awbNumber: null,
      receivedBy: null,
      lrNumbers: partial.lrNumbers ?? ["LR-1"],
    },
  } as ComplianceTripSummary;
}

describe("bulkHardCopyPod.util", () => {
  it("keeps only awaiting trips that still need a hard-copy POD", () => {
    expect(tripNeedsHardCopyPod(summary({ id: "a" }))).toBe(true);
    expect(tripNeedsHardCopyPod(summary({ id: "b", received: true }))).toBe(false);
  });

  it("groups missing hard-copy trips by supplier or driver", () => {
    const rows = [
      summary({ id: "1", supplierId: "s1", supplierName: "Radhe", driverId: "d1", driverName: "Amit" }),
      summary({ id: "2", supplierId: "s1", supplierName: "Radhe", driverId: "d2", driverName: "Ravi" }),
      summary({ id: "3", supplierId: "s2", supplierName: "Sivan", received: true }),
    ];
    expect(listBulkPodParties(rows, "supplier").map((row) => [row.id, row.tripCount])).toEqual([
      ["s1", 2],
    ]);
    expect(listBulkPodParties(rows, "driver").map((row) => [row.name, row.tripCount])).toEqual([
      ["Amit", 1],
      ["Ravi", 1],
    ]);
  });

  it("lists selectable trips for the chosen party", () => {
    const rows = [
      summary({ id: "1", supplierId: "s1", supplierName: "Radhe", client: "Sunflag" }),
      summary({ id: "2", supplierId: "s1", supplierName: "Radhe", client: "Apollo" }),
      summary({ id: "3", supplierId: "s2", supplierName: "Sivan" }),
    ];
    const trips = listBulkPodTripsForParty(rows, "supplier", "s1", {}, (item) => item.trip.id);
    expect(trips.map((row) => row.tripId)).toEqual(["1", "2"]);
    expect(trips[0]?.route).toBe("Pune → Nagpur");
  });

  describe("LR number search (Log Bulk POD)", () => {
    const rows = [
      summary({ id: "1", supplierId: "s1", supplierName: "Radhe", lrNumbers: ["GX/2026/1001"] }),
      summary({ id: "2", supplierId: "s2", supplierName: "Sivan", lrNumbers: ["GX-2026-1002", "GX-2026-1003"] }),
      summary({ id: "3", driverId: "d1", driverName: "Amit", lrNumbers: ["AB777"] }),
      summary({ id: "4", supplierId: "s1", supplierName: "Radhe", lrNumbers: ["GX/2026/1004"], received: true }),
    ];
    const num = (item: ComplianceTripSummary) => `TRP-${item.trip.id}`;

    it("finds trips across suppliers by any of their LR numbers", () => {
      expect(listBulkPodTripsByLr(rows, "1003", {}, num).map((row) => row.tripId)).toEqual(["2"]);
      expect(listBulkPodTripsByLr(rows, "gx2026", {}, num).map((row) => row.tripId)).toEqual(["1", "2"]);
    });

    it("ignores case, spaces, dashes and slashes", () => {
      expect(listBulkPodTripsByLr(rows, "gx 2026/1001", {}, num).map((row) => row.tripId)).toEqual(["1"]);
      expect(listBulkPodTripsByLr(rows, "ab-777", {}, num).map((row) => row.tripId)).toEqual(["3"]);
    });

    it("skips trips whose hard copy is already received", () => {
      expect(listBulkPodTripsByLr(rows, "1004", {}, num)).toEqual([]);
    });

    it("returns nothing for an empty query", () => {
      expect(listBulkPodTripsByLr(rows, "  ", {}, num)).toEqual([]);
    });

    it("labels each match with its supplier, or driver when there is no supplier", () => {
      const matches = listBulkPodTripsByLr(rows, "", {}, num);
      expect(matches).toEqual([]);
      const named = listBulkPodTripsByLr(rows, "1001", { "1": "Radhe Logistics" }, num);
      expect(named[0]).toMatchObject({ partyName: "Radhe Logistics", tripNumber: "TRP-1", lrLabel: "GX/2026/1001" });
      expect(listBulkPodTripsByLr(rows, "AB777", {}, num)[0]?.partyName).toBe("Amit");
    });

    it("turns picked trip ids into rows in pick order, dropping received or unknown ids", () => {
      expect(listBulkPodTripsByIds(rows, ["3", "1", "4", "zzz"], num).map((row) => row.tripId)).toEqual(["3", "1"]);
    });
  });
});
