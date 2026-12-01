export const DAILY_SALES_CHANNEL_KEY = "daily-sales";

export type DailySalesTotals = {
  trips: number;
  revenue: number;
  cost: number;
  doc: number;
  margin: number;
  margin_pct: number;
};

export type DailySalesClientRow = DailySalesTotals & {
  client_name: string;
};

export type DailySalesRegionBlock = {
  name: string;
  total: DailySalesTotals;
  rows: DailySalesClientRow[];
};

export type DailySalesReportPayload = {
  kind: "daily_sales_report";
  report_date: string;
  month_start: string;
  through: string;
  month_label: string;
  note: string | null;
  grand: DailySalesTotals;
  today: DailySalesTotals;
  leader: { name: string; share_pct: number } | null;
  clients: DailySalesClientRow[];
  regions: DailySalesRegionBlock[];
};

function asNum(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function asTotals(raw: unknown): DailySalesTotals {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    trips: asNum(r.trips),
    revenue: asNum(r.revenue),
    cost: asNum(r.cost),
    doc: asNum(r.doc),
    margin: asNum(r.margin),
    margin_pct: asNum(r.margin_pct),
  };
}

export function parseDailySalesReport(
  metadata: Record<string, unknown> | null | undefined,
): DailySalesReportPayload | null {
  if (!metadata || String(metadata.kind ?? "") !== "daily_sales_report") return null;
  const clientsRaw = Array.isArray(metadata.clients) ? metadata.clients : [];
  const regionsRaw = Array.isArray(metadata.regions) ? metadata.regions : [];
  return {
    kind: "daily_sales_report",
    report_date: String(metadata.report_date ?? ""),
    month_start: String(metadata.month_start ?? ""),
    through: String(metadata.through ?? ""),
    month_label: String(metadata.month_label ?? "This month"),
    note:
      metadata.note != null && String(metadata.note).trim()
        ? String(metadata.note)
        : null,
    grand: asTotals(metadata.grand),
    today: asTotals(metadata.today ?? metadata.grand),
    leader:
      metadata.leader && typeof metadata.leader === "object"
        ? {
            name: String((metadata.leader as { name?: string }).name ?? "").trim() || "—",
            share_pct: asNum((metadata.leader as { share_pct?: unknown }).share_pct),
          }
        : null,
    clients: clientsRaw.map((row) => {
      const r = (row ?? {}) as Record<string, unknown>;
      return { client_name: String(r.client_name ?? "Unassigned"), ...asTotals(r) };
    }),
    regions: regionsRaw.map((block) => {
      const b = (block ?? {}) as Record<string, unknown>;
      const rows = Array.isArray(b.rows) ? b.rows : [];
      return {
        name: String(b.name ?? "UNASSIGNED"),
        total: asTotals(b.total),
        rows: rows.map((row) => {
          const r = (row ?? {}) as Record<string, unknown>;
          return {
            client_name: String(r.client_name ?? "Unassigned"),
            ...asTotals(r),
          };
        }),
      };
    }),
  };
}

export function isDailySalesReportMetadata(
  metadata: Record<string, unknown> | null | undefined,
): boolean {
  return parseDailySalesReport(metadata) != null;
}

export function formatSalesInr(n: number): string {
  const v = Math.round(Number(n) || 0);
  const abs = Math.abs(v);
  const grouped = abs.toLocaleString("en-IN");
  if (v < 0) return `−${grouped}`;
  return grouped;
}

export function formatSalesPct(n: number): string {
  const v = Number(n);
  if (!Number.isFinite(v)) return "0.00%";
  return `${v.toFixed(2)}%`;
}

export function marginTone(pct: number): "up" | "mid" | "down" {
  if (pct >= 8) return "up";
  if (pct >= 5) return "mid";
  return "down";
}

