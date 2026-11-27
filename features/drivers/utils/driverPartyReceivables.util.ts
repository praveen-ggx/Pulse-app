/**
 * DCO Self tab — party-level receivables (Finance Clients list).
 * Marketplace awards roll up as one party; shipper phone assignments
 * roll up per client / assigning shipper.
 */
import {
  driverHistoryLane,
  type DriverHistoryLane,
} from "@/features/drivers/domain/driverOperatingMode";
import {
  isSelfAccountingTrip,
  offlineEnteredBilled,
  offlineTripAmount,
  parseDcoPartyTagFromNotes,
} from "@/features/drivers/utils/dcoTripPartyTag.util";
import { tripEarningsDetailForDriver } from "@/features/drivers/utils/driverUtils.util";
import type { TripRow } from "@/features/trips/services/trips.service";

export type DriverReceivableKind = "marketplace" | "shipper";

export type DriverPartyReceivable = {
  id: string;
  kind: DriverReceivableKind;
  name: string;
  subtitle: string;
  /** Operational / tracking trips — Self accounting tips are excluded. */
  trips: number;
  /** Payment-only offline tips from Wallet Add trip (shown as +N self). */
  selfTrips: number;
  billed: number;
  received: number;
  due: number;
};

export { isSelfAccountingTrip } from "@/features/drivers/utils/dcoTripPartyTag.util";

export const MARKETPLACE_PARTY_ID = "marketplace";
/** Offline trip not yet tagged to a Self shipper / middleman. */
export const UNTAGGED_PARTY_ID = "untagged";

export function isTripTaggedToParty(
  trip: Pick<TripRow, "client_id" | "notes"> | null | undefined,
): boolean {
  if (String(trip?.client_id ?? "").trim()) return true;
  return parseDcoPartyTagFromNotes(trip?.notes) != null;
}

/**
 * Tag / retag is only for the driver's own offline book.
 * Marketplace (DCO) and fleet (employer) trips are already integrated — no tag.
 */
export function canTagPartyOnTrip(
  trip: Pick<TripRow, "source" | "operating_mode"> | null | undefined,
  isFleetDispatched = false,
): boolean {
  if (!trip) return false;
  return receivableLaneForTrip(trip, isFleetDispatched) === "offline";
}

/** Offline trips only. Marketplace always bills the listing shipper — never tag. */
export function tripNeedsPartyTag(
  trip: Pick<TripRow, "source" | "operating_mode" | "client_id" | "notes"> | null | undefined,
  isFleetDispatched = false,
): boolean {
  if (!trip) return false;
  if (!canTagPartyOnTrip(trip, isFleetDispatched)) return false;
  return !isTripTaggedToParty(trip);
}

export type DriverPartyTripLine = {
  trip: TripRow;
  billed: number;
  received: number;
  due: number;
};

export function shipperPartyIdForTrip(trip: TripRow): string {
  return shipperPartyKey(trip).id;
}

/** True for placeholders / CRM short codes (AMzg), not multi-word labels. */
export function isWeakPartyLabel(value: string | null | undefined): boolean {
  const v = String(value ?? "").trim();
  if (!v || v === "Party" || v === "Shipper" || v === "Untagged") return true;
  // Short alphanumeric codes without spaces (AMzg, ARR) — not "ADANI GROUPS".
  if (v.length <= 6 && !/\s/.test(v) && /^[A-Za-z0-9._-]+$/.test(v)) return true;
  return false;
}

/**
 * Prefer the human / tagged label over short client codes.
 * Notes-tag and deliberate book names beat CRM codes like "AMzg".
 */
