import type { TripRow } from "@/features/trips/services/trips.service";
import {
  isSelfAccountingTrip,
  offlineEnteredBilled,
  parseDcoPartyTagFromNotes,
} from "@/features/drivers/utils/dcoTripPartyTag.util";
import {
  tripEarningsForDriver,
  type DriverTripPayoutTerms,
} from "@/features/drivers/utils/driverUtils.util";

export type DriverWalletEarningsContext = {
  /** The driver's connected fleet dispatched this trip. */
  isFleetDispatched: boolean;
  /** Real agreed payout terms exist for this trip's driver and org. */
  hasAgreedPayoutTerms: boolean;
  payoutTerms?: DriverTripPayoutTerms | null;
  /** Orgs the driver works for. Scopes earnings so a broker's copy earns nothing. */
  driverOrgIds: readonly string[];
  /**
   * Captured cash for this trip. Ignored by `driverWalletTripEarnings` (use
   * `receivedAmountForTrip` / `driverWalletTripRevenue`). Kept optional so
   * existing Wallet call sites that still pass it typecheck.
   */
  received?: number;
};

/**
 * The amount shown as the driver's earnings for one trip on the Wallet Earnings tab.
 *
 * - Self-managed trips (self-accounting marker) are driver receivables, not earnings.
 * - Fleet trip: the agreed payout only, and ₹0 without agreed terms (unchanged).
 * - Any other trip: the amount the driver typed on a shipper tag (`entered`, or an
 *   old tag that is not a client_price / supplier_rate guess); otherwise the guarded
 *   earnings figure (DCO `supplier_rate`, an explicit `driver_commission`, or agreed
 *   terms), with `driverOrgIds` applied. Captured cash is not an earnings input.
 *
 * Never the trip's `client_price`. That is the shipper's (or a broker's client's)
 * price, not the driver's pay. The broker's money row of an awarded load
 * (docs/TRIP_VARIANTS.md §4) also carries the driver; `driverOrgIds` keeps it at ₹0.
 */
export function driverWalletTripEarnings(
  trip: TripRow,
  ctx: DriverWalletEarningsContext,
): number {
  if (isSelfAccountingTrip(trip)) return 0;
  // Self-managed tips are often saved with no driver row. They are receivables.
  if (
    !String(trip.driver_id ?? "").trim() &&
    String(trip.source ?? "").trim().toLowerCase() === "manual"
  ) {
    return 0;
  }
  if (ctx.isFleetDispatched) {
    return ctx.hasAgreedPayoutTerms
      ? tripEarningsForDriver(trip, ctx.payoutTerms ?? undefined, ctx.driverOrgIds)
      : 0;
  }
  const source = String(trip.source ?? "").trim().toLowerCase();
  if (source !== "market_bid") {
    const typed = offlineEnteredBilled(trip.notes, [
      Number(trip.client_price ?? 0),
      Number(trip.supplier_rate ?? 0),
    ]);
    if (typed > 0) return typed;
  }
  // tripEarningsForDriver returns 0 for the estimated basis, which is the only
  // path that reads client_price directly.
  return tripEarningsForDriver(trip, ctx.payoutTerms ?? undefined, ctx.driverOrgIds);
}

function isUnassignedManualTrip(trip: TripRow): boolean {
  return (
    !String(trip.driver_id ?? "").trim() &&
    String(trip.source ?? "").trim().toLowerCase() === "manual"
  );
}

function isForeignBrokerCopy(trip: TripRow, ctx: DriverWalletEarningsContext): boolean {
  if (isSelfAccountingTrip(trip) || isUnassignedManualTrip(trip)) return false;
  const owned = new Set(
    ctx.driverOrgIds.map((id) => String(id ?? "").trim()).filter((id) => id !== ""),
  );
  const tripOrg = String(trip.organization_id ?? "").trim();
  const commission = Number(trip.driver_commission ?? 0) || 0;
  return owned.size > 0 && tripOrg !== "" && !owned.has(tripOrg) && commission <= 0;
}

export function receivedAmountForTrip(
  receivedByTripId: Record<string, number> | null | undefined,
  tripId: string | null | undefined,
): number {
  const id = String(tripId ?? "").trim();
  if (!id || !receivedByTripId) return 0;
  const direct = receivedByTripId[id] ?? receivedByTripId[String(tripId)];
  return Math.max(0, Math.round(Number(direct) || 0));
}

/**
 * Driver yield for the Wallet Earnings list (hero + dated rows).
 * Tagged Yield is the sale. Never shipper `client_price` or `supplier_rate`
 * on an offline assignment.
 */
export function driverWalletTripRevenue(
  trip: TripRow,
  ctx: DriverWalletEarningsContext,
  received = 0,
): number {
  if (isForeignBrokerCopy(trip, ctx)) return 0;
  const tagged = parseDcoPartyTagFromNotes(trip.notes)?.billed;
  const taggedAmt = tagged != null && tagged > 0 ? Math.round(tagged) : 0;
  const cash = Math.max(0, Math.round(Number(received) || 0));
  const isSelf = isSelfAccountingTrip(trip) || isUnassignedManualTrip(trip);

  if (isSelf) {
    return Math.max(taggedAmt, cash);
  }
  const source = String(trip.source ?? "").trim().toLowerCase();
  if (source !== "market_bid" && !ctx.isFleetDispatched) {
    const typed = offlineEnteredBilled(trip.notes, [
      Number(trip.client_price ?? 0),
      Number(trip.supplier_rate ?? 0),
    ]);
    if (typed > 0) return typed;
  }

  const earned = driverWalletTripEarnings(trip, ctx);
  const commission = Number(trip.driver_commission ?? 0) || 0;
  const commissionAmt = commission > 0 ? Math.round(commission) : 0;
  if (ctx.isFleetDispatched) return Math.max(earned, commissionAmt);
  return earned;
}

export type DriverWalletRevenueSource = "self" | "offline" | "fleet";

/** Self-Managed book vs shipper offline vs employer fleet. */
export function driverWalletRevenueSource(
  trip: TripRow,
  isFleetDispatched = false,
): DriverWalletRevenueSource {
  if (isSelfAccountingTrip(trip) || isUnassignedManualTrip(trip)) return "self";
  if (isFleetDispatched) return "fleet";
  return "offline";
}
