import type { TripRow } from "@/features/trips/services/trips.service";
import { isSelfAccountingTrip } from "@/features/drivers/utils/dcoTripPartyTag.util";
import { tripReceivableBilled } from "@/features/drivers/utils/driverPartyReceivables.util";

export type SelfManagedTripPnl = {
  sales: number;
  received: number;
  expenses: number;
  margin: number;
  due: number;
};

export function isSelfManagedTripDetail(
  trip: TripRow | null | undefined,
): trip is TripRow {
  return !!trip && isSelfAccountingTrip(trip);
}

/** P&L for a Self-Managed trip: sales floor at collected cash. */
export function selfManagedTripPnl(input: {
  billed: number;
  received: number;
  expenses: number;
}): SelfManagedTripPnl {
  const received = Math.max(0, Math.round(Number(input.received) || 0));
  const expenses = Math.max(0, Math.round(Number(input.expenses) || 0));
  const billed = Math.max(0, Math.round(Number(input.billed) || 0));
  const sales = Math.max(billed, received);
  return {
    sales,
    received,
    expenses,
    margin: sales - expenses,
    due: Math.max(0, sales - received),
  };
}

export function selfManagedTripPnlFromTrip(
  trip: TripRow,
  received: number,
  expenses: number,
): SelfManagedTripPnl {
  return selfManagedTripPnl({
    billed: tripReceivableBilled(trip),
    received,
    expenses,
  });
}
