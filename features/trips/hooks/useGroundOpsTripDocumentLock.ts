import {
  fetchGroundOpsTripDocumentLock,
  type GroundOpsServerLockReason,
} from "@/features/trips/services/tripDocuments.service";
import { queryKeys } from "@/lib/queryKeys";
import { useQuery } from "@tanstack/react-query";

/**
 * The database's Ground Ops document lock for a trip, for Ground Ops users only
 * (pass null otherwise: no request). Undefined while loading or on error, so
 * callers fall back to the trip-field rule and the server guard still applies.
 */
export function useGroundOpsTripDocumentLock(
  tripId: string | null | undefined,
): GroundOpsServerLockReason | null | undefined {
  const id = (tripId ?? "").trim();
  const query = useQuery({
    queryKey: queryKeys.trips.groundOpsDocumentLock(id),
    enabled: id.length > 0,
    // An advance can be posted while the trip is open; re-check on every open.
    staleTime: 30_000,
    refetchOnMount: "always",
    queryFn: async () => {
      const { error, reason } = await fetchGroundOpsTripDocumentLock(id);
      if (error) throw error;
      return reason;
    },
  });
  return query.data;
}
