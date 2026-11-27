import {
  LOADING_CHANNEL_KEY,
  formatDwellLabel,
  humanizeYardRemark,
  formatOpsReportStamp,
  hoursBetween,
  isLoadingYardStatus,
  loadingDwellStartedAt,
  loadingWatchToBriefing,
  missingLoadingFields,
  parseOpsBriefing,
  pickTripRemarks,
  sampleLoadingWatch,
  tripRefLabel,
} from "@/features/chat/utils/opsBriefing.util";
import { sampleDailySalesReport } from "@/features/chat/utils/dailySalesReport.util";

describe("opsBriefing.util", () => {
  it("parses a sales report as an ops briefing", () => {
    const briefing = parseOpsBriefing(
      sampleDailySalesReport("2026-11-28") as unknown as Record<string, unknown>,
    );
    expect(briefing?.channelKey).toBe("daily-sales");
    expect(briefing?.sales?.grand.trips).toBeGreaterThan(0);
    expect(briefing?.fileName).toContain("2026-11-28");
    expect(briefing?.systemLine).toBe("Sales file updated");
    expect(briefing?.dateLabel).toContain("28 Nov 2026");
    expect(briefing?.dateLabel).toContain("IST");
  });

  it("stamps the report day in IST with the build clock", () => {
    expect(
      formatOpsReportStamp("2026-11-28", new Date("2026-11-28T03:04:00+05:30")),
    ).toBe("28 Nov 2026 · 3:04 AM IST");
  });

  it("turns machine trip notes into a yard remark", () => {
    expect(
      humanizeYardRemark(
        "[BISIM|in_progress]2026-10-24T07:21:09.940Z||[Sivakozhunthu|assigned]",
      ),
    ).toBe("Sivakozhunthu · assigned · 24 Oct");
    expect(humanizeYardRemark("Labour shortage at plant")).toBe(
      "Labour shortage at plant",
    );
  });

  it("parses a loading watch list", () => {
    const briefing = loadingWatchToBriefing(sampleLoadingWatch("2026-11-28"), true);
    expect(briefing.channelKey).toBe(LOADING_CHANNEL_KEY);
    expect(briefing.watch).toHaveLength(3);
    expect(briefing.sample).toBe(true);
    expect(briefing.kpis[0]?.tone).toBe("alert");
  });

  it("picks remarks and trip refs", () => {
    expect(
      pickTripRemarks({ notes: "  wait  ", finance_flag_note: "flag" }),
    ).toBe("wait");
    expect(tripRefLabel({ trip_operational_code: "GX-1", trip_number: "9" })).toBe(
      "GX-1",
    );
  });

  it("counts hours since an ISO stamp", () => {
    const from = new Date(Date.now() - 30 * 3600_000).toISOString();
    expect(hoursBetween(from)).toBeGreaterThan(24);
  });

  it("treats hub loading statuses as yard dwell, not assigned or transit", () => {
    expect(isLoadingYardStatus("in_progress")).toBe(true);
    expect(isLoadingYardStatus("at_pickup")).toBe(true);
    expect(isLoadingYardStatus("loading")).toBe(true);
    expect(isLoadingYardStatus("assigned")).toBe(false);
    expect(isLoadingYardStatus("in_transit")).toBe(false);
  });

  it("clocks dwell from start/pickup, never last updated", () => {
    expect(
      loadingDwellStartedAt({
        started_at: "2026-11-26T04:00:00.000Z",
        pickup_date: "2026-11-20",
        created_at: "2026-11-01T00:00:00.000Z",
      }),
    ).toBe("2026-11-26T04:00:00.000Z");
    expect(formatDwellLabel(37)).toBe("1d 13h");
    expect(missingLoadingFields({ client_name: "", lane: "", vehicle: null, driver: null, remarks: null })).toEqual(
      ["Client", "Lane", "Vehicle", "Driver", "Remark"],
    );
  });
});
