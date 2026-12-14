/**
 * Network Goals — client tree (Client → Territory → Group → Hub) with
 * target and achieved per month.
 *
 * Achieved = sum of trips.client_price for trips that have a driver AND a
 * truck assigned and are not cancelled, bucketed by pickup date (created date
 * when pickup date is missing). A trip's hub is its indent's hub; trips with
 * no hub, or a hub that is not in any group, land in "Not in a group".
 */
import type { ClientRow } from "@/features/clients/services/clients.service";
import type { GoalsHub } from "@/features/network/services/networkGoalsHubs.service";
import {
  getClientGroupMonthTarget,
  getClientGroups,
  resolveClientMonthTarget,
  type ClientGoalGroup,
  type NetworkGoalsStore,
} from "@/features/network/services/networkGoalsStorage.service";
import type { TripRow } from "@/features/trips/services/trips.service";

export const GOAL_ACHIEVED_BASIS_LABEL =
  "Achieved = client price of trips with driver + truck assigned (not cancelled), by pickup date";

export type GoalCell = {
  targetRevenue: number;
  actualRevenue: number;
  actualTrips: number;
};

/** monthKey → cell */
export type GoalCells = Record<string, GoalCell>;

export type ClientGoalHubNode = {
  id: string;
  name: string;
  cells: GoalCells;
};

export type ClientGoalGroupNode = {
  id: string;
  name: string;
  territory: string | null;
  kamUserId: string | null;
  hubs: ClientGoalHubNode[];
  /** True when the group is exactly one hub (shown as that hub). */
  singleHub: boolean;
  cells: GoalCells;
};

export type ClientGoalTerritoryNode = {
  territory: string;
  groups: ClientGoalGroupNode[];
  cells: GoalCells;
};

export type ClientGoalUnassignedNode = {
  /** Client hubs with trips that are not in any group. */
  hubs: ClientGoalHubNode[];
  /** Trips with no hub on their indent, per month. */
  noHub: GoalCells;
  cells: GoalCells;
};

export type ClientGoalNode = {
  clientId: string;
  name: string;
  kamUserId: string | null;
  territories: ClientGoalTerritoryNode[];
  /** Groups without a territory. */
  looseGroups: ClientGoalGroupNode[];
  unassigned: ClientGoalUnassignedNode;
  /** "groups" when the client target is the sum of its groups. */
  targetSource: "groups" | "client";
  groupCount: number;
  cells: GoalCells;
};

const EMPTY_CELL: GoalCell = { targetRevenue: 0, actualRevenue: 0, actualTrips: 0 };

export function emptyCell(): GoalCell {
  return { ...EMPTY_CELL };
}

/** Trip counts toward achieved: driver + truck assigned, not cancelled. */
export function isGoalAchievedTrip(trip: TripRow): boolean {
  if (!trip.driver_id || !trip.vehicle_id) return false;
  const status = String(trip.status ?? "").toLowerCase();
  return status !== "cancelled" && status !== "canceled";
}

