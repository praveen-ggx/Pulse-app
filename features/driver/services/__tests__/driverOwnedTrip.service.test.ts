import { getDriverOwnedTrip } from "@/features/driver/services/driverOwnedTrip.service";

const mockRpc = jest.fn();
const mockGetUser = jest.fn();
const mockFrom = jest.fn();

function emptyOwnerQuery() {
  const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
  mockFrom.mockReturnValue({
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    is: jest.fn().mockReturnThis(),
    or: jest.fn().mockReturnThis(),
    maybeSingle,
  });
  return maybeSingle;
}

jest.mock("@/lib/supabase", () => ({
  supabase: () => ({
    rpc: mockRpc,
    from: mockFrom,
    auth: { getUser: mockGetUser },
  }),
}));

jest.mock("@/types/trip-views", () => ({
  driverRowToTripRow: (row: { id: string; pickup_location: string | null }) => ({
    id: row.id,
    pickup_area: row.pickup_location ?? "",
  }),
}));

describe("getDriverOwnedTrip", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    emptyOwnerQuery();
  });

  it("calls get_driver_owned_trip with p_trip_id only", async () => {
    mockRpc.mockResolvedValue({
      data: [{ id: "trip-1", pickup_location: "Chennai" }],
      error: null,
    });

    const res = await getDriverOwnedTrip("trip-1");

    expect(mockRpc).toHaveBeenCalledWith("get_driver_owned_trip", { p_trip_id: "trip-1" });
    expect(mockFrom).not.toHaveBeenCalled();
    expect(res.error).toBeNull();
    expect(res.trip).toEqual({ id: "trip-1", pickup_area: "Chennai" });
  });

  it("returns null trip when the RPC and owner fallback both miss", async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });

    const res = await getDriverOwnedTrip("trip-missing");

    expect(res.error).toBeNull();
    expect(res.trip).toBeNull();
  });

  it("loads a Self-Managed tip the RPC cannot see", async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: { id: "self-1", pickup_area: "Salem", owner_user_id: "user-1" },
        error: null,
      }),
    });

    const res = await getDriverOwnedTrip("self-1");

    expect(res.error).toBeNull();
    expect(res.trip).toEqual({
      id: "self-1",
      pickup_area: "Salem",
      owner_user_id: "user-1",
    });
  });

  it("surfaces RPC errors when owner fallback also misses", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "permission denied" } });

    const res = await getDriverOwnedTrip("trip-1");

    expect(res.trip).toBeNull();
    expect(res.error?.message).toBe("permission denied");
  });
});
