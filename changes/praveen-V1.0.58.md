# praveen/V1.0.58

## What
- Restored **vehicle Edit** on the Change vehicle sheet after #239 removed it for both parties by mistake while intending driver-only removal:
  - Mode row shows Edit + Change again when the sheet is vehicle-scoped (driver sheet stays Change-only).
  - Vehicle party card is visible again in that sheet (current plate/context).
  - Opening Change vehicle starts on Edit with the current plate filled, so ops can correct plate/specs without swapping first.
- Driver Change behaviour from #239 is unchanged: opens on Change with phone and name cleared.
- Trip mobile vehicle tile: when no vehicle photo, show a compact truck icon instead of the plate last-4 digits in the avatar slot (`VehicleAvatar` `fallback="icon"`). Garage/list tiles keep the plate-digit fallback.

## Why
- #239 said “Vehicle Edit is unchanged”, but the shared mode row / card hide also dropped vehicle Edit. Ops could only swap a truck, not correct plate or specs from that sheet.

## Areas
- `features/trips/components/assignment/TripAssignmentWorkspace.tsx`
- `features/trips/components/allocation/TripPhoneAssignmentWizard.tsx`
- `features/trips/components/trip-detail/TripMobileDetail.tsx`
- `features/vehicles/components/VehicleAvatar.tsx`

## Migrations
- None.

## Tested
- ESLint clean on the touched files; `npx jest --ci --silent features/trips/components/assignment` passes; `npm run test:navigation-policy` passes; `git diff --check` clean. Lib-files baseline unchanged (178).
- Preprod click-through / screenshots: pending sign-in on gx-pulse (browser stopped at Welcome back). Will attach for Change driver, Change vehicle, and desktop ≥720px on TRP003757 / TRP003855 once signed in.
