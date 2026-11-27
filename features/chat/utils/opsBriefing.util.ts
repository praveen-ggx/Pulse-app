import {
  DAILY_SALES_CHANNEL_KEY,
  formatSalesInr,
  formatSalesPct,
  istCalendarDate,
  parseDailySalesReport,
  sampleDailySalesReport,
  type DailySalesReportPayload,
} from "@/features/chat/utils/dailySalesReport.util";

export const LOADING_CHANNEL_KEY = "loading";

export type OpsKpiTone = "up" | "mid" | "down" | "alert" | "ok";

export type OpsKpi = {
  label: string;
  value: string;
  tone?: OpsKpiTone;
};

export type OpsWatchRow = {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  remark: string | null;
  gaps: string[];
  tone?: OpsKpiTone;
};

/** Hub Loading tile — arrived at pickup / still loading, not assigned or in transit. */
export const LOADING_YARD_STATUSES = [
  "loading",
  "at_pickup",
  "picked_up",
  "pickup",
  "in_progress",
  "active",
] as const;

export function isLoadingYardStatus(status: string | null | undefined): boolean {
  const s = String(status ?? "").trim().toLowerCase();
  return (LOADING_YARD_STATUSES as readonly string[]).includes(s);
}

export function formatDwellLabel(hours: number): string {
  const h = Math.max(0, Math.round(hours));
  if (h < 24) return `${h}h`;
  const days = Math.floor(h / 24);
  const rem = h % 24;
  if (rem === 0) return `${days}d`;
  return `${days}d ${rem}h`;
}

export function loadingDwellStartedAt(row: {
  started_at?: string | null;
  pickup_date?: string | null;
  created_at?: string | null;
  loading_since?: string | null;
}): string | null {
  const stamps = [
    row.loading_since,
    row.started_at,
    row.pickup_date,
    row.created_at,
  ];
  for (const raw of stamps) {
    const t = String(raw ?? "").trim();
    if (t && Number.isFinite(Date.parse(t))) return t;
  }
  return null;
}

export function missingLoadingFields(row: {
  client_name?: string | null;
  lane?: string | null;
  vehicle?: string | null;
  driver?: string | null;
  remarks?: string | null;
}): string[] {
  const gaps: string[] = [];
  if (!String(row.client_name ?? "").trim() || String(row.client_name).trim() === "Client") {
    gaps.push("Client");
  }
  if (!String(row.lane ?? "").trim()) gaps.push("Lane");
  if (!String(row.vehicle ?? "").trim()) gaps.push("Vehicle");
  if (!String(row.driver ?? "").trim()) gaps.push("Driver");
  if (!String(row.remarks ?? "").trim()) gaps.push("Remark");
  return gaps;
}

export type OpsBriefing = {
  channelKey: string;
  kind: string;
  kicker: string;
  title: string;
  dateLabel: string;
  fileName: string;
  kpis: OpsKpi[];
  sales: DailySalesReportPayload | null;
  watch: OpsWatchRow[];
  note: string | null;
  allClear: boolean;
  sample: boolean;
};

export type DefaultOpsChannel = {
  key: string;
  title: string;
  topic: string;
  sort: number;
};

export const DEFAULT_OPS_CHANNELS: DefaultOpsChannel[] = [
  {
    key: DAILY_SALES_CHANNEL_KEY,
    title: "Daily Sales",
    topic: "Month-to-date sales and margin, posted every morning at 8:00 AM.",
    sort: 0,
  },
  {
    key: LOADING_CHANNEL_KEY,
    title: "Loading",
    topic: "Trips stuck in loading over 24 hours — remarks and who needs a nudge.",
    sort: 1,
  },
];

export function isDefaultOpsChannel(channelKey: string | null | undefined): boolean {
  const key = String(channelKey ?? "").trim();
  return DEFAULT_OPS_CHANNELS.some((c) => c.key === key);
}

export function opsChannelSpec(channelKey: string | null | undefined): DefaultOpsChannel | null {
  const key = String(channelKey ?? "").trim();
  return DEFAULT_OPS_CHANNELS.find((c) => c.key === key) ?? null;
}

