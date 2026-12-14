/**
 * Per-org monthly sales targets for the Network hub Goals tab.
 *
 * Source of truth: `organization_network_goals` (Supabase). AsyncStorage is a
 * local cache + offline fallback so the same login sees the same Goals on every
 * device after the migration is applied.
 *
 * Targets are keyed by month (YYYY-MM). Each month can hold org aggregate targets
 * (revenue, trip count, margin %) plus per-client / per-vehicle / per-driver targets.
 *
 * v3 additions: KAM assignments (clientId→userId), client regions, annual and
 * quarterly targets. Backward-compatible with v2 (missing fields default to empty).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";

export type GoalFocus = "client" | "vehicle" | "driver";

/** Revenue (INR), trip count, and margin % (0–100, aggregate only). */
export type SalesTargetMetrics = {
  revenueInr: number;
  tripCount: number;
  marginPct: number;
};

export type EntityTargetMetrics = {
  revenueInr: number;
  tripCount: number;
};

export type NetworkGoalsMonthStore = {
  aggregate: SalesTargetMetrics;
  clients: Record<string, EntityTargetMetrics>;
  vehicles: Record<string, EntityTargetMetrics>;
  drivers: Record<string, EntityTargetMetrics>;
  /**
   * @deprecated Org-level territory targets (kept for back-compat). Prefer
   * clientTerritoryTargets — client-wise South/North/East/West that sum into
   * the client total.
   */
  regions: Record<string, EntityTargetMetrics>;
  /**
   * clientId → zone label (N/S/E/W or hub e.g. Periyapalayam) → target.
   * Client month target = sum of these when any exist; else clients[clientId].
   */
  clientTerritoryTargets: Record<string, Record<string, EntityTargetMetrics>>;
  /**
   * clientId → groupId → target for this month. When a client has any group
   * target, the client month target is the sum of these.
   */
  groupTargets: Record<string, Record<string, EntityTargetMetrics>>;
};

/**
 * A client's hub group: one or more Operations Hubs (client_warehouses ids),
 * optionally tagged with a territory (North/South/East/West), owned by one KAM.
 * A single-hub group is shown as that hub. A hub belongs to at most one group
 * per client so achieved trips are never counted twice.
 */
export type ClientGoalGroup = {
  id: string;
  name: string;
  territory: string | null;
  hubIds: string[];
  kamUserId: string | null;
};

export type NetworkGoalsStore = {
  version: number;
  months: Record<string, NetworkGoalsMonthStore>;
  /** clientId → userId of assigned Key Account Manager */
  kamAssignments: Record<string, string>;
  /**
   * Optional per-zone KAM: clientId → zone label → userId.
   * Independent of the client-level kamAssignments; leave empty when unused.
   */
  clientZoneKamAssignments?: Record<string, Record<string, string>>;
  /**
   * clientId → one or more zone/region labels (e.g. ["South", "Chennai Hub"]).
   * Empty / missing = no region. Legacy single-string values are normalized on load.
   */
  clientRegions: Record<string, string[]>;
  /** "YYYY" → aggregate annual targets */
  yearlyTargets: Record<string, SalesTargetMetrics>;
  /** "YYYY-QN" → aggregate quarterly targets (e.g. "2026-Q2") */
  quarterlyTargets: Record<string, SalesTargetMetrics>;
  /** clientId → hub groups (v4). Legacy zones are converted into groups on load. */
  clientGroups: Record<string, ClientGoalGroup[]>;
  /** True once legacy zones were converted to groups (conversion runs once). */
  zonesConverted?: boolean;
  updatedAt: string;
};

export const EMPTY_SALES_TARGET: SalesTargetMetrics = {
  revenueInr: 0,
  tripCount: 0,
  marginPct: 0,
};

export const EMPTY_ENTITY_TARGET: EntityTargetMetrics = {
  revenueInr: 0,
  tripCount: 0,
};

export const DEFAULT_NETWORK_GOALS_STORE: NetworkGoalsStore = {
  version: 4,
  months: {},
  kamAssignments: {},
  clientZoneKamAssignments: {},
  clientRegions: {},
  yearlyTargets: {},
  quarterlyTargets: {},
  clientGroups: {},
  zonesConverted: true,
  updatedAt: "",
};

const STORAGE_KEY_V2 = (orgId: string) => `network-hub-goals:v2:${orgId}`;
const STORAGE_KEY_V1 = (orgId: string) => `network-hub-goals:v1:${orgId}`;

type GoalsRow = { store?: unknown; updated_at?: string } | null;
type GoalsError = { code?: string; message?: string } | null;
type GoalsWriteRow = {
  org_id: string;
  store: NetworkGoalsStore;
  updated_at: string;
  updated_by?: string | null;
};

/**
 * organization_network_goals is not in the generated database types yet, so
 * the client is narrowed to the calls this file makes.
 */
type GoalsTable = {
  select: (columns: string) => {
    eq: (
      column: string,
      value: string,
    ) => { maybeSingle: () => Promise<{ data: GoalsRow; error: GoalsError }> };
  };
  upsert: (
    row: GoalsWriteRow,
    options: { onConflict: string },
  ) => Promise<{ error: GoalsError }>;
  insert: (row: GoalsWriteRow) => Promise<{ error: GoalsError }>;
  update: (patch: Omit<GoalsWriteRow, "org_id">) => {
    eq: (
      column: string,
      value: string,
    ) => {
      eq: (
        column: string,
        value: string,
      ) => {
        select: (
          columns: string,
        ) => Promise<{ data: Array<{ updated_at: string }> | null; error: GoalsError }>;
      };
    };
  };
};

