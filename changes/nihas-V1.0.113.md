# nihas/V1.0.113

## What
- Network Goals now save to Supabase (one store per org), so every device with the same login shows the same targets.
- Client goals are set per hub group: a client's hubs are grouped, with or without a region. Each group, or a single hub, has one KAM and one target.
- Targets are set for a From → To month range; a month-by-month calendar view shows each month, with placeholders for months that have no target.
- Achieved = client price of trips that have a driver and a truck assigned (not cancelled), counted by pickup date. Trips whose hub is not in a group show under "Not in a group", and that row is hidden when it has nothing in the months shown.
- Only an active org owner or admin can edit goals; everyone else gets a view-only screen. The database enforces the same rule (second migration below).
- Client profile → Performance follows the same rules as the Goals hub: only owner/admin can edit a target or KAM, and a save never overwrites someone else's newer save (it reloads and shows a message).

## Why
- Goals were stored only in the browser, so two devices with the same login showed different targets (e.g. Megha ₹3Cr on one, ₹2Cr on the other).
- Management wanted targets per hub group with one KAM each, and achieved revenue counted the same way as Finance.

## Areas
- `supabase/migrations/20271209124730_organization_network_goals.sql` + release set `network-goals`
- `features/network/services/networkGoalsStorage.service.ts`, `networkGoalsHubs.service.ts`
- `features/network/utils/clientGoalTree.util.ts`
- `features/network/components/desktop/NetworkDesktopGoalsPanel.tsx`, `NetworkDesktopClientGoalsTable.tsx`, group/target modals
- `features/clients/components/ClientProfilePerformanceSection.tsx` (edit gate + safe save)

## Migrations
- `20271209124730_organization_network_goals`: table `organization_network_goals` (org_id PK, store jsonb, RLS for org members). Already applied on preprod.
- `20271214045641_network_goals_write_owner_admin_only`: read stays org members; insert / update / delete only `is_org_admin` (active owner/admin).
- Both ship to prod through release set `network-goals`.

## Tested
- `npx jest --ci --silent`: 1002 suites passed (1 skipped), 7074 tests passed
- `ci-baseline`: lint 96 = baseline, cycles 98 = baseline, lib-files 178 = baseline, typecheck 319 (baseline 338); `git diff --check` clean
- Local click-through on preprod data: pending (Nihas)

## Not tested
- Two people saving at the same moment from different devices
- Owner/admin write limit not yet checked with a real non-admin login on preprod
