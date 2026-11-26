/**
 * Posted compliance payments read partner-org logos through the shared,
 * per-user partner-display cache (getLinkedOrgProfilesBatch), never through
 * their own uncached get_connection_partner_display_batch RPC.
 */
const mockRpc = jest.fn();
const mockGetLinkedOrgProfilesBatch = jest.fn();

type Rows = Record<string, unknown>[];
const mockTables: Record<string, Rows> = {};

function mockBuilder(table: string) {
  const result = { data: mockTables[table] ?? [], error: null };
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit", "in", "or"]) chain[m] = () => chain;
  chain.then = (resolve: (v: typeof result) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return chain;
}

jest.mock("@/lib/supabase", () => ({
  supabase: () => ({ from: (table: string) => mockBuilder(table), rpc: mockRpc }),
}));
jest.mock("@/features/clients/services/clients.service", () => ({
  getLinkedOrgProfilesBatch: (ids: string[]) => mockGetLinkedOrgProfilesBatch(ids),
}));

import { listPostedCompliancePayments } from "@/features/tripCompliance/services/tripComplianceRead.service";

beforeEach(() => {
  mockRpc.mockReset();
  mockGetLinkedOrgProfilesBatch.mockReset();
  mockTables.transactions = [
    { id: "tx1", trip_id: "t1", amount_out: 500, transaction_date: "2026-11-20", created_at: "2026-11-20T10:00:00Z", party_name: "Sup A" },
    { id: "tx2", trip_id: null, amount_out: 300, transaction_date: "2026-11-19", created_at: "2026-11-19T10:00:00Z", party_name: "Sup B", contact_id: "s2", contact_type: "supplier" },
  ];
  mockTables.trips = [{ id: "t1", trip_operational_code: "TRP-1", supplier_id: "s1" }];
  mockTables.suppliers = [
    { id: "s1", avatar_url: " https://a/s1.png ", avatar_seed: "seed-s1", linked_organization_id: "org-1" },
    { id: "s2", avatar_url: null, avatar_seed: null, linked_organization_id: "org-2" },
  ];
});

describe("posted compliance payments: partner org logos", () => {
  it("uses the shared cache and never calls the partner-display RPC directly", async () => {
    mockGetLinkedOrgProfilesBatch.mockResolvedValue({
      "org-1": { organizationName: "Org 1", contactPerson: "", phone: "", logoUrl: " https://l/1.png ", orgAvatarSeed: "o1" },
      "org-2": { organizationName: "Org 2", contactPerson: "", phone: "", ownerAvatarUrl: "https://l/2.png", avatarSeed: "a2" },
    });
    const res = await listPostedCompliancePayments({ organizationId: "org-x", category: "compliance_advance" });

    expect(res.error).toBeNull();
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockGetLinkedOrgProfilesBatch).toHaveBeenCalledTimes(1);
    expect([...mockGetLinkedOrgProfilesBatch.mock.calls[0][0]].sort()).toEqual(["org-1", "org-2"]);

    const byId = Object.fromEntries(res.payments.map((p) => [p.id, p]));
    expect(byId.tx1).toMatchObject({
      tripLabel: "TRP-1",
      supplierAvatarUrl: "https://a/s1.png",
      supplierAvatarSeed: "seed-s1",
      supplierOrganizationImageUrl: "https://l/1.png",
      supplierOrganizationAvatarSeed: "o1",
    });
    // logoUrl > avatarUrl > ownerAvatarUrl; avatarSeed > orgAvatarSeed (same as before).
    expect(byId.tx2).toMatchObject({ supplierOrganizationImageUrl: "https://l/2.png", supplierOrganizationAvatarSeed: "a2" });
  });

  it("leaves logos empty (no throw) when the cache returns nothing", async () => {
    mockGetLinkedOrgProfilesBatch.mockResolvedValue({});
    const res = await listPostedCompliancePayments({ organizationId: "org-x", category: "compliance_balance" });
    expect(res.error).toBeNull();
    expect(mockRpc).not.toHaveBeenCalled();
    expect(res.payments.every((p) => p.supplierOrganizationImageUrl === "" && p.supplierOrganizationAvatarSeed === "")).toBe(true);
  });

  it("skips the partner lookup when no supplier is linked to an org", async () => {
    mockTables.suppliers = [{ id: "s1", avatar_url: null, avatar_seed: null, linked_organization_id: null }];
    mockTables.transactions = mockTables.transactions.slice(0, 1);
    mockGetLinkedOrgProfilesBatch.mockResolvedValue({});
    await listPostedCompliancePayments({ organizationId: "org-x", category: "compliance_advance" });
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockGetLinkedOrgProfilesBatch).not.toHaveBeenCalled();
  });
});
