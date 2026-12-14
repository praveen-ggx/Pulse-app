import {
  DEFAULT_NETWORK_GOALS_STORE,
  getClientGroupMonthTarget,
  getClientGroups,
  getGoalsPlanningMonthKeys,
  getTerritoryTarget,
  normalizeClientRegionsMap,
  normalizeNetworkGoalsStore,
  normalizeRegionList,
  patchClientRegions,
  patchClientTerritoryTarget,
  patchClientZoneKamAssignment,
  patchEntityTarget,
  patchKamAssignment,
  patchTerritoryTarget,
  monthKeysBetween,
  removeClientGroup,
  resolveClientMonthTarget,
  setClientGroupKam,
  setClientTargetForMonths,
  shiftMonthKey,
  toPersistedNetworkGoalsStore,
  upsertClientGroup,
  type NetworkGoalsStore,
} from "@/features/network/services/networkGoalsStorage.service";

describe("getGoalsPlanningMonthKeys", () => {
  it("returns past + current + future months in order", () => {
    const now = new Date(2026, 11, 9); // Dec 2026
    const keys = getGoalsPlanningMonthKeys(2, 2, now);
    expect(keys).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });

  it("defaults to 5 past and 3 future (9 months total)", () => {
    const keys = getGoalsPlanningMonthKeys();
    expect(keys).toHaveLength(9);
  });
});

describe("patchEntityTarget", () => {
  it("sets client revenue target for a month without wiping other months", () => {
    let store: NetworkGoalsStore = { ...DEFAULT_NETWORK_GOALS_STORE };
    store = patchEntityTarget(store, "2026-12", "client", "c1", {
      revenueInr: 2_000_000,
      tripCount: 10,
    });
    store = patchEntityTarget(store, "2027-01", "client", "c1", {
      revenueInr: 3_000_000,
    });
    expect(store.months["2026-12"]?.clients.c1).toEqual({
      revenueInr: 2_000_000,
      tripCount: 10,
    });
    expect(store.months["2027-01"]?.clients.c1?.revenueInr).toBe(3_000_000);
  });
});

describe("client multi-zone regions", () => {
  it("normalizes legacy string and multi values; empty clears", () => {
    expect(normalizeRegionList("South")).toEqual(["South"]);
    expect(normalizeRegionList(["South", " South", "Chennai Hub", ""])).toEqual([
      "South",
      "Chennai Hub",
    ]);
    expect(normalizeClientRegionsMap({ a: "North", b: ["East", "West"], c: "" })).toEqual({
      a: ["North"],
      b: ["East", "West"],
    });
  });

  it("allows multiple zones or none per client", () => {
    let store: NetworkGoalsStore = { ...DEFAULT_NETWORK_GOALS_STORE };
    store = patchClientRegions(store, "sunflag", ["South", "Chennai Hub"]);
    expect(store.clientRegions.sunflag).toEqual(["South", "Chennai Hub"]);
    store = patchClientRegions(store, "sunflag", null);
    expect(store.clientRegions.sunflag).toBeUndefined();
  });
});

describe("territory targets (N/S/E/W)", () => {
  it("sets and clears South revenue for a month; ignores custom labels", () => {
    let store: NetworkGoalsStore = { ...DEFAULT_NETWORK_GOALS_STORE };
    store = patchTerritoryTarget(store, "2026-12", "South", {
      revenueInr: 5_000_000,
    });
    expect(getTerritoryTarget(store, "2026-12", "South").revenueInr).toBe(
      5_000_000,
    );
    store = patchTerritoryTarget(store, "2026-12", "periya", {
      revenueInr: 1,
    });
    expect(store.months["2026-12"]?.regions.periya).toBeUndefined();
    store = patchTerritoryTarget(store, "2026-12", "South", null);
    expect(getTerritoryTarget(store, "2026-12", "South").revenueInr).toBe(0);
  });
});

describe("client-wise territory targets (cumulative)", () => {
  it("sums South+East into client total; flat target used when none", () => {
    let store: NetworkGoalsStore = { ...DEFAULT_NETWORK_GOALS_STORE };
    store = patchEntityTarget(store, "2026-12", "client", "apollo", {
      revenueInr: 1_000_000,
    });
    expect(resolveClientMonthTarget(store, "2026-12", "apollo").revenueInr).toBe(
      1_000_000,
    );
    store = patchClientTerritoryTarget(store, "2026-12", "apollo", "South", {
      revenueInr: 3_000_000,
    });
    store = patchClientTerritoryTarget(store, "2026-12", "apollo", "East", {
      revenueInr: 2_000_000,
    });
    expect(resolveClientMonthTarget(store, "2026-12", "apollo").revenueInr).toBe(
      5_000_000,
    );
  });

  it("sums hub labels (Periyapalayam) with South into client total", () => {
    let store: NetworkGoalsStore = { ...DEFAULT_NETWORK_GOALS_STORE };
    store = patchClientTerritoryTarget(store, "2026-12", "apollo", "South", {
      revenueInr: 50_000,
    });
    store = patchClientTerritoryTarget(
      store,
      "2026-12",
      "apollo",
      "Periyapalayam",
      { revenueInr: 20_000 },
    );
    expect(resolveClientMonthTarget(store, "2026-12", "apollo").revenueInr).toBe(
      70_000,
    );
  });
});

