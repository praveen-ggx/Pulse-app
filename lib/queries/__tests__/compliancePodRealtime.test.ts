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

describe("realtime POD change → Compliance catalog: older event", () => {
  it("an event older than the cached row is not patched, so the catalog is refetched", () => {
    const qc = new QueryClient();
    const newer = { ...base, updated_at: "2026-12-03T10:00:00Z", pod_hard_copy_courier: "BLUEDART" };
    qc.setQueryData(queryKeys.trips.compliance(orgId), [newer]);
    qc.setQueryData(queryKeys.trips.finite(orgId), [newer]);
    applyTripRealtimeEvent(
      qc,
      orgId,
      update({ ...base, pod_hard_copy_courier: "DTDC", updated_at: "2026-12-03T09:34:51Z" }),
    );
    const row = qc.getQueryData<Array<typeof base>>(queryKeys.trips.compliance(orgId))![0];
    expect(row.pod_hard_copy_courier).toBe("BLUEDART"); // newer row kept
    // Older events do not count as a POD change, or (if they do) never skip the refetch.
    for (const call of mockRefresh.mock.calls as unknown as Array<[unknown, string, { catalogPatched: boolean }]>) {
      expect(call[2].catalogPatched).toBe(false);
    }
  });
});

describe("compliancePodRowMatches", () => {
  it("false with no catalog, or when a POD value differs (patch skipped)", () => {
    const qc = new QueryClient();
    expect(compliancePodRowMatches(qc, orgId, "t1", { pod_hard_copy_courier: "DTDC" })).toBe(false);
    qc.setQueryData(queryKeys.trips.compliance(orgId), [base]);
    expect(compliancePodRowMatches(qc, orgId, "t1", { pod_hard_copy_courier: "DTDC" })).toBe(false);
  });

  it("true only when every POD column is in the payload and already in the row", () => {
    const qc = new QueryClient();
    const row = { ...base, pod_hard_copy_courier: "DTDC" };
    qc.setQueryData(queryKeys.trips.compliance(orgId), [row]);
    expect(compliancePodRowMatches(qc, orgId, "t1", { ...row })).toBe(true);
    // A POD column missing from the payload cannot be confirmed: refetch.
    const { pod_hard_copy_received_by: _dropped, ...partial } = row;
    expect(compliancePodRowMatches(qc, orgId, "t1", partial)).toBe(false);
  });

  it("false while the catalog is mid-download (its older result would overwrite the patch)", async () => {
    const qc = new QueryClient();
    const row = { ...base, pod_hard_copy_courier: "DTDC" };
    qc.setQueryData(queryKeys.trips.compliance(orgId), [row]);
    let release!: () => void;
    const fetching = qc.fetchQuery({
      queryKey: queryKeys.trips.compliance(orgId),
      queryFn: () => new Promise<unknown[]>((resolve) => (release = () => resolve([row]))),
    });
    expect(compliancePodRowMatches(qc, orgId, "t1", { ...row })).toBe(false);
    release();
    await fetching;
    expect(compliancePodRowMatches(qc, orgId, "t1", { ...row })).toBe(true);
  });
});