function goalsTable(): GoalsTable {
  return (
    supabase() as unknown as {
      from: (table: "organization_network_goals") => GoalsTable;
    }
  ).from("organization_network_goals");
}

function missingGoalsTable(error: GoalsError): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "42703" ||
    /organization_network_goals/i.test(error.message ?? "")
  );
}

function storeHasTargets(store: NetworkGoalsStore): boolean {
  if (Object.keys(store.months).length > 0) return true;
  if (Object.keys(store.kamAssignments).length > 0) return true;
  if (Object.keys(store.clientZoneKamAssignments ?? {}).length > 0) return true;
  if (Object.keys(store.clientRegions).length > 0) return true;
  if (Object.keys(store.yearlyTargets).length > 0) return true;
  if (Object.keys(store.quarterlyTargets).length > 0) return true;
  if (Object.keys(store.clientGroups).length > 0) return true;
  return false;
}

function normalizeClientZoneKamMap(
  raw: Record<string, unknown> | undefined,
): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [clientId, byZone] of Object.entries(raw)) {
    if (!byZone || typeof byZone !== "object") continue;
    const next: Record<string, string> = {};
    for (const [zone, userId] of Object.entries(
      byZone as Record<string, unknown>,
    )) {
      const z = String(zone ?? "").trim();
      const uid = String(userId ?? "").trim();
      if (z && uid) next[z] = uid;
    }
    if (Object.keys(next).length > 0) out[clientId] = next;
  }
  return out;
}

/** Normalize JSON from AsyncStorage / organization_network_goals.store. */
export function normalizeNetworkGoalsStore(raw: unknown): NetworkGoalsStore {
  const parsed = (raw ?? {}) as Partial<NetworkGoalsStore>;
  const months: Record<string, NetworkGoalsMonthStore> = {};
  for (const [key, val] of Object.entries(parsed.months ?? {})) {
    months[key] = parseMonthStore(val);
  }
  const base: NetworkGoalsStore = {
    version: 4,
    months,
    kamAssignments: (parsed.kamAssignments ?? {}) as Record<string, string>,
    clientZoneKamAssignments: normalizeClientZoneKamMap(
      parsed.clientZoneKamAssignments as Record<string, unknown> | undefined,
    ),
    clientRegions: normalizeClientRegionsMap(parsed.clientRegions as Record<string, unknown> | undefined),
    yearlyTargets: (parsed.yearlyTargets ?? {}) as Record<
      string,
      SalesTargetMetrics
    >,
    quarterlyTargets: (parsed.quarterlyTargets ?? {}) as Record<
      string,
      SalesTargetMetrics
    >,
    clientGroups: normalizeClientGroupsMap(
      parsed.clientGroups as Record<string, unknown> | undefined,
    ),
    zonesConverted: parsed.zonesConverted === true,
    updatedAt: parsed.updatedAt ?? "",
  };
  return base.zonesConverted ? base : convertLegacyZonesToGroups(base);
}

function normalizeStore(raw: unknown): NetworkGoalsStore {
  return normalizeNetworkGoalsStore(raw);
}

/**
 * Shape written to jsonb. clientRegions is derived from groups (territories,
 * else group names) so the Performance tab region filters keep working.
 */
export function toPersistedNetworkGoalsStore(
  store: NetworkGoalsStore,
  updatedAt: string,
): NetworkGoalsStore {
  const normalized = normalizeNetworkGoalsStore({ ...store, updatedAt });
  const clientRegions: Record<string, string[]> = {};
  for (const [clientId, groups] of Object.entries(normalized.clientGroups)) {
    const labels = normalizeRegionList(
      groups.map((g) => g.territory ?? g.name),
    );
    if (labels.length > 0) clientRegions[clientId] = labels;
  }
  return { ...normalized, version: 4, updatedAt, clientRegions };
}

/** Standard operation-style zones offered in the Goals region picker. */
export const GOAL_REGION_PRESETS = ["North", "South", "East", "West"] as const;

/** Normalize legacy string or string[] region values → unique trimmed labels. */
export function normalizeRegionList(val: unknown): string[] {
  if (Array.isArray(val)) {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of val) {
      const label = String(item ?? "").trim();
      if (!label || seen.has(label)) continue;
      seen.add(label);
      out.push(label);
    }
    return out;
  }
  if (typeof val === "string") {
    const label = val.trim();
    return label ? [label] : [];
  }
  return [];
}

export function normalizeClientRegionsMap(
  raw: Record<string, unknown> | null | undefined,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [clientId, val] of Object.entries(raw ?? {})) {
    const list = normalizeRegionList(val);
    if (list.length > 0) out[clientId] = list;
  }
  return out;
}

export function clientHasRegion(
  clientRegions: Record<string, string[]>,
  clientId: string,
  regionId: string,
): boolean {
  return (clientRegions[clientId] ?? []).includes(regionId);
}

/** Past months + current + future months for Goals planning (month-on-month). */
export function getGoalsPlanningMonthKeys(
  pastCount = 5,
  futureCount = 3,
  now = new Date(),
): string[] {
  const keys: string[] = [];
  for (let i = pastCount; i >= -futureCount; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    );
  }
  return keys;
}

async function writeLocalCache(
  orgId: string,
  store: NetworkGoalsStore,
): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEY_V2(orgId),
    JSON.stringify({
      ...store,
      version: 4,
      updatedAt: store.updatedAt || new Date().toISOString(),
    }),
  );
}

