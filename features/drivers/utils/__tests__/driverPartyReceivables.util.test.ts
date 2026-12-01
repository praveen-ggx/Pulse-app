import {
  applyDcoPartyTagToNotes,
  applySelfAccountingMarkerToNotes,
} from "../dcoTripPartyTag.util";
import {
  MARKETPLACE_PARTY_ID,
  UNTAGGED_PARTY_ID,
  buildDriverPartyReceivables,
  isTripTaggedToParty,
  canTagPartyOnTrip,
  tripNeedsPartyTag,
  partyAvatarLookup,
  summarizeDriverPartyReceivables,
  tripReceivableBilled,
  tripReceivablePartyName,
  tripsForDriverParty,
} from "../driverPartyReceivables.util";
import type { TripRow } from "@/features/trips/services/trips.service";

function trip(partial: Partial<TripRow> & { id: string }): TripRow {
  return {
    organization_id: "org-1",
    trip_number: "TRP001",
    indent_id: null,
    source: "manual",
    pickup_area: "A",
    drop_location: "B",
    distance: null,
    estimated_duration: null,
    client_id: null,
    client_name: "",
    supplier_id: null,
    driver_id: "drv-1",
    vehicle_id: null,
    client_price: 0,
    supplier_rate: 0,
    status: "completed",
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    ...partial,
  } as TripRow;
}

describe("tripReceivableBilled", () => {
  it("uses DCO agreed supplier_rate before client_price", () => {
    expect(
      tripReceivableBilled(
        trip({
          id: "t1",
          operating_mode: "DCO",
          supplier_rate: 12000,
          client_price: 40000,
        }),
      ),
    ).toBe(12000);
  });

  it("falls back to client_price when no DCO settlement amount", () => {
    expect(
      tripReceivableBilled(
        trip({
          id: "t2",
          operating_mode: "DCO",
          supplier_rate: 0,
          client_price: 8500,
        }),
      ),
    ).toBe(8500);
  });

  it("prefers the tagged middleman receivable over supplier_rate", () => {
    expect(
      tripReceivableBilled(
        trip({
          id: "t3",
          operating_mode: "DCO",
          supplier_rate: 12000,
          client_price: 40000,
          notes: applyDcoPartyTagToNotes(null, {
            id: "c-2",
            name: "Ajio testing",
            billed: 18500,
          }),
        }),
      ),
    ).toBe(18500);
  });
});

describe("buildDriverPartyReceivables", () => {
  it("rolls marketplace awards into one party and shippers by client", () => {
    const rows = buildDriverPartyReceivables(
      [
        trip({
          id: "m1",
          source: "market_bid",
          operating_mode: "DCO",
          supplier_rate: 5000,
        }),
        trip({
          id: "m2",
          source: "market_bid",
          operating_mode: "DCO",
          supplier_rate: 3000,
        }),
        trip({
          id: "s1",
          source: "manual",
          operating_mode: "DCO",
          client_id: "c-1",
          client_name: "Mohana Logistics",
          client_price: 10000,
        }),
        trip({
          id: "s2",
          source: "manual",
          operating_mode: "DCO",
          client_id: "c-1",
          client_name: "Mohana Logistics",
          client_price: 2000,
        }),
        trip({
          id: "fleet-1",
          source: "indent",
          operating_mode: "FLEET",
          client_price: 99999,
        }),
      ],
      { m1: 2000, s1: 4000 },
      (t) => String(t.id) === "fleet-1",
    );

    expect(rows.map((r) => r.id)).toEqual([MARKETPLACE_PARTY_ID, "shipper:c-1"]);
    expect(rows[0]).toMatchObject({
      kind: "marketplace",
      name: "Marketplace",
      trips: 2,
      billed: 8000,
      received: 2000,
      due: 6000,
    });
    // Offline flow: no trip price is used. s1 counts only what was captured
    // (4,000); s2 has nothing typed or captured, so it adds nothing.
    expect(rows[1]).toMatchObject({
      kind: "shipper",
      name: "Mohana Logistics",
      trips: 2,
      billed: 4000,
      received: 4000,
      due: 0,
    });
  });

  it("summarizes outstanding and collection like the Clients scorecard", () => {
    const summary = summarizeDriverPartyReceivables([
      {
        id: MARKETPLACE_PARTY_ID,
        kind: "marketplace",
        name: "Marketplace",
        subtitle: "",
        trips: 1,
        selfTrips: 0,
        billed: 100,
        received: 40,
        due: 60,
      },
      {
        id: "shipper:c-1",
        kind: "shipper",
        name: "Shipper",
        subtitle: "",
        trips: 1,
        selfTrips: 0,
        billed: 100,
        received: 60,
        due: 40,
      },
    ]);
    expect(summary).toEqual({
      billed: 200,
      received: 100,
      due: 100,
      collectionPercent: 50,
    });
  });
});