export function preferPartyDisplayName(
  current: string | null | undefined,
  candidate: string | null | undefined,
): string {
  const a = String(current ?? "").trim();
  const b = String(candidate ?? "").trim();
  // Keep the deliberate Untagged bucket label unless a real name arrives.
  if (a === "Untagged" && isWeakPartyLabel(b)) return "Untagged";
  if (isWeakPartyLabel(b)) return a || "Party";
  if (isWeakPartyLabel(a) || a === "Untagged") return b;
  // Longer label usually wins (ADANI GROUPS over a short alternate).
  if (b.length >= a.length + 2) return b;
  return a;
}

function marketplaceShipperName(trip: TripRow): string {
  const clientName = String(trip.client_name ?? "").trim();
  const orgName = String(trip.organization_name ?? "").trim();
  const noted = parseDcoPartyTagFromNotes(trip.notes)?.name?.trim() || "";
  // Notes tag (if any) is the driver's chosen label; else listing shipper / org.
  return preferPartyDisplayName(
    preferPartyDisplayName(noted, clientName),
    orgName,
  ) || "Shipper";
}

/** Shipper / client name. Marketplace uses the listing shipper; offline uses the tagged party. */
export function tripReceivablePartyName(trip: TripRow): string {
  if (String(trip.source ?? "").trim() === "market_bid") {
    return marketplaceShipperName(trip);
  }
  return shipperPartyKey(trip).name;
}

/**
 * Display name for a trip's party.
 * Priority: notes tag (canonical) → book/collection label → client_name.
 * Once a trip is tagged, every related payment uses that tagged name —
 * prior short capture labels (AMzg) do not stick around as a second party.
 */
export function resolveTripPartyDisplayName(
  trip: TripRow | null | undefined,
  bookFallback?: string | null,
): string {
  if (!trip) {
    const book = String(bookFallback ?? "").trim();
    return book && book !== "Party" ? book : "Party";
  }
  if (String(trip.source ?? "").trim() === "market_bid") {
    return marketplaceShipperName(trip);
  }
  const noted = parseDcoPartyTagFromNotes(trip.notes)?.name?.trim() || "";
  if (noted) return noted;

  const book = String(bookFallback ?? "").trim();
  if (book && book !== "Party") return book;

  const tagged = shipperPartyKey(trip);
  if (tagged.id === UNTAGGED_PARTY_ID) return "Untagged";
  return tagged.name || "Party";
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string | null | undefined): boolean {
  return UUID_RE.test((value ?? "").trim());
}

/** Client / shipper-org ids used to resolve the party profile avatar. */
export function partyAvatarLookup(
  partyId: string,
  trips: TripRow[],
): { clientId: string | null; orgId: string | null } {
  const first = trips[0];
  const tripClientId = String(first?.client_id ?? "").trim() || null;
  const tripOrgId = String(first?.organization_id ?? "").trim() || null;
  // Marketplace: the trip's organization IS the listing shipper, so its logo
  // is the right fallback. Offline / Self parties must not borrow it.
  const shipperOrgFallback =
    String(first?.source ?? "").trim() === "market_bid" ? tripOrgId : null;

  if (!partyId || partyId === MARKETPLACE_PARTY_ID || partyId === UNTAGGED_PARTY_ID) {
    return { clientId: null, orgId: null };
  }
  if (partyId.startsWith("shipper:org:")) {
    const orgId = partyId.slice("shipper:org:".length).trim();
    return { clientId: tripClientId, orgId: isUuid(orgId) ? orgId : tripOrgId };
  }
  // Client / offline Self parties never borrow the trip's organization: that
  // org owns the trip (e.g. the DCO's own workspace or the assigning fleet),
  // so its logo is not the party's. A client row brings its own photo or
  // linked-org logo; an offline party with neither falls back to initials.
  if (partyId.startsWith("shipper:name:") || partyId === "shipper:unknown") {
    return { clientId: tripClientId, orgId: shipperOrgFallback };
  }
  if (partyId.startsWith("shipper:")) {
    const rest = partyId.slice("shipper:".length).trim();
    return {
      clientId: isUuid(rest) ? rest : tripClientId,
      orgId: shipperOrgFallback,
    };
  }
  return { clientId: tripClientId, orgId: shipperOrgFallback };
}