async function readLocalCache(orgId: string): Promise<NetworkGoalsStore | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY_V2(orgId));
    if (raw) return normalizeStore(JSON.parse(raw));
    const migrated = await migrateV1ToV2(orgId);
    return migrated;
  } catch {
    return null;
  }
}

// ─── Period key helpers ────────────────────────────────────────────────────────

/** "2026-06" → "2026" */
export function yearFromMonthKey(monthKey: string): string {
  return monthKey.split("-")[0] ?? String(new Date().getFullYear());
}

/** "2026-06" → "2026-Q2" */
export function quarterKeyFromMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return `${new Date().getFullYear()}-Q1`;
  const q = Math.ceil(m / 3);
  return `${y}-Q${q}`;
}

/** All quarter keys for a year. */
export function yearQuarterKeys(year: string): string[] {
  return [`${year}-Q1`, `${year}-Q2`, `${year}-Q3`, `${year}-Q4`];
}

// ─── KAM + region helpers ──────────────────────────────────────────────────────

export function patchKamAssignment(
  store: NetworkGoalsStore,
  clientId: string,
  userId: string | null,
): NetworkGoalsStore {
  const next = { ...store.kamAssignments };
  if (userId == null) {
    delete next[clientId];
  } else {
    next[clientId] = userId;
  }
  return { ...store, kamAssignments: next };
}

/** Optional KAM for one client zone/hub. Null clears that zone only. */
export function patchClientZoneKamAssignment(
  store: NetworkGoalsStore,
  clientId: string,
  zone: string,
  userId: string | null,
): NetworkGoalsStore {
  const label = String(zone ?? "").trim();
  if (!label) return store;
  const byClient = { ...(store.clientZoneKamAssignments ?? {}) };
  const byZone = { ...(byClient[clientId] ?? {}) };
  if (userId == null || !String(userId).trim()) {
    delete byZone[label];
  } else {
    byZone[label] = String(userId).trim();
  }
  if (Object.keys(byZone).length === 0) {
    delete byClient[clientId];
  } else {
    byClient[clientId] = byZone;
  }
  return { ...store, clientZoneKamAssignments: byClient };
}

export function getClientZoneKamUserId(
  store: NetworkGoalsStore,
  clientId: string,
  zone: string,
): string | null {
  const uid = store.clientZoneKamAssignments?.[clientId]?.[zone];
  return uid ? uid : null;
}

/** Replace a client's zone list. Empty / null clears (client has no region). */
export function patchClientRegions(
  store: NetworkGoalsStore,
  clientId: string,
  regions: string[] | null,
): NetworkGoalsStore {
  const next = { ...store.clientRegions };
  const list = normalizeRegionList(regions);
  if (list.length === 0) {
    delete next[clientId];
  } else {
    next[clientId] = list;
  }
  return { ...store, clientRegions: next };
}

/** @deprecated Prefer patchClientRegions for multi-zone. Sets a single region or clears. */
export function patchClientRegion(
  store: NetworkGoalsStore,
  clientId: string,
  region: string | null,
): NetworkGoalsStore {
  return patchClientRegions(
    store,
    clientId,
    region?.trim() ? [region.trim()] : null,
  );
}

// ─── Client hub groups (v4) ───────────────────────────────────────────────────

const LEGACY_GROUP_PREFIX = "legacy:";

