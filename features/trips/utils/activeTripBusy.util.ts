/**
 * Busy / single-active-trip guards for Change Driver / assign-by-phone.
 *
 * A trip blocks a phone only when the driver is actually working it
 * (started, or an in-progress status) — not when they are merely parked on
 * `assigned` / `draft` / `pending`. Soft-deleted and stale rows never block.
 *
 * Keep aligned with `driver_has_other_active_trip` / `get_driver_phone_active_trip`.
 */

export const ONGOING_TRIP_TERMINAL_STATUSES = [
  "completed",
  "cancelled",
  "done",
  "delivered",
] as const;

/** Statuses that mean the driver is mid-trip (hard busy). */
export const DRIVER_BUSY_ACTIVE_WORK_STATUSES = [
  "in_progress",
  "in_transit",
  "intransit",
  "transit",
  "picked_up",
  "pickup",
  "at_pickup",
  "at_drop",
  "loading",
  "unloading",
  "dispatched",
  "on_route",
  "going_to_pickup",
  "moving",
  "started",
  "pod_pending",
  "arrived",
  "at_destination",
] as const;

/** Open trips with no write for this long are ignored by busy checks. */
export const ACTIVE_TRIP_BUSY_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export function activeTripBusyUpdatedAfterIso(nowMs: number = Date.now()): string {
  return new Date(nowMs - ACTIVE_TRIP_BUSY_MAX_AGE_MS).toISOString();
}

export function isTripStatusTerminal(status: string | null | undefined): boolean {
  const normalized = String(status ?? "")
    .trim()
    .toLowerCase();
  return (ONGOING_TRIP_TERMINAL_STATUSES as readonly string[]).includes(normalized);
}

/**
 * True when the driver is actually working this trip (not just lined up on it).
 * Parked `assigned` / `draft` / `pending` / `confirmed` do not count.
 */
export function isTripActivelyWorking(trip: {
  status?: string | null;
  started_at?: string | null;
}): boolean {
  if (isTripStatusTerminal(trip.status)) return false;
  if (trip.started_at != null && String(trip.started_at).trim() !== "") {
    return true;
  }
  const status = String(trip.status ?? "")
    .trim()
    .toLowerCase();
  return (DRIVER_BUSY_ACTIVE_WORK_STATUSES as readonly string[]).includes(status);
}

/**
 * Whether a trip row should block assigning the same driver/vehicle/phone elsewhere.
 */
export function isTripBlockingBusyAssignment(
  trip: {
    status?: string | null;
    started_at?: string | null;
    updated_at?: string | null;
    deleted_at?: string | null;
  },
  nowMs: number = Date.now(),
): boolean {
  if (trip.deleted_at != null && String(trip.deleted_at).trim() !== "") {
    return false;
  }
  if (!isTripActivelyWorking(trip)) return false;
  const updatedRaw = trip.updated_at;
  if (updatedRaw == null || String(updatedRaw).trim() === "") {
    // Fail closed when freshness is unknown (legacy / partial rows).
    return true;
  }
  const updatedMs = Date.parse(String(updatedRaw));
  if (Number.isNaN(updatedMs)) return true;
  return nowMs - updatedMs <= ACTIVE_TRIP_BUSY_MAX_AGE_MS;
}
