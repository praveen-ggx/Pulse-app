import {
  ACTIVE_TRIP_BUSY_MAX_AGE_MS,
  activeTripBusyUpdatedAfterIso,
  isTripActivelyWorking,
  isTripBlockingBusyAssignment,
  isTripStatusTerminal,
} from "../activeTripBusy.util";

describe("activeTripBusy.util", () => {
  const now = Date.parse("2026-11-26T12:00:00.000Z");

  it("treats terminal statuses as free", () => {
    expect(isTripStatusTerminal("completed")).toBe(true);
    expect(isTripStatusTerminal("CANCELLED")).toBe(true);
    expect(isTripStatusTerminal("in_transit")).toBe(false);
  });

  it("does not treat parked assigned/draft as actively working", () => {
    expect(isTripActivelyWorking({ status: "assigned", started_at: null })).toBe(false);
    expect(isTripActivelyWorking({ status: "draft", started_at: null })).toBe(false);
    expect(isTripActivelyWorking({ status: "pending", started_at: null })).toBe(false);
  });

  it("treats in-progress and started trips as actively working", () => {
    expect(isTripActivelyWorking({ status: "in_transit", started_at: null })).toBe(true);
    expect(
      isTripActivelyWorking({
        status: "assigned",
        started_at: "2026-11-26T10:00:00.000Z",
      }),
    ).toBe(true);
  });

  it("blocks a fresh in-progress trip", () => {
    expect(
      isTripBlockingBusyAssignment(
        {
          status: "in_transit",
          updated_at: "2026-11-20T12:00:00.000Z",
          deleted_at: null,
        },
        now,
      ),
    ).toBe(true);
  });

  it("does not block a parked assigned trip (TRP067-style)", () => {
    expect(
      isTripBlockingBusyAssignment(
        {
          status: "assigned",
          started_at: null,
          updated_at: "2026-11-26T10:00:00.000Z",
          deleted_at: null,
        },
        now,
      ),
    ).toBe(false);
  });

  it("does not block a stale non-terminal trip (zombie)", () => {
    expect(
      isTripBlockingBusyAssignment(
        {
          status: "in_transit",
          updated_at: "2026-09-21T12:00:00.000Z",
          deleted_at: null,
        },
        now,
      ),
    ).toBe(false);
  });

  it("does not block soft-deleted trips", () => {
    expect(
      isTripBlockingBusyAssignment(
        {
          status: "in_transit",
          updated_at: "2026-11-25T12:00:00.000Z",
          deleted_at: "2026-11-25T13:00:00.000Z",
        },
        now,
      ),
    ).toBe(false);
  });

  it("exposes a cutoff iso aligned with the max age window", () => {
    expect(activeTripBusyUpdatedAfterIso(now)).toBe(
      new Date(now - ACTIVE_TRIP_BUSY_MAX_AGE_MS).toISOString(),
    );
  });
});
