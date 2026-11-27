import {
  applyDcoPartyTagToNotes,
  applySelfAccountingMarkerToNotes,
} from "../dcoTripPartyTag.util";
import {
  isSelfManagedTripDetail,
  selfManagedTripPnl,
  selfManagedTripPnlFromTrip,
} from "../selfManagedTripReceipt.util";
import type { TripRow } from "@/features/trips/services/trips.service";

function trip(partial: Partial<TripRow> & { id: string }): TripRow {
  return {
    organization_id: "org-1",
    trip_number: "TRP001",
    indent_id: null,
    source: "manual",
    operating_mode: null,
    status: "completed",
    driver_id: null,
    client_id: null,
    client_name: "Muruga",
    client_price: 0,
    supplier_rate: 0,
    driver_commission: 0,
    notes: null,
    ...partial,
  } as unknown as TripRow;
}

describe("selfManagedTripPnl", () => {
  it("floors sales at collected cash", () => {
    expect(selfManagedTripPnl({ billed: 0, received: 10000, expenses: 0 })).toEqual({
      sales: 10000,
      received: 10000,
      expenses: 0,
      margin: 10000,
      due: 0,
    });
  });

  it("keeps billed sales when collections are partial", () => {
    expect(selfManagedTripPnl({ billed: 20000, received: 8000, expenses: 1500 })).toEqual({
      sales: 20000,
      received: 8000,
      expenses: 1500,
      margin: 18500,
      due: 12000,
    });
  });
});

describe("selfManagedTripPnlFromTrip", () => {
  it("reads tagged billed on a self-managed trip", () => {
    const t = trip({
      id: "self-1",
      notes: applySelfAccountingMarkerToNotes(
        applyDcoPartyTagToNotes(null, { id: "p", name: "Muruga", billed: 2000 }),
      ),
    });
    expect(isSelfManagedTripDetail(t)).toBe(true);
    expect(selfManagedTripPnlFromTrip(t, 0, 0).sales).toBe(2000);
  });
});