describe("tripsForDriverParty", () => {
  const fleet = () => false;
  const trips = [
    trip({
      id: "m1",
      source: "market_bid",
      operating_mode: "DCO",
      supplier_rate: 5000,
      pickup_area: "Chennai",
      drop_location: "Madurai",
    }),
    trip({
      id: "s1",
      source: "manual",
      operating_mode: "DCO",
      client_id: "c-1",
      client_name: "Mohana Logistics",
      client_price: 10000,
    }),
  ];

  it("lists marketplace trips for the Marketplace party", () => {
    const lines = tripsForDriverParty(trips, { m1: 1000 }, fleet, MARKETPLACE_PARTY_ID);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.trip.id).toBe("m1");
    expect(lines[0]?.due).toBe(4000);
  });

  it("lists only that shipper's trips", () => {
    const lines = tripsForDriverParty(trips, { s1: 2500 }, fleet, "shipper:c-1");
    expect(lines.map((l) => l.trip.id)).toEqual(["s1"]);
    expect(lines[0]?.received).toBe(2500);
    // Offline flow: the trip price is never used — only typed/captured amounts.
    expect(lines[0]?.due).toBe(0);
  });
});

describe("tripReceivablePartyName", () => {
  it("uses client name for shipper trips", () => {
    expect(
      tripReceivablePartyName(
        trip({ id: "s1", client_id: "c-1", client_name: "Godrej India" }),
      ),
    ).toBe("Godrej India");
  });

  it("prefers the notes tag label over a short client_name code", () => {
    const tagged = trip({
      id: "s-adani",
      client_id: "c-amzg",
      client_name: "AMzg",
      notes: applyDcoPartyTagToNotes(null, {
        id: "c-amzg",
        name: "ADANI GROUPS",
      }),
    });
    expect(tripReceivablePartyName(tagged)).toBe("ADANI GROUPS");
  });

  it("uses book capture labels when building the party list", () => {
    const rows = buildDriverPartyReceivables(
      [
        trip({
          id: "t1",
          source: "manual",
          operating_mode: "DCO",
          client_id: "c-amzg",
          client_name: "AMzg",
          client_price: 8000,
        }),
        trip({
          id: "t2",
          source: "manual",
          operating_mode: "DCO",
          client_id: "c-arr",
          client_name: "ARR Paaku",
          client_price: 2500,
        }),
      ],
      { t1: 6560, t2: 1250 },
      () => false,
      { t1: "ADANI GROUPS", t2: "AERO" },
    );
    expect(rows.map((r) => r.name)).toEqual(["ADANI GROUPS", "AERO"]);
  });

  it("keeps the notes tag name even when book captures used a short code", () => {
    const rows = buildDriverPartyReceivables(
      [
        trip({
          id: "t1",
          source: "manual",
          operating_mode: "DCO",
          client_id: "c-amzg",
          client_name: "AMzg",
          client_price: 8000,
          notes: applyDcoPartyTagToNotes(null, {
            id: "c-amzg",
            name: "ADANI GROUPS",
          }),
        }),
      ],
      { t1: 6560 },
      () => false,
      { t1: "AMzg" },
    );
    expect(rows.map((r) => r.name)).toEqual(["ADANI GROUPS"]);
  });

  it("keeps Self accounting tips out of the main Trips count", () => {
    // Existing operational offline tagged trip — must stay in Trips (no marker).
    const op = trip({
      id: "op-1",
      source: "manual",
      operating_mode: "DCO",
      client_id: "c-ajio",
      client_name: "Ajio",
      client_price: 10000,
      notes: applyDcoPartyTagToNotes(null, { id: "c-ajio", name: "Ajio", billed: 10000, entered: true }),
    });
    const self1 = trip({
      id: "self-1",
      source: "manual",
      operating_mode: "DCO",
      client_id: "c-ajio",
      client_name: "Ajio",
      client_price: 25000,
      notes: applySelfAccountingMarkerToNotes(
        applyDcoPartyTagToNotes(null, { id: "c-ajio", name: "Ajio", billed: 25000 }),
      ),
    });
    const self2 = trip({
      id: "self-2",
      source: "manual",
      operating_mode: "DCO",
      client_id: "c-ajio",
      client_name: "Ajio",
      client_price: 5000,
      notes: applySelfAccountingMarkerToNotes(
        applyDcoPartyTagToNotes(null, { id: "c-ajio", name: "Ajio", billed: 5000 }),
      ),
    });
    const rows = buildDriverPartyReceivables(
      [op, self1, self2],
      { "op-1": 0, "self-1": 0, "self-2": 0 },
      () => false,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Ajio",
      trips: 1,
      selfTrips: 2,
      billed:
        tripReceivableBilled(op) +
        tripReceivableBilled(self1) +
        tripReceivableBilled(self2),
    });
  });

  it("coalesces NVIDIA / Ajio Self tips onto the same party row by name", () => {
    const nvidiaOps = trip({
      id: "nv-op",
      source: "manual",
      operating_mode: "DCO",
      client_id: "11111111-1111-4111-8111-111111111111",
      client_name: "NVIDIA",
      client_price: 10000,
      notes: applyDcoPartyTagToNotes(null, {
        id: "11111111-1111-4111-8111-111111111111",
        name: "NVIDIA",
        billed: 10000,
        entered: true,
      }),
    });
    const nvidiaSelfA = trip({
      id: "nv-self-a",
      source: "manual",
      operating_mode: "DCO",
      client_name: "NVIDIA",
      client_price: 25000,
      notes: applySelfAccountingMarkerToNotes(
        applyDcoPartyTagToNotes(null, {
          id: "offline:nvidia",
          name: "NVIDIA",
          billed: 25000,
        }),
      ),
    });
    const nvidiaSelfB = trip({
      id: "nv-self-b",
      source: "manual",
      operating_mode: "DCO",
      client_name: "NVIDIA",
      client_price: 2000,
      notes: applySelfAccountingMarkerToNotes(
        applyDcoPartyTagToNotes(null, {
          id: "offline:nvidia-pending",
          name: "NVIDIA",
          billed: 2000,
        }),
      ),
    });
    const ajioOps = trip({
      id: "aj-op",
      source: "manual",
      operating_mode: "DCO",
      client_id: "22222222-2222-4222-8222-222222222222",
      client_name: "Ajio",
      client_price: 8000,
      notes: applyDcoPartyTagToNotes(null, {
        id: "22222222-2222-4222-8222-222222222222",
        name: "Ajio",
        billed: 8000,
        entered: true,
      }),
    });
    const ajioSelf = trip({
      id: "aj-self",
      source: "manual",
      operating_mode: "DCO",
      client_name: "Ajio",
      client_price: 20000,
      notes: applySelfAccountingMarkerToNotes(
        applyDcoPartyTagToNotes(null, {
          id: "offline:ajio",
          name: "Ajio",
          billed: 20000,
        }),
      ),
    });

    const rows = buildDriverPartyReceivables(
      [nvidiaOps, nvidiaSelfA, nvidiaSelfB, ajioOps, ajioSelf],
      {},
      () => false,
    );
    expect(rows.map((r) => r.name).sort()).toEqual(["Ajio", "NVIDIA"]);
    const nvidia = rows.find((r) => r.name === "NVIDIA");
    const ajio = rows.find((r) => r.name === "Ajio");
    expect(nvidia).toMatchObject({
      trips: 1,
      selfTrips: 2,
      billed: 37000,
    });
    expect(ajio).toMatchObject({
      trips: 1,
      selfTrips: 1,
      billed: 28000,
    });
    // Prefer UUID id so party detail deep-links stay stable.
    expect(nvidia?.id).toBe("shipper:11111111-1111-4111-8111-111111111111");
    expect(ajio?.id).toBe("shipper:22222222-2222-4222-8222-222222222222");

    const nvidiaLines = tripsForDriverParty(
      [nvidiaOps, nvidiaSelfA, nvidiaSelfB, ajioOps, ajioSelf],
      {},
      () => false,
      nvidia!.id,
      nvidia!.name,
    );
    expect(nvidiaLines.map((l) => l.trip.id).sort()).toEqual([
      "nv-op",
      "nv-self-a",
      "nv-self-b",
    ]);
  });

  it("does not treat tagged DCO offline trips as Self without the marker", () => {
    const tagged = trip({
      id: "op-dco",
      source: "manual",
      operating_mode: "DCO",
      client_name: "Ajio",
      client_price: 10000,
      notes: applyDcoPartyTagToNotes(null, { id: "c-ajio", name: "Ajio", billed: 10000 }),
    });
    const rows = buildDriverPartyReceivables([tagged], { "op-dco": 0 }, () => false);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ trips: 1, selfTrips: 0 });
  });

  it("treats a notes party marker as tagged when client_id is blocked", () => {
    const tagged = trip({
      id: "n1",
      notes: applyDcoPartyTagToNotes(null, { id: "c-ajio", name: "Ajio testing" }),
    });
    expect(isTripTaggedToParty(tagged)).toBe(true);
    expect(tripReceivablePartyName(tagged)).toBe("Ajio testing");
  });

  it("does not treat assigned-by / org name as a tagged party", () => {
    const untagged = trip({
      id: "u1",
      organization_id: "org-godrej",
      organization_name: "Godrej India",
      client_name: "Godrej India",
    });
    expect(isTripTaggedToParty(untagged)).toBe(false);
    expect(tripReceivablePartyName(untagged)).toBe("Untagged");
  });

  it("uses the listing shipper on marketplace trips — never Untagged", () => {
    const market = trip({
      id: "m1",
      source: "market_bid",
      operating_mode: "DCO",
      organization_name: "Pulse Shipper Co",
      client_name: "",
    });
    expect(tripReceivablePartyName(market)).toBe("Pulse Shipper Co");
    expect(tripNeedsPartyTag(market)).toBe(false);
  });
});

