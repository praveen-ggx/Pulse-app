# praveen/V1.0.56

## What
- Show FTL extra stops on the **live** trip page (not the dead `TripDetailFinanceView` path from #241):
  - `TripDetailScreen` loads trip stops with `useRouteExtraStopRowsFor("trip", trip.id)`.
  - Mobile route card (`TripMobileDetail`): `Via …` between origin and destination; Delivery address lists Pickup → Stop 1…N → Drop.
  - Desktop Manifest Pulse / Journey Log: Route line `pickup → stops → drop` above the timeline.

## Why
- #241’s UI landed in `TripDetailFinanceView`, which is unused (`TripDetailScreen.tsx` notes it is inside a dead `{false && …}` block). Preprod TRP003439 has 3 `route_extra_stops` on the trip in DB but the live page still showed only pickup and drop.

## Areas
- `features/trips/components/trip-detail/TripDetailScreen.tsx`
- `features/trips/components/trip-detail/TripMobileDetail.tsx`

## Migrations
- None.

## Tested
- Preprod (.env → `xbisiveavvbifbzyfhgy`): TRP003439 (`38228ceb-…`) has 3 trip stops (Perambalur; Dindigul; Dindigul).
- ESLint on touched files.
- UI verification: local / gx-pulse screenshot of TRP003439 (pending).
