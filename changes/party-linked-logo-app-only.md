# party linked-logo app-only (onto V1.0.1 `8c0148077`)

## What
- Mobile customer profile (`ClientProfileScreen`) now resolves the linked org logo/seed and passes it into `CounterpartyProfileSystemCard`.
- Mobile partner profile (`SupplierProfileScreen`) does the same via `getLinkedOrgProfileForSupplier`.
- Linked-org display helpers fall back to RPC `logoUrl` / `orgAvatarSeed` when `avatarUrl` is empty.

## Why
After-midnight work on `hotfix/driver-offline-self-tips` (#159) never reached Production. Merging #159 as-is would drop #160/#161 (desktop hub, FTL Home, wallet). This is the additive party-detail gap only.

## Areas
- `features/clients/components/ClientProfileScreen.tsx`
- `features/suppliers/components/SupplierProfileScreen.tsx`
- `features/clients/services/clients.service.ts`
- `features/suppliers/services/suppliers.service.ts`

## Migrations
None. Do not include the three #159 SQL files.

## Tested
Not clicked through. Hooks run before early returns. Card already accepted these props on Production.
