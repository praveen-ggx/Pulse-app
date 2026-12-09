# nihas/V1.0.112

## What
- E-LR Preview opens immediately and surfaces identity blockers instead of failing silently.
- E-LR reuses the workspace org logo (including private `userprofiles` `{userId}/org-logo-…` paths like GOGOVAN) via signed URL — same resolve as Tap to update logo.
- E-LR preview/PDF scrubs near-black JPEG fill behind org logos so the mark sits on white paper (upload stores JPEG without transparency).
- Bust logo query cache + never embed raw storage https (black plate); flood-fill border black → white.

## Why
- Preview looked broken when trip identity was incomplete or logo download blocked the open.
- Workspace showed GOGOVAN’s logo; E-LR dropped it because `resolveOrgLogoPublicUrl` only accepts public `org-assets/org-logos/…`.

## Areas
- `features/trips/services/elrLogo.service.ts`
- `features/trips/components/trip-detail/ElrTripDetailAction.tsx`
- `features/trips/components/trip-detail/TripDetailScreen.tsx`
- `features/trips/screens/TripsScreen.tsx`
- `features/trips/services/__tests__/elrLogo.test.ts`

## Migrations
None

## Tested
- `npx jest features/trips/services/__tests__/elrLogo.test.ts --ci --silent` (6 passed)
- UI click-through on GOGOVAN E-LR preview: not clicked through in this step
