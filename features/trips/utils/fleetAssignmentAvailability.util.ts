import type { TripRow } from "@/features/trips/services/trips.service";
import {
  ONGOING_TRIP_TERMINAL_STATUSES,
  isTripBlockingBusyAssignment,
  isTripStatusTerminal as isTripStatusTerminalFromBusy,
} from "@/features/trips/utils/activeTripBusy.util";

/** Statuses that free a driver/vehicle for new assignment (aligned with trips.service guards). */
export const TRIP_TERMINAL_STATUSES = new Set<string>(ONGOING_TRIP_TERMINAL_STATUSES);

export type FleetBusyIds = {
  driverIdsOnActiveTrip: string[];
  vehicleIdsOnActiveTrip: string[];
};

export function isTripStatusTerminal(status: string | null | undefined): boolean {
  return isTripStatusTerminalFromBusy(status);
}

export function busyFleetIdsFromTrips(
  trips: readonly (Pick<
    TripRow,
    "id" | "status" | "started_at" | "driver_id" | "vehicle_id" | "updated_at"
  > & { deleted_at?: string | null })[],
  opts?: { excludeTripId?: string | null; nowMs?: number },
): FleetBusyIds {
  const exclude = opts?.excludeTripId?.trim() ?? "";
  const activeTrips = trips.filter((t) => {
    if (exclude && t.id === exclude) return false;
    return isTripBlockingBusyAssignment(t, opts?.nowMs);
  });

  const driverIdsOnActiveTrip = Array.from(
    new Set(
      activeTrips
        .map((t) => t.driver_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );
  const vehicleIdsOnActiveTrip = Array.from(
    new Set(
      activeTrips
        .map((t) => t.vehicle_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );

  return { driverIdsOnActiveTrip, vehicleIdsOnActiveTrip };
}
