import { loadLrPodIndexByTripIds } from "@/features/trips/services/tripDocumentLrPod.service";

export type InvoiceTripOperationalSeed = {
  internal_id: string;
  id: string;
  client: string;
  client_id?: string | null;
  supplier_name: string;
  driver_name?: string | null;
  lr_number?: string | null;
  from?: string | null;
  to?: string | null;
};

export function displayOperationalField(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  return trimmed || "—";
}

/**
 * Invoice Book / PDF subtitle under the route: truck + load only.
 * Never trip.notes (BISIM / lat-lng audit lines).
 */
export function invoiceTripVehicleLabel(trip: {
  vehicle_number?: string | null;
  load_type?: string | null;
}): string {
  const vehicle = (trip.vehicle_number ?? "").trim();
  const load = (trip.load_type ?? "").trim();
  if (vehicle && load) return `${vehicle} · ${load}`;
  return vehicle || load;
}

/**
 * LR No column value: prefer LR, else serial trip number, never the internal id alone.
 * No "LR#" prefix — the column header already says LR No.
 */
export function tripListLrLabel(trip: {
  id?: string | null;
  lr_number?: string | null;
  trip_number?: string | null;
}): string {
  const id = (trip.id ?? "").trim();
  const lr = (trip.lr_number ?? "").trim();
  const serial = (trip.trip_number ?? "").trim();
  const number =
    (lr && lr !== id ? lr : "") ||
    (serial && serial !== id ? serial : "") ||
    lr ||
    serial;
  return number || "—";
}

/** The row shows the serial trip number when no LR is stored. Search must find that label. */
export function invoiceTripSearchIncludesDisplayedNumber(
  trip: { id?: string | null; lr_number?: string | null; trip_number?: string | null },
  query: string,
): boolean {
  const raw = query.trim().toLowerCase();
  if (!raw) return false;
  // Users may still type "LR#" / "LR " even though the column no longer shows that prefix.
  const q = raw.replace(/^lr[#:\s-]*/i, "").trim() || raw;
  const label = tripListLrLabel(trip).toLowerCase();
  const serial = (trip.trip_number ?? "").trim().toLowerCase();
  return (
    label.includes(q) ||
    label.includes(raw) ||
    (serial.length > 0 && (serial.includes(q) || serial.includes(raw)))
  );
}

function compactSearchToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Trip ID search. `id` is normally the operational trip id; also match
 * booking_ref, trip number, and the raw operational fields.
 */
export function invoiceTripSearchIncludesTripId(
  trip: {
    id?: string | null;
    booking_ref?: string | null;
    trip_number?: string | null;
    trip_operational_code?: string | null;
    trip_code?: string | null;
    display_trip_id?: string | null;
  },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  const qCompact = compactSearchToken(q);
  return [
    trip.id,
    trip.booking_ref,
    trip.trip_number,
    trip.trip_operational_code,
    trip.trip_code,
    trip.display_trip_id,
  ].some((value) => {
    const raw = (value ?? "").trim().toLowerCase();
    if (!raw) return false;
    if (raw.includes(q)) return true;
    const compact = compactSearchToken(raw);
    return qCompact.length > 0 && compact.includes(qCompact);
  });
}

export function resolveInvoiceTripLrNumber(args: {
  bookingRef?: string | null;
  documentLrNumbers?: string[] | null;
}): string | null {
  const fromDocs = (args.documentLrNumbers ?? [])
    .map((value) => value.trim())
    .filter(Boolean);
  if (fromDocs.length > 0) return fromDocs[0] ?? null;
  const booking = (args.bookingRef ?? "").trim();
  return booking || null;
}

export function resolveInvoiceTripDriverName(args: {
  displayName?: string | null;
  lookupName?: string | null;
}): string | null {
  const display = (args.displayName ?? "").trim();
  if (display && display.toLowerCase() !== "unknown driver") return display;
  const lookup = (args.lookupName ?? "").trim();
  if (lookup && lookup.toLowerCase() !== "unknown driver") return lookup;
  return null;
}

export function resolveInvoiceTripSupplierName(args: {
  lookupName?: string | null;
}): string | null {
  const lookup = (args.lookupName ?? "").trim();
  if (lookup && lookup.toLowerCase() !== "unknown supplier") return lookup;
  return null;
}

export function invoiceTripOperationalSeedFromView(trip: {
  internal_id: string;
  id: string;
  client: string;
  client_id?: string | null;
  supplier_name: string;
  driver_name?: string | null;
  lr_number?: string | null;
  route?: string | null;
}): InvoiceTripOperationalSeed {
  const [pickup, drop] = (trip.route || "").split(/\s*➔\s*|\s*->\s*|\s*→\s*/);
  return {
    internal_id: trip.internal_id,
    id: trip.id,
    client: trip.client,
    client_id: trip.client_id,
    supplier_name: trip.supplier_name,
    driver_name: trip.driver_name ?? null,
    lr_number: trip.lr_number ?? null,
    from: pickup?.trim() || null,
    to: drop?.trim() || null,
  };
}

/** Bounded LR fill for Log POD only — never the POD tab's full trip list. */
export async function fillMissingInvoiceTripLrNumbers(
  seeds: InvoiceTripOperationalSeed[],
): Promise<InvoiceTripOperationalSeed[]> {
  const missing = seeds.filter((seed) => !(seed.lr_number ?? "").trim());
  if (missing.length === 0) return seeds;
  const index = await loadLrPodIndexByTripIds(
    missing.map((seed) => seed.internal_id),
  );
  return seeds.map((seed) => {
    if ((seed.lr_number ?? "").trim()) return seed;
    const lr = resolveInvoiceTripLrNumber({
      documentLrNumbers: index.get(seed.internal_id)?.lrNumbers ?? [],
    });
    return { ...seed, lr_number: lr };
  });
}
