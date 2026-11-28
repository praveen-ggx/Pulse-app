/**
 * Self tip (independent DRIVER / DCO): confirm must not treat Self tip as
 * "offline tips" fleet workspace lookup.
 */
import { createDriverOfflinePaymentTrip } from "../driverOfflinePaymentTrip.service";

const mockGetLinked = jest.fn();
const mockSyncLinked = jest.fn();
const mockCreateTrip = jest.fn();
const mockUpsertIndie = jest.fn();
const mockIssueIndie = jest.fn();
const mockUpsertDco = jest.fn();
const mockIssueDco = jest.fn();
const mockRememberParty = jest.fn();
const mockGetOrgs = jest.fn();
const mockEnsureIndie = jest.fn();
const mockEnsureDco = jest.fn();
const mockGetMode = jest.fn();
const mockFrom = jest.fn();

const mockCreateLedger = jest.fn();

jest.mock("@/features/drivers/services/drivers.service", () => ({
  getLinkedDriversForCurrentUser: (...args: unknown[]) => mockGetLinked(...args),
  syncLinkedDriverRowsForCurrentUser: (...args: unknown[]) => mockSyncLinked(...args),
  createDriverLedgerEntry: (...args: unknown[]) => mockCreateLedger(...args),
}));

jest.mock("@/features/trips/services/trips.service", () => ({
  createTrip: (...args: unknown[]) => mockCreateTrip(...args),
}));

jest.mock("@/features/driver-indie/services/driverIndieReceivable.service", () => ({
  upsertDriverIndieParty: (...args: unknown[]) => mockUpsertIndie(...args),
  issueDriverIndieReceivable: (...args: unknown[]) => mockIssueIndie(...args),
  driverIndieIssueKey: (tripId: string) => `indie:${tripId}`,
}));

jest.mock("@/features/dco-self/services/dcoSelfReceivable.service", () => ({
  upsertDcoSelfParty: (...args: unknown[]) => mockUpsertDco(...args),
  issueDcoSelfReceivable: (...args: unknown[]) => mockIssueDco(...args),
  dcoSelfIssueKey: (tripId: string) => `dco:${tripId}`,
}));

jest.mock("@/features/drivers/offline/driverOfflineParty", () => ({
  rememberDriverOfflineParty: (...args: unknown[]) => mockRememberParty(...args),
}));

jest.mock("@/features/organization/services/organization.service", () => ({
  ensureDcoWorkspace: (...args: unknown[]) => mockEnsureDco(...args),
  ensureIndieSelfWorkspace: (...args: unknown[]) => mockEnsureIndie(...args),
  getOrganizationsForUser: (...args: unknown[]) => mockGetOrgs(...args),
}));

jest.mock("@/features/driver/services/driverOperatingMode.service", () => ({
  getMyDriverOperatingMode: (...args: unknown[]) => mockGetMode(...args),
}));

jest.mock("@/lib/supabase", () => ({
  supabase: () => ({ from: (...args: unknown[]) => mockFrom(...args) }),
}));

function indieMode() {
  return {
    mode: "DRIVER" as const,
    dcoStatus: "NONE" as const,
    isEmployeeDriver: false,
    hasActiveVehicle: false,
    marketplaceAllowed: false,
  };
}

function dcoMode() {
  return {
    mode: "DCO" as const,
    dcoStatus: "APPROVED" as const,
    isEmployeeDriver: false,
    hasActiveVehicle: true,
    marketplaceAllowed: true,
  };
}

beforeEach(() => {
  mockGetLinked.mockReset();
  mockSyncLinked.mockReset();
  mockCreateLedger.mockReset();
  mockCreateTrip.mockReset();
  mockUpsertIndie.mockReset();
  mockIssueIndie.mockReset();
  mockUpsertDco.mockReset();
  mockIssueDco.mockReset();
  mockRememberParty.mockReset();
  mockGetOrgs.mockReset();
  mockEnsureIndie.mockReset();
  mockEnsureDco.mockReset();
  mockGetMode.mockReset();
  mockFrom.mockReset();
  mockSyncLinked.mockResolvedValue({ error: null, linkedCount: 0 });
  mockRememberParty.mockResolvedValue(undefined);
  mockGetMode.mockResolvedValue({ error: null, mode: indieMode() });
  mockUpsertIndie.mockResolvedValue({
    error: null,
    party: { id: "11111111-1111-4111-8111-111111111111", name: "Muruga", phone: "8345435344" },
  });
  mockIssueIndie.mockResolvedValue({
    error: null,
    receivableId: "rec-1",
    pending: false,
  });
  mockUpsertDco.mockResolvedValue({
    error: null,
    party: { id: "22222222-2222-4222-8222-222222222222", name: "Muruga" },
  });
  mockIssueDco.mockResolvedValue({
    error: null,
    receivableId: "dco-rec",
    pending: false,
  });
  mockCreateTrip.mockResolvedValue({
    error: null,
    trip: { id: "trip-1" },
  });
  mockGetOrgs.mockResolvedValue({ error: null, organizations: [] });
  mockEnsureIndie.mockResolvedValue({ error: null, organization: null });
  mockFrom.mockImplementation(() => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: { id: "payee-1" }, error: null }),
      }),
    }),
  }));
});

