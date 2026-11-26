import { supabase } from "@/lib/supabase";
import type { TripRow } from "@/features/trips/services/trips.service";
import { driverRowToTripRow, type DriverTripRow } from "@/types/trip-views";

const OWNER_TRIP_SELECT =
  "id, organization_id, driver_id, owner_user_id, created_by_user_id, trip_number, status, source, operating_mode, pickup_area, drop_location, pickup_date, pickup_lat, pickup_lon, drop_lat, drop_lon, notes, client_id, client_name, client_price, started_at, completed_at, created_at, updated_at, deleted_at";

/**
 * Self-Managed / indie tips often have no fleet driver_id, so
 * get_driver_owned_trip (trips_driver_view) returns nothing.
 * Fall back to a row the signed-in user owns or created.
 */
async function getAuthOwnedTripById(
  tripId: string,
): Promise<{ error: Error | null; trip: TripRow | null }> {
  const { data: authData, error: authError } = await supabase().auth.getUser();
  const uid = String(authData?.user?.id ?? "").trim();
  if (authError) return { error: new Error(authError.message), trip: null };
  if (!uid) return { error: null, trip: null };

  const { data, error } = await supabase()
    .from("trips")
    .select(OWNER_TRIP_SELECT)
    .eq("id", tripId)
    .is("deleted_at", null)
    .or(`owner_user_id.eq.${uid},created_by_user_id.eq.${uid}`)
    .maybeSingle();

  if (error) return { error: new Error(error.message), trip: null };
  return { error: null, trip: (data as TripRow | null) ?? null };
}

/**
 * D1 miss-path read: Home → Odometer / Expense when the mounted parent trip
 * is absent. Identity is auth.uid() inside get_driver_owned_trip. Not a
 * replacement for getAccessibleTripById (office / dispatcher).
 */
export async function getDriverOwnedTrip(
  tripId: string,
): Promise<{ error: Error | null; trip: TripRow | null }> {
  const id = String(tripId ?? "").trim();
  if (!id) return { error: null, trip: null };

  const { data, error } = await supabase().rpc("get_driver_owned_trip", {
    p_trip_id: id,
  });
  if (!error) {
    const row = Array.isArray(data) ? data[0] : data;
    if (row) {
      return { error: null, trip: driverRowToTripRow(row as DriverTripRow) };
    }
  }

  const owned = await getAuthOwnedTripById(id);
  if (owned.trip) return owned;
  if (error) return { error: new Error(error.message), trip: null };
  return owned;
}
