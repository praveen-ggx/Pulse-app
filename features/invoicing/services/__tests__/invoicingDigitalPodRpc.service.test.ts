/**
 * Invoice digital-POD lookup: RPC-first, `document_type === "pod"` only.
 * REST fallback is missing-function only. Operational RPC errors throw.
 */
import { fetchDigitalPodTripIdsForInvoice } from "../invoicing.service";
import {
  INVOICE_POD_LEGACY_REQUIRED,
  INVOICE_POD_SOFT_COPY_REQUIRED,
} from "@/features/invoicing/utils/invoicePodEnforcement.util";
import { __resetTripDocumentLrPodRpcProbeForTests } from "@/features/trips/services/tripDocumentLrPod.service";

const mockRpc = jest.fn();
const mockFrom = jest.fn();
const restEqTypes: string[] = [];
const restInChunks: string[][] = [];
let restCalls = 0;

jest.mock("@/lib/supabase", () => ({
  supabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

function restOk(data: { trip_id: string }[] = []) {
  return {
    select: () => ({
      in: (_col: string, chunk: string[]) => {
        restInChunks.push([...chunk]);
        return {
          eq: async (_eqCol: string, value: string) => {
            restEqTypes.push(value);
            return { data, error: null };
          },
        };
      },
    }),
  };
}

const tripA = "11111111-1111-4111-8111-111111111111";
const tripB = "22222222-2222-4222-8222-222222222222";
const tripC = "33333333-3333-4333-8333-333333333333";
const legacyId = "trip-preview-1";

beforeEach(() => {
  jest.clearAllMocks();
  restEqTypes.length = 0;
  restInChunks.length = 0;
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

  it("missing RPC PGRST202 falls back to REST with document_type pod only", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function" },
    });

    const found = await fetchDigitalPodTripIdsForInvoice([tripA]);

    expect(found.size).toBe(0);
    expect(restCalls).toBe(1);
    expect(restEqTypes).toEqual(["pod"]);
  });

  it("missing RPC 42883 falls back to REST", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: "42883", message: "function public.get_trip_documents_lr_pod_batch does not exist" },
    });

    await fetchDigitalPodTripIdsForInvoice([tripA]);
    expect(restCalls).toBe(1);
    expect(restEqTypes).toEqual(["pod"]);
  });

  it.each([
    ["permission", { code: "42501", message: "permission denied for function" }],
    ["timeout", { code: "57014", message: "canceling statement due to statement timeout" }],
    ["53300", { code: "53300", message: "remaining connection slots are reserved" }],
  ])("%s RPC error does not fall back to REST", async (_label, error) => {
    mockRpc.mockResolvedValue({ data: null, error });

    await expect(fetchDigitalPodTripIdsForInvoice([tripA])).rejects.toThrow(error.message);
    expect(restCalls).toBe(0);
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

  it("successful RPC still REST-checks non-UUID preview ids", async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    mockFrom.mockImplementation((table: string) => {
      expect(table).toBe("trip_documents");
      restCalls += 1;
      return restOk([{ trip_id: legacyId }]);
    });

    const found = await fetchDigitalPodTripIdsForInvoice([tripA, legacyId]);

    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(restCalls).toBe(1);
    expect(restInChunks).toEqual([[legacyId]]);
    expect(found.has(legacyId)).toBe(true);
    expect(found.has(tripA)).toBe(false);
  });

  it("preserves invoice POD gate messages", () => {
    expect(INVOICE_POD_LEGACY_REQUIRED).toBe("POD is required before invoice creation.");
    expect(INVOICE_POD_SOFT_COPY_REQUIRED).toBe(
      "Digital POD is required for this client before invoicing.",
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