function cleanIdList(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  for (const item of val) {
    const id = String(item ?? "").trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function normalizeTerritory(val: unknown): string | null {
  const label = String(val ?? "").trim();
  return label ? label : null;
}

/** Parse clientGroups; drops blank groups and keeps each hub in one group only. */
export function normalizeClientGroupsMap(
  raw: Record<string, unknown> | null | undefined,
): Record<string, ClientGoalGroup[]> {
  const out: Record<string, ClientGoalGroup[]> = {};
  for (const [clientId, list] of Object.entries(raw ?? {})) {
    if (!Array.isArray(list)) continue;
    const seenIds = new Set<string>();
    const claimedHubs = new Set<string>();
    const groups: ClientGoalGroup[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const g = item as Partial<ClientGoalGroup>;
      const id = String(g.id ?? "").trim();
      const name = String(g.name ?? "").trim();
      if (!id || !name || seenIds.has(id)) continue;
      seenIds.add(id);
      const hubIds = cleanIdList(g.hubIds).filter((h) => !claimedHubs.has(h));
      hubIds.forEach((h) => claimedHubs.add(h));
      const kam = String(g.kamUserId ?? "").trim();
      groups.push({
        id,
        name,
        territory: normalizeTerritory(g.territory),
        hubIds,
        kamUserId: kam || null,
      });
    }
    if (groups.length > 0) out[clientId] = groups;
  }
  return out;
}

/**
 * One-time conversion of the older zone model (clientRegions labels +
 * clientTerritoryTargets + clientZoneKamAssignments) into groups. Each old
 * label becomes a group with no hubs picked yet, keeping its targets and KAM.
 * Runs once per store: the result is marked zonesConverted.
 */
function convertLegacyZonesToGroups(store: NetworkGoalsStore): NetworkGoalsStore {
  const zoneKam = store.clientZoneKamAssignments ?? {};
  const clientIds = new Set<string>([
    ...Object.keys(store.clientRegions),
    ...Object.keys(zoneKam),
  ]);
  for (const month of Object.values(store.months)) {
    Object.keys(month.clientTerritoryTargets).forEach((id) => clientIds.add(id));
  }

  const clientGroups = { ...store.clientGroups };
  const months: Record<string, NetworkGoalsMonthStore> = {};
  for (const [key, month] of Object.entries(store.months)) {
    months[key] = { ...month, clientTerritoryTargets: {} };
  }

  for (const clientId of clientIds) {
    if ((clientGroups[clientId]?.length ?? 0) > 0) continue;
    const labels = new Set<string>(store.clientRegions[clientId] ?? []);
    for (const month of Object.values(store.months)) {
      Object.keys(month.clientTerritoryTargets[clientId] ?? {}).forEach((l) => labels.add(l));
    }
    Object.keys(zoneKam[clientId] ?? {}).forEach((l) => labels.add(l));
    if (labels.size === 0) continue;

    clientGroups[clientId] = [...labels].map((label) => ({
      id: `${LEGACY_GROUP_PREFIX}${label}`,
      name: label,
      territory: (GOAL_REGION_PRESETS as readonly string[]).includes(label) ? label : null,
      hubIds: [],
      kamUserId: zoneKam[clientId]?.[label] ?? null,
    }));

    for (const [monthKey, month] of Object.entries(store.months)) {
      const legacy = month.clientTerritoryTargets[clientId];
      if (!legacy) continue;
      const byGroup: Record<string, EntityTargetMetrics> = {
        ...(months[monthKey].groupTargets[clientId] ?? {}),
      };
      for (const [label, target] of Object.entries(legacy)) {
        byGroup[`${LEGACY_GROUP_PREFIX}${label}`] = target;
      }
      months[monthKey] = {
        ...months[monthKey],
        groupTargets: { ...months[monthKey].groupTargets, [clientId]: byGroup },
      };
    }
  }

  return {
    ...store,
    months,
    clientGroups,
    clientZoneKamAssignments: {},
    zonesConverted: true,
  };
}

export function newClientGoalGroupId(): string {
  return `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getClientGroups(
  store: NetworkGoalsStore,
  clientId: string,
): ClientGoalGroup[] {
  // Older in-memory / test stores may predate clientGroups.
  return store.clientGroups?.[clientId] ?? [];
}

/**
 * Add or replace a group. Hubs it takes are removed from the client's other
 * groups (a hub lives in one group only). A group left with no hubs is kept,
 * with its targets, until it is removed.
 */
export function upsertClientGroup(
  store: NetworkGoalsStore,
  clientId: string,
  group: ClientGoalGroup,
): NetworkGoalsStore {
  const name = group.name.trim();
  if (!name) return store;
  const clean: ClientGoalGroup = {
    id: group.id,
    name,
    territory: normalizeTerritory(group.territory),
    hubIds: cleanIdList(group.hubIds),
    kamUserId: group.kamUserId?.trim() || null,
  };
  const taken = new Set(clean.hubIds);
  const existing = getClientGroups(store, clientId);
  const others = existing
    .filter((g) => g.id !== clean.id)
    .map((g) => ({ ...g, hubIds: g.hubIds.filter((h) => !taken.has(h)) }));
  const index = existing.findIndex((g) => g.id === clean.id);
  const nextList =
    index >= 0
      ? [...others.slice(0, index), clean, ...others.slice(index)]
      : [...others, clean];
  return { ...store, clientGroups: { ...(store.clientGroups ?? {}), [clientId]: nextList } };
}

/** Remove a group and its targets in every month. */
export function removeClientGroup(
  store: NetworkGoalsStore,
  clientId: string,
  groupId: string,
): NetworkGoalsStore {
  const remaining = getClientGroups(store, clientId).filter((g) => g.id !== groupId);
  const clientGroups = { ...(store.clientGroups ?? {}) };
  if (remaining.length > 0) clientGroups[clientId] = remaining;
  else delete clientGroups[clientId];

  const months: Record<string, NetworkGoalsMonthStore> = {};
  for (const [key, month] of Object.entries(store.months)) {
    const byGroup = month.groupTargets?.[clientId];
    if (!byGroup || !(groupId in byGroup)) {
      months[key] = month;
      continue;
    }
    const nextByGroup = { ...byGroup };
    delete nextByGroup[groupId];
    const groupTargets = { ...month.groupTargets };
    if (Object.keys(nextByGroup).length > 0) groupTargets[clientId] = nextByGroup;
    else delete groupTargets[clientId];
    months[key] = { ...month, groupTargets };
  }
  return { ...store, months, clientGroups };
}

export function setClientGroupKam(
  store: NetworkGoalsStore,
  clientId: string,
  groupId: string,
  userId: string | null,
): NetworkGoalsStore {
  const group = getClientGroups(store, clientId).find((g) => g.id === groupId);
  if (!group) return store;
  return upsertClientGroup(store, clientId, { ...group, kamUserId: userId });
}

export function getClientGroupMonthTarget(
  store: NetworkGoalsStore,
  monthKey: string,
  clientId: string,
  groupId: string,
): EntityTargetMetrics {
  return (
    getMonthStore(store, monthKey).groupTargets[clientId]?.[groupId] ?? {
      ...EMPTY_ENTITY_TARGET,
    }
  );
}

export function sumClientGroupTargetsForMonth(
  store: NetworkGoalsStore,
  monthKey: string,
  clientId: string,
): EntityTargetMetrics {
  const byGroup = getMonthStore(store, monthKey).groupTargets[clientId] ?? {};
  const live = new Set(getClientGroups(store, clientId).map((g) => g.id));
  let revenueInr = 0;
  let tripCount = 0;
  for (const [groupId, row] of Object.entries(byGroup)) {
    if (!live.has(groupId)) continue;
    revenueInr += row.revenueInr;
    tripCount += row.tripCount;
  }
  return { revenueInr, tripCount };
}

/**
 * Apply one monthly target to every month in `monthKeys`.
 * groupId null = the client's own (flat) target. A null or zero target clears.
 */
export function setClientTargetForMonths(
  store: NetworkGoalsStore,
  clientId: string,
  groupId: string | null,
  monthKeys: readonly string[],
  target: EntityTargetMetrics | null,
): NetworkGoalsStore {
  const clean = target ? safeEntity(target) : null;
  const clear = !clean || (clean.revenueInr <= 0 && clean.tripCount <= 0);
  let next = store;
  for (const monthKey of monthKeys) {
    const month = getMonthStore(next, monthKey);
    if (groupId == null) {
      const clients = { ...month.clients };
      if (clear) delete clients[clientId];
      else clients[clientId] = clean!;
      next = { ...next, months: { ...next.months, [monthKey]: { ...month, clients } } };
      continue;
    }
    const byGroup = { ...(month.groupTargets[clientId] ?? {}) };
    if (clear) delete byGroup[groupId];
    else byGroup[groupId] = clean!;
    const groupTargets = { ...month.groupTargets };
    if (Object.keys(byGroup).length > 0) groupTargets[clientId] = byGroup;
    else delete groupTargets[clientId];
    next = { ...next, months: { ...next.months, [monthKey]: { ...month, groupTargets } } };
  }
  return next;
}

/** Inclusive YYYY-MM keys from `from` to `to` (swapped if reversed; max 36). */
export function monthKeysBetween(from: string, to: string): string[] {
  const parse = (k: string) => {
    const [y, m] = k.split("-").map(Number);
    return y && m ? y * 12 + (m - 1) : null;
  };
  const a = parse(from);
  const b = parse(to);
  if (a == null || b == null) return [];
  const [start, end] = a <= b ? [a, b] : [b, a];
  const keys: string[] = [];
  for (let i = start; i <= end && keys.length < 36; i += 1) {
    keys.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
  }
  return keys;
}

/** Shift a YYYY-MM key by `delta` months. */
export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// ─── Yearly / quarterly target helpers ────────────────────────────────────────

export function getYearlyTarget(
  store: NetworkGoalsStore,
  year: string,
): SalesTargetMetrics {
  return store.yearlyTargets[year] ?? { ...EMPTY_SALES_TARGET };
}

export function getQuarterlyTarget(
  store: NetworkGoalsStore,
  quarterKey: string,
): SalesTargetMetrics {
  return store.quarterlyTargets[quarterKey] ?? { ...EMPTY_SALES_TARGET };
}

export function patchYearlyTarget(
  store: NetworkGoalsStore,
  year: string,
  patch: Partial<SalesTargetMetrics>,
): NetworkGoalsStore {
  const current = getYearlyTarget(store, year);
  return {
    ...store,
    yearlyTargets: {
      ...store.yearlyTargets,
      [year]: safeMetrics({ ...current, ...patch }),
    },
  };
}

export function patchQuarterlyTarget(
  store: NetworkGoalsStore,
  quarterKey: string,
  patch: Partial<SalesTargetMetrics>,
): NetworkGoalsStore {
  const current = getQuarterlyTarget(store, quarterKey);
  return {
    ...store,
    quarterlyTargets: {
      ...store.quarterlyTargets,
      [quarterKey]: safeMetrics({ ...current, ...patch }),
    },
  };
}

function emptyMonthStore(): NetworkGoalsMonthStore {
  return {
    aggregate: { ...EMPTY_SALES_TARGET },
    clients: {},
    vehicles: {},
    drivers: {},
    regions: {},
    clientTerritoryTargets: {},
    groupTargets: {},
  };
}

function safeMetrics(raw: Partial<SalesTargetMetrics> | undefined): SalesTargetMetrics {
  return {
    revenueInr: Math.max(0, Number(raw?.revenueInr) || 0),
    tripCount: Math.max(0, Math.round(Number(raw?.tripCount) || 0)),
    marginPct: Math.min(100, Math.max(0, Number(raw?.marginPct) || 0)),
  };
}

function safeEntity(raw: Partial<EntityTargetMetrics> | undefined): EntityTargetMetrics {
  return {
    revenueInr: Math.max(0, Number(raw?.revenueInr) || 0),
    tripCount: Math.max(0, Math.round(Number(raw?.tripCount) || 0)),
  };
}

function parseMonthStore(raw: unknown): NetworkGoalsMonthStore {
  const obj = (raw ?? {}) as Partial<NetworkGoalsMonthStore>;
  const clients: Record<string, EntityTargetMetrics> = {};
  const vehicles: Record<string, EntityTargetMetrics> = {};
  const drivers: Record<string, EntityTargetMetrics> = {};
  const regions: Record<string, EntityTargetMetrics> = {};

  for (const [id, val] of Object.entries(obj.clients ?? {})) {
    clients[id] = safeEntity(val as Partial<EntityTargetMetrics>);
  }
  for (const [id, val] of Object.entries(obj.vehicles ?? {})) {
    vehicles[id] = safeEntity(val as Partial<EntityTargetMetrics>);
  }
  for (const [id, val] of Object.entries(obj.drivers ?? {})) {
    drivers[id] = safeEntity(val as Partial<EntityTargetMetrics>);
  }
  for (const [id, val] of Object.entries(obj.regions ?? {})) {
    // Only persist the four territory presets as region targets.
    if (!(GOAL_REGION_PRESETS as readonly string[]).includes(id)) continue;
    regions[id] = safeEntity(val as Partial<EntityTargetMetrics>);
  }

  const clientTerritoryTargets: Record<
    string,
    Record<string, EntityTargetMetrics>
  > = {};
  for (const [clientId, byTerritory] of Object.entries(
    (obj as { clientTerritoryTargets?: Record<string, unknown> })
      .clientTerritoryTargets ?? {},
  )) {
    if (!byTerritory || typeof byTerritory !== "object") continue;
    const next: Record<string, EntityTargetMetrics> = {};
    for (const [territory, val] of Object.entries(
      byTerritory as Record<string, unknown>,
    )) {
      const label = String(territory ?? "").trim();
      if (!label) continue;
      const entity = safeEntity(val as Partial<EntityTargetMetrics>);
      if (entity.revenueInr > 0 || entity.tripCount > 0) {
        next[label] = entity;
      }
    }
    if (Object.keys(next).length > 0) {
      clientTerritoryTargets[clientId] = next;
    }
  }

  return {
    aggregate: safeMetrics(obj.aggregate),
    clients,
    vehicles,
    drivers,
    regions,
    clientTerritoryTargets,
    groupTargets: parseNestedTargets(
      (obj as { groupTargets?: Record<string, unknown> }).groupTargets,
    ),
  };
}

/** clientId → key → target; drops empty rows and blank keys. */
function parseNestedTargets(
  raw: Record<string, unknown> | undefined,
): Record<string, Record<string, EntityTargetMetrics>> {
  const out: Record<string, Record<string, EntityTargetMetrics>> = {};
  for (const [clientId, byKey] of Object.entries(raw ?? {})) {
    if (!byKey || typeof byKey !== "object") continue;
    const next: Record<string, EntityTargetMetrics> = {};
    for (const [key, val] of Object.entries(byKey as Record<string, unknown>)) {
      const label = String(key ?? "").trim();
      if (!label) continue;
      const entity = safeEntity(val as Partial<EntityTargetMetrics>);
      if (entity.revenueInr > 0 || entity.tripCount > 0) next[label] = entity;
    }
    if (Object.keys(next).length > 0) out[clientId] = next;
  }
  return out;
}

/** Previous calendar month key, or null if invalid. */
export function previousMonthKey(monthKey: string): string | null {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return null;
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabelFromKey(monthKey: string): string {
  const MONTH_SHORT = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ] as const;
  const [y, m] = monthKey.split("-");
  const idx = parseInt(m, 10) - 1;
  return `${MONTH_SHORT[idx] ?? m} '${y?.slice(2) ?? ""}`;
}

export function getMonthStore(
  store: NetworkGoalsStore,
  monthKey: string,
): NetworkGoalsMonthStore {
  const raw = store.months[monthKey];
  if (!raw) return emptyMonthStore();
  // Harden older in-memory/test months that predate regions / clientTerritoryTargets.
  return {
    aggregate: raw.aggregate ?? { ...EMPTY_SALES_TARGET },
    clients: raw.clients ?? {},
    vehicles: raw.vehicles ?? {},
    drivers: raw.drivers ?? {},
    regions: raw.regions ?? {},
    clientTerritoryTargets: raw.clientTerritoryTargets ?? {},
    groupTargets: raw.groupTargets ?? {},
  };
}

/** Sum of a client's zone/hub targets for one month (0 if none). */
export function sumClientTerritoryTargetsForMonth(
  store: NetworkGoalsStore,
  monthKey: string,
  clientId: string,
): EntityTargetMetrics {
  const byTerritory =
    getMonthStore(store, monthKey).clientTerritoryTargets[clientId] ?? {};
  let revenueInr = 0;
  let tripCount = 0;
  for (const row of Object.values(byTerritory)) {
    revenueInr += row.revenueInr;
    tripCount += row.tripCount;
  }
  return { revenueInr, tripCount };
}

/**
 * Resolved client target for a month: zone/hub sum if any targets exist,
 * otherwise the flat clients[clientId] target.
 */
export function resolveClientMonthTarget(
  store: NetworkGoalsStore,
  monthKey: string,
  clientId: string,
): EntityTargetMetrics {
  const groupSum = sumClientGroupTargetsForMonth(store, monthKey, clientId);
  if (groupSum.revenueInr > 0 || groupSum.tripCount > 0) {
    return groupSum;
  }
  const territorySum = sumClientTerritoryTargetsForMonth(
    store,
    monthKey,
    clientId,
  );
  if (territorySum.revenueInr > 0 || territorySum.tripCount > 0) {
    return territorySum;
  }
  return (
    getMonthStore(store, monthKey).clients[clientId] ?? {
      ...EMPTY_ENTITY_TARGET,
    }
  );
}

export function getClientTerritoryTarget(
  store: NetworkGoalsStore,
  monthKey: string,
  clientId: string,
  territory: string,
): EntityTargetMetrics {
  return (
    getMonthStore(store, monthKey).clientTerritoryTargets[clientId]?.[
      territory
    ] ?? { ...EMPTY_ENTITY_TARGET }
  );
}

/** Set/clear one client's zone/hub target (any tagged label). */
export function patchClientTerritoryTarget(
  store: NetworkGoalsStore,
  monthKey: string,
  clientId: string,
  territory: string,
  patch: Partial<EntityTargetMetrics> | null,
): NetworkGoalsStore {
  const label = String(territory ?? "").trim();
  if (!label) return store;
  const current = getMonthStore(store, monthKey);
  const byClient = { ...current.clientTerritoryTargets };
  const byTerritory = { ...(byClient[clientId] ?? {}) };
  if (patch == null) {
    delete byTerritory[label];
  } else {
    const prev = byTerritory[label] ?? { ...EMPTY_ENTITY_TARGET };
    const next = safeEntity({ ...prev, ...patch });
    if (next.revenueInr <= 0 && next.tripCount <= 0) {
      delete byTerritory[label];
    } else {
      byTerritory[label] = next;
    }
  }
  if (Object.keys(byTerritory).length === 0) {
    delete byClient[clientId];
  } else {
    byClient[clientId] = byTerritory;
  }
  return {
    ...store,
    months: {
      ...store.months,
      [monthKey]: {
        ...current,
        clientTerritoryTargets: byClient,
      },
    },
  };
}

export function patchAggregateTarget(
  store: NetworkGoalsStore,
  monthKey: string,
  patch: Partial<SalesTargetMetrics>,
): NetworkGoalsStore {
  const current = getMonthStore(store, monthKey);
  return {
    ...store,
    months: {
      ...store.months,
      [monthKey]: {
        ...current,
        aggregate: safeMetrics({ ...current.aggregate, ...patch }),
      },
    },
  };
}

export function getTerritoryTarget(
  store: NetworkGoalsStore,
  monthKey: string,
  territory: string,
): EntityTargetMetrics {
  const month = getMonthStore(store, monthKey);
  return month.regions[territory] ?? { ...EMPTY_ENTITY_TARGET };
}

/** Set/clear a North/South/East/West target for a month. Other labels are ignored. */
export function patchTerritoryTarget(
  store: NetworkGoalsStore,
  monthKey: string,
  territory: string,
  patch: Partial<EntityTargetMetrics> | null,
): NetworkGoalsStore {
  if (!(GOAL_REGION_PRESETS as readonly string[]).includes(territory)) {
    return store;
  }
  const current = getMonthStore(store, monthKey);
  const nextRegions = { ...current.regions };
  if (patch == null) {
    delete nextRegions[territory];
  } else {
    const prev = nextRegions[territory] ?? { ...EMPTY_ENTITY_TARGET };
    const next = safeEntity({ ...prev, ...patch });
    if (next.revenueInr <= 0 && next.tripCount <= 0) {
      delete nextRegions[territory];
    } else {
      nextRegions[territory] = next;
    }
  }
  return {
    ...store,
    months: {
      ...store.months,
      [monthKey]: {
        ...current,
        regions: nextRegions,
      },
    },
  };
}

export function patchEntityTarget(
  store: NetworkGoalsStore,
  monthKey: string,
  focus: GoalFocus,
  entityId: string,
  patch: Partial<EntityTargetMetrics>,
): NetworkGoalsStore {
  const current = getMonthStore(store, monthKey);
  const bucket =
    focus === "client"
      ? current.clients
      : focus === "vehicle"
        ? current.vehicles
        : current.drivers;
  const prev = bucket[entityId] ?? { ...EMPTY_ENTITY_TARGET };
  const nextEntity = safeEntity({ ...prev, ...patch });
  const nextBucket = { ...bucket, [entityId]: nextEntity };

  return {
    ...store,
    months: {
      ...store.months,
      [monthKey]: {
        ...current,
        clients: focus === "client" ? nextBucket : current.clients,
        vehicles: focus === "vehicle" ? nextBucket : current.vehicles,
        drivers: focus === "driver" ? nextBucket : current.drivers,
      },
    },
  };
}

export type CarryForwardScope = "aggregate" | GoalFocus | "all";

/** Copy targets from one month into another (carry forward flow). */
export function carryForwardGoals(
  store: NetworkGoalsStore,
  fromMonthKey: string,
  toMonthKey: string,
  scope: CarryForwardScope = "all",
): NetworkGoalsStore {
  const source = getMonthStore(store, fromMonthKey);
  const dest = getMonthStore(store, toMonthKey);

  const next: NetworkGoalsMonthStore = { ...dest };

  if (scope === "aggregate" || scope === "all") {
    next.aggregate = { ...source.aggregate };
  }
  if (scope === "client" || scope === "all") {
    next.clients = { ...source.clients };
  }
  if (scope === "vehicle" || scope === "all") {
    next.vehicles = { ...source.vehicles };
  }
  if (scope === "driver" || scope === "all") {
    next.drivers = { ...source.drivers };
  }
  if (scope === "aggregate" || scope === "all") {
    next.regions = { ...source.regions };
  }
  if (scope === "client" || scope === "all") {
    next.clientTerritoryTargets = { ...source.clientTerritoryTargets };
    next.groupTargets = { ...source.groupTargets };
  }

  return {
    ...store,
    months: {
      ...store.months,
      [toMonthKey]: next,
    },
  };
}

async function migrateV1ToV2(orgId: string): Promise<NetworkGoalsStore | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY_V1(orgId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      clientSalesInr?: number;
      supplierCostInr?: number;
      vehicleTrips?: number;
      driverTrips?: number;
    };
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const store: NetworkGoalsStore = {
      version: 4,
      months: {
        [monthKey]: {
          aggregate: {
            revenueInr: Math.max(0, Number(parsed.clientSalesInr) || 0),
            tripCount: Math.max(
              0,
              Math.round(Number(parsed.vehicleTrips) || 0) +
                Math.round(Number(parsed.driverTrips) || 0),
            ),
            marginPct: 0,
          },
          clients: {},
          vehicles: {},
          drivers: {},
          regions: {},
          clientTerritoryTargets: {},
          groupTargets: {},
        },
      },
      kamAssignments: {},
      clientZoneKamAssignments: {},
      clientRegions: {},
      yearlyTargets: {},
      quarterlyTargets: {},
      clientGroups: {},
      updatedAt: new Date().toISOString(),
    };
    // Local only: the server is seeded by loadNetworkGoalsSnapshot when it has no row.
    await writeLocalCache(orgId, store);
    return store;
  } catch {
    return null;
  }
}