/**
 * Offline amount the driver typed for this trip (entered tag, or a pre-release
 * tag that is not the app's old guess). Never a calculated figure.
 */
export function offlineTripEnteredBilled(trip: TripRow): number {
  return offlineEnteredBilled(trip.notes, offlineLegacyGuesses(trip));
}

/** What the app used to pre-fill on an offline tag (10% guess / trip price). */
export function offlineLegacyGuesses(trip: TripRow): number[] {
  return [tripEarningsDetailForDriver(trip).amount, Number(trip.client_price ?? 0)];
}

/**
 * Offline flow: every amount is typed by the driver — never a 10% guess, the
 * trip price, or an old app-filled tag amount. Billed = the amount the driver
 * typed when tagging, or what they captured if that is more (captured money is
 * the ledger truth). Nothing typed and nothing captured → 0.
 * Without `opts.lane` the legacy rule applies (marketplace callers).
 */
export function tripReceivableBilled(
  trip: TripRow,
  opts?: { lane?: DriverHistoryLane; received?: number },
): number {
  if (opts?.lane === "offline") {
    return offlineTripAmount(trip.notes, opts.received, offlineLegacyGuesses(trip));
  }
  const noted = parseDcoPartyTagFromNotes(trip.notes)?.billed;
  if (noted && noted > 0) return noted;
  const agreed = tripEarningsDetailForDriver(trip);
  if (agreed.amount > 0) return agreed.amount;
  return Math.max(0, Math.round(Number(trip.client_price ?? 0) || 0));
}

/** Collapse "NVIDIA" / "nvidia " for Self tip vs book-party id mismatches. */
export function normalizePartyNameKey(name: string | null | undefined): string {
  return String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function preferShipperPartyId(a: string, b: string): string {
  const score = (id: string): number => {
    if (!id || id === UNTAGGED_PARTY_ID) return 0;
    const rest = id.startsWith("shipper:") ? id.slice("shipper:".length) : id;
    if (isUuid(rest)) return 4;
    if (rest.startsWith("name:")) return 3;
    if (rest.startsWith("offline:")) return 2;
    return 1;
  };
  return score(b) > score(a) ? b : a;
}

function shipperPartyKey(trip: TripRow): { id: string; name: string } {
  const clientId = String(trip.client_id ?? "").trim();
  const clientName = String(trip.client_name ?? "").trim();
  const noted = parseDcoPartyTagFromNotes(trip.notes);
  // Notes hold the tagged Self party label — that is the commercial name.
  // Never fall back to organization_name (assigned-by / fleet owner).
  const taggedName =
    (noted?.name && noted.name.trim()) ||
    (!isWeakPartyLabel(clientName) ? clientName : "") ||
    clientName ||
    "";
  // Prefer a stable UUID (book client / notes tag) so ops + Self tips share a row.
  const uuidId =
    (isUuid(clientId) ? clientId : "") ||
    (noted?.id && isUuid(noted.id) ? noted.id.trim() : "");
  if (uuidId) {
    return {
      id: `shipper:${uuidId}`,
      name: taggedName || "Party",
    };
  }
  // Assigned-by / trip org is not the commercial party — Untagged until tagged.
  // When a notes tag exists with a non-UUID id (offline:nvidia), group by the
  // commercial name so pending/offline ids do not split the same party.
  if (noted) {
    // Brand names like "Ajio" / "NVIDIA" are short enough to look like CRM
    // codes — still group by the tagged label so Self tips do not split.
    if (taggedName) {
      const slug = taggedName
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9-]/g, "");
      return {
        id: `shipper:name:${slug || "party"}`,
        name: taggedName,
      };
    }
    return {
      id: `shipper:${noted.id}`,
      name: "Party",
    };
  }
  if (clientId) {
    return {
      id: `shipper:${clientId}`,
      name: taggedName || "Party",
    };
  }
  return { id: UNTAGGED_PARTY_ID, name: "Untagged" };
}