describe("canTagPartyOnTrip", () => {
  it("is only true on the offline book — never marketplace or fleet", () => {
    expect(
      canTagPartyOnTrip(trip({ id: "off", source: "manual", operating_mode: "DCO" })),
    ).toBe(true);
    expect(
      canTagPartyOnTrip(
        trip({ id: "m", source: "market_bid", operating_mode: "DCO" }),
      ),
    ).toBe(false);
    expect(
      canTagPartyOnTrip(
        trip({ id: "fleet", source: "indent", operating_mode: "FLEET" }),
        true,
      ),
    ).toBe(false);
  });
});

describe("tripNeedsPartyTag", () => {
  it("is only true for untagged offline trips", () => {
    expect(
      tripNeedsPartyTag(
        trip({ id: "off", source: "manual", operating_mode: "DCO" }),
      ),
    ).toBe(true);
    expect(
      tripNeedsPartyTag(
        trip({
          id: "m",
          source: "market_bid",
          operating_mode: "DCO",
          client_id: null,
        }),
      ),
    ).toBe(false);
    expect(
      tripNeedsPartyTag(
        trip({
          id: "fleet",
          source: "indent",
          operating_mode: "FLEET",
        }),
        true,
      ),
    ).toBe(false);
    expect(
      tripNeedsPartyTag(
        trip({
          id: "marked",
          source: "manual",
          operating_mode: "DCO",
          notes: '<!--pulse-fleet-trip:{"name":"Godrej India"}-->',
        }),
      ),
    ).toBe(true);
  });
});

