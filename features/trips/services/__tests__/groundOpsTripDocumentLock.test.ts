/**
 * Ground Ops Trip detail / hub LR edit read the database's own document lock,
 * because "advance processed" (a compliance_advance ledger row) is not loaded
 * there. Prod 4 Dec 15:49 IST: a Ground Ops user saw Delete on a memo, tapped
 * it 3 times and the trip_documents guard refused each time.
 */
const mockRpc = jest.fn();
jest.mock("@/lib/supabase", () => ({
  supabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

import { fetchGroundOpsTripDocumentLock } from "@/features/trips/services/tripDocuments.service";
import {
  groundOpsDocumentLockLabel,
  groundOpsDocumentLockReason,
} from "@/features/tripCompliance/utils/groundOpsDocumentLock.util";

beforeEach(() => mockRpc.mockReset());

describe("fetchGroundOpsTripDocumentLock", () => {
  it.each([
    ["advance processed", "advance_processed"],
    ["advance approved", "advance_approved"],
    ["compliance approved", "compliance_verified"],
    ["trip is in transit", "in_transit"],
  ])("maps the server reason %p", async (server, expected) => {
    mockRpc.mockResolvedValue({ data: server, error: null });
    await expect(fetchGroundOpsTripDocumentLock("trip-1")).resolves.toEqual({ error: null, reason: expected });
    expect(mockRpc).toHaveBeenCalledWith("ground_ops_trip_document_lock_reason", {
      p_trip_id: "trip-1",
      p_document_status: "",
    });
  });

  it("returns no lock when the server says the documents are open (or the user is not Ground Ops)", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await expect(fetchGroundOpsTripDocumentLock("trip-1")).resolves.toEqual({ error: null, reason: null });
  });

  it("an unknown server reason still counts as locked (the guard would refuse)", async () => {
    mockRpc.mockResolvedValue({ data: "something new", error: null });
    const { reason } = await fetchGroundOpsTripDocumentLock("trip-1");
    expect(reason).not.toBeNull();
  });

  it("passes errors through and skips the call for an empty trip id", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const result = await fetchGroundOpsTripDocumentLock("trip-1");
    expect(result.reason).toBeNull();
    expect(result.error?.message).toBe("boom");
    mockRpc.mockClear();
    await expect(fetchGroundOpsTripDocumentLock("  ")).resolves.toEqual({ error: null, reason: null });
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe("Trip detail lock with the server's advance flag", () => {
  const loadingTrip = { status: "loading" };

  it("a loading trip with an advance processed is locked (Delete / Add hidden)", () => {
    const reason = groundOpsDocumentLockReason({ trip: loadingTrip, advancePosted: true });
    expect(reason).toBe("advance_processed");
    expect(groundOpsDocumentLockLabel(reason!)).toBe("Locked: advance processed");
  });

  it("without the advance flag the same trip stays open (the old Trip detail behaviour)", () => {
    expect(groundOpsDocumentLockReason({ trip: loadingTrip })).toBeNull();
  });

  it("a rejected file and the user's own recent upload stay open even after the advance", () => {
    expect(groundOpsDocumentLockReason({ trip: loadingTrip, advancePosted: true, documentStatus: "rejected" })).toBeNull();
    expect(groundOpsDocumentLockReason({ trip: loadingTrip, advancePosted: true, ownRecentUpload: true })).toBeNull();
  });
});
