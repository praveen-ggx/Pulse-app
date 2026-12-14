import {
  DEFAULT_NETWORK_GOALS_STORE,
  setClientTargetForMonths,
  upsertClientGroup,
  type NetworkGoalsStore,
} from "@/features/network/services/networkGoalsStorage.service";
import {
  buildClientGoalTree,
  goalTripMonthKey,
  isGoalAchievedTrip,
  sumCells,
} from "@/features/network/utils/clientGoalTree.util";
import type { ClientRow } from "@/features/clients/services/clients.service";
import type { TripRow } from "@/features/trips/services/trips.service";

function trip(over: Partial<TripRow>): TripRow {
  return {
    id: Math.random().toString(36).slice(2),
    client_id: "sunflag",
    client_name: "Sunflag",
    client_price: 1000,
    driver_id: "d1",
    vehicle_id: "v1",
    status: "completed",
    pickup_date: "2026-12-05",
    created_at: "2026-12-01T10:00:00Z",
    indent_id: null,
    ...over,
  } as TripRow;
}

const clients = [{ id: "sunflag", name: "Sunflag" }] as ClientRow[];
const hubs = [
  { id: "h-periya", clientId: "sunflag", name: "Periyapalayam" },
  { id: "h-oragadam", clientId: "sunflag", name: "Oragadam" },
  { id: "h-kalam", clientId: "sunflag", name: "Kalamassery" },
];
const indentHub = { "i-periya": "h-periya", "i-oragadam": "h-oragadam", "i-kalam": "h-kalam" };

describe("which trips count toward achieved", () => {
  it("needs driver and truck, and not cancelled", () => {
    expect(isGoalAchievedTrip(trip({}))).toBe(true);
    expect(isGoalAchievedTrip(trip({ driver_id: null }))).toBe(false);
    expect(isGoalAchievedTrip(trip({ vehicle_id: null }))).toBe(false);
    expect(isGoalAchievedTrip(trip({ status: "cancelled" }))).toBe(false);
    expect(isGoalAchievedTrip(trip({ status: "CANCELLED" }))).toBe(false);
    expect(isGoalAchievedTrip(trip({ status: "in_progress" }))).toBe(true);
  });

  it("month = pickup date (date-only, no time-zone shift), else created date", () => {
    expect(goalTripMonthKey(trip({ pickup_date: "2026-12-01" }))).toBe("2026-12");
    expect(goalTripMonthKey(trip({ pickup_date: "2026-11-30" }))).toBe("2026-11");
    expect(goalTripMonthKey(trip({ pickup_date: null, created_at: "2026-10-15T10:00:00Z" }))).toBe("2026-10");
    expect(goalTripMonthKey(trip({ pickup_date: null, created_at: null as unknown as string }))).toBeNull();
  });
});

describe("buildClientGoalTree", () => {
  function storeWithGroups(): NetworkGoalsStore {
    let store: NetworkGoalsStore = { ...DEFAULT_NETWORK_GOALS_STORE };
    store = upsertClientGroup(store, "sunflag", {
      id: "g-south",
      name: "Chennai",
      territory: "South",
      hubIds: ["h-periya", "h-oragadam"],
      kamUserId: "kam-a",
    });
    store = setClientTargetForMonths(store, "sunflag", "g-south", ["2026-12"], {
      revenueInr: 5000,
      tripCount: 0,
    });
    return store;
  }

  const trips = [
    trip({ indent_id: "i-periya", client_price: 1000 }),
    trip({ indent_id: "i-oragadam", client_price: 2000 }),
    trip({ indent_id: "i-kalam", client_price: 400 }), // hub not in a group
    trip({ indent_id: null, client_price: 300 }), // no hub
    trip({ indent_id: "i-periya", client_price: 9999, status: "cancelled" }), // excluded
    trip({ indent_id: "i-periya", client_price: 8888, vehicle_id: null }), // excluded
    trip({ indent_id: "i-periya", client_price: 50, pickup_date: "2026-11-20" }), // other month
  ];

  it("rolls hubs into groups, groups into regions, and the rest into Not in a group", () => {
    const [node] = buildClientGoalTree({
      store: storeWithGroups(),
      clients,
      trips,
      hubs,
      indentHub,
      monthKeys: ["2026-11", "2026-12"],
    });
    expect(node).toBeDefined();
    const dec = ["2026-12"];
    expect(node!.territories).toHaveLength(1);
    const south = node!.territories[0]!;
    expect(south.territory).toBe("South");
    const group = south.groups[0]!;
    expect(group.kamUserId).toBe("kam-a");
    expect(group.hubs.map((h) => [h.name, sumCells(h.cells, dec).actualRevenue])).toEqual([
      ["Periyapalayam", 1000],
      ["Oragadam", 2000],
    ]);
    expect(sumCells(group.cells, dec)).toEqual({ targetRevenue: 5000, actualRevenue: 3000, actualTrips: 2 });
    expect(sumCells(south.cells, dec).targetRevenue).toBe(5000);

    expect(node!.unassigned.hubs.map((h) => h.name)).toEqual(["Kalamassery"]);
    expect(sumCells(node!.unassigned.noHub, dec).actualRevenue).toBe(300);
    expect(sumCells(node!.unassigned.cells, dec).actualRevenue).toBe(700);

    // Client achieved = every counted trip = groups + not in a group.
    expect(sumCells(node!.cells, dec)).toEqual({ targetRevenue: 5000, actualRevenue: 3700, actualTrips: 4 });
    expect(sumCells(node!.cells, ["2026-11"]).actualRevenue).toBe(50);
    expect(node!.targetSource).toBe("groups");
  });

  it("without group targets, the client uses its own target", () => {
    let store: NetworkGoalsStore = { ...DEFAULT_NETWORK_GOALS_STORE };
    store = setClientTargetForMonths(store, "sunflag", null, ["2026-12"], { revenueInr: 7000, tripCount: 0 });
    const [node] = buildClientGoalTree({
      store,
      clients,
      trips,
      hubs,
      indentHub,
      monthKeys: ["2026-12"],
    });
    expect(node!.targetSource).toBe("client");
    expect(node!.groupCount).toBe(0);
    expect(sumCells(node!.cells, ["2026-12"]).targetRevenue).toBe(7000);
    // All hubs are ungrouped → all hub trips under Not in a group.
    expect(node!.unassigned.hubs.map((h) => h.name).sort()).toEqual(["Kalamassery", "Oragadam", "Periyapalayam"]);
  });

  it("a group with no hubs keeps its target but shows 0 achieved", () => {
    let store: NetworkGoalsStore = { ...DEFAULT_NETWORK_GOALS_STORE };
    store = upsertClientGroup(store, "sunflag", {
      id: "g-plan",
      name: "Kerala plan",
      territory: null,
      hubIds: [],
      kamUserId: null,
    });
    store = setClientTargetForMonths(store, "sunflag", "g-plan", ["2026-12"], { revenueInr: 1200, tripCount: 0 });
    const [node] = buildClientGoalTree({ store, clients, trips, hubs, indentHub, monthKeys: ["2026-12"] });
    const group = node!.looseGroups[0]!;
    expect(sumCells(group.cells, ["2026-12"])).toEqual({ targetRevenue: 1200, actualRevenue: 0, actualTrips: 0 });
  });
});
