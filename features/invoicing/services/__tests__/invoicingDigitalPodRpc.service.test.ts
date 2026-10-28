/**
 * Invoice digital-POD lookup: RPC-first, `document_type === "pod"` only.
 * Missing RPC / non-UUID ids keep the throwing REST fallback.
 */
import { fetchDigitalPodTripIdsForInvoice } from "../invoicing.service";
import { __resetTripDocumentLrPodRpcProbeForTests } from "@/features/trips/services/tripDocumentLrPod.service";

const mockRpc = jest.fn();
const mockFrom = jest.fn();
const restEqTypes: string[] = [];
let restCalls = 0;

jest.mock("@/lib/supabase", () => ({
  supabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

function restOk() {
  return {
    select: () => ({
      in: () => ({
        eq: async (_col: string, value: string) => {
          restEqTypes.push(value);
          return { data: [], error: null };
        },
      }),
    }),
  };
}

const tripA = "11111111-1111-4111-8111-111111111111";
const tripB = "22222222-2222-4222-8222-222222222222";
const tripC = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  jest.clearAllMocks();
  restEqTypes.length = 0;
  restCalls = 0;
  __resetTripDocumentLrPodRpcProbeForTests();
  mockFrom.mockImplementation((table: string) => {
    expect(table).toBe("trip_documents");
    restCalls += 1;
    return restOk();
  });
});

describe("fetchDigitalPodTripIdsForInvoice RPC-first", () => {
  it("empty input makes no RPC or REST call", async () => {
    const found = await fetchDigitalPodTripIdsForInvoice([]);
    expect(found.size).toBe(0);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(restCalls).toBe(0);
  });

  it("counts only document_type pod from the batch RPC", async () => {
    mockRpc.mockResolvedValue({
      data: [
        { trip_id: tripA, document_type: "pod", document_number: "P1" },
        { trip_id: tripB, document_type: "soft_pod", document_number: null },
        { trip_id: tripB, document_type: "pod_soft", document_number: null },
        { trip_id: tripC, document_type: "lr", document_number: "LR1" },
        { trip_id: tripC, document_type: "eway_bill", document_number: "{}" },
      ],
      error: null,
    });

    const found = await fetchDigitalPodTripIdsForInvoice([tripA, tripB, tripC]);

    expect(mockRpc).toHaveBeenCalledWith("get_trip_documents_lr_pod_batch", {
      p_trip_ids: [tripA, tripB, tripC],
    });
    expect(restCalls).toBe(0);
    expect([...found]).toEqual([tripA]);
  });

  it("empty RPC result is an empty set and does not add a REST call", async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });

    const found = await fetchDigitalPodTripIdsForInvoice([tripA]);

    expect(found.size).toBe(0);
    expect(restCalls).toBe(0);
  });

  it("missing RPC falls back to REST with document_type pod only", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function" },
    });

    const found = await fetchDigitalPodTripIdsForInvoice([tripA]);

    expect(found.size).toBe(0);
    expect(restCalls).toBe(1);
    expect(restEqTypes).toEqual(["pod"]);
  });

  it("REST fallback throws the database error", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function" },
    });
    mockFrom.mockImplementation(() => ({
      select: () => ({
        in: () => ({
          eq: async () => ({ data: null, error: { message: "permission denied" } }),
        }),
      }),
    }));

    await expect(fetchDigitalPodTripIdsForInvoice([tripA])).rejects.toThrow(
      "permission denied",
    );
  });

  it("chunks more than 80 UUID ids across sequential RPC batches", async () => {
    const ids = Array.from({ length: 81 }, (_, i) => {
      const n = String(i + 1).padStart(12, "0");
      return `11111111-1111-4111-8111-${n}`;
    });
    mockRpc.mockResolvedValue({ data: [], error: null });

    await fetchDigitalPodTripIdsForInvoice(ids);

    expect(mockRpc).toHaveBeenCalledTimes(2);
    const chunkSizes = mockRpc.mock.calls
      .map((call) => (call[1] as { p_trip_ids: string[] }).p_trip_ids.length)
      .sort((a, b) => b - a);
    expect(chunkSizes).toEqual([80, 1]);
    expect(restCalls).toBe(0);
  });
});