export function istCalendarDate(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Last complete IST day. A report opened on the 28th closes on the 27th. */
export function previousIstCalendarDate(d = new Date()): string {
  const today = istCalendarDate(d);
  const noon = new Date(`${today}T12:00:00+05:30`);
  return istCalendarDate(new Date(noon.getTime() - 24 * 60 * 60 * 1000));
}

export function formatSalesThroughLabel(iso: string): string {
  const day = String(iso ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day || "this date";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(`${day}T12:00:00+05:30`));
}

/** "1 Nov – 27 Nov 2026" for the month-to-date window. */
export function formatSalesPeriodLabel(monthStart: string, through: string): string {
  const start = formatSalesThroughLabel(monthStart);
  const end = formatSalesThroughLabel(through);
  const startYear = start.match(/\d{4}$/)?.[0];
  const endYear = end.match(/\d{4}$/)?.[0];
  if (startYear && startYear === endYear) {
    return `${start.replace(/ \d{4}$/, "")} – ${end}`;
  }
  return `${start} – ${end}`;
}

/** IST calendar day from a date-only or timestamptz stamp. */
export function istDayFromStamp(iso: string | null | undefined): string | null {
  const t = String(iso ?? "").trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const ms = Date.parse(t);
  if (!Number.isFinite(ms)) {
    const sliced = t.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(sliced) ? sliced : null;
  }
  return istCalendarDate(new Date(ms));
}

function monthLabelFor(isoDate: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(`${isoDate}T06:00:00+05:30`));
}

function row(
  client_name: string,
  trips: number,
  revenue: number,
  cost: number,
  doc: number,
): DailySalesClientRow {
  const margin = revenue - cost;
  const margin_pct = revenue > 0 ? (margin / revenue) * 100 : 0;
  return { client_name, trips, revenue, cost, doc, margin, margin_pct };
}

function sumRows(rows: DailySalesClientRow[]): DailySalesTotals {
  const trips = rows.reduce((s, r) => s + r.trips, 0);
  const revenue = rows.reduce((s, r) => s + r.revenue, 0);
  const cost = rows.reduce((s, r) => s + r.cost, 0);
  const doc = rows.reduce((s, r) => s + r.doc, 0);
  const margin = revenue - cost;
  return {
    trips,
    revenue,
    cost,
    doc,
    margin,
    margin_pct: revenue > 0 ? (margin / revenue) * 100 : 0,
  };
}

const REGION_ORDER = ["SOUTH", "WEST", "NORTH", "EAST", "CENTRAL", "UNASSIGNED"];

/** Map a hub city/state (or any place string) to the sales region. */
export function salesRegionFromPlace(place: string | null | undefined): string {
  const p = String(place ?? "").trim();
  if (!p) return "UNASSIGNED";
  const t = p.toLowerCase();
  if (
    /(tamil\s*nadu|\btn\b|kerala|\bkl\b|karnataka|\bka\b|andhra|\bap\b|telangana|\bts\b|\btg\b|puducherry|pondicherry|\bpy\b|andaman|chennai|coimbatore|bengaluru|bangalore|hyderabad|kochi|madurai)/i.test(
      t,
    )
  ) {
    return "SOUTH";
  }
  if (
    /(maharashtra|\bmh\b|gujarat|\bgj\b|\bgoa\b|dadra|daman|diu|mumbai|pune|ahmedabad|surat|nagpur|nashik)/i.test(
      t,
    )
  ) {
    return "WEST";
  }
  if (
    /(punjab|\bpb\b|haryana|\bhr\b|delhi|\bncr\b|himachal|\bhp\b|uttarakhand|\buk\b|jammu|kashmir|\bjk\b|ladakh|chandigarh|uttar\s*pradesh|\bup\b|rajasthan|\brj\b|jaipur|lucknow|ludhiana)/i.test(
      t,
    )
  ) {
    return "NORTH";
  }
  if (
    /(west\s*bengal|\bwb\b|odisha|orissa|\bod\b|bihar|\bbr\b|jharkhand|\bjh\b|assam|\bas\b|sikkim|tripura|manipur|meghalaya|mizoram|nagaland|arunachal|kolkata|guwahati)/i.test(
      t,
    )
  ) {
    return "EAST";
  }
  if (/(madhya\s*pradesh|\bmp\b|chhattisgarh|\bcg\b|indore|bhopal|raipur)/i.test(t)) {
    return "CENTRAL";
  }
  return "UNASSIGNED";
}

export type DailySalesTripInput = {
  id?: string | null;
  client_id?: string | null;
  client_name?: string | null;
  client_price?: number | null;
  supplier_rate?: number | null;
  sale_unit_rate?: number | null;
  load_tons?: number | null;
  platform_fee?: number | null;
  pickup_area?: string | null;
  drop_location?: string | null;
  pickup_date?: string | null;
  created_at?: string | null;
  status?: string | null;
  sale_rate_basis?: string | null;
};

export type DailySalesHubInput = {
  client_id: string;
  city?: string | null;
  state?: string | null;
  name?: string | null;
};

