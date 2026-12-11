# praveen/V1.0.55

## What
- **DB trigger + backfill (`20271211133000_copy_indent_extra_stops_to_trips.sql`):**
  - Added `AFTER INSERT ON public.trips` trigger `trg_trips_copy_indent_extra_stops` (`WHEN (NEW.indent_id IS NOT NULL)`) backed by `public.trips_copy_indent_extra_stops()` (`SECURITY DEFINER`, `SET search_path TO public`, `REVOKE ALL ... FROM PUBLIC`).
  - Copies `sequence`, `stop_type`, `location`, `latitude`, `longitude` from the indent's `route_extra_stops` rows with `organization_id = NEW.organization_id`, keeping the org charge split (`same org`: `client_charge` / `supplier_charge`; `supplier org`: `client_charge = indent.supplier_charge`, `supplier_charge = 0`).
  - Uses `NOT EXISTS` (no bare `ON CONFLICT DO NOTHING`) for idempotency against the partial unique index `route_extra_stops_trip_seq_uidx`. No exception swallow — if the copy fails, the trip insert/award fails too.
  - Added a transaction-local GUC guard (`app.copying_indent_stops`) to `public.sync_per_mt_trip_client_price_from_stops()`: turned `'on'` before copy/backfill via `set_config('app.copying_indent_stops', 'on', true)` and immediately turned `'off'` right after so later stop edits in the same transaction still recalculate normally.
  - Added an idempotent backfill for all existing indent-created trips missing `route_extra_stops` (including invoiced/ledgered trips), wrapped with a before/after snapshot across `(client_price, supplier_rate, indents.supplier_target)` that aborts if any row moves.
  - Added release set `supabase/release-sets/copy-indent-extra-stops-to-trips.versions`, Jest pin test, and migration contract test.
- **Single copy path (`features/trips/services/trips.service.ts`):**
  - Removed the `copyIndentExtraStopsToTrip` call from `createTrip` so the DB trigger is the single copy path and cannot collide on `(trip_id, sequence)`. Legacy `?indentId=` handling in `app/add-trip/index.tsx` left untouched for separate cleanup.
- **Voyage Manifest (`features/trips/components/trip-detail/TripDetailFinanceView.tsx`):**
  - Read trip stops via `useRouteExtraStopRowsFor("trip", trip.id)` and render `pickup → stops (in sequence) → drop` in Voyage Manifest while keeping the existing layout. Single-stop trips render identically.
- **Review follow-up (PR #241):**
  - Revoked `EXECUTE` on `public.trips_copy_indent_extra_stops()` from `authenticated` (in addition to `PUBLIC`) and updated the release-set SHA-256 + contract test.
  - Skipped `insertRouteExtraStops` in `createTrip` when `indent_id` is set so a form sending stops alongside `indent_id` cannot collide with the trigger's copied rows on `(trip_id, sequence)`.

## Why
- Multi-stop indents (e.g. Blue Star, Vengal → Pattukottai via Perambalur) showed stops during indent creation, but once assigned only pickup and drop appeared on the trip.
- Preprod check (2026-12-11): 63 indent-created trips missing stops (16 clean, 47 invoiced/ledgered), 0 cross-org per-MT. All real indent → trip flows use SQL RPCs (`create_trip_from_assigned_indent`, `create_trip_from_direct_quote`, `award_indent_to_trip`, `batch_award_indents_to_trips`, `award_market_bid`) which never copied `route_extra_stops`, and Trip Detail's Voyage Manifest never queried `route_extra_stops`.

### Trigger audit — proof that supplier side (`supplier_rate`, `supplier_target`) and `client_price` cannot move
- **Triggers on `public.route_extra_stops` (only 1 exists):**
  - `trg_route_extra_stops_sync_per_mt_client_price` (`AFTER INSERT OR UPDATE OR DELETE` → `sync_per_mt_trip_client_price_from_stops()`): returns immediately when `app.copying_indent_stops = 'on'` (executes zero `UPDATE`s). Even when unguarded, it only updates `trips.client_price`, never `supplier_rate` or `indents.supplier_target`.
- **Triggers on `public.trips`:**
  - Because `trg_trips_copy_indent_extra_stops` is `AFTER INSERT` and only inserts into `route_extra_stops`, and the GUC prevents `trg_route_extra_stops_sync_per_mt_client_price` from updating `trips`, **zero `UPDATE` triggers on `public.trips` fire** from the copy or backfill.
  - None of the other `AFTER INSERT` triggers on `public.trips` (`trg_seed_stop_execution_state`, `zzz_hub_project`, `trg_refresh_dashboard_trip_metrics`, `trg_trip_status_to_chat`) modify `client_price`, `supplier_rate`, or `indents.supplier_target`.
- **Backfill snapshot:** asserts `0` rows changed across `trips.client_price`, `trips.supplier_rate`, and `indents.supplier_target`.

## Areas
- `supabase/migrations/20271211133000_copy_indent_extra_stops_to_trips.sql`
- `supabase/release-sets/copy-indent-extra-stops-to-trips.versions`
- `supabase/migrations/__tests__/copyIndentExtraStopsToTripsReleaseSet.test.ts`
- `supabase/migrations/__tests__/copyIndentExtraStopsToTrips.migration.contract.test.ts`
- `features/trips/services/trips.service.ts`
- `features/trips/components/trip-detail/TripDetailFinanceView.tsx`

## Migrations
- `20271211133000_copy_indent_extra_stops_to_trips.sql` (release set: `copy-indent-extra-stops-to-trips`; additive, idempotent, `SET LOCAL lock_timeout = '5s'`).
- Rollback: drop `trg_trips_copy_indent_extra_stops` and `public.trips_copy_indent_extra_stops()`, remove the GUC guard from `public.sync_per_mt_trip_client_price_from_stops()`, restore `copyIndentExtraStopsToTrip` in `createTrip`, and delete backfilled `trip_id` stop rows if needed.

## Tested
- `npx jest --ci --silent supabase/migrations/__tests__/copyIndentExtraStopsToTripsReleaseSet.test.ts supabase/migrations/__tests__/copyIndentExtraStopsToTrips.migration.contract.test.ts` — 2 suites, 12 tests passed.
- `npx eslint features/trips/services/trips.service.ts features/trips/components/trip-detail/TripDetailFinanceView.tsx` — 0 errors.
- `git diff --check` — clean.
- Not clicked through yet: preprod migration push + live verification of the 5 org/pricing cases, supplier-user RLS test, and Voyage Manifest UI (pending Nihas pushing the migration to preprod).
