import { formatTrackingDateTime } from "@/features/trips/utils/formatTrackingTimestamp.util";
import {
  isDriverStageRevokeUpdate,
  parseTripDriverUpdateNotes,
} from "@/lib/trips/parseTripDriverUpdateNotes.util";
import type { TripAssignmentAuditRow } from "@/features/trips/services/trip-assignment-audit.service";
import type { TripRow } from "@/features/trips/services/trips.service";
import {
  resolvePickupReferenceIso,
  resolveTripAssignedAtIso,
  unrevokedBisimEntries,
} from "@/features/trips/utils/simulateTripStage.util";

export type ManifestJourneyStepKey =
  | "assigned"
  | "driver_accepted"
  | "pickup"
  | "loading"
  | "in_transit"
  | "drop_off"
  | "unloading"
  | "delivered";

export type ManifestJourneyHistoryLine = {
  atIso: string;
  time: string;
  actor: string;
  action: string;
};

export type ManifestJourneyLogEntry = {
  stepKey: ManifestJourneyStepKey;
  status: string;
  location: string;
  /** GPS coordinates line shown under {@link location} when set. */
  locationCoords?: string | null;
  time: string;
  details: string;
  atIso: string | null;
  /** Oldest-first change trail for this step (who / when / what). */
  history?: ManifestJourneyHistoryLine[];
};

export type ManifestSimLogEntry = {
  status: string;
  timestamp: string;
  lat: number | null;
  lng: number | null;
  userName: string;
  /** Place name shown in the simulate dialog. */
  locationLabel?: string | null;
  /** Wall-clock of the save, when the note recorded it. */
  editedAt?: string | null;
};

export type ManifestLocationPing = {
  recorded_at: string;
  latitude: number;
  longitude: number;
  locationName?: string | null;
};

const MANIFEST_LAST_INDEX = 5;

export const MANIFEST_PULSE_LAST_INDEX = MANIFEST_LAST_INDEX;

/** Driver flow step id stored in `[UPDATE|step|…]` notes → Journey Log row (null = unknown step). */
export function journeyKeyForDriverFlowStep(step: string): ManifestJourneyStepKey | null {
  switch (step.trim().toLowerCase()) {
    case "accepted":
      return "driver_accepted";
    case "pickup":
      return "pickup";
    case "lr":
      // LR is captured at pickup and the Journey log has no Loading row.
      return "pickup";
    case "transit":
      return "in_transit";
    case "reached":
      return "drop_off";
    case "completed":
      return "delivered";
    default:
      return null;
  }
}