/**
 * Self tips often land with offline:/pending ids while the book party has a
 * UUID — coalesce those into one receivable row by commercial name.
 */
function coalesceShippersByDisplayName(
  shippers: Map<
    string,
    { name: string; trips: number; selfTrips: number; billed: number; received: number }
  >,
): Map<
  string,
  { name: string; trips: number; selfTrips: number; billed: number; received: number }
> {
  type Acc = {
    id: string;
    name: string;
    trips: number;
    selfTrips: number;
    billed: number;
    received: number;
  };
  const byName = new Map<string, Acc>();
  for (const [id, row] of shippers) {
    if (id === UNTAGGED_PARTY_ID) {
      byName.set(id, { id, ...row });
      continue;
    }
    const nameKey = normalizePartyNameKey(row.name);
    // Short brand names (Ajio, NVIDIA) must still coalesce — do not treat
    // isWeakPartyLabel as a reason to keep separate receivable rows.
    if (!nameKey || nameKey === "party") {
      byName.set(`id:${id}`, { id, ...row });
      continue;
    }
    const prev = byName.get(nameKey);
    if (!prev) {
      byName.set(nameKey, { id, ...row });
      continue;
    }
    byName.set(nameKey, {
      id: preferShipperPartyId(prev.id, id),
      name: preferPartyDisplayName(prev.name, row.name),
      trips: prev.trips + row.trips,
      selfTrips: prev.selfTrips + row.selfTrips,
      billed: prev.billed + row.billed,
      received: prev.received + row.received,
    });
  }
  const out = new Map<
    string,
    { name: string; trips: number; selfTrips: number; billed: number; received: number }
  >();
  for (const acc of byName.values()) {
    out.set(acc.id, {
      name: acc.name,
      trips: acc.trips,
      selfTrips: acc.selfTrips,
      billed: acc.billed,
      received: acc.received,
    });
  }
  return out;
}

export function receivableLaneForTrip(
  trip: Pick<TripRow, "source" | "operating_mode">,
  isFleetDispatched: boolean,
): DriverHistoryLane {
  return driverHistoryLane(trip, isFleetDispatched);
}

