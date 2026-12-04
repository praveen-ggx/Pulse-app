/**
 * A realtime POD change on one trip must not re-download the whole Compliance
 * trip catalog on every open screen when the row was already patched in place
 * (prod 3 Dec 15:04 IST: 6 screens re-read ~7 catalog pages each at once).
 */
import { QueryClient } from "@tanstack/react-query";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { queryKeys } from "@/lib/queryKeys";
import { applyTripRealtimeEvent, compliancePodRowMatches } from "@/lib/queries/useRealtimeInvalidation";

const mockRefresh = jest.fn(async () => undefined);
jest.mock("@/lib/queries/invalidateHardCopyPodCaches", () => ({
  refreshCompliancePodForTrip: (...args: unknown[]) => mockRefresh(...(args as [])),
}));
jest.mock("@/features/finance/services/finance.service", () => ({
  toLedgerRow: (row: Record<string, unknown>) => row,
  getTripLedgerEmbed: async () => ({ error: null, embed: null }),
}));
jest.mock("@/lib/realtimeRegistry", () => ({ subscribeSharedPostgresChanges: jest.fn() }));
jest.mock("@/lib/cache/cacheMetadataStore", () => ({ clearDomainCacheMeta: jest.fn(() => Promise.resolve()) }));

const orgId = "org-1";
const base = {
  id: "t1",
  organization_id: orgId,
  status: "delivered",
  updated_at: "2026-12-03T09:00:00Z",
  pod_received_at: null as string | null,
  pod_hard_copy_courier: null as string | null,
  pod_hard_copy_awb_number: null as string | null,
  pod_hard_copy_received_by: null as string | null,
};

function update(next: Record<string, unknown>): RealtimePostgresChangesPayload<Record<string, unknown>> {
  return {
    eventType: "UPDATE",
    new: next,
    old: { id: next.id },
    schema: "public",
    table: "trips",
    commit_timestamp: "2026-12-03T09:34:51Z",
    errors: [],
  } as unknown as RealtimePostgresChangesPayload<Record<string, unknown>>;
}

beforeEach(() => mockRefresh.mockClear());

describe("realtime POD change → Compliance catalog", () => {
  it("patches the catalog row in place and tells the refresh to keep the catalog", () => {
    const qc = new QueryClient();
    qc.setQueryData(queryKeys.trips.compliance(orgId), [base, { ...base, id: "t2" }]);
    applyTripRealtimeEvent(
      qc,
      orgId,
      update({ ...base, pod_hard_copy_courier: "DTDC", pod_hard_copy_awb_number: "AWB1", updated_at: "2026-12-03T09:34:51Z" }),
    );
    const row = qc.getQueryData<Array<typeof base>>(queryKeys.trips.compliance(orgId))![0];
    expect(row.pod_hard_copy_courier).toBe("DTDC");
    expect(mockRefresh).toHaveBeenCalledWith(qc, "t1", { catalogPatched: true });
  });

  it("asks for a catalog refetch when the trip is not in the catalog", () => {
    const qc = new QueryClient();
    qc.setQueryData(queryKeys.trips.compliance(orgId), [{ ...base, id: "t2" }]);
    qc.setQueryData(queryKeys.trips.finite(orgId), [base]);
    applyTripRealtimeEvent(
      qc,
      orgId,
      update({ ...base, pod_received_at: "2026-12-03T09:34:00Z", updated_at: "2026-12-03T09:34:51Z" }),
    );
    expect(mockRefresh).toHaveBeenCalledWith(qc, "t1", { catalogPatched: false });
  });
});

describe("compliancePodRowMatches", () => {
  it("false with no catalog, or when a POD value differs (patch skipped)", () => {
    const qc = new QueryClient();
    expect(compliancePodRowMatches(qc, orgId, "t1", { pod_hard_copy_courier: "DTDC" })).toBe(false);
    qc.setQueryData(queryKeys.trips.compliance(orgId), [base]);
    expect(compliancePodRowMatches(qc, orgId, "t1", { pod_hard_copy_courier: "DTDC" })).toBe(false);
  });

  it("true when every incoming POD value is already in the row (null and missing treated alike)", () => {
    const qc = new QueryClient();
    qc.setQueryData(queryKeys.trips.compliance(orgId), [{ ...base, pod_hard_copy_courier: "DTDC" }]);
    expect(
      compliancePodRowMatches(qc, orgId, "t1", { pod_hard_copy_courier: "DTDC", pod_received_at: null }),
    ).toBe(true);
  });
});