function formatCoordinateLabel(lat: number, lng: number): string {
  const latHem = lat >= 0 ? "N" : "S";
  const lngHem = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(5)}°${latHem}, ${Math.abs(lng).toFixed(5)}°${lngHem}`;
}

function simEntryKey(entry: ManifestSimLogEntry): string {
  return `${entry.status}|${entry.timestamp}`;
}

function pickLatestSim(
  simLogs: ManifestSimLogEntry[],
  statuses: string[],
): ManifestSimLogEntry | null {
  const matches = simLogs.filter((e) => statuses.includes(e.status));
  return matches.length > 0 ? matches[matches.length - 1]! : null;
}

function latestStatusEdit(
  rows:
    | ReadonlyArray<{
        status_to: string;
        changed_by: string | null;
        changed_at: string;
      }>
    | undefined,
  statuses: readonly string[],
): { changed_by: string | null; changed_at: string } | null {
  const want = new Set(statuses.map((status) => status.toLowerCase()));
  let best: { changed_by: string | null; changed_at: string } | null = null;
  let bestMs = -Infinity;
  for (const row of rows ?? []) {
    if (!want.has(String(row.status_to ?? "").trim().toLowerCase())) continue;
    const ms = new Date(row.changed_at).getTime();
    if (!Number.isFinite(ms) || ms < bestMs) continue;
    bestMs = ms;
    best = { changed_by: row.changed_by, changed_at: row.changed_at };
  }
  return best;
}

/** Prefer the wall-clock of the save; never invent "now" here. */
function lastEditAtIso(
  ...candidates: Array<string | null | undefined>
): string | null {
  for (const iso of candidates) {
    const value = iso?.trim();
    if (!value) continue;
    if (!Number.isFinite(new Date(value).getTime())) continue;
    return value;
  }
  return null;
}

function locationFromSim(
  sim: ManifestSimLogEntry | null,
  simLocationByKey: Record<string, string>,
): string | null {
  if (!sim) return null;
  const labeled = simLocationByKey[simEntryKey(sim)]?.trim();
  if (labeled) return labeled;
  if (sim.lat != null && sim.lng != null) {
    return formatCoordinateLabel(sim.lat, sim.lng);
  }
  return null;
}

function isNearIso(
  recordedAt: string | null | undefined,
  eventIso: string | null,
  maxWindowMs: number,
): boolean {
  if (!recordedAt || !eventIso) return false;
  const a = new Date(recordedAt).getTime();
  const b = new Date(eventIso).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= maxWindowMs;
}

function pickPingAt(
  pings: ManifestLocationPing[],
  nearIso: string | null,
  maxWindowMs = 2 * 60 * 60 * 1000,
): ManifestLocationPing | null {
  if (!nearIso || pings.length === 0) return null;
  const target = new Date(nearIso).getTime();
  if (!Number.isFinite(target)) return null;

  let best: ManifestLocationPing | null = null;
  let bestDelta = Infinity;
  for (const ping of pings) {
    const t = new Date(ping.recorded_at).getTime();
    if (!Number.isFinite(t)) continue;
    const delta = Math.abs(t - target);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = ping;
    }
  }
  if (!best || bestDelta > maxWindowMs) return null;
  return best;
}

/** Prefer first driver GPS ping at/after acceptance; else nearest ping to that moment. */
function pickPingForDriverAcceptance(
  pings: ManifestLocationPing[],
  acceptedAtIso: string | null,
): ManifestLocationPing | null {
  if (!acceptedAtIso || pings.length === 0) return null;
  const target = new Date(acceptedAtIso).getTime();
  if (!Number.isFinite(target)) return null;

  const sorted = [...pings].sort(
    (a, b) =>
      new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime(),
  );
  const afterAccept = sorted.find((p) => {
    const t = new Date(p.recorded_at).getTime();
    return t >= target && t - target <= 2 * 60 * 60 * 1000;
  });
  if (afterAccept) return afterAccept;

  return pickPingAt(pings, acceptedAtIso, 30 * 60 * 1000);
}

function locationFromPing(
  pings: ManifestLocationPing[],
  nearIso: string | null,
  maxWindowMs = 2 * 60 * 60 * 1000,
): string | null {
  const best = pickPingAt(pings, nearIso, maxWindowMs);
  if (!best) return null;
  const named = (best.locationName ?? "").trim();
  if (named) return named;
  return formatCoordinateLabel(best.latitude, best.longitude);
}

function looksLikeCoordinateLabel(label: string): boolean {
  return /°\s*[NSEW]/i.test(label);
}

function formatDriverAcceptanceLocation(input: {
  ping: ManifestLocationPing | null;
  sim: ManifestSimLogEntry | null;
  simLocationByKey: Record<string, string>;
  geocodeLabel?: string | null;
  fallback: string;
}): { location: string; locationCoords: string | null; details: string } {
  let placeName: string | null = null;
  let coords: string | null = null;

  if (input.ping) {
    placeName = (input.ping.locationName ?? "").trim() || null;
    coords = formatCoordinateLabel(input.ping.latitude, input.ping.longitude);
  }

  if (input.sim) {
    const simLabel = locationFromSim(input.sim, input.simLocationByKey);
    if (simLabel) {
      if (looksLikeCoordinateLabel(simLabel)) {
        coords = coords ?? simLabel;
      } else if (!placeName) {
        placeName = simLabel;
      }
    }
    if (input.sim.lat != null && input.sim.lng != null) {
      coords = formatCoordinateLabel(input.sim.lat, input.sim.lng);
    }
  }

  if (!placeName && input.geocodeLabel?.trim()) {
    const geo = input.geocodeLabel.trim();
    if (looksLikeCoordinateLabel(geo)) {
      coords = coords ?? geo;
    } else {
      placeName = geo;
    }
  }

  if (!placeName && !coords) {
    return {
      location: input.fallback,
      locationCoords: null,
      details: "Waiting for driver GPS at acceptance.",
    };
  }

  const location = placeName
    ? `Current location · ${placeName}`
    : "Current location";

  const details = placeName
    ? coords
      ? `Driver accepted from ${placeName} (${coords}).`
      : `Driver accepted near ${placeName}.`
    : coords
      ? `Driver accepted at GPS ${coords}.`
      : "Driver confirmed acceptance on device.";

  return {
    location,
    locationCoords: coords,
    details,
  };
}

function simShownPlace(
  sim: ManifestSimLogEntry | null,
  tripPlace: string | null | undefined,
): string | null {
  const stored = sim?.locationLabel?.trim();
  if (stored) return stored;
  const place = tripPlace?.trim();
  if (sim && place) return place;
  return null;
}

function simCoords(sim: ManifestSimLogEntry | null): string | null {
  if (!sim || sim.lat == null || sim.lng == null) return null;
  return formatCoordinateLabel(sim.lat, sim.lng);
}

function resolveStepLocation(
  candidates: Array<string | null | undefined>,
  fallback: string,
): string {
  for (const c of candidates) {
    const t = (c ?? "").trim();
    if (t) return t;
  }
  return fallback;
}

/**
 * Real evidence that the driver accepted the assignment.
 * Returns the acceptance instant, or null when no driver-side signal exists yet.
 *
 * Evidence, strongest first:
 *  1. driver_accepted / accepted assignment audit
 *  2. unrevoked business-sim of driver accept (`assigned` / `pending_acceptance`)
 *  3. earliest driver GPS ping at/after the Assigned instant (when known)
 *
 * Never use `started_at` (that is Pickup) or `updated_at` (revoke/sim bump to now).
 */
export function resolveDriverAcceptanceAt(input: {
  trip: Pick<TripRow, "status" | "started_at" | "completed_at"> & {
    updated_at?: TripRow["updated_at"] | null;
    notes?: TripRow["notes"] | null;
  };
  assignmentAuditRows?: TripAssignmentAuditRow[];
  locationPings?: ManifestLocationPing[];
  assignedAtIso?: string | null;
}): string | null {
  const tr = input.trip;
  const statusLc = String(tr.status ?? "").toLowerCase();
  if (statusLc === "pending_acceptance" || statusLc === "draft") return null;

  const acceptAudit = [...(input.assignmentAuditRows ?? [])]
    .filter((r) => {
      const ev = String(r.event_type ?? "").toLowerCase();
      return ev === "driver_accepted" || ev === "accepted";
    })
    .sort(
      (a, b) =>
        new Date(a.changed_at).getTime() - new Date(b.changed_at).getTime(),
    )[0];
  if (acceptAudit?.changed_at) return acceptAudit.changed_at;

  const simAccept = unrevokedBisimEntries(tr.notes)
    .filter((row) =>
      ["assigned", "pending_acceptance"].includes(row.status),
    )
    .sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    )[0];
  if (simAccept?.timestamp) return simAccept.timestamp;

  const assignedMs = input.assignedAtIso
    ? new Date(input.assignedAtIso).getTime()
    : NaN;
  const pings = input.locationPings ?? [];
  if (pings.length > 0) {
    const eligible = [...pings]
      .filter((p) => {
        const ms = new Date(p.recorded_at).getTime();
        if (!Number.isFinite(ms)) return false;
        if (!Number.isFinite(assignedMs)) return true;
        return ms >= assignedMs;
      })
      .sort(
        (a, b) =>
          new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime(),
      );
    if (eligible[0]?.recorded_at) return eligible[0].recorded_at;
  }

  return null;
}

/** Last fully completed manifest step (0–4). Matches driver control / Manifest Pulse. */
export function getManifestCurrentStepIndex(
  trip: Pick<
    TripRow,
    "status" | "completed_at" | "started_at" | "driver_id" | "created_at"
  > & {
    updated_at?: TripRow["updated_at"] | null;
    notes?: TripRow["notes"] | null;
  },
  evidence?: {
    assignmentAuditRows?: TripAssignmentAuditRow[];
    locationPings?: ManifestLocationPing[];
  },
): number {
  const s = String(trip.status ?? "").toLowerCase();
  if (
    ["completed", "delivered", "done"].includes(s) ||
    !!trip.completed_at
  ) {
    return MANIFEST_LAST_INDEX;
  }
  if (s === "at_drop") return 4;
  if (s === "in_transit" || s === "dispatched" || s === "transit") return 3;
  if (["in_progress", "picked_up", "pickup"].includes(s)) return 2;
  if (s === "assigned") {
    // `assigned` alone is a dispatcher action; only advance to the acceptance
    // step once the driver has actually acted.
    const assignedAtIso = resolveTripAssignedAtIso(
      trip,
      evidence?.assignmentAuditRows ?? [],
    );
    return resolveDriverAcceptanceAt({
      trip,
      assignmentAuditRows: evidence?.assignmentAuditRows,
      locationPings: evidence?.locationPings,
      assignedAtIso,
    })
      ? 1
      : 0;
  }
  if (s === "pending_acceptance" || s === "draft") return 0;
  return 0;
}

/** Completed + current manifest steps only (no future stages). */
export function getVisibleManifestJourneyLogs(
  logs: ManifestJourneyLogEntry[],
  currentStepIndex: number,
): ManifestJourneyLogEntry[] {
  if (logs.length === 0) return [];
  const end = Math.min(
    Math.max(0, currentStepIndex) + 1,
    logs.length,
  );
  const sliced = logs.slice(0, end);
  return sliced.filter((log, index) => {
    if (log.stepKey !== "drop_off") return true;
    if (log.atIso) return true;
    return index === sliced.length - 1;
  });
}

function partyLabel(
  id: string | null | undefined,
  names: Record<string, string> | undefined,
  fallback?: string | null,
): string | null {
  const key = (id ?? "").trim();
  if (!key) return fallback?.trim() || null;
  return names?.[key]?.trim() || fallback?.trim() || null;
}

/** Prefer audit assigner, then trip.assigned_by_user_id, then creator/owner. */
export function resolveManifestAssignerUserId(
  trip: Pick<
    TripRow,
    | "created_by_user_id"
    | "created_by"
    | "owner_user_id"
    | "assigned_by_user_id"
  >,
  assignmentAuditRows: readonly TripAssignmentAuditRow[] = [],
): string | null {
  const staffAudits = [...assignmentAuditRows]
    .filter((row) => {
      const ev = String(row.event_type ?? "").toLowerCase();
      return ev === "assignment" || ev === "reassignment" || !ev;
    })
    .sort(
      (a, b) =>
        new Date(b.changed_at).getTime() - new Date(a.changed_at).getTime(),
    );
  for (const row of staffAudits) {
    const id = String(row.changed_by ?? "").trim();
    if (id) return id;
  }
  for (const raw of [
    trip.assigned_by_user_id,
    trip.created_by_user_id,
    trip.created_by,
    trip.owner_user_id,
  ]) {
    const id = String(raw ?? "").trim();
    if (id) return id;
  }
  return null;
}

/** User ids that must be resolved for Manifest Pulse history labels. */
export function collectManifestJourneyActorIds(
  trip: Pick<
    TripRow,
    | "created_by_user_id"
    | "created_by"
    | "owner_user_id"
    | "assigned_by_user_id"
    | "status_updated_by"
  >,
  assignmentAuditRows: readonly TripAssignmentAuditRow[] = [],
): string[] {
  const ids = new Set<string>();
  const add = (value: string | null | undefined) => {
    const id = String(value ?? "").trim();
    if (id) ids.add(id);
  };
  add(trip.created_by_user_id);
  add(trip.created_by);
  add(trip.owner_user_id);
  add(trip.assigned_by_user_id);
  add(trip.status_updated_by);
  add(resolveManifestAssignerUserId(trip, assignmentAuditRows));
  for (const row of assignmentAuditRows) add(row.changed_by);
  return Array.from(ids);
}

/**
 * Resolve who performed a historical Manifest Pulse action.
 * Prefer profile map for stored user ids. Never use the viewing member's name
 * unless their id is the actor. Never invent a generic "Staff" label.
 */
function actorLabel(input: {
  userIds?: Array<string | null | undefined>;
  actorNameById?: Record<string, string>;
  currentUserId?: string | null;
  staffDisplayName?: string | null;
  /** Last resort when no user id / profile exists (e.g. driver accept). */
  fallback?: string | null;
}): string {
  const viewerId = String(input.currentUserId ?? "").trim();
  for (const raw of input.userIds ?? []) {
    const id = String(raw ?? "").trim();
    if (!id) continue;
    const named = input.actorNameById?.[id]?.trim();
    if (named) return named;
    if (viewerId && id === viewerId) {
      const self = input.staffDisplayName?.trim();
      if (self) return self;
    }
  }
  return input.fallback?.trim() || "";
}

function assignmentHistoryLine(
  row: TripAssignmentAuditRow,
  names: {
    driverNames?: Record<string, string>;
    vehicleLabels?: Record<string, string>;
    actorNameById?: Record<string, string>;
    currentUserId?: string | null;
    staffDisplayName?: string | null;
    driverDisplayName?: string | null;
    tripAssignedByUserId?: string | null;
    tripCreatedByUserId?: string | null;
  },
): ManifestJourneyHistoryLine {
  const ev = String(row.event_type ?? "").toLowerCase();
  const driverPrev =
    partyLabel(row.driver_id_prev, names.driverNames, row.driver_name_prev);
  const driverNew = partyLabel(
    row.driver_id_new,
    names.driverNames,
    row.driver_name_new ?? names.driverDisplayName,
  );
  const vehiclePrev = partyLabel(
    row.vehicle_id_prev,
    names.vehicleLabels,
    row.vehicle_number_prev,
  );
  const vehicleNew = partyLabel(
    row.vehicle_id_new,
    names.vehicleLabels,
    row.vehicle_number_new,
  );
  const verb =
    ev === "driver_accepted" || ev === "accepted"
      ? "Driver accepted"
      : ev === "reassignment"
        ? "Reassigned"
        : ev === "completed"
          ? "Assignment completed"
          : "Assigned";
  const bits = [verb];
  if (driverPrev && driverNew && driverPrev !== driverNew) {
    bits.push(`driver ${driverPrev} → ${driverNew}`);
  } else if (driverNew) {
    bits.push(`driver ${driverNew}`);
  } else if (driverPrev) {
    bits.push(`driver ${driverPrev} removed`);
  }
  if (vehiclePrev && vehicleNew && vehiclePrev !== vehicleNew) {
    bits.push(`vehicle ${vehiclePrev} → ${vehicleNew}`);
  } else if (vehicleNew) {
    bits.push(`vehicle ${vehicleNew}`);
  } else if (vehiclePrev) {
    bits.push(`vehicle ${vehiclePrev} removed`);
  }
  const isDriverEvent = ev === "driver_accepted" || ev === "accepted";
  return {
    atIso: row.changed_at,
    time: formatTrackingDateTime(row.changed_at),
    // This row's actor only. A later assigner must not be written onto an earlier edit.
    actor: actorLabel({
      userIds: isDriverEvent ? [row.changed_by, row.driver_id_new] : [row.changed_by],
      actorNameById: names.actorNameById,
      currentUserId: names.currentUserId,
      staffDisplayName: names.staffDisplayName,
      fallback: isDriverEvent
        ? driverNew || names.driverDisplayName?.trim() || ""
        : "",
    }),
    action: bits.join(" · "),
  };
}

function latestByTime<T extends { changed_at: string }>(rows: readonly T[]): T | null {
  let best: T | null = null;
  let bestMs = -Infinity;
  for (const row of rows) {
    const ms = new Date(row.changed_at).getTime();
    if (!Number.isFinite(ms) || ms < bestMs) continue;
    best = row;
    bestMs = ms;
  }
  return best;
}

function formatManifestHistoryLine(line: ManifestJourneyHistoryLine): string {
  return [line.time, line.actor?.trim(), line.action]
    .filter(Boolean)
    .join(" · ");
}

export { formatManifestHistoryLine };

function sortHistory(
  lines: ManifestJourneyHistoryLine[],
): ManifestJourneyHistoryLine[] {
  return [...lines].sort(
    (a, b) => new Date(a.atIso).getTime() - new Date(b.atIso).getTime(),
  );
}

export function buildManifestJourneyLogs(input: {
  trip: TripRow;
  assignmentAuditRows: TripAssignmentAuditRow[];
  driverLocationAddress?: string | null;
  driverLocation?: {
    latitude: number;
    longitude: number;
    recorded_at?: string | null;
  } | null;
  locationPings?: ManifestLocationPing[];
  simLogs?: ManifestSimLogEntry[];
  simLocationByKey?: Record<string, string>;
  locationLoadingLabel?: string;
  driverNames?: Record<string, string>;
  vehicleLabels?: Record<string, string>;
  actorNameById?: Record<string, string>;
  currentUserId?: string | null;
  staffDisplayName?: string | null;
  driverDisplayName?: string | null;
  /** Status saves. The latest row for a stage is who last edited it, and when. */
  statusAuditRows?: ReadonlyArray<{
    status_to: string;
    changed_by: string | null;
    changed_at: string;
  }>;
}): ManifestJourneyLogEntry[] {
  const tr = input.trip;
  const simLogs = input.simLogs ?? [];
  const simLocationByKey = input.simLocationByKey ?? {};
  const pings = input.locationPings ?? [];
  const loadingLabel = input.locationLoadingLabel ?? "Resolving driver location…";
  const audits = input.assignmentAuditRows;
  const statusLc = (tr.status ?? "").toLowerCase();

  const assignedAtIso: string | null = resolveTripAssignedAtIso(tr, audits);
  const assignmentEdits = audits.filter((row) => {
    const ev = String(row.event_type ?? "").trim().toLowerCase();
    return ev === "assignment" || ev === "reassignment" || ev === "";
  });
  const acceptanceEdits = audits.filter((row) => {
    const ev = String(row.event_type ?? "").trim().toLowerCase();
    return ev === "driver_accepted" || ev === "accepted";
  });
  const lastAssignmentEdit = latestByTime(assignmentEdits);
  const lastAcceptanceEdit = latestByTime(acceptanceEdits);
  const assignedEditAt = lastAssignmentEdit?.changed_at ?? assignedAtIso;

  const driverAcceptedAtIso: string | null = resolveDriverAcceptanceAt({
    trip: tr,
    assignmentAuditRows: audits,
    locationPings: pings,
    assignedAtIso,
  });

  const latestDriverLabel =
    input.driverLocationAddress?.trim() ||
    (input.driverLocation
      ? locationFromPing(
          [
            {
              recorded_at:
                input.driverLocation.recorded_at ?? new Date().toISOString(),
              latitude: input.driverLocation.latitude,
              longitude: input.driverLocation.longitude,
              locationName: null,
            },
          ],
          input.driverLocation.recorded_at ?? null,
          24 * 60 * 60 * 1000,
        )
      : null);

  const acceptPing = pickPingForDriverAcceptance(pings, driverAcceptedAtIso);
  const acceptGeocodeLabel =
    input.driverLocation &&
    isNearIso(
      input.driverLocation.recorded_at,
      driverAcceptedAtIso,
      30 * 60 * 1000,
    )
      ? input.driverLocationAddress?.trim() || null
      : null;

  const assignedSim = pickLatestSim(simLogs, ["pending_acceptance", "assigned"]);
  const pickupSim = pickLatestSim(simLogs, ["in_progress", "picked_up", "pickup"]);
  const pickupAtIso = resolvePickupReferenceIso(tr);
  const pickupAudit = pickupSim
    ? latestStatusEdit(input.statusAuditRows, ["in_progress", "picked_up", "pickup"])
    : null;
  const storedPickupEditor = pickupSim?.userName?.trim() || "";
  const pickupEditor =
    storedPickupEditor && storedPickupEditor !== "Business"
      ? storedPickupEditor
      : actorLabel({
          userIds: [pickupAudit?.changed_by],
          actorNameById: input.actorNameById,
          currentUserId: input.currentUserId,
          staffDisplayName: input.staffDisplayName,
        }) || storedPickupEditor;
  const transitSim = pickLatestSim(simLogs, ["in_transit"]);
  const transitAudit = transitSim
    ? latestStatusEdit(input.statusAuditRows, ["in_transit"])
    : null;
  // Right side = simulated picker clock. History line = actual last-edit clock.
  const pickupShownAt = lastEditAtIso(pickupAtIso, pickupSim?.timestamp);
  const transitShownAt = lastEditAtIso(transitSim?.timestamp);
  const pickupEditedAt = lastEditAtIso(
    pickupSim?.editedAt,
    pickupAudit?.changed_at,
  );
  const transitEditedAt = lastEditAtIso(
    transitSim?.editedAt,
    transitAudit?.changed_at,
  );
  const storedTransitEditor = transitSim?.userName?.trim() || "";
  const transitEditor =
    storedTransitEditor && storedTransitEditor !== "Business"
      ? storedTransitEditor
      : actorLabel({
          userIds: [transitAudit?.changed_by],
          actorNameById: input.actorNameById,
          currentUserId: input.currentUserId,
          staffDisplayName: input.staffDisplayName,
        }) || storedTransitEditor;
  const dropSim = pickLatestSim(simLogs, ["at_drop"]);
  const deliveredSim = pickLatestSim(simLogs, ["completed", "delivered", "done"]);
  const pickupPlace = (tr.pickup_area ?? "").trim() || null;
  const dropPlace = (tr.drop_location ?? tr.drop_area ?? "").trim() || null;

  const steps: ManifestJourneyLogEntry[] = [
    {
      stepKey: "assigned",
      status: "Assigned",
      atIso: assignedEditAt,
      time: assignedEditAt ? formatTrackingDateTime(assignedEditAt) : "—",
      location: resolveStepLocation(
        [
          locationFromSim(assignedSim, simLocationByKey),
          locationFromPing(pings, assignedAtIso),
          tr.pickup_area,
        ],
        "Origin hub",
      ),
      details: "Trip assigned and prepared for dispatch.",
    },
    (() => {
      // No acceptance instant means no driver-side signal yet — never present
      // this step as if the driver had accepted (and never borrow Pickup/started_at).
      const pastAssigned = [
        "in_progress",
        "picked_up",
        "pickup",
        "loading",
        "unloading",
        "in_transit",
        "at_drop",
        "completed",
        "delivered",
        "done",
      ].includes(statusLc);
      const pending = !driverAcceptedAtIso && !pastAssigned;
      const acceptLoc = pending
        ? {
            location:
              statusLc === "draft"
                ? "Assignment is still being prepared"
                : "Awaiting driver on device",
            locationCoords: null as string | null,
            details:
              statusLc === "draft"
                ? "Assignment is still being prepared."
                : "Driver has been notified; acceptance pending on device.",
          }
        : formatDriverAcceptanceLocation({
            ping: acceptPing,
            sim: assignedSim,
            simLocationByKey,
            geocodeLabel: acceptGeocodeLabel ?? latestDriverLabel,
            fallback: "Driver location pending",
          });
      const acceptAt = lastAcceptanceEdit?.changed_at ?? driverAcceptedAtIso;
      return {
        stepKey: "driver_accepted" as const,
        status: pending ? "Awaiting Driver Acceptance" : "Driver Accepted",
        atIso: acceptAt,
        time: acceptAt ? formatTrackingDateTime(acceptAt) : "—",
        location:
          simShownPlace(assignedSim, pickupPlace) ?? acceptLoc.location,
        locationCoords: simCoords(assignedSim) ?? acceptLoc.locationCoords,
        details: acceptLoc.details,
      };
    })(),
    {
      stepKey: "pickup",
      status: "Pickup",
      // Simulated stage clock (picker / resolvePickupReferenceIso).
      atIso: pickupShownAt,
      time: pickupShownAt ? formatTrackingDateTime(pickupShownAt) : "—",
      location: resolveStepLocation(
        [
          simShownPlace(pickupSim, pickupPlace),
          pickupSim ? null : locationFromSim(pickupSim, simLocationByKey),
          pickupSim
            ? null
            : locationFromPing(pings, pickupShownAt),
          pickupSim ? null : latestDriverLabel,
          tr.pickup_area,
        ],
        "Pickup point",
      ),
      locationCoords: simCoords(pickupSim),
      details: "Driver arrived at pickup.",
    },
    {
      stepKey: "in_transit",
      status: "In-Transit",
      // Simulated stage clock. A GPS ping is not an edit; Pickup's started_at
      // must not be copied here.
      atIso:
        transitShownAt ??
        (transitSim ? null : input.driverLocation?.recorded_at ?? null),
      time: (() => {
        const iso =
          transitShownAt ??
          (transitSim ? null : input.driverLocation?.recorded_at ?? null);
        return iso ? formatTrackingDateTime(iso) : "—";
      })(),
      location: resolveStepLocation(
        [
          simShownPlace(transitSim, pickupPlace),
          transitSim ? null : locationFromSim(transitSim, simLocationByKey),
          transitSim
            ? null
            : locationFromPing(pings, input.driverLocation?.recorded_at ?? tr.started_at ?? null),
          transitSim ? null : latestDriverLabel,
          transitSim
            ? null
            : input.driverLocation && !input.driverLocationAddress?.trim()
              ? loadingLabel
              : null,
          pickupPlace,
        ],
        "Route in progress",
      ),
      locationCoords: simCoords(transitSim),
      details: transitSim
        ? "Package collected and the trip is in transit."
        : latestDriverLabel
          ? `Last known position: ${latestDriverLabel}.`
          : pings.length > 0
            ? `${pings.length} GPS ping${pings.length === 1 ? "" : "s"} on this trip.`
            : "Vehicle moving towards destination.",
    },
    {
      stepKey: "drop_off",
      status: "Arrived at drop-off",
      atIso: dropSim?.timestamp ?? (statusLc === "at_drop" ? tr.updated_at ?? null : null),
      time: (() => {
        const iso =
          dropSim?.timestamp ?? (statusLc === "at_drop" ? tr.updated_at ?? null : null);
        return iso ? formatTrackingDateTime(iso) : "—";
      })(),
      location: resolveStepLocation(
        [simShownPlace(dropSim, dropPlace), dropPlace],
        "Drop-off",
      ),
      locationCoords: simCoords(dropSim),
      details: "Driver arrived at the drop-off.",
    },
    {
      stepKey: "delivered",
      status: "Delivered",
      atIso: tr.completed_at ?? deliveredSim?.timestamp ?? null,
      time:
        tr.completed_at ?? deliveredSim?.timestamp
          ? formatTrackingDateTime(tr.completed_at ?? deliveredSim!.timestamp)
          : "—",
      location: resolveStepLocation(
        [
          simShownPlace(deliveredSim, dropPlace),
          deliveredSim ? null : locationFromPing(pings, tr.completed_at ?? null),
          tr.drop_location,
        ],
        "Destination",
      ),
      locationCoords: simCoords(deliveredSim),
      details: "Delivery completed and settlement flow closed.",
    },
  ];

  const tripCreatedByUserId =
    tr.created_by_user_id ?? tr.created_by ?? tr.owner_user_id ?? null;
  const resolvedAssignerUserId = resolveManifestAssignerUserId(tr, audits);
  const nameCtx = {
    driverNames: input.driverNames,
    vehicleLabels: input.vehicleLabels,
    actorNameById: input.actorNameById,
    currentUserId: input.currentUserId,
    staffDisplayName: input.staffDisplayName,
    driverDisplayName: input.driverDisplayName,
    tripAssignedByUserId:
      tr.assigned_by_user_id ?? resolvedAssignerUserId ?? null,
    tripCreatedByUserId,
  };
  const driver = input.driverDisplayName?.trim() || "Driver";
  const auditHistory = [...audits]
    .sort(
      (a, b) =>
        new Date(a.changed_at).getTime() - new Date(b.changed_at).getTime(),
    )
    .map((row) => assignmentHistoryLine(row, nameCtx));

  const simHistory = (statuses: string[]): ManifestJourneyHistoryLine[] =>
    simLogs
      .filter((e) => statuses.includes(e.status) && e.timestamp)
      .map((e) => ({
        atIso: e.timestamp,
        time: formatTrackingDateTime(e.timestamp),
        // Prefer the name stored on the BISIM log; never invent "Staff" or viewer.
        actor: e.userName?.trim() || "",
        action: e.locationLabel?.trim()
          ? `Simulated ${e.status.replace(/_/g, " ")} · ${e.locationLabel.trim()}`
          : `Simulated ${e.status.replace(/_/g, " ")}`,
      }));

  const fallbackAssigned: ManifestJourneyHistoryLine[] =
    auditHistory.length > 0
      ? []
      : assignedAtIso
        ? [
            {
              atIso: assignedAtIso,
              time: formatTrackingDateTime(assignedAtIso),
              actor: actorLabel({
                userIds: [
                  resolvedAssignerUserId,
                  tr.assigned_by_user_id,
                  tripCreatedByUserId,
                ],
                actorNameById: input.actorNameById,
                currentUserId: input.currentUserId,
                staffDisplayName: input.staffDisplayName,
              }),
              action: driver
                ? `Assigned · driver ${driver}`
                : "Assigned",
            },
          ]
        : [];

  const acceptHistoryExtra: ManifestJourneyHistoryLine[] = [];
  if (driverAcceptedAtIso && acceptPing?.recorded_at) {
    acceptHistoryExtra.push({
      atIso: acceptPing.recorded_at,
      time: formatTrackingDateTime(acceptPing.recorded_at),
      actor: driver,
      action: acceptPing.locationName?.trim()
        ? `GPS at acceptance · ${acceptPing.locationName.trim()}`
        : `GPS at acceptance · ${formatCoordinateLabel(acceptPing.latitude, acceptPing.longitude)}`,
    });
  } else if (driverAcceptedAtIso && !acceptPing) {
    acceptHistoryExtra.push({
      atIso: driverAcceptedAtIso,
      time: formatTrackingDateTime(driverAcceptedAtIso),
      actor: driver,
      action: "Accepted · driver GPS not recorded yet",
    });
  }

  const lastPickupEdit = (() => {
    if (!pickupSim && !pickupShownAt) return null;
    // Under the stage: last editor + actual save time — never the picker clock.
    // Prefer BISIM editedAt / status audit, then trip.updated_at. Do not fall
    // back to started_at / sim.timestamp (those are the right-side Stage time).
    const editedAt =
      pickupEditedAt ??
      (pickupSim ? lastEditAtIso(tr.updated_at) : pickupShownAt) ??
      null;
    if (!editedAt) return null;
    return {
      atIso: editedAt,
      time: formatTrackingDateTime(editedAt),
      actor: pickupSim ? pickupEditor : "",
      action: pickupSim
        ? pickupSim.locationLabel?.trim()
          ? `Simulated in progress · ${pickupSim.locationLabel.trim()}`
          : "Simulated in progress"
        : "Pickup started",
    };
  })();
  const lastTransitEdit = (() => {
    if (!transitSim) return null;
    const editedAt =
      transitEditedAt ?? lastEditAtIso(tr.updated_at) ?? null;
    if (!editedAt) return null;
    return {
      atIso: editedAt,
      time: formatTrackingDateTime(editedAt),
      actor: transitEditor,
      action: transitSim.locationLabel?.trim()
        ? `Simulated in transit · ${transitSim.locationLabel.trim()}`
        : "Simulated in transit",
    };
  })();

  const driverRevokeHistory: Record<ManifestJourneyStepKey, ManifestJourneyHistoryLine[]> = {
    assigned: [],
    driver_accepted: [],
    pickup: [],
    loading: [],
    in_transit: [],
    drop_off: [],
    unloading: [],
    delivered: [],
  };
  for (const row of parseTripDriverUpdateNotes(tr.notes)) {
    if (!isDriverStageRevokeUpdate(row.message)) continue;
    if (!Number.isFinite(new Date(row.timestamp).getTime())) continue;
    const key = journeyKeyForDriverFlowStep(row.step);
    if (!key) continue;
    driverRevokeHistory[key].push({
      atIso: row.timestamp,
      time: formatTrackingDateTime(row.timestamp),
      actor: driver,
      action: row.message.trim(),
    });
  }

  const historyByStep: Record<ManifestJourneyStepKey, ManifestJourneyHistoryLine[]> = {
    assigned: sortHistory([
      ...auditHistory.filter((line) => !line.action.startsWith("Driver accepted")),
      ...fallbackAssigned,
      ...simHistory(["pending_acceptance", "assigned"]),
      ...driverRevokeHistory.assigned,
    ]),
    driver_accepted: sortHistory([
      ...auditHistory.filter((line) => line.action.startsWith("Driver accepted")),
      ...(acceptanceEdits.length === 0 ? acceptHistoryExtra : []),
      ...(acceptanceEdits.length === 0 ? simHistory(["assigned"]) : []),
      ...driverRevokeHistory.driver_accepted,
    ]),
    pickup: sortHistory([
      ...(lastPickupEdit ? [lastPickupEdit] : []),
      ...driverRevokeHistory.pickup,
    ]),
    loading: sortHistory(driverRevokeHistory.loading),
    in_transit: sortHistory([
      ...(lastTransitEdit ? [lastTransitEdit] : []),
      ...driverRevokeHistory.in_transit,
    ]),
    drop_off: sortHistory([
      ...simHistory(["at_drop"]),
      ...driverRevokeHistory.drop_off,
    ]),
    unloading: sortHistory(driverRevokeHistory.unloading),
    delivered: sortHistory([
      ...(tr.completed_at
        ? [
            {
              atIso: tr.completed_at,
              time: formatTrackingDateTime(tr.completed_at),
              actor: actorLabel({
                userIds: [
                  tr.status_updated_by,
                  tr.assigned_by_user_id,
                  tripCreatedByUserId,
                ],
                actorNameById: input.actorNameById,
                currentUserId: input.currentUserId,
                staffDisplayName: input.staffDisplayName,
              }),
              action: "Marked delivered",
            },
          ]
        : []),
      ...simHistory(["completed", "delivered", "done"]),
      ...driverRevokeHistory.delivered,
    ]),
  };

  return steps.map((step) => ({
    ...step,
    history: historyByStep[step.stepKey] ?? [],
  }));
}

export function manifestStepIndexForLog(
  stepKey: ManifestJourneyStepKey,
): number {
  const map: Record<ManifestJourneyStepKey, number> = {
    assigned: 0,
    driver_accepted: 1,
    pickup: 2,
    loading: 2,
    in_transit: 3,
    drop_off: 4,
    unloading: 4,
    delivered: 5,
  };
  return map[stepKey];
}

export function manifestSimLogsForStepIndex(
  stepIndex: number,
  simLogs: ManifestSimLogEntry[],
): ManifestSimLogEntry[] {
  const stepStatusMap: Record<number, string[]> = {
    0: ["pending_acceptance", "assigned"],
    1: ["assigned"],
    2: ["in_progress", "picked_up", "pickup"],
    3: ["in_transit"],
    4: ["at_drop"],
    5: ["completed", "delivered", "done"],
  };
  const statuses = stepStatusMap[stepIndex] ?? [];
  return simLogs.filter((e) => statuses.includes(e.status));
}
