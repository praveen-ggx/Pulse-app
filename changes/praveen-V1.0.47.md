# praveen/V1.0.47

## What
- Keep indent kilograms / 1000 on `trips.load_tons` with no scale rounding, and recompute per-MT `client_price` from that exact weight. Backfill only trips whose stored tons are the old 2-decimal rounding of the linked indent.

## Why
- `trips.load_tons` was `numeric(10,2)`. An indent of 30116 kg (30.116 MT) at ₹2,520/MT was saved as 30.12 MT, so Finance showed ₹75,902.40 instead of ₹75,892.32. Indent creation itself was already correct.

## Areas
- `supabase/migrations/20271202123000_trips_load_tons_keep_indent_precision.sql`
- `supabase/migrations/__tests__/loadTonsExactPrecision.test.ts`
- `features/indents/utils/__tests__/indentDeployTripDetails.util.test.ts`

## Migrations
- `supabase/migrations/20271202123000_trips_load_tons_keep_indent_precision.sql`
- Widens `trips.load_tons` to unconstrained `numeric` after dropping `trips_apply_sale_rate_snapshot` (Postgres 0A000 if the trigger still names the column). Recreates the same trigger. The function copies sale fields as before, replaces a null or 2-decimal-rounded `load_tons` with `weight / 1000`, and still rounds the rupee product to paise. Execution-plan indents still force `client_price` to 0 and are excluded from the backfill.
- A second run is safe: the type change is skipped once the column has no scale, the trigger is dropped and created again, and rows that are already exact do not match the update.
- Does not change supplier rates, payment rows, or `terms_snapshot`. A pending advance whose snapshot still has the rounded tons must be approved again before it can be posted. Supplier payable is unchanged.
- Not applied by this PR. Nihas applies it on preprod after merge. Vasanth applies it on prod in the release, schema before the site deploy.

## Tested
- Contract tests for this migration and `indentWeightKgToTonsInput(30116)`: pass.
- Handoff counts: lint 46 (baseline 98), typecheck 317 (baseline 338), cycles 98 (baseline 98), lib-files 178 (baseline 178). Navigation policy: 69 passed.
- UI: not clicked through. No screen changes.
- Preprod migration list (CLI 2.121.0, project xbisiveavvbifbzyfhgy): `20271202123000` is local-only, file is non-empty, and it is not in `FROZEN.versions`. Not applied by this PR.