const SKIP_STATUSES = new Set([
  "cancelled",
  "canceled",
  "expired",
  "draft",
]);

function dayInRange(day: string | null, monthStart: string, through: string): boolean {
  if (!day) return false;
  return day >= monthStart && day <= through;
}

function tripInMonth(
  trip: DailySalesTripInput,
  monthStart: string,
  through: string,
): boolean {
  return (
    dayInRange(istDayFromStamp(trip.pickup_date), monthStart, through) ||
    dayInRange(istDayFromStamp(trip.created_at), monthStart, through)
  );
}

export function tripSalesRevenue(trip: DailySalesTripInput): number {
  const price = Number(trip.client_price);
  if (Number.isFinite(price) && price > 0) return price;
  const rate = Number(trip.sale_unit_rate);
  const tons = Number(trip.load_tons);
  const basis = String(trip.sale_rate_basis ?? "").trim().toLowerCase();
  if (basis === "per_trip" && Number.isFinite(rate) && rate > 0) return rate;
  if (Number.isFinite(rate) && rate > 0 && Number.isFinite(tons) && tons > 0) {
    return rate * tons;
  }
  return 0;
}

function pickHubPlace(
  trip: DailySalesTripInput,
  hubs: DailySalesHubInput[],
): string {
  const pickup = String(trip.pickup_area ?? "").toLowerCase();
  const matched =
    hubs.find((h) => {
      const city = String(h.city ?? "").trim().toLowerCase();
      return city.length > 1 && pickup.includes(city);
    }) ?? hubs[0];
  if (matched) {
    return [matched.city, matched.state, matched.name].filter(Boolean).join(" ");
  }
  return [trip.pickup_area, trip.drop_location].filter(Boolean).join(" ");
}

export function emptyDailySalesReport(
  through = istCalendarDate(),
): DailySalesReportPayload {
  const zeros: DailySalesTotals = {
    trips: 0,
    revenue: 0,
    cost: 0,
    doc: 0,
    margin: 0,
    margin_pct: 0,
  };
  return {
    kind: "daily_sales_report",
    report_date: through,
    month_start: `${through.slice(0, 7)}-01`,
    through,
    month_label: monthLabelFor(through),
    note: "No trips booked or picked up this month yet.",
    grand: zeros,
    today: zeros,
    leader: null,
    clients: [],
    regions: [],
  };
}