const baseInput = {
  userId: "user-1",
  party: { name: "Muruga", phone: "8345435344" },
  yieldAmount: 20000,
  pickup: "Delhi",
  drop: "Hyderabad",
  book: "driver_indie" as const,
};

describe("createDriverOfflinePaymentTrip — Self tip actor", () => {
  it("routes DCO Self tip through dco_self even when caller passes driver_indie", async () => {
    mockGetMode.mockResolvedValue({ error: null, mode: dcoMode() });
    mockEnsureDco.mockResolvedValue({
      error: null,
      organization: { id: "dco-ws", name: "Self", operatingModel: "ASSET_BASED" },
    });

    const result = await createDriverOfflinePaymentTrip({
      ...baseInput,
      driverId: null,
      organizationId: null,
    });

    expect(result.error).toBeNull();
    expect(mockEnsureDco).toHaveBeenCalled();
    expect(mockEnsureIndie).not.toHaveBeenCalled();
    expect(mockCreateTrip).toHaveBeenCalledWith(
      "dco-ws",
      "user-1",
      expect.objectContaining({ operating_mode: "DCO", dco_payee_id: "payee-1" }),
    );
  });

  it("ensures Self-Reported workspace when no drivers row or membership org", async () => {
    mockGetLinked.mockResolvedValue({ error: null, drivers: [] });
    mockGetOrgs.mockResolvedValue({ error: null, organizations: [] });
    mockEnsureIndie.mockResolvedValue({
      error: null,
      organization: { id: "indie-ws", name: "Self-Reported Trip workspace" },
    });

    const result = await createDriverOfflinePaymentTrip({
      ...baseInput,
      driverId: null,
      organizationId: null,
    });

    expect(result.error).toBeNull();
    expect(result.tripId).toBe("trip-1");
    expect(mockEnsureIndie).toHaveBeenCalled();
    expect(mockCreateLedger).not.toHaveBeenCalled();
    expect(mockCreateTrip).toHaveBeenCalledWith(
      "indie-ws",
      "user-1",
      expect.objectContaining({
        driver_id: null,
        operating_mode: "FLEET",
        client_name: "Muruga",
      }),
    );
  });

  it("writes the trip on the Self-Managed workspace, not a fleet roster org", async () => {
    mockGetLinked.mockResolvedValue({
      error: null,
      drivers: [
        {
          id: "fleet-driver",
          organization_id: "fleet-org",
          tracking_only: false,
          left_at: null,
        },
      ],
    });
    mockGetOrgs.mockResolvedValue({
      error: null,
      organizations: [{ id: "fleet-org", name: "Fleet" }],
    });
    mockEnsureIndie.mockResolvedValue({
      error: null,
      organization: { id: "indie-ws", name: "Self-Managed trip workspace" },
    });

    const result = await createDriverOfflinePaymentTrip({
      ...baseInput,
      driverId: "fleet-driver",
      organizationId: "fleet-org",
    });

    expect(result.error).toBeNull();
    expect(mockEnsureIndie).toHaveBeenCalled();
    expect(mockCreateTrip).toHaveBeenCalledWith(
      "indie-ws",
      "user-1",
      expect.objectContaining({ driver_id: null, operating_mode: "FLEET" }),
    );
  });

  it("errors with Self tip copy when workspace cannot be opened", async () => {
    mockGetLinked.mockResolvedValue({ error: null, drivers: [] });
    mockGetOrgs.mockResolvedValue({ error: null, organizations: [] });
    mockEnsureIndie.mockResolvedValue({
      error: new Error("Could not open your Self-Managed trip workspace."),
      organization: null,
    });

    const result = await createDriverOfflinePaymentTrip({
      ...baseInput,
      driverId: null,
      organizationId: null,
    });

    expect(result.tripId).toBeNull();
    expect(result.error?.message).toMatch(/Self-Managed/i);
    expect(result.error?.message).not.toMatch(/offline tips/i);
    expect(mockCreateTrip).not.toHaveBeenCalled();
  });
});