describe("client zone KAM (optional)", () => {
  it("assigns and clears per-zone KAM without touching client KAM", () => {
    let store: NetworkGoalsStore = { ...DEFAULT_NETWORK_GOALS_STORE };
    store = patchKamAssignment(store, "apollo", "user-client");
    store = patchClientZoneKamAssignment(
      store,
      "apollo",
      "Periyapalayam",
      "user-hub",
    );
    expect(store.kamAssignments.apollo).toBe("user-client");
    expect(store.clientZoneKamAssignments.apollo?.Periyapalayam).toBe(
      "user-hub",
    );
    store = patchClientZoneKamAssignment(
      store,
      "apollo",
      "Periyapalayam",
      null,
    );
    expect(store.clientZoneKamAssignments.apollo).toBeUndefined();
    expect(store.kamAssignments.apollo).toBe("user-client");
  });
});

describe("legacy zones convert to hub groups once", () => {
  // Old shape: zone labels + per-zone targets + per-zone KAM (pre-groups).
  const legacyJson = {
    version: 3,
    months: {
      "2026-12": {
        aggregate: { revenueInr: 0, tripCount: 0, marginPct: 0 },
        clients: { apollo: { revenueInr: 1_000, tripCount: 0 } },
        vehicles: {},
        drivers: {},
        regions: {},
        clientTerritoryTargets: {
          apollo: {
            South: { revenueInr: 50_000, tripCount: 0 },
            Periyapalayam: { revenueInr: 20_000, tripCount: 0 },
          },
        },
      },
    },
    kamAssignments: { apollo: "user-client" },
    clientZoneKamAssignments: { apollo: { Periyapalayam: "user-hub" } },
    clientRegions: { apollo: ["South", "Periyapalayam", "oragadam"], bluestar: "North" },
    yearlyTargets: {},
    quarterlyTargets: {},
    updatedAt: "2026-12-09T12:00:00.000Z",
  };

  it("keeps every target and KAM as groups; client total unchanged", () => {
    const store = normalizeNetworkGoalsStore(legacyJson);
    const groups = getClientGroups(store, "apollo");
    expect(groups.map((g) => g.name).sort()).toEqual(["Periyapalayam", "South", "oragadam"]);
    expect(groups.find((g) => g.name === "South")?.territory).toBe("South");
    expect(groups.find((g) => g.name === "Periyapalayam")?.territory).toBeNull();
    expect(groups.find((g) => g.name === "Periyapalayam")?.kamUserId).toBe("user-hub");
    expect(groups.every((g) => g.hubIds.length === 0)).toBe(true);
    // Client KAM stays on the client.
    expect(store.kamAssignments.apollo).toBe("user-client");
    // 50k + 20k from groups (group targets win over the flat 1k).
    expect(resolveClientMonthTarget(store, "2026-12", "apollo").revenueInr).toBe(70_000);
    // Plain region tag only → a group with no target; flat target still applies.
    expect(getClientGroups(store, "bluestar").map((g) => g.name)).toEqual(["North"]);
    expect(store.zonesConverted).toBe(true);
  });

  it("survives a DB round-trip and does not re-create deleted groups", () => {
    const store = normalizeNetworkGoalsStore(legacyJson);
    const southId = getClientGroups(store, "apollo").find((g) => g.name === "South")!.id;
    let next = removeClientGroup(store, "apollo", southId);
    next = removeClientGroup(next, "bluestar", getClientGroups(next, "bluestar")[0]!.id);
    const persisted = toPersistedNetworkGoalsStore(next, "2026-12-10T00:00:00.000Z");
    const reloaded = normalizeNetworkGoalsStore(JSON.parse(JSON.stringify(persisted)));
    expect(getClientGroups(reloaded, "apollo").map((g) => g.name).sort()).toEqual([
      "Periyapalayam",
      "oragadam",
    ]);
    expect(getClientGroups(reloaded, "bluestar")).toEqual([]);
    expect(resolveClientMonthTarget(reloaded, "2026-12", "apollo").revenueInr).toBe(20_000);
    // Region tags follow the groups (Performance tab filters).
    expect(reloaded.clientRegions.apollo).toEqual(["Periyapalayam", "oragadam"]);
    expect(reloaded.clientRegions.bluestar).toBeUndefined();
  });
});

