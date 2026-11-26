/**
 * Self tip transport memo bill — HTML/PDF + WhatsApp text.
 * Party "To" and Value always come from the tagged party / yield on the tip.
 */
import { parseDcoPartyTagFromNotes } from "@/features/drivers/utils/dcoTripPartyTag.util";
import { tripReceivableBilled } from "@/features/drivers/utils/driverPartyReceivables.util";
import type { TripRow } from "@/features/trips/services/trips.service";

export const MEMO_BILL_NOTE_PREFIX = "<!--pulse-memo-bill:";
const MEMO_BILL_NOTE_RE = /<!--pulse-memo-bill:(\{[^<]*\})-->/;

export type DriverMemoBillExtras = {
  vehicleType?: string | null;
  businessName?: string | null;
  driverName?: string | null;
  remarks?: string | null;
  memoNo?: string | null;
  issuedAt?: string | null;
};

export type DriverMemoBillModel = {
  memoNo: string;
  issuedAt: string;
  driverName: string;
  businessName: string;
  vehicleType: string;
  /** Tagged party only — never a fleet/org assigner. */
  toParty: string;
  /** Tagged yield / billed value. */
  valueInr: number;
  pickup: string;
  drop: string;
  routeLine: string;
  tripDisplay: string;
  remarks: string;
  hasSavedMemo: boolean;
};

export function parseMemoBillFromNotes(
  notes: string | null | undefined,
): DriverMemoBillExtras | null {
  const match = String(notes ?? "").match(MEMO_BILL_NOTE_RE);
  if (!match?.[1]) return null;
  try {
    const parsed = JSON.parse(match[1]) as DriverMemoBillExtras;
    return {
      vehicleType: String(parsed.vehicleType ?? "").trim() || null,
      businessName: String(parsed.businessName ?? "").trim() || null,
      driverName: String(parsed.driverName ?? "").trim() || null,
      remarks: String(parsed.remarks ?? "").trim() || null,
      memoNo: String(parsed.memoNo ?? "").trim() || null,
      issuedAt: String(parsed.issuedAt ?? "").trim() || null,
    };
  } catch {
    return null;
  }
}

