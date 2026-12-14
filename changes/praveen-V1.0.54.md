# praveen/V1.0.54

## What
- Fixed alignment inside the Change driver / Change vehicle mobile sheet (`TripAssignmentWorkspace.tsx` + `tripAssignmentWorkspace.styles.ts`) without changing layout, UI, or workflows:
  - Applied existing `tripCodePhone` and `statusPillPhone` styles on compact view so the trip ID in the header doesn't truncate awkwardly next to the status pill.
  - Matched `DRIVER ON THIS TRIP` card's avatar size (`40px`) and corner radius (`16px`) to the `WORKING VEHICLE` and `THIS TRIP` cards above so avatars, text columns, and card edges line up on the same vertical grid.
  - Removed double horizontal padding (`panelBodyDock`) so the `Name` / `Phone` inputs align flush with the `Edit` / `Change` buttons.
  - Fixed `dockLabel` / `dockHint` spacing inside `fieldStack` so each label sits closer to its own input instead of floating detached, and tightened vertical padding so the hint line at the bottom of the dark dock is not clipped against the footer.

- Removed the **Edit** option from the driver side of the Change driver sheet (mode chip, and the pencil icon on the driver card and "Current driver" section). The sheet now opens on **Change** with its Phone and Name fields. Vehicle Edit is unchanged.

## Why
- On mobile view, the header trip ID truncated, the `DRIVER ON THIS TRIP` avatar and card radius were misaligned with `WORKING VEHICLE`, `Name`/`Phone` labels floated closer to the wrong input, and the bottom hint line was clipped by the footer.
- Edit and Change both replaced the driver's details in different ways and looked like duplicates. Keeping only Change removes the duplicate path.

## Areas
- `features/trips/components/allocation/TripPhoneAssignmentWizard.tsx`
- `features/trips/components/assignment/TripAssignmentWorkspace.tsx`
- `features/trips/components/assignment/tripAssignmentWorkspace.styles.ts`
- `features/trips/components/assignment/FleetAssignWorkspace.tsx`

## Migrations
- None.

## Tested
- ESLint clean on the touched files; `npx jest --ci --silent features/trips/components/assignment` passes.
- Layout and Edit removal checked on local mobile view.
- Not clicked through: driver/vehicle submit, OTP and reason steps, and the desktop (≥720px) layout.