describe("client hub groups", () => {
  const base = (): NetworkGoalsStore => ({ ...DEFAULT_NETWORK_GOALS_STORE });

  it("keeps a hub in one group only: moving a hub removes it from the other group", () => {
    let store = upsertClientGroup(base(), "sunflag", {
      id: "g-south",
      name: "South",
      territory: "South",
      hubIds: ["h-periya", "h-oragadam"],
      kamUserId: "kam-a",
    });
    store = upsertClientGroup(store, "sunflag", {
      id: "g-chennai",
      name: "Chennai team",
      territory: null,
      hubIds: ["h-oragadam", "h-ambattur"],
      kamUserId: null,
    });
    const groups = getClientGroups(store, "sunflag");
    expect(groups.find((g) => g.id === "g-south")?.hubIds).toEqual(["h-periya"]);
    expect(groups.find((g) => g.id === "g-chennai")?.hubIds).toEqual(["h-oragadam", "h-ambattur"]);
  });

  it("ignores a group with a blank name and trims fields", () => {
    const store = upsertClientGroup(base(), "c1", {
      id: "g1",
      name: "  ",
      territory: null,
      hubIds: ["h1"],
      kamUserId: null,
    });
    expect(getClientGroups(store, "c1")).toEqual([]);
  });

  it("client target = sum of group targets; removing a group drops its targets everywhere", () => {
    let store = upsertClientGroup(base(), "c1", {
      id: "g1", name: "South", territory: "South", hubIds: ["h1"], kamUserId: null,
    });
    store = upsertClientGroup(store, "c1", {
      id: "g2", name: "Kerala", territory: null, hubIds: ["h2"], kamUserId: null,
    });
    store = setClientTargetForMonths(store, "c1", null, ["2026-12"], { revenueInr: 9_000, tripCount: 0 });
    expect(resolveClientMonthTarget(store, "2026-12", "c1").revenueInr).toBe(9_000);
    store = setClientTargetForMonths(store, "c1", "g1", ["2026-12", "2027-01"], { revenueInr: 3_000, tripCount: 0 });
    store = setClientTargetForMonths(store, "c1", "g2", ["2026-12"], { revenueInr: 2_000, tripCount: 0 });
    expect(resolveClientMonthTarget(store, "2026-12", "c1").revenueInr).toBe(5_000);
    expect(resolveClientMonthTarget(store, "2027-01", "c1").revenueInr).toBe(3_000);
    store = removeClientGroup(store, "c1", "g1");
    expect(getClientGroupMonthTarget(store, "2027-01", "c1", "g1").revenueInr).toBe(0);
    expect(resolveClientMonthTarget(store, "2026-12", "c1").revenueInr).toBe(2_000);
  });

  it("assigns and clears a group KAM without touching the client KAM", () => {
    let store = patchKamAssignment(base(), "c1", "client-kam");
    store = upsertClientGroup(store, "c1", {
      id: "g1", name: "South", territory: "South", hubIds: [], kamUserId: null,
    });
    store = setClientGroupKam(store, "c1", "g1", "group-kam");
    expect(getClientGroups(store, "c1")[0]?.kamUserId).toBe("group-kam");
    store = setClientGroupKam(store, "c1", "g1", null);
    expect(getClientGroups(store, "c1")[0]?.kamUserId).toBeNull();
    expect(store.kamAssignments.c1).toBe("client-kam");
  });
});

describe("month range targets", () => {
  it("monthKeysBetween is inclusive, crosses years, swaps reversed input", () => {
    expect(monthKeysBetween("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(monthKeysBetween("2027-02", "2026-12")).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(monthKeysBetween("bad", "2027-02")).toEqual([]);
    expect(monthKeysBetween("2026-01", "2030-12")).toHaveLength(36);
  });

  it("applies one monthly amount to each month; null or 0 clears only those months", () => {
    let store: NetworkGoalsStore = { ...DEFAULT_NETWORK_GOALS_STORE };
    store = setClientTargetForMonths(store, "c1", null, monthKeysBetween("2026-10", "2026-12"), {
      revenueInr: 100,
      tripCount: 0,
    });
    expect(["2026-10", "2026-11", "2026-12"].map((k) => store.months[k]?.clients.c1?.revenueInr)).toEqual([
      100, 100, 100,
    ]);
    store = setClientTargetForMonths(store, "c1", null, ["2026-11"], null);
    expect(store.months["2026-11"]?.clients.c1).toBeUndefined();
    expect(store.months["2026-12"]?.clients.c1?.revenueInr).toBe(100);
    store = setClientTargetForMonths(store, "c1", null, ["2026-12"], { revenueInr: 0, tripCount: 0 });
    expect(store.months["2026-12"]?.clients.c1).toBeUndefined();
  });

  it("shiftMonthKey moves across years", () => {
    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
    expect(shiftMonthKey("2027-01", -2)).toBe("2026-11");
  });
});