/** Live MTD rollup: client names + region from the client's hub city/state. */
export function buildDailySalesReportFromTrips(
  trips: DailySalesTripInput[],
  hubs: DailySalesHubInput[],
  through = istCalendarDate(),
): DailySalesReportPayload {
  const monthStart = `${through.slice(0, 7)}-01`;
  const hubsByClient = new Map<string, DailySalesHubInput[]>();
  for (const hub of hubs) {
    const id = String(hub.client_id ?? "").trim();
    if (!id) continue;
    const list = hubsByClient.get(id) ?? [];
    list.push(hub);
    hubsByClient.set(id, list);
  }

  type Acc = { trips: number; revenue: number; cost: number; doc: number };
  const clientAcc = new Map<string, Acc>();
  const regionClientAcc = new Map<string, Map<string, Acc>>();
  const todayAcc: Acc = { trips: 0, revenue: 0, cost: 0, doc: 0 };

  for (const trip of trips) {
    const status = String(trip.status ?? "").trim().toLowerCase();
    if (SKIP_STATUSES.has(status)) continue;
    if (!tripInMonth(trip, monthStart, through)) continue;
    const name =
      String(trip.client_name ?? "").trim() || "Unassigned";
    const clientId = String(trip.client_id ?? "").trim();
    const region = salesRegionFromPlace(
      pickHubPlace(trip, clientId ? hubsByClient.get(clientId) ?? [] : []),
    );
    const revenue = Math.max(0, tripSalesRevenue(trip));
    const cost = Math.max(0, Number(trip.supplier_rate) || 0);
    const doc = Math.max(0, Number(trip.platform_fee) || 0);
    const bump = (acc: Acc | undefined): Acc => ({
      trips: (acc?.trips ?? 0) + 1,
      revenue: (acc?.revenue ?? 0) + revenue,
      cost: (acc?.cost ?? 0) + cost,
      doc: (acc?.doc ?? 0) + doc,
    });
    clientAcc.set(name, bump(clientAcc.get(name)));
    const byClient = regionClientAcc.get(region) ?? new Map<string, Acc>();
    byClient.set(name, bump(byClient.get(name)));
    regionClientAcc.set(region, byClient);
    const onToday =
      istDayFromStamp(trip.pickup_date) === through ||
      istDayFromStamp(trip.created_at) === through;
    if (onToday) {
      todayAcc.trips += 1;
      todayAcc.revenue += revenue;
      todayAcc.cost += cost;
      todayAcc.doc += doc;
    }
  }

  const toRow = (client_name: string, acc: Acc): DailySalesClientRow =>
    row(client_name, acc.trips, Math.round(acc.revenue), Math.round(acc.cost), Math.round(acc.doc));

  const clients = [...clientAcc.entries()]
    .map(([name, acc]) => toRow(name, acc))
    .sort((a, b) => b.revenue - a.revenue || a.client_name.localeCompare(b.client_name));

  const regions: DailySalesRegionBlock[] = REGION_ORDER.filter((name) =>
    regionClientAcc.has(name),
  ).map((name) => {
    const rows = [...(regionClientAcc.get(name) ?? new Map<string, Acc>()).entries()]
      .map(([client, acc]) => toRow(client, acc))
      .sort((a, b) => b.revenue - a.revenue || a.client_name.localeCompare(b.client_name));
    return { name, rows, total: sumRows(rows) };
  });

  const grand = sumRows(clients);
  const today = row("Today", todayAcc.trips, Math.round(todayAcc.revenue), Math.round(todayAcc.cost), Math.round(todayAcc.doc));
  const leaderRow = clients[0] ?? null;
  const leader =
    leaderRow && grand.revenue > 0
      ? {
          name: leaderRow.client_name,
          share_pct: (leaderRow.revenue / grand.revenue) * 100,
        }
      : null;
  return {
    kind: "daily_sales_report",
    report_date: through,
    month_start: monthStart,
    through,
    month_label: monthLabelFor(through),
    note:
      grand.trips === 0
        ? "No trips booked or picked up this month yet."
        : `Sales for ${formatSalesPeriodLabel(monthStart, through)}. Every trip booked or picked up in that window is included — open and delivered — except cancelled. Region follows the client's hub.`,
    grand,
    today: {
      trips: today.trips,
      revenue: today.revenue,
      cost: today.cost,
      doc: today.doc,
      margin: today.margin,
      margin_pct: today.margin_pct,
    },
    leader,
    clients,
    regions,
  };
}

/** Illustrative MTD table so #daily-sales is never a blank wall before the 8 AM post. */
export function sampleDailySalesReport(
  through = istCalendarDate(),
): DailySalesReportPayload {
  const south = [
    row("Southern Steels", 42, 8_450_000, 7_510_000, 85_000),
    row("ABC Logistics", 18, 2_120_000, 1_980_000, 22_000),
    row("Coimbatore Spinners", 9, 980_000, 905_000, 11_000),
  ];
  const north = [
    row("Delhi Traders", 25, 4_800_000, 4_320_000, 40_000),
    row("Punjab Agro", 14, 1_760_000, 1_655_000, 16_000),
  ];
  const west = [
    row("Mumbai Cement", 31, 6_200_000, 5_890_000, 55_000),
    row("Gujarat Polymers", 11, 1_410_000, 1_290_000, 14_000),
  ];
  const east = [
    row("Kolkata Foods", 12, 1_540_000, 1_490_000, 18_000),
    row("Odisha Minerals", 7, 890_000, 840_000, 9_000),
  ];
  const clients = [...south, ...north, ...west, ...east].sort(
    (a, b) => b.revenue - a.revenue,
  );
  const regions: DailySalesRegionBlock[] = [
    { name: "SOUTH", rows: south, total: sumRows(south) },
    { name: "NORTH", rows: north, total: sumRows(north) },
    { name: "WEST", rows: west, total: sumRows(west) },
    { name: "EAST", rows: east, total: sumRows(east) },
  ];
  return {
    kind: "daily_sales_report",
    report_date: through,
    month_start: `${through.slice(0, 7)}-01`,
    through,
    month_label: monthLabelFor(through),
    note: `Sample for ${through}. Live org numbers post here every day at 8:00 AM IST.`,
    grand: sumRows(clients),
    today: sumRows(clients.slice(0, 2)),
    leader: {
      name: clients[0]?.client_name ?? "—",
      share_pct: clients[0] && sumRows(clients).revenue > 0
        ? (clients[0].revenue / sumRows(clients).revenue) * 100
        : 0,
    },
    clients,
    regions,
  };
}