export function buildDriverPartyReceivables(
  trips: TripRow[],
  receivedByTripId: Record<string, number>,
  isFleetDispatched: (trip: TripRow) => boolean,
  /** Book / capture labels keyed by trip — fills short client codes (AMzg → Adani). */
  partyNameByTripId?: Record<string, string> | null,
): DriverPartyReceivable[] {
  let marketBilled = 0;
  let marketReceived = 0;
  let marketTrips = 0;
  const shippers = new Map<
    string,
    { name: string; trips: number; selfTrips: number; billed: number; received: number }
  >();

  for (const trip of trips) {
    const lane = receivableLaneForTrip(trip, isFleetDispatched(trip));
    if (lane === "fleet") continue;
    const received = Math.max(0, Math.round(Number(receivedByTripId[trip.id] ?? 0) || 0));
    const billed = tripReceivableBilled(trip, { lane, received });
    const selfTip = isSelfAccountingTrip(trip);
    if (lane === "marketplace") {
      // Marketplace awards stay on the main trip count (never Self tips).
      marketTrips += 1;
      marketBilled += billed;
      marketReceived += received;
      continue;
    }
    const party = shipperPartyKey(trip);
    // Tagged trip name is canonical. Book labels only upgrade weak codes
    // (AMzg → ADANI GROUPS) — never overwrite a real tag with a short capture.
    const bookName =
      party.id === UNTAGGED_PARTY_ID
        ? ""
        : String(partyNameByTripId?.[trip.id] ?? "").trim();
    const displayName = resolveTripPartyDisplayName(trip, bookName);
    const prev = shippers.get(party.id);
    if (prev) {
      if (selfTip) prev.selfTrips += 1;
      else prev.trips += 1;
      prev.billed += billed;
      prev.received += received;
      prev.name = preferPartyDisplayName(prev.name, displayName);
    } else {
      shippers.set(party.id, {
        name: displayName,
        trips: selfTip ? 0 : 1,
        selfTrips: selfTip ? 1 : 0,
        billed,
        received,
      });
    }
  }

  const coalescedShippers = coalesceShippersByDisplayName(shippers);

  const rows: DriverPartyReceivable[] = [];
  if (marketTrips > 0) {
    rows.push({
      id: MARKETPLACE_PARTY_ID,
      kind: "marketplace",
      name: "Marketplace",
      subtitle: "Pulse Exchange receivable",
      trips: marketTrips,
      selfTrips: 0,
      billed: marketBilled,
      received: marketReceived,
      due: Math.max(0, marketBilled - marketReceived),
    });
  }

  const shipperRows = [...coalescedShippers.entries()]
    .map(([id, row]) => ({
      id,
      kind: "shipper" as const,
      name: row.name,
      subtitle:
        id === UNTAGGED_PARTY_ID
          ? "Tag a shipper or middleman"
          : "Shipper · client receivable",
      trips: row.trips,
      selfTrips: row.selfTrips,
      billed: row.billed,
      received: row.received,
      due: Math.max(0, row.billed - row.received),
    }))
    .sort((a, b) => {
      if (a.id === UNTAGGED_PARTY_ID) return -1;
      if (b.id === UNTAGGED_PARTY_ID) return 1;
      return b.due - a.due || b.billed - a.billed || a.name.localeCompare(b.name);
    });

  return [...rows, ...shipperRows];
}

export function tripsForDriverParty(
  trips: TripRow[],
  receivedByTripId: Record<string, number>,
  isFleetDispatched: (trip: TripRow) => boolean,
  partyId: string,
  /** When set, also include tips whose commercial name matches (UUID vs offline id). */
  partyName?: string | null,
): DriverPartyTripLine[] {
  const nameKey = normalizePartyNameKey(partyName);
  const lines: DriverPartyTripLine[] = [];
  for (const trip of trips) {
    const lane = receivableLaneForTrip(trip, isFleetDispatched(trip));
    if (lane === "fleet") continue;
    const party = shipperPartyKey(trip);
    const match =
      partyId === MARKETPLACE_PARTY_ID
        ? lane === "marketplace"
        : lane !== "marketplace" &&
          (party.id === partyId ||
            (partyId !== UNTAGGED_PARTY_ID &&
              nameKey.length > 0 &&
              nameKey !== "party" &&
              normalizePartyNameKey(party.name) === nameKey));
    if (!match) continue;
    const received = Math.max(0, Math.round(Number(receivedByTripId[trip.id] ?? 0) || 0));
    const billed = tripReceivableBilled(trip, { lane, received });
    lines.push({
      trip,
      billed,
      received,
      due: Math.max(0, billed - received),
    });
  }
  lines.sort((a, b) => {
    const da = new Date(a.trip.pickup_date ?? a.trip.completed_at ?? a.trip.created_at ?? "").getTime();
    const db = new Date(b.trip.pickup_date ?? b.trip.completed_at ?? b.trip.created_at ?? "").getTime();
    return (Number.isFinite(db) ? db : 0) - (Number.isFinite(da) ? da : 0);
  });
  return lines;
}

export function summarizeDriverPartyReceivables(rows: DriverPartyReceivable[]): {
  billed: number;
  received: number;
  due: number;
  collectionPercent: number;
} {
  let billed = 0;
  let received = 0;
  for (const row of rows) {
    billed += row.billed;
    received += row.received;
  }
  const due = Math.max(0, billed - received);
  const collectionPercent = billed > 0 ? Math.round((received / billed) * 100) : 0;
  return { billed, received, due, collectionPercent };
}