export function stripMemoBillFromNotes(
  notes: string | null | undefined,
): string {
  return String(notes ?? "")
    .replace(MEMO_BILL_NOTE_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function applyMemoBillToNotes(
  notes: string | null | undefined,
  extras: DriverMemoBillExtras,
): string {
  const stripped = stripMemoBillFromNotes(notes);
  const payload: DriverMemoBillExtras = {
    vehicleType: String(extras.vehicleType ?? "").trim() || null,
    businessName: String(extras.businessName ?? "").trim() || null,
    driverName: String(extras.driverName ?? "").trim() || null,
    remarks: String(extras.remarks ?? "").trim() || null,
    memoNo: String(extras.memoNo ?? "").trim() || null,
    issuedAt: String(extras.issuedAt ?? "").trim() || new Date().toISOString(),
  };
  const marker = `${MEMO_BILL_NOTE_PREFIX}${JSON.stringify(payload)}-->`;
  return stripped ? `${stripped}\n${marker}` : marker;
}

export function hasMemoBill(notes: string | null | undefined): boolean {
  return MEMO_BILL_NOTE_RE.test(String(notes ?? ""));
}

function cleanPlace(raw: string | null | undefined): string {
  return String(raw ?? "")
    .replace(/\s+/g, " ")
    .replace(/\s*·\s*/g, ", ")
    .trim();
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/** Canonical calendar day for Self tip / memo (YYYY-MM-DD, local). */
export function normalizeTripDateYmd(
  raw: string | null | undefined,
): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (!Number.isFinite(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function todayTripDateYmd(): string {
  return normalizeTripDateYmd(new Date().toISOString())!;
}

/** Local noon ISO so the calendar day stays stable across timezones. */
export function tripDateYmdToIso(ymd: string): string {
  const clean = normalizeTripDateYmd(ymd) ?? todayTripDateYmd();
  const [y, m, d] = clean.split("-").map((n) => Number(n));
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0).toISOString();
}

export function formatMemoDate(iso: string): string {
  const ymd = normalizeTripDateYmd(iso);
  const d = ymd
    ? new Date(
        Number(ymd.slice(0, 4)),
        Number(ymd.slice(5, 7)) - 1,
        Number(ymd.slice(8, 10)),
        12,
        0,
        0,
      )
    : new Date(iso);
  if (!Number.isFinite(d.getTime())) {
    return new Date().toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Trip date is canonical for memo date.
 * Prefer pickup_date → completed_at → memo extras → created_at.
 */
export function resolveMemoTripDateIso(trip: TripRow): string {
  const extras = parseMemoBillFromNotes(trip.notes);
  const ymd =
    normalizeTripDateYmd(trip.pickup_date) ||
    normalizeTripDateYmd(trip.completed_at) ||
    normalizeTripDateYmd(extras?.issuedAt) ||
    normalizeTripDateYmd(trip.created_at) ||
    todayTripDateYmd();
  return tripDateYmdToIso(ymd);
}

export function buildMemoBillModel(input: {
  trip: TripRow;
  tripDisplay?: string | null;
  driverNameFallback?: string | null;
  businessNameFallback?: string | null;
  vehicleTypeFallback?: string | null;
}): DriverMemoBillModel {
  const { trip } = input;
  const noted = parseDcoPartyTagFromNotes(trip.notes);
  const extras = parseMemoBillFromNotes(trip.notes);
  const toParty =
    noted?.name?.trim() ||
    String(trip.client_name ?? "").trim() ||
    "Party";
  const valueInr = tripReceivableBilled(trip);
  const pickup = cleanPlace(trip.pickup_area) || "—";
  const drop = cleanPlace(trip.drop_location) || "—";
  const issuedAt = resolveMemoTripDateIso(trip);
  const tripDisplay =
    String(input.tripDisplay ?? "").trim() ||
    String(trip.trip_number ?? "").trim() ||
    trip.id.slice(0, 8).toUpperCase();
  const memoNo =
    extras?.memoNo?.trim() ||
    `MEMO-${tripDisplay.replace(/[^A-Za-z0-9]/g, "").slice(-8) || trip.id.slice(0, 6).toUpperCase()}`;

  return {
    memoNo,
    issuedAt,
    driverName:
      extras?.driverName?.trim() ||
      String(input.driverNameFallback ?? "").trim() ||
      "Driver",
    businessName:
      extras?.businessName?.trim() ||
      String(input.businessNameFallback ?? "").trim() ||
      extras?.driverName?.trim() ||
      String(input.driverNameFallback ?? "").trim() ||
      "Transport",
    vehicleType:
      extras?.vehicleType?.trim() ||
      String(input.vehicleTypeFallback ?? "").trim() ||
      "—",
    toParty,
    valueInr,
    pickup,
    drop,
    routeLine: `${pickup} → ${drop}`,
    tripDisplay,
    remarks: extras?.remarks?.trim() || "",
    hasSavedMemo: extras != null,
  };
}

export function formatMemoAmountInr(value: number): string {
  return `${Math.round(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} INR`;
}

export function buildMemoBillWhatsAppMessage(model: DriverMemoBillModel): string {
  const amount = formatMemoAmountInr(model.valueInr);
  const dateLabel = formatMemoDate(model.issuedAt);
  const lines = [
    `*MEMO BILL*`,
    `${model.toParty}`,
    ``,
    `Memo issued by ${model.businessName} on behalf of: ${model.driverName}.`,
    ``,
    `Memo Number: ${model.memoNo}`,
    `Trip Date: ${dateLabel}`,
    `Vehicle Type: ${model.vehicleType}`,
    `Trip: ${model.tripDisplay}`,
    ``,
    `Transportation Service (${model.pickup} to ${model.drop}).`,
    `Fare`,
    `Gross Amount: ${amount}`,
  ];
  if (model.remarks) {
    lines.push(``, `Remarks: ${model.remarks}`);
  }
  lines.push(``, `_Category of services: Goods Transport Services · Pulse_`);
  return lines.join("\n");
}

/**
 * Uber-style tax-invoice template adapted for Self tip memo bills.
 * To = tagged party (top-left). Gross = tagged yield. No fabricated GST lines.
 */
export function buildMemoBillHtml(model: DriverMemoBillModel): string {
  const safe = escapeHtml;
  const amount = formatMemoAmountInr(model.valueInr);
  const dateLabel = formatMemoDate(model.issuedAt);
  const serviceLine = `Transportation Service (${model.pickup} to ${model.drop}).`;
  const vehicleLine =
    model.vehicleType && model.vehicleType !== "—"
      ? `Vehicle: ${model.vehicleType}`
      : "";

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Memo ${safe(model.memoNo)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #ffffff;
      color: #000000;
      font-family: Helvetica, Arial, "Segoe UI", sans-serif;
      font-size: 13px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page {
      max-width: 720px;
      margin: 0 auto;
      padding: 36px 40px 48px;
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      margin-bottom: 28px;
    }
    .to-name {
      font-size: 15px;
      font-weight: 700;
      color: #000;
      max-width: 52%;
    }
    .brand-block {
      text-align: right;
      max-width: 46%;
    }
    .brand {
      font-size: 42px;
      font-weight: 700;
      letter-spacing: -0.04em;
      line-height: 1;
      margin: 0 0 10px;
      color: #000;
    }
    .issued {
      font-size: 12px;
      color: #111;
      line-height: 1.4;
    }
    .meta {
      margin-bottom: 28px;
    }
    .meta-row {
      margin: 0 0 4px;
      font-size: 13px;
      color: #000;
    }
    .meta-row strong { font-weight: 700; }
    table.bill {
      width: 100%;
      border-collapse: collapse;
      margin-top: 8px;
      margin-bottom: 18px;
    }
    table.bill thead th {
      border-top: 2px solid #000;
      border-bottom: 2px solid #000;
      padding: 10px 8px;
      font-size: 12px;
      font-weight: 700;
      text-align: left;
      vertical-align: bottom;
    }
    table.bill thead th.num,
    table.bill tbody td.num,
    table.bill tfoot td.num {
      text-align: right;
      white-space: nowrap;
    }
    table.bill tbody td {
      padding: 14px 8px 10px;
      vertical-align: top;
      font-size: 13px;
      border-bottom: 2px solid #000;
    }
    .svc { font-weight: 400; margin: 0 0 10px; }
    .fare-block { margin-top: 4px; }
    .fare-title { font-weight: 700; margin: 0 0 4px; }
    .fare-line {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      max-width: 280px;
      margin: 2px 0;
      font-size: 13px;
    }
    .vehicle-note {
      margin: 6px 0 0;
      font-size: 12px;
      color: #222;
    }
    .remarks {
      margin: 8px 0 0;
      font-size: 12px;
      color: #222;
    }
    .totals {
      width: 100%;
      max-width: 320px;
      margin-left: auto;
      margin-bottom: 36px;
    }
    .totals-row {
      display: flex;
      justify-content: space-between;
      gap: 24px;
      padding: 3px 0;
      font-size: 13px;
    }
    .totals-row.gross {
      font-weight: 700;
      margin-top: 4px;
    }
    .foot {
      text-align: center;
      margin-top: 48px;
      font-size: 12px;
      color: #111;
      line-height: 1.55;
    }
    .foot .cat { margin-bottom: 14px; }
    .foot .entity { margin: 2px 0; }
    @media print {
      .page { padding: 24px 28px; }
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="top">
      <div class="to-name">${safe(model.toParty)}</div>
      <div class="brand-block">
        <p class="brand">${safe(model.businessName)}</p>
        <div class="issued">
          Memo issued by ${safe(model.businessName)} on behalf of:<br/>
          ${safe(model.driverName)}.
        </div>
      </div>
    </div>

    <div class="meta">
      <p class="meta-row"><strong>Memo Number:</strong> ${safe(model.memoNo)}</p>
      <p class="meta-row"><strong>Trip Date:</strong> ${safe(dateLabel)}</p>
      <p class="meta-row"><strong>Vehicle Type:</strong> ${safe(model.vehicleType)}</p>
      <p class="meta-row"><strong>Trip:</strong> ${safe(model.tripDisplay)}</p>
    </div>

    <table class="bill">
      <thead>
        <tr>
          <th style="width:18%">Date</th>
          <th>Description</th>
          <th class="num" style="width:22%">Net Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${safe(dateLabel)}</td>
          <td>
            <p class="svc">${safe(serviceLine)}</p>
            <div class="fare-block">
              <p class="fare-title">Fare</p>
              <div class="fare-line"><span>Net Amount</span><span>${safe(amount)}</span></div>
            </div>
            ${
              vehicleLine
                ? `<p class="vehicle-note">${safe(vehicleLine)}</p>`
                : ``
            }
            ${
              model.remarks
                ? `<p class="remarks">Remarks: ${safe(model.remarks)}</p>`
                : ``
            }
          </td>
          <td class="num">${safe(amount)}</td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row"><span>Total net</span><span>${safe(amount)}</span></div>
      <div class="totals-row gross"><span>Gross Amount</span><span>${safe(amount)}</span></div>
    </div>

    <div class="foot">
      <div class="cat"><strong>Category of services:</strong> Goods Transport Services</div>
      <div class="entity"><strong>Name:</strong> ${safe(model.businessName)}</div>
      <div class="entity"><strong>Issued by:</strong> ${safe(model.driverName)}</div>
      <div class="entity">Transport memo bill · tagged party &amp; yield only · Pulse</div>
    </div>
  </div>
</body>
</html>`;
}
