# party linked-logo app-only (onto V1.0.1 `8c0148077`)

## What
- Mobile customer and partner identity cards now use the same directory `avatar_url` as the party list (`get_*_with_profiles`), not a second linked-org RPC.
- Management-bundle table rows still supply the no-logo fallback when the directory URL is empty.
- Switching parties cannot reuse another row's logo (match on party id).
- Identity card paints that URI with `PartyAvatar` (directory renderer), not RN `Image`.

## Why
After-midnight work on `hotfix/driver-offline-self-tips` (#159) never reached Production. Merging #159 as-is would drop #160/#161 (desktop hub, FTL Home, wallet). This is the additive party-detail gap only.

## Areas
- `features/party/utils/resolvePartyIdentityImage.util.ts`
- `features/clients/components/ClientProfileScreen.tsx`
- `features/suppliers/components/SupplierProfileScreen.tsx`

## Migrations
None. Do not include the three #159 SQL files.

## Tested
- Jest: `resolvePartyIdentityImage.util.test.ts` (integrated client/supplier URLs, empty fallback, cross-party isolation).
- Preview smoke of the first commit failed: directory logos did not reach the identity card. This commit uses the directory query instead of `getLinkedOrgProfile`.