/** YYYY-MM from pickup date (created date when missing); null if neither parses. */
export function goalTripMonthKey(trip: TripRow): string | null {
  for (const raw of [trip.pickup_date, trip.created_at]) {
    if (!raw) continue;
    const text = String(raw);
    // Date-only strings: read the month directly so time zones cannot shift it.
    const match = /^(\d{4})-(\d{2})/.exec(text);
    if (match && text.length <= 10) return `${match[1]}-${match[2]}`;
    const d = new Date(text);
    if (Number.isFinite(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    }
  }
  return null;
}

function addTrip(cells: GoalCells, monthKey: string, revenue: number): void {
  const cell = cells[monthKey] ?? (cells[monthKey] = emptyCell());
  cell.actualRevenue += revenue;
  cell.actualTrips += 1;
}

function mergeInto(target: GoalCells, source: GoalCells, withTarget: boolean): void {
  for (const [key, cell] of Object.entries(source)) {
    const out = target[key] ?? (target[key] = emptyCell());
    out.actualRevenue += cell.actualRevenue;
    out.actualTrips += cell.actualTrips;
    if (withTarget) out.targetRevenue += cell.targetRevenue;
  }
}

/** Sum cells over `monthKeys`. */
export function sumCells(cells: GoalCells, monthKeys: readonly string[]): GoalCell {
  const out = emptyCell();
  for (const key of monthKeys) {
    const cell = cells[key];
    if (!cell) continue;
    out.targetRevenue += cell.targetRevenue;
    out.actualRevenue += cell.actualRevenue;
    out.actualTrips += cell.actualTrips;
  }
  return out;
}

export function cellProgressPct(cell: GoalCell): number | null {
  if (cell.targetRevenue <= 0) return null;
  return Math.round((cell.actualRevenue / cell.targetRevenue) * 100);
}

export type BuildClientGoalTreeInput = {
  store: NetworkGoalsStore;
  clients: readonly ClientRow[];
  trips: readonly TripRow[];
  hubs: readonly GoalsHub[];
  indentHub: Readonly<Record<string, string>>;
  /** Every month any view needs (period + timeline). */
  monthKeys: readonly string[];
};

export function buildClientGoalTree(input: BuildClientGoalTreeInput): ClientGoalNode[] {
  const { store, clients, trips, hubs, indentHub, monthKeys } = input;
  const wanted = new Set(monthKeys);
  const hubById = new Map(hubs.map((h) => [h.id, h]));

  // clientId → hubId|"" → monthKey cells
  const tallies = new Map<string, Map<string, GoalCells>>();
  const names = new Map<string, string>();
  for (const trip of trips) {
    if (!trip.client_id || !isGoalAchievedTrip(trip)) continue;
    const monthKey = goalTripMonthKey(trip);
    if (!monthKey || !wanted.has(monthKey)) continue;
    const revenue = Math.max(0, Number(trip.client_price) || 0);
    const hubId = (trip.indent_id && indentHub[trip.indent_id]) || "";
    const byHub = tallies.get(trip.client_id) ?? new Map<string, GoalCells>();
    tallies.set(trip.client_id, byHub);
    const cells = byHub.get(hubId) ?? {};
    byHub.set(hubId, cells);
    addTrip(cells, monthKey, revenue);
    if (!names.has(trip.client_id) && trip.client_name?.trim()) {
      names.set(trip.client_id, trip.client_name.trim());
    }
  }

  const clientIds = new Set<string>([
    ...clients.map((c) => c.id),
    ...tallies.keys(),
    ...Object.keys(store.clientGroups ?? {}),
  ]);
  const clientName = new Map(
    clients.map((c) => [c.id, (c.name ?? c.contact_person ?? "Client").trim() || "Client"]),
  );

  const nodes: ClientGoalNode[] = [];
  for (const clientId of clientIds) {
    const byHub = tallies.get(clientId) ?? new Map<string, GoalCells>();
    const groups = getClientGroups(store, clientId);
    const grouped = new Set(groups.flatMap((g) => g.hubIds));

    const hubNode = (hubId: string): ClientGoalHubNode => ({
      id: hubId,
      name: hubById.get(hubId)?.name ?? "Hub removed",
      cells: cloneCells(byHub.get(hubId)),
    });

    const groupNodes = groups.map((g) => buildGroupNode(store, clientId, g, monthKeys, hubNode));

    const territoryMap = new Map<string, ClientGoalGroupNode[]>();
    const looseGroups: ClientGoalGroupNode[] = [];
    for (const node of groupNodes) {
      if (node.territory) {
        const list = territoryMap.get(node.territory) ?? [];
        list.push(node);
        territoryMap.set(node.territory, list);
      } else {
        looseGroups.push(node);
      }
    }
    const territories: ClientGoalTerritoryNode[] = [...territoryMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([territory, list]) => {
        const cells: GoalCells = {};
        list.forEach((g) => mergeInto(cells, g.cells, true));
        return { territory, groups: list, cells };
      });

    const unassignedHubs: ClientGoalHubNode[] = [];
    for (const hubId of byHub.keys()) {
      if (hubId && !grouped.has(hubId)) unassignedHubs.push(hubNode(hubId));
    }
    unassignedHubs.sort((a, b) => a.name.localeCompare(b.name));
    const noHub = cloneCells(byHub.get(""));
    const unassignedCells: GoalCells = {};
    unassignedHubs.forEach((h) => mergeInto(unassignedCells, h.cells, false));
    mergeInto(unassignedCells, noHub, false);

    // Client cells: actual = every eligible trip; target = resolved client target.
    const cells: GoalCells = {};
    for (const hubCells of byHub.values()) mergeInto(cells, hubCells, false);
    let fromGroups = false;
    for (const key of monthKeys) {
      const cell = cells[key] ?? (cells[key] = emptyCell());
      const target = resolveClientMonthTarget(store, key, clientId);
      cell.targetRevenue = target.revenueInr;
      if (!fromGroups && groupNodes.some((g) => (g.cells[key]?.targetRevenue ?? 0) > 0)) {
        fromGroups = true;
      }
    }

    nodes.push({
      clientId,
      name: clientName.get(clientId) ?? names.get(clientId) ?? "Client",
      kamUserId: store.kamAssignments?.[clientId] ?? null,
      territories,
      looseGroups,
      unassigned: { hubs: unassignedHubs, noHub, cells: unassignedCells },
      targetSource: fromGroups ? "groups" : "client",
      groupCount: groups.length,
      cells,
    });
  }
  return nodes;
}

function cloneCells(source: GoalCells | undefined): GoalCells {
  const out: GoalCells = {};
  for (const [key, cell] of Object.entries(source ?? {})) out[key] = { ...cell };
  return out;
}

function buildGroupNode(
  store: NetworkGoalsStore,
  clientId: string,
  group: ClientGoalGroup,
  monthKeys: readonly string[],
  hubNode: (hubId: string) => ClientGoalHubNode,
): ClientGoalGroupNode {
  const hubs = group.hubIds.map(hubNode);
  const cells: GoalCells = {};
  hubs.forEach((h) => mergeInto(cells, h.cells, false));
  for (const key of monthKeys) {
    const cell = cells[key] ?? (cells[key] = emptyCell());
    cell.targetRevenue = getClientGroupMonthTarget(store, key, clientId, group.id).revenueInr;
  }
  return {
    id: group.id,
    name: group.name,
    territory: group.territory,
    kamUserId: group.kamUserId,
    hubs,
    singleHub: hubs.length === 1 && hubs[0]!.name === group.name,
    cells,
  };
}

/** Clients with activity or targets first (by achieved, then target), then by name. */
export function sortClientGoalNodes(
  nodes: readonly ClientGoalNode[],
  monthKeys: readonly string[],
): ClientGoalNode[] {
  const totals = new Map(nodes.map((n) => [n.clientId, sumCells(n.cells, monthKeys)]));
  return [...nodes].sort((a, b) => {
    const ta = totals.get(a.clientId)!;
    const tb = totals.get(b.clientId)!;
    return (
      tb.actualRevenue - ta.actualRevenue ||
      tb.targetRevenue - ta.targetRevenue ||
      b.groupCount - a.groupCount ||
      a.name.localeCompare(b.name)
    );
  });
}