describe("untagged offline AR", () => {
  it("rolls untagged trips into Untagged, not the assigner name", () => {
    const rows = buildDriverPartyReceivables(
      [
        trip({
          id: "u1",
          source: "manual",
          operating_mode: "DCO",
          organization_name: "Godrej India",
          client_name: "Godrej India",
          client_price: 25000,
        }),
        trip({
          id: "s1",
          source: "manual",
          operating_mode: "DCO",
          client_id: "c-mid",
          client_name: "Middleman Co",
          client_price: 10000,
        }),
      ],
      {},
      () => false,
    );
    expect(rows.map((r) => r.id)).toEqual([UNTAGGED_PARTY_ID, "shipper:c-mid"]);
    // Offline flow: no amount is calculated from the trip price.
    expect(rows[0]).toMatchObject({
      name: "Untagged",
      subtitle: "Tag a shipper or middleman",
      trips: 1,
      billed: 0,
      due: 0,
    });
    expect(rows[1]).toMatchObject({ name: "Middleman Co", trips: 1, billed: 0 });
  });
});

describe("offline flow — driver-entered amount only", () => {
  const notesWith = (billed: number, entered: boolean) =>
    applyDcoPartyTagToNotes(null, { id: "c-9", name: "Ravi Traders", billed, entered });

  it("uses the amount the driver typed when tagging", () => {
    const [line] = tripsForDriverParty(
      [trip({ id: "o1", source: "manual", client_price: 40000, notes: notesWith(1000, true) })],
      {},
      () => false,
      "shipper:c-9",
      "Ravi Traders",
    );
    expect(line).toMatchObject({ billed: 1000, received: 0, due: 1000 });
  });

  it("ignores an old app-suggested amount when nothing is captured", () => {
    const [line] = tripsForDriverParty(
      [trip({ id: "o2", source: "manual", client_price: 40000, notes: notesWith(4000, false) })],
      {},
      () => false,
      "shipper:c-9",
      "Ravi Traders",
    );
    expect(line).toMatchObject({ billed: 0, received: 0, due: 0 });
  });

  it("captured trip with an old app-filled amount shows no due", () => {
    const [line] = tripsForDriverParty(
      [trip({ id: "o3", source: "manual", client_price: 40000, notes: notesWith(2500, false) })],
      { o3: 2000 },
      () => false,
      "shipper:c-9",
      "Ravi Traders",
    );
    expect(line).toMatchObject({ billed: 2000, received: 2000, due: 0 });
  });

  it("partial capture against a driver-typed amount leaves the rest due", () => {
    const [line] = tripsForDriverParty(
      [trip({ id: "o4", source: "manual", notes: notesWith(1000, true) })],
      { o4: 600 },
      () => false,
      "shipper:c-9",
      "Ravi Traders",
    );
    expect(line).toMatchObject({ billed: 1000, received: 600, due: 400 });
  });

  it("does not change marketplace receivables", () => {
    expect(
      tripReceivableBilled(
        trip({ id: "m9", source: "market_bid", operating_mode: "DCO", supplier_rate: 7000 }),
        { lane: "marketplace", received: 0 },
      ),
    ).toBe(7000);
  });
});