export type LoadingWatchPayload = {
  kind: "loading_watch";
  report_date: string;
  stale_hours: number;
  count: number;
  trips: Array<{
    trip_id: string;
    trip_ref: string;
    client_name: string;
    lane: string;
    vehicle: string | null;
    driver: string | null;
    hours: number;
    remarks: string | null;
  }>;
  note: string | null;
};

function asNum(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function parseLoadingWatch(
  metadata: Record<string, unknown> | null | undefined,
): LoadingWatchPayload | null {
  if (!metadata || String(metadata.kind ?? "") !== "loading_watch") return null;
  const tripsRaw = Array.isArray(metadata.trips) ? metadata.trips : [];
  return {
    kind: "loading_watch",
    report_date: String(metadata.report_date ?? istCalendarDate()),
    stale_hours: asNum(metadata.stale_hours) || 24,
    count: asNum(metadata.count),
    note:
      metadata.note != null && String(metadata.note).trim()
        ? String(metadata.note)
        : null,
    trips: tripsRaw.map((row) => {
      const r = (row ?? {}) as Record<string, unknown>;
      return {
        trip_id: String(r.trip_id ?? r.id ?? ""),
        trip_ref: String(r.trip_ref ?? "Trip"),
        client_name: String(r.client_name ?? "").trim() || "Client not on file",
        lane: String(r.lane ?? "").trim(),
        vehicle: r.vehicle != null && String(r.vehicle).trim() ? String(r.vehicle).trim() : null,
        driver: r.driver != null && String(r.driver).trim() ? String(r.driver).trim() : null,
        hours: asNum(r.hours),
        remarks:
          r.remarks != null && String(r.remarks).trim()
            ? String(r.remarks).trim()
            : null,
      };
    }),
  };
}

export function salesReportToBriefing(
  report: DailySalesReportPayload,
  sample = Boolean(report.note?.toLowerCase().includes("sample")),
): OpsBriefing {
  const grand = report.grand;
  const today = report.today ?? grand;
  const leader = report.leader;
  return {
    channelKey: DAILY_SALES_CHANNEL_KEY,
    kind: "daily_sales_report",
    kicker: grand.trips > 0 ? "Live sales · MTD" : "Live sales",
    title:
      leader && grand.trips > 0
        ? `${leader.name} leads`
        : `${report.month_label} MTD`,
    dateLabel: report.report_date,
    fileName: `daily-sales-${report.report_date}.png`,
    kpis: [
      {
        label: "Today",
        value: String(today.trips),
        tone: today.trips > 0 ? "up" : "mid",
      },
      { label: "MTD trips", value: String(grand.trips) },
      { label: "Revenue", value: `₹${formatSalesInr(grand.revenue)}` },
      {
        label: leader ? "Leader" : "Margin%",
        value: leader
          ? `${formatSalesPct(leader.share_pct)}`
          : formatSalesPct(grand.margin_pct),
        tone:
          grand.margin_pct >= 8 ? "up" : grand.margin_pct >= 5 ? "mid" : "down",
      },
    ],
    sales: report,
    watch: [],
    note: report.note,
    allClear: false,
    sample,
  };
}

export function loadingWatchToBriefing(
  report: LoadingWatchPayload,
  sample = false,
): OpsBriefing {
  const worst = report.trips[0]?.hours ?? 0;
  const critical = report.trips.filter((t) => t.hours >= 48).length;
  const allClear = report.trips.length === 0;
  return {
    channelKey: LOADING_CHANNEL_KEY,
    kind: "loading_watch",
    kicker: allClear ? "Live yard" : "Act now · live yard",
    title: allClear
      ? "No 24h loading holds"
      : `${report.count} waiting at loading`,
    dateLabel: report.report_date,
    fileName: `loading-watch-${report.report_date}.png`,
    kpis: [
      {
        label: "Over 24h",
        value: String(report.count),
        tone: allClear ? "ok" : "alert",
      },
      {
        label: "Critical 48h+",
        value: String(critical),
        tone: critical > 0 ? "alert" : allClear ? "ok" : "mid",
      },
      {
        label: "Longest",
        value: allClear ? "—" : formatDwellLabel(worst),
        tone: worst >= 48 ? "alert" : worst >= 24 ? "mid" : "ok",
      },
    ],
    sales: null,
    watch: report.trips.map((t) => {
      const gaps = missingLoadingFields(t);
      const client = String(t.client_name ?? "").trim() || "Client not on file";
      const lane = String(t.lane ?? "").trim() || "Lane not on file";
      return {
        id: t.trip_id || t.trip_ref,
        title: t.trip_ref,
        subtitle: `${client} · ${lane}`,
        badge: formatDwellLabel(t.hours),
        remark: t.remarks,
        gaps,
        tone: t.hours >= 48 ? "alert" : "mid",
      };
    }),
    note:
      report.note ??
      (allClear
        ? "Live check of trips in loading / at pickup. Clock uses start or pickup time, not the last edit."
        : "Still at loading past 24 hours. Call the plant, driver, or client — missing fields are marked not on file."),
    allClear,
    sample,
  };
}

export function parseOpsBriefing(
  metadata: Record<string, unknown> | null | undefined,
): OpsBriefing | null {
  const sales = parseDailySalesReport(metadata);
  if (sales) return salesReportToBriefing(sales);
  const loading = parseLoadingWatch(metadata);
  if (loading) return loadingWatchToBriefing(loading);
  return null;
}

export function sampleLoadingWatch(
  through = istCalendarDate(),
): LoadingWatchPayload {
  return {
    kind: "loading_watch",
    report_date: through,
    stale_hours: 24,
    count: 3,
    note: `Sample for ${through}. Live watch lists trips still loading after 24 hours.`,
    trips: [
      {
        trip_id: "sample-1",
        trip_ref: "GX-24118",
        client_name: "Southern Steels",
        lane: "Chennai → Hosur",
        vehicle: "TN 09 AB 2218",
        driver: "Karthik",
        hours: 37,
        remarks: "Labour shortage at plant — waiting for second shift.",
      },
      {
        trip_id: "sample-2",
        trip_ref: "GX-24102",
        client_name: "Mumbai Cement",
        lane: "Pune → Nashik",
        vehicle: "MH 12 CD 4401",
        driver: "Ramesh",
        hours: 29,
        remarks: "Weighbridge closed after 8 PM.",
      },
      {
        trip_id: "sample-3",
        trip_ref: "GX-24091",
        client_name: "Delhi Traders",
        lane: "Sonipat → Jaipur",
        vehicle: "HR 26 EF 1180",
        driver: null,
        hours: 26,
        remarks: null,
      },
    ],
  };
}

export function sampleOpsBriefing(channelKey: string): OpsBriefing {
  if (channelKey === LOADING_CHANNEL_KEY) {
    return loadingWatchToBriefing(sampleLoadingWatch(), true);
  }
  return salesReportToBriefing(sampleDailySalesReport(), true);
}

export function hoursBetween(fromIso: string | null | undefined, to = Date.now()): number {
  const t = fromIso ? Date.parse(fromIso) : NaN;
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, (to - t) / 3_600_000);
}

export function pickTripRemarks(row: {
  notes?: string | null;
  finance_flag_note?: string | null;
  compliance_exception_reason?: string | null;
  compliance_resubmit_note?: string | null;
}): string | null {
  for (const raw of [
    row.notes,
    row.finance_flag_note,
    row.compliance_exception_reason,
    row.compliance_resubmit_note,
  ]) {
    const t = String(raw ?? "").trim();
    if (t) return t;
  }
  return null;
}

export function tripRefLabel(row: {
  trip_operational_code?: string | null;
  booking_ref?: string | null;
  trip_code?: string | null;
  trip_number?: string | null;
}): string {
  return (
    String(row.trip_operational_code ?? "").trim() ||
    String(row.booking_ref ?? "").trim() ||
    String(row.trip_code ?? "").trim() ||
    String(row.trip_number ?? "").trim() ||
    "Trip"
  );
}
