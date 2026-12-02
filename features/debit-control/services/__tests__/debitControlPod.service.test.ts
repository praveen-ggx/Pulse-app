type SavedRow = {
  event_type: string;
  idempotency_key: string;
  payload: Record<string, unknown> & {
    total_client_value?: number;
    total_vendor_value?: number;
    remarks?: string | null;
    action?: string;
  };
};

const mockInsert = jest.fn();
const mockUpdate = jest.fn();
const mockUpsertRpc = jest.fn();
let mockUpdatedRows: Array<{ id: string }> = [];
let mockInsertError: { code: string; message: string } | null = null;
let mockRpcError: { code: string; message: string } | null = null;
let mockDraftSelectData: Array<{ trip_id: string; payload: unknown; created_at: string }> = [];

jest.mock("@/lib/supabase", () => ({
  supabase: () => ({
    from: () => ({
      insert: (row: unknown) => {
        mockInsert(row);
        return Promise.resolve({ error: mockInsertError });
      },
      select: () => ({
        in: () => ({
          eq: () => Promise.resolve({ data: mockDraftSelectData, error: null }),
        }),
      }),
      update: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              select: () => {
                mockUpdate();
                return Promise.resolve({ data: mockUpdatedRows, error: null });
              },
            }),
          }),
        }),
      }),
    }),
    rpc: jest.fn(async (name: string, params: Record<string, unknown>) => {
      if (name === "upsert_trip_workflow_event") {
        if (mockRpcError) return { data: null, error: mockRpcError };
        mockUpsertRpc({
          event_type: params.p_event_type,
          idempotency_key: params.p_idempotency_key,
          payload: params.p_payload,
        });
        return { data: {}, error: null };
      }
      return { data: null, error: null };
    }),
  }),
}));

jest.mock("@/features/trips/services/tripDocumentLrPod.service", () => {
  const actual = jest.requireActual("@/features/trips/services/tripDocumentLrPod.service");
  return {
    ...actual,
    markTripHardCopyPodReceived: jest.fn(async () => ({ error: null, alreadyReceived: false })),
  };
});

import {
  savePodValidationDraft,
  validateDebitControlPods,
} from "@/features/debit-control/services/debitControlPod.service";
import {
  EMPTY_CHARGE_LINES,
  POD_CHARGES_CHANGED_EVENT,
} from "@/features/debit-control/utils/debitControlPod.model";

const saved = (): SavedRow[] => mockUpsertRpc.mock.calls.map((call) => call[0] as SavedRow);

const draftInput = (overrides: Record<string, unknown> = {}) => ({
  orgId: "org-1",
  actorId: "user-1",
  trips: [
    {
      tripId: "trip-a",
      remarks: "again",
      clientInvoiceNumber: null,
      noDebit: false,
      client: EMPTY_CHARGE_LINES,
      vendor: EMPTY_CHARGE_LINES,
      ...overrides,
    },
  ],
});