/** Store plus the server row's updated_at it was read at (null = no row yet). */
export type NetworkGoalsSnapshot = {
  store: NetworkGoalsStore;
  baseUpdatedAt: string | null;
};

async function currentUserId(): Promise<string | null> {
  try {
    const { data } = await supabase().auth.getSession();
    return data.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Read Goals from the server (falls back to the local cache when offline or
 * before the table exists). The first device with local Goals seeds the server.
 */
export async function loadNetworkGoalsSnapshot(
  orgId: string,
): Promise<NetworkGoalsSnapshot> {
  const local = await readLocalCache(orgId);

  try {
    const { data, error } = await goalsTable()
      .select("store, updated_at")
      .eq("org_id", orgId)
      .maybeSingle();

    if (!error && data?.store && typeof data.store === "object") {
      const remote = normalizeStore(data.store);
      if (!remote.updatedAt && data.updated_at) {
        remote.updatedAt = data.updated_at;
      }
      await writeLocalCache(orgId, remote);
      return { store: remote, baseUpdatedAt: data.updated_at ?? null };
    }

    // No server row yet: the first device with local Goals seeds it.
    if (!error && local && storeHasTargets(local)) {
      const seededAt = new Date().toISOString();
      const seeded = toPersistedNetworkGoalsStore(local, seededAt);
      const { error: insertError } = await goalsTable().insert({
        org_id: orgId,
        store: seeded,
        updated_at: seededAt,
        updated_by: await currentUserId(),
      });
      if (!insertError) {
        await writeLocalCache(orgId, seeded);
        return { store: seeded, baseUpdatedAt: seededAt };
      }
    }
    if (!error) {
      return { store: local ?? { ...DEFAULT_NETWORK_GOALS_STORE }, baseUpdatedAt: null };
    }
  } catch {
    // Offline / transport — use local cache.
  }

  return { store: local ?? { ...DEFAULT_NETWORK_GOALS_STORE }, baseUpdatedAt: null };
}

export async function loadNetworkGoalsStore(
  orgId: string,
): Promise<NetworkGoalsStore> {
  return (await loadNetworkGoalsSnapshot(orgId)).store;
}

export type SaveNetworkGoalsResult =
  | {
      ok: true;
      store: NetworkGoalsStore;
      baseUpdatedAt: string | null;
      remote: "saved" | "table_missing";
    }
  | {
      ok: false;
      /** "conflict": someone saved first; `store` is their latest copy. */
      reason: "conflict" | "error";
      store: NetworkGoalsStore;
      baseUpdatedAt: string | null;
      error: string;
    };

const CONFLICT_MESSAGE =
  "Someone else changed Goals while you were editing. The latest goals are loaded — please make your change again.";

/**
 * Save Goals to the server only if the row still has `baseUpdatedAt`
 * (compare-and-set). If another device saved first, nothing is written and the
 * latest server copy is returned as a conflict. Without `options` (legacy
 * callers) the row is upserted as before.
 */
export async function saveNetworkGoalsStore(
  orgId: string,
  store: NetworkGoalsStore,
  options?: { baseUpdatedAt: string | null },
): Promise<SaveNetworkGoalsResult> {
  const savedAt = new Date().toISOString();
  const next = toPersistedNetworkGoalsStore(store, savedAt);
  const row = {
    store: next,
    updated_at: savedAt,
    updated_by: await currentUserId(),
  };

  try {
    let error: GoalsError = null;
    let conflict = false;
    if (!options) {
      ({ error } = await goalsTable().upsert({ org_id: orgId, ...row }, { onConflict: "org_id" }));
    } else if (options.baseUpdatedAt) {
      const res = await goalsTable()
        .update(row)
        .eq("org_id", orgId)
        .eq("updated_at", options.baseUpdatedAt)
        .select("updated_at");
      error = res.error;
      conflict = !res.error && (res.data?.length ?? 0) === 0;
    } else {
      ({ error } = await goalsTable().insert({ org_id: orgId, ...row }));
      // Primary key taken: another device created the row first.
      conflict = error?.code === "23505";
      if (conflict) error = null;
    }

    if (conflict) {
      const latest = await loadNetworkGoalsSnapshot(orgId);
      return {
        ok: false,
        reason: "conflict",
        store: latest.store,
        baseUpdatedAt: latest.baseUpdatedAt,
        error: CONFLICT_MESSAGE,
      };
    }
    if (!error) {
      await writeLocalCache(orgId, next);
      return { ok: true, store: next, baseUpdatedAt: savedAt, remote: "saved" };
    }
    if (missingGoalsTable(error)) {
      await writeLocalCache(orgId, next);
      return { ok: true, store: next, baseUpdatedAt: null, remote: "table_missing" };
    }
    return {
      ok: false,
      reason: "error",
      store,
      baseUpdatedAt: options?.baseUpdatedAt ?? null,
      error: error.message || error.code || "Could not save Goals to the server.",
    };
  } catch (err) {
    const message =
      err && typeof err === "object" && "message" in err
        ? String((err as { message?: string }).message ?? "Network error")
        : "Network error saving Goals";
    return {
      ok: false,
      reason: "error",
      store,
      baseUpdatedAt: options?.baseUpdatedAt ?? null,
      error: message,
    };
  }
}
