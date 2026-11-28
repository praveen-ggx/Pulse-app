import {
  buildDailySalesReportFromTrips,
  formatSalesInr,
  formatSalesPct,
  isDailySalesReportMetadata,
  marginTone,
  salesRegionFromPlace,
  sampleDailySalesReport,
} from "@/features/chat/utils/dailySalesReport.util";

describe("dailySalesReport.util", () => {
  it("groups INR the Indian way", () => {
    expect(formatSalesInr(26708912)).toBe("2,67,08,912");
    expect(formatSalesInr(-1200)).toBe("−1,200");
  });

  it("formats margin percent", () => {
    expect(formatSalesPct(8.3)).toBe("8.30%");
  });

  it("tones margin bands", () => {
    expect(marginTone(11.21)).toBe("up");
    expect(marginTone(5.78)).toBe("mid");
    expect(marginTone(2.98)).toBe("down");
  });

  it("detects report metadata", () => {
    expect(isDailySalesReportMetadata({ kind: "daily_sales_report" })).toBe(true);
    expect(isDailySalesReportMetadata({ kind: "text" })).toBe(false);
  });

  it("builds a balanced sample for a calendar day", () => {
    const report = sampleDailySalesReport("2026-11-28");
    expect(report.kind).toBe("daily_sales_report");
    expect(report.report_date).toBe("2026-11-28");
    expect(report.month_label).toMatch(/Nov/i);
    expect(report.regions).toHaveLength(4);
    expect(report.grand.trips).toBe(
      report.clients.reduce((s, r) => s + r.trips, 0),
    );
    expect(report.grand.margin).toBe(
      report.grand.revenue - report.grand.cost,
    );
  });

  it("maps hub city/state to sales region", () => {
    expect(salesRegionFromPlace("Chennai, Tamil Nadu")).toBe("SOUTH");
    expect(salesRegionFromPlace("Pune Maharashtra")).toBe("WEST");
    expect(salesRegionFromPlace("Delhi")).toBe("NORTH");
    expect(salesRegionFromPlace("Kolkata, West Bengal")).toBe("EAST");
  });

  it("rolls live trips by client name and hub region", () => {
    const report = buildDailySalesReportFromTrips(
      [
        {
          client_id: "c1",
          client_name: "Acme Steels",
          client_price: 1000,
          supplier_rate: 800,
          pickup_area: "Chennai",
          pickup_date: "2026-11-10",
          status: "completed",
        },
        {
          client_id: "c1",
          client_name: "Acme Steels",
          client_price: 500,
          supplier_rate: 400,
          pickup_area: "Hosur",
          pickup_date: "2026-11-12",
          status: "in_transit",
        },
        {
          client_id: "c2",
          client_name: "North Foods",
          client_price: 2000,
          supplier_rate: 1500,
          pickup_area: "Okhla",
          pickup_date: "2026-11-08",
          status: "completed",
        },
        {
          client_id: "c2",
          client_name: "North Foods",
          client_price: 999,
          supplier_rate: 1,
          pickup_date: "2026-10-01",
          status: "completed",
        },
      ],
      [
        { client_id: "c1", city: "Chennai", state: "Tamil Nadu" },
        { client_id: "c2", city: "Delhi", state: "Delhi" },
      ],
      "2026-11-28",
    );
    expect(report.clients.map((c) => c.client_name)).toEqual([
      "North Foods",
      "Acme Steels",
    ]);
    expect(report.clients[1]?.trips).toBe(2);
    const south = report.regions.find((r) => r.name === "SOUTH");
    const north = report.regions.find((r) => r.name === "NORTH");
    expect(south?.rows[0]?.client_name).toBe("Acme Steels");
    expect(north?.rows[0]?.client_name).toBe("North Foods");
    expect(report.grand.trips).toBe(3);
    expect(report.leader?.name).toBe("North Foods");
    expect(report.today.trips).toBeGreaterThanOrEqual(0);
  });

  it("counts a trip booked this month even if pickup is later", () => {
    const report = buildDailySalesReportFromTrips(
      [
        {
          client_name: "Late Pickup Co",
          client_price: 2500,
          supplier_rate: 2000,
          pickup_date: "2026-12-15",
          created_at: "2026-11-05T10:00:00+05:30",
          status: "assigned",
        },
      ],
      [],
      "2026-11-28",
    );
    expect(report.grand.trips).toBe(1);
    expect(report.grand.revenue).toBe(2500);
  });

  it("counts an open trip's per-trip sale when client price is still empty", () => {
    const report = buildDailySalesReportFromTrips(
      [
        {
          client_name: "Open Lane",
          client_price: 0,
          sale_rate_basis: "per_trip",
          sale_unit_rate: 18000,
          pickup_date: "2026-11-18",
          status: "assigned",
        },
      ],
      [],
      "2026-11-27",
    );
    expect(report.grand.trips).toBe(1);
    expect(report.grand.revenue).toBe(18000);
  });
});