describe("validateDebitControlPods", () => {
  beforeEach(() => {
    mockInsert.mockClear();
    mockUpdate.mockClear();
    mockUpsertRpc.mockClear();
    mockUpdatedRows = [];
    mockInsertError = null;
    mockRpcError = null;
    mockDraftSelectData = [];
  });

  it("saves a repeat draft through the server upsert, never by direct table writes", async () => {
    const first = await savePodValidationDraft(draftInput({ client: { ...EMPTY_CHARGE_LINES, loading: 40 } }));
    const second = await savePodValidationDraft(draftInput({ client: { ...EMPTY_CHARGE_LINES, loading: 90 } }));
    expect(first.error).toBeNull();
    expect(second.error).toBeNull();
    const drafts = saved().filter((row) => row.event_type === "pod.debit_control_draft");
    expect(drafts).toHaveLength(2);
    expect(drafts.every((row) => row.idempotency_key === "trip-a:pod.debit_control_draft")).toBe(true);
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("stores the same validation event once per trip, deducting vendor exceptions from the vendor total", async () => {
    const result = await validateDebitControlPods({
      orgId: "org-1",
      actorId: "user-1",
      trips: [
        {
          tripId: "trip-a",
          remarks: "Checked docket",
          clientInvoiceNumber: "INV-9",
          client: { ...EMPTY_CHARGE_LINES, cost: 1000, loading: 50, delay: 80 },
          vendor: { ...EMPTY_CHARGE_LINES, cost: 700, damage: 20 },
        },
        {
          tripId: "trip-b",
          remarks: "",
          clientInvoiceNumber: null,
          client: { ...EMPTY_CHARGE_LINES, cost: 400 },
          vendor: { ...EMPTY_CHARGE_LINES, cost: 300 },
        },
      ],
    });

    expect(result.error).toBeNull();
    expect(result.updatedIds).toEqual(["trip-a", "trip-b"]);
    const validated = saved().filter((row) => row.event_type === "pod.debit_control_validated");
    expect(validated).toHaveLength(2);
    const first = validated[0]!;
    expect(first.idempotency_key).toBe("trip-a:pod.debit_control_validated");
    expect(first.payload.total_client_value).toBe(970);
    expect(first.payload.total_vendor_value).toBe(680);
    expect(first.payload.remarks).toBe("Checked docket");
  });

  it("saves charge drafts without marking the trip validated", async () => {
    const result = await savePodValidationDraft(draftInput({ remarks: "", client: { ...EMPTY_CHARGE_LINES, loading: 40 }, vendor: { ...EMPTY_CHARGE_LINES, loading: 40 } }));

    expect(result.error).toBeNull();
    expect(result.updatedIds).toEqual(["trip-a"]);
    const row = saved().at(-1)!;
    expect(row.event_type).toBe("pod.debit_control_draft");
    expect(row.idempotency_key).toBe("trip-a:pod.debit_control_draft");
    expect(saved().some((r) => r.event_type === "pod.debit_control_validated")).toBe(false);
  });

  it("appends a charge-change event when later saves clear or update charges", async () => {
    mockDraftSelectData = [
      {
        trip_id: "trip-a",
        created_at: "2026-10-25T10:00:00.000Z",
        payload: {
          client: { ...EMPTY_CHARGE_LINES, delay: 200 },
          vendor: { ...EMPTY_CHARGE_LINES },
          no_debit: false,
        },
      },
    ];
    const result = await savePodValidationDraft({
      orgId: "org-1",
      actorId: "user-2",
      trips: [
        {
          tripId: "trip-a",
          remarks: "No debit",
          clientInvoiceNumber: null,
          noDebit: true,
          client: EMPTY_CHARGE_LINES,
          vendor: EMPTY_CHARGE_LINES,
        },
      ],
    });
    expect(result.error).toBeNull();
    const changed = saved().find((row) => row.event_type === POD_CHARGES_CHANGED_EVENT);
    expect(changed?.payload?.action).toBe("removed");
    expect(changed?.idempotency_key.startsWith("trip-a:pod.debit_control_charges_changed:")).toBe(true);
  });

  it("reports a failure when the server refuses the save (e.g. another org)", async () => {
    mockRpcError = { code: "42501", message: "unauthorized" };
    const result = await savePodValidationDraft(draftInput());
    expect(result.error).not.toBeNull();
    expect(result.updatedIds ?? []).not.toContain("trip-a");
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("before the server function is deployed, never reports a save that did not happen", async () => {
    // Old prod bug: update hits 0 rows (RLS), insert hits 23505, retry hits 0 rows -> "saved".
    mockRpcError = { code: "PGRST202", message: "Could not find the function" };
    mockUpdatedRows = [];
    mockInsertError = { code: "23505", message: "duplicate key value" };
    const result = await savePodValidationDraft(draftInput());
    expect(mockUpdate).toHaveBeenCalledTimes(2);
    expect(result.error).not.toBeNull();
  });
});
