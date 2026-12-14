# nihas/V1.0.113

## What
- Network Goals get a server table (one store per org) so targets can sync across devices; only an active owner/admin may write it.

## Why
- Goals were stored only in the browser, so two devices with the same login showed different targets.

## Areas
- `supabase/migrations/20271209124730_organization_network_goals.sql`, `20271214045641_network_goals_write_owner_admin_only.sql` + release set `network-goals`

## Migrations
- `20271209124730_organization_network_goals`: table `organization_network_goals` (org_id PK, store jsonb, RLS for org members). Already applied on preprod.
- `20271214045641_network_goals_write_owner_admin_only`: read stays org members; insert / update / delete only `is_org_admin` (active owner/admin).
- Both ship to prod through release set `network-goals`.

## Tested
- `networkGoalsReleaseSet.test.ts`: 7 passed (order, SHA-256 pins, policy shape).

## Not tested
- Owner/admin write limit not yet checked with a real non-admin login on preprod
