# praveen/V1.0.58

## What
- Change vehicle sheet: keep **Change** only (same as driver). Edit is removed because Edit and Change both opened the same plate form via `editCurrentVehicle()`.
  - Context row keeps the vehicle plate; the signal card shows the **driver** (name/phone) instead of a second plate — same pairing as Change driver (vehicle + driver).
  - Sheet opens on Change with the current plate filled, so plate correction still works on that single path.
- Driver Change behaviour from #239 is unchanged: opens on Change with phone and name cleared.
- Trip mobile vehicle tile: when no vehicle photo, show a compact truck icon instead of the plate last-4 digits in the avatar slot (`VehicleAvatar` `fallback="icon"`). Garage/list tiles keep the plate-digit fallback.
- Trip detail desktop header: remove the duplicate driver phone pill next to Activity; phone stays under the driver name in Manifest Assets.

## Why
- Duplicate Edit/Change chips on the vehicle sheet did the same work. One Change path is enough; plate can still be corrected there. Confirmed with ops intent: drop vehicle Edit deliberately (not a regression of #239’s alignment work).

## Areas
- `features/trips/components/assignment/TripAssignmentWorkspace.tsx`
- `features/trips/components/allocation/TripPhoneAssignmentWizard.tsx`
- `features/trips/components/trip-detail/TripMobileDetail.tsx`
- `features/trips/components/trip-detail/TripDetailScreen.tsx`
- `features/vehicles/components/VehicleAvatar.tsx`

## Migrations
- None.

## Tested
- ESLint clean on the touched files; `npx jest --ci --silent features/trips/components/assignment` passes; `npm run test:navigation-policy` passes; `git diff --check` clean. Lib-files baseline unchanged (178).
- Preprod click-through / screenshots: pending sign-in on gx-pulse (browser stopped at Welcome back). Will attach for Change driver, Change vehicle, and desktop ≥720px on TRP003757 / TRP003855 once signed in.