describe("partyAvatarLookup", () => {
  const clientId = "aaaaaaaa-1111-4111-8111-bbbbbbbbbbbb";
  const orgId = "cccccccc-2222-4222-8222-dddddddddddd";

  it("returns no ids for Marketplace", () => {
    expect(partyAvatarLookup(MARKETPLACE_PARTY_ID, [])).toEqual({
      clientId: null,
      orgId: null,
    });
  });

  it("reads client uuid from the shipper party id", () => {
    expect(
      partyAvatarLookup(`shipper:${clientId}`, [
        trip({ id: "s1", client_id: clientId, organization_id: orgId }),
      ]),
    ).toEqual({ clientId, orgId: null });
  });

  it("never uses the trip's organization logo for an offline Self party", () => {
    const offlinePartyId = "eeeeeeee-3333-4333-8333-ffffffffffff";
    expect(
      partyAvatarLookup(`shipper:${offlinePartyId}`, [
        trip({ id: "s2", organization_id: orgId }),
      ]),
    ).toEqual({ clientId: offlinePartyId, orgId: null });
  });

  it("keeps the listing shipper org as fallback for Marketplace trips", () => {
    expect(
      partyAvatarLookup(`shipper:${clientId}`, [
        trip({ id: "s3", client_id: clientId, organization_id: orgId, source: "market_bid" }),
      ]),
    ).toEqual({ clientId, orgId });
  });

  it("reads org uuid from shipper:org parties", () => {
    expect(
      partyAvatarLookup(`shipper:org:${orgId}`, [
        trip({ id: "s1", organization_id: orgId }),
      ]),
    ).toEqual({ clientId: null, orgId });
  });
});
