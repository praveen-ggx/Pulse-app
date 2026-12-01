/**
 * Supplier label + truck type for Compliance list cards: one
 * `get_compliance_list_trip_facts` call for the trips on screen that are not
 * already resolved (the RPC resolves partner trucks and authorizes every trip
 * server-side).
 */
import { useAuth } from "@/contexts/AuthContext";
import {
  buildComplianceListTripFacts,
  fetchComplianceListTripFacts,
  type ComplianceListTripFactRow,
  type ComplianceListTripFacts,
} from "@/features/tripCompliance/services/complianceListFacts.service";
import type { ComplianceTripSummary } from "@/features/tripCompliance/tripCompliance.types";
import { STALE } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

export type { ComplianceListTripFacts };

/** Short, stable key for a trip set (+ the vehicle/supplier ids the RPC reads). */
function hashSignature(signature: string): string {
  let h = 5381;
  for (let i = 0; i < signature.length; i++) h = ((h * 33) ^ signature.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function factCacheKey(summary: ComplianceTripSummary): string {
  return [summary.trip.id, summary.trip.vehicle_id ?? "", summary.trip.supplier_id ?? ""].join(":");
}

type FactCache = Record<string, ComplianceListTripFactRow>;

const EMPTY_FACT_CACHE: FactCache = {};

export function useComplianceListTripFacts(
  summaries: ComplianceTripSummary[],
  viewerOrgId: string,
): ComplianceListTripFacts {
  const { sessionAttached, user } = useAuth();
  const queryClient = useQueryClient();
  const cacheKey = queryKeys.tripCompliance.listFacts(viewerOrgId, `cache:${user?.uid ?? ""}`);

  const cached = useQuery({
    queryKey: cacheKey,
    queryFn: () => EMPTY_FACT_CACHE,
    enabled: false,
    initialData: EMPTY_FACT_CACHE,
    staleTime: Infinity,
  }).data;

  const { missing, signature } = useMemo(() => {
    const pending = summaries.filter((summary) => cached[factCacheKey(summary)] == null);
    const parts = pending.map((summary) => factCacheKey(summary)).sort();
    return {
      missing: pending,
      signature: parts.length === 0 ? "none" : `${parts.length}-${hashSignature(parts.join("|"))}`,
    };
  }, [cached, summaries]);

  const factsQuery = useQuery({
    queryKey: queryKeys.tripCompliance.listFacts(viewerOrgId, signature),
    queryFn: async () => {
      const tripIds = missing.map((summary) => summary.trip.id);
      const rows = await fetchComplianceListTripFacts(viewerOrgId, tripIds);
      const byTripId = new Map(missing.map((summary) => [summary.trip.id, summary]));
      queryClient.setQueryData<FactCache>(cacheKey, (prev) => {
        const next: FactCache = { ...(prev ?? {}) };
        for (const row of rows) {
          const summary = byTripId.get(row.trip_id);
          if (summary) next[factCacheKey(summary)] = row;
        }
        return next;
      });
      return rows;
    },
    // The RPC is authenticated-only; without a user JWT it fails 42501 as anon.
    // Only ids not already resolved for this viewer are sent. A longer list
    // (first paint, then the rest of the stage) must not repeat the first batch.
    enabled: sessionAttached && Boolean(viewerOrgId) && missing.length > 0,
    placeholderData: keepPreviousData,
    staleTime: STALE.frequent,
    // A failed batch must not double the load (5xx / timeouts during an incident).
    retry: false,
  });

  return useMemo(() => {
    if (!sessionAttached || !viewerOrgId || summaries.length === 0) {
      return { truckTypeByVehicleId: {}, supplierNameByTripId: {} };
    }
    const rows = summaries.flatMap((summary) => {
      const row = cached[factCacheKey(summary)];
      return row ? [row] : [];
    });
    if (rows.length === 0) return { truckTypeByVehicleId: {}, supplierNameByTripId: {} };
    return buildComplianceListTripFacts(summaries, rows);
  }, [cached, factsQuery.data, sessionAttached, summaries, viewerOrgId]);
}
