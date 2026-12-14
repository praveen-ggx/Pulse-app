/**
 * Goals save is compare-and-set: it writes only if the server row still has
 * the updated_at this device loaded, so one browser cannot silently wipe
 * another browser's newer save.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  DEFAULT_NETWORK_GOALS_STORE,
  loadNetworkGoalsSnapshot,
  saveNetworkGoalsStore,
  setClientTargetForMonths,
} from "@/features/network/services/networkGoalsStorage.service";

type Row = { org_id: string; store: unknown; updated_at: string } | null;

let serverRow: Row = null;
let failNextWith: { code?: string; message: string } | null = null;
const calls: string[] = [];

function mockTable() {
  return {
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: serverRow ? { store: serverRow.store, updated_at: serverRow.updated_at } : null,
          error: null,
        }),
      }),
    }),
    insert: async (row: NonNullable<Row>) => {
      calls.push("insert");
      if (failNextWith) {
        const error = failNextWith;
        failNextWith = null;
        return { error };
      }
      if (serverRow) return { error: { code: "23505", message: "duplicate key" } };
      serverRow = { org_id: row.org_id, store: row.store, updated_at: row.updated_at };
      return { error: null };
    },
    update: (patch: { store: unknown; updated_at: string }) => ({
      eq: () => ({
        eq: (_col: string, base: string) => ({
          select: async () => {
            calls.push("update");
            if (failNextWith) {
              const error = failNextWith;
              failNextWith = null;
              return { data: null, error };
            }
            if (!serverRow || serverRow.updated_at !== base) return { data: [], error: null };
            serverRow = { ...serverRow, store: patch.store, updated_at: patch.updated_at };
            return { data: [{ updated_at: patch.updated_at }], error: null };
          },
        }),
      }),
    }),
    upsert: async () => ({ error: null }),
  };
}

jest.mock("@/lib/supabase", () => ({
  supabase: () => ({
    from: () => mockTable(),
    auth: { getSession: async () => ({ data: { session: { user: { id: "user-1" } } } }) },
  }),
}));

const ORG = "org-1";
const withTarget = (amount: number) =>
  setClientTargetForMonths({ ...DEFAULT_NETWORK_GOALS_STORE }, "c1", null, ["2026-12"], {
    revenueInr: amount,
    tripCount: 0,
  });

beforeEach(() => {
  serverRow = null;
  failNextWith = null;
  calls.length = 0;
});

describe("saveNetworkGoalsStore compare-and-set", () => {
  it("first save inserts the row and returns its updated_at as the next base", async () => {
    const res = await saveNetworkGoalsStore(ORG, withTarget(100), { baseUpdatedAt: null });
    expect(res.ok).toBe(true);
    expect(calls).toEqual(["insert"]);
    expect(res.baseUpdatedAt).toBe(serverRow?.updated_at);
  });

  it("second save from the same device updates using the returned base", async () => {
    const first = await saveNetworkGoalsStore(ORG, withTarget(100), { baseUpdatedAt: null });
    await new Promise((r) => setTimeout(r, 2));
    const second = await saveNetworkGoalsStore(ORG, withTarget(200), {
      baseUpdatedAt: first.baseUpdatedAt,
    });
    expect(second.ok).toBe(true);
    const snap = await loadNetworkGoalsSnapshot(ORG);
    expect(snap.store.months["2026-12"]?.clients.c1?.revenueInr).toBe(200);
  });

  it("a stale device gets a conflict with the latest goals and writes nothing", async () => {
    const deviceA = await loadNetworkGoalsSnapshot(ORG); // no row yet
    const deviceB = await loadNetworkGoalsSnapshot(ORG);
    const savedA = await saveNetworkGoalsStore(ORG, withTarget(300), {
      baseUpdatedAt: deviceA.baseUpdatedAt,
    });
    expect(savedA.ok).toBe(true);

    // B still holds the old base (null) → insert hits the existing row.
    const savedB = await saveNetworkGoalsStore(ORG, withTarget(999), {
      baseUpdatedAt: deviceB.baseUpdatedAt,
    });
    expect(savedB.ok).toBe(false);
    if (savedB.ok) return;
    expect(savedB.reason).toBe("conflict");
    expect(savedB.store.months["2026-12"]?.clients.c1?.revenueInr).toBe(300);
    expect(savedB.baseUpdatedAt).toBe(serverRow?.updated_at);

    // A saves again with its base; then B (old base) tries an update → conflict.
    await new Promise((r) => setTimeout(r, 2));
    const savedA2 = await saveNetworkGoalsStore(ORG, withTarget(400), {
      baseUpdatedAt: savedA.baseUpdatedAt,
    });
    expect(savedA2.ok).toBe(true);
    const staleUpdate = await saveNetworkGoalsStore(ORG, withTarget(1), {
      baseUpdatedAt: savedA.baseUpdatedAt,
    });
    expect(staleUpdate.ok).toBe(false);
    if (!staleUpdate.ok) expect(staleUpdate.reason).toBe("conflict");
    const snap = await loadNetworkGoalsSnapshot(ORG);
    expect(snap.store.months["2026-12"]?.clients.c1?.revenueInr).toBe(400);
  });

  it("a server error is reported (not swallowed) and keeps the caller's base", async () => {
    failNextWith = { code: "42501", message: "permission denied" };
    const res = await saveNetworkGoalsStore(ORG, withTarget(100), { baseUpdatedAt: null });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason).toBe("error");
    expect(res.error).toMatch(/permission denied/);
    expect(res.baseUpdatedAt).toBeNull();
    expect(serverRow).toBeNull();
  });

  it("first device with local goals seeds the server; a later device's local copy never overwrites it", async () => {
    const getItem = AsyncStorage.getItem as jest.Mock;
    getItem.mockResolvedValueOnce(JSON.stringify(withTarget(111)));
    const first = await loadNetworkGoalsSnapshot(ORG);
    expect(calls).toEqual(["insert"]);
    expect(first.baseUpdatedAt).toBe(serverRow?.updated_at);

    getItem.mockResolvedValueOnce(JSON.stringify(withTarget(222)));
    const second = await loadNetworkGoalsSnapshot(ORG);
    expect(calls).toEqual(["insert"]);
    expect(second.store.months["2026-12"]?.clients.c1?.revenueInr).toBe(111);
  });
});
