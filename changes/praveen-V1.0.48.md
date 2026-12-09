# praveen/V1.0.48

## What
- Show every LR number on the trip header. The LR No value wraps in its cell instead of stopping at one line.

## Why
- Trips with more than two LR numbers were cut off in the header (`AH2835, AH2834, AH2...`). The numbers were already loaded; only the one-line ellipsis hid them.

## Areas
- `features/trips/components/trip-detail/TripDetailScreen.tsx`
- `features/trips/components/trip-detail/TripDetailScreen.styles.ts`

## Migrations
- None.

## Tested
- Trip SAT812GOGTRIP002066 header: clicked through after the change. All LR numbers visible.
- Distance, ETA, and status in the same header are unchanged.
