/**
 * NON-DCO trip authority — who allocated or initiated the trip.
 * Separate from commercial category (Fleet / Marketplace) and operating mode (DCO).
 *
 * Derived from existing signals. No new column.
 * - DRIVER_INITIATED: self-accounting notes marker (driver AR book).
 * - FLEET_ASSIGNED: employer dispatched or connected fleet mark.
 * - SHIPPER_ASSIGNED: tracked trip that is not fleet-dispatched and not driver-initiated.
 * Marketplace (`source === market_bid` / source_market_bid_id) is a commercial
 * category, not a fourth assignment authority.
 */
import { isSelfAccountingTrip } from "@/features/drivers/utils/dcoTripPartyTag.util";
import { isDcoOperatingTrip } from "@/features/trips/domain/tripDcoOperating";
import { driverJobSource } from "./driverOperatingMode";

export type DriverAssignmentAuthority =
  | "SHIPPER_ASSIGNED"
  | "FLEET_ASSIGNED"
  | "DRIVER_INITIATED";

export type DriverTripCategory = "FLEET" | "MARKETPLACE" | "OTHER";
export type DriverTripOperatingModeDim = "DCO" | "NON_DCO";

export type DriverTripLike = {
  source?: string | null;
  operating_mode?: string | null;
  notes?: string | null;
  supplier_id?: string | null;
  source_market_bid_id?: string | null;
  driver_id?: string | null;
};

/** Compact card chip: Self-Managed / Offline / Fleet / Marketplace. */
export type DriverTripCardType = "self" | "offline" | "fleet" | "marketplace";

/** Trusted marketplace origin only — never from driver self-classification. */
export function isTrustedMarketplaceTrip(trip: DriverTripLike): boolean {
  if (String(trip.source ?? "").trim() === "market_bid") return true;
  return String(trip.source_market_bid_id ?? "").trim().length > 0;
}

/**
 * Who allocated or initiated the trip.
 * Fleet dispatch wins over residual shipper lane.
 * Self-accounting marker is driver-initiated even if source is `manual`.
 */
export function resolveDriverAssignmentAuthority(
  trip: DriverTripLike,
  isFleetDispatched = false,
): DriverAssignmentAuthority {
  if (isSelfAccountingTrip(trip)) return "DRIVER_INITIATED";
  if (isFleetDispatched) return "FLEET_ASSIGNED";
  if (isTrustedMarketplaceTrip(trip) || driverJobSource(trip) === "marketplace_award") {
    // Marketplace is a category. Assignment authority stays shipper-side
    // unless an employer fleet actually dispatched it (handled above).
    return "SHIPPER_ASSIGNED";
  }
  return "SHIPPER_ASSIGNED";
}

export function resolveDriverTripCategory(
  trip: DriverTripLike,
  isFleetDispatched = false,
): DriverTripCategory {
  if (isTrustedMarketplaceTrip(trip) || driverJobSource(trip) === "marketplace_award") {
    return "MARKETPLACE";
  }
  if (resolveDriverAssignmentAuthority(trip, isFleetDispatched) === "FLEET_ASSIGNED") {
    return "FLEET";
  }
  return "OTHER";
}

export function resolveDriverTripOperatingMode(
  trip: DriverTripLike,
): DriverTripOperatingModeDim {
  return isDcoOperatingTrip(trip) ? "DCO" : "NON_DCO";
}

export function driverAssignmentAuthorityLabel(
  authority: DriverAssignmentAuthority,
): string {
  if (authority === "FLEET_ASSIGNED") return "Fleet Trip";
  if (authority === "DRIVER_INITIATED") return "Self-Managed";
  return "Shipper-Assigned";
}

export function driverTripCategoryLabel(category: DriverTripCategory): string {
  if (category === "MARKETPLACE") return "Marketplace";
  if (category === "FLEET") return "Fleet";
  return "Other";
}

/** Card line. Marketplace stays a category badge, not an assignment authority. */
export function driverTripCardKindLabel(
  trip: DriverTripLike,
  isFleetDispatched = false,
): string {
  const authority = resolveDriverAssignmentAuthority(trip, isFleetDispatched);
  const category = resolveDriverTripCategory(trip, isFleetDispatched);
  const base = driverAssignmentAuthorityLabel(authority);
  if (category === "MARKETPLACE" && authority !== "DRIVER_INITIATED") {
    return `${base} · Marketplace`;
  }
  return base;
}

export function resolveDriverTripCardType(
  trip: DriverTripLike,
  isFleetDispatched = false,
): DriverTripCardType {
  if (isSelfAccountingTrip(trip)) return "self";
  if (
    !String(trip.driver_id ?? "").trim() &&
    String(trip.source ?? "").trim().toLowerCase() === "manual"
  ) {
    return "self";
  }
  if (isTrustedMarketplaceTrip(trip) || driverJobSource(trip) === "marketplace_award") {
    return "marketplace";
  }
  if (
    isFleetDispatched ||
    resolveDriverAssignmentAuthority(trip, isFleetDispatched) === "FLEET_ASSIGNED"
  ) {
    return "fleet";
  }
  return "offline";
}

export function driverTripCardTypeLabel(type: DriverTripCardType): string {
  if (type === "self") return "Self-Managed";
  if (type === "marketplace") return "Marketplace";
  if (type === "fleet") return "Fleet";
  return "Offline";
}
