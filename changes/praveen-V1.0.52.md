# praveen/V1.0.52

## What
- A Per MT client total is always rate times tonnes plus the extra-stop client charges. This holds when the trip is created, when the tonnes or the unit rate change, and when the stop rows are added, edited, or removed.
- Once the trip has its own stop rows, those charges are used. Until then, the indent's stop charges are used. A create that already included the charges, before the stop rows are written, keeps that amount.
- Existing Per MT trips whose client total is still exactly rate times tonnes, and which have a stop client charge, get that charge added back.

## Why
- Indent save stores the stop inside the client total and keeps the stop row as the breakdown. Creating the trip recomputed the total from the unit rate and the tonnes, so Sunflag's receivable dropped the stop while a Per trip total such as Blue Star did not.

## Areas
- `supabase/migrations/20271208124500_per_mt_trip_client_price_keeps_extra_stops.sql`
- `supabase/migrations/__tests__/perMtTripClientPriceKeepsExtraStops.migration.contract.test.ts`

## Migrations
- `20271208124500_per_mt_trip_client_price_keeps_extra_stops.sql` — replaces `trips_apply_sale_rate_snapshot`, adds the stop-charge lookup, and keeps the trip total in step with `route_extra_stops`. Repairs stripped Per MT totals. No table change. Per trip, supplier rate, and Commerce plan trips (client price stays 0) are unchanged.
- **Note for Nihas / Vasanth:** This SQL was already run by hand in the SQL Editor on preprod and prod, so the objects are live but version `20271208124500` is not yet recorded in `supabase_migrations.schema_migrations`. The script is idempotent (`CREATE OR REPLACE`, `DROP TRIGGER IF EXISTS`, and the backfill only touches rows still equal to the stripped product), so either pushing it normally or running `supabase migration repair --status applied 20271208124500 --linked` will bring history in sync safely.

## Tested
- Contract test (`perMtTripClientPriceKeepsExtraStops.migration.contract.test.ts`) and `loadTonsExactPrecision.test.ts` pass.
- Verified on preprod UI (`SAT812GOGTRIP002376`): Per MT client receivable includes the extra-stop client charge; supplier payable is unchanged; Finance / Advance Payment / Invoicing paths verified consistent.
