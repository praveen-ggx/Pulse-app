# praveen/V1.0.49

## What
- Keep AM available on the simulate completion clock when a morning time is still after the previous stage.

## Why
- The clock opens on the current afternoon time. It then turned AM off whenever that same hour in the morning was before the previous stage, so only PM times remained and the list started at 12:00 PM. A completed time of 11:30 AM could not be chosen after At drop at 6:00 AM. This affected every trip with a morning previous stage, not one trip.

## Areas
- `features/trips/components/trip-detail/HardCopyPodTimeField.tsx`
- `features/trips/components/trip-detail/__tests__/hardCopyPodTime12HourBounds.test.ts`

## Migrations
- None.

## Tested
- Clock rule tests: a 3:20 PM clock with a 6:00 AM floor can move to AM and land on 6:00 AM; 11:30 AM stays allowed; AM stays blocked when the floor is noon; PM stays blocked when the latest allowed time is still in the morning.
- Journey log, stage order, and the clock layout are unchanged.
- UI: not clicked through on SAT812GOGTRIP002546 after this change.
