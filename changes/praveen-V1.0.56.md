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

## Notes for review
- Desktop Route line is gated on `tripExtraStopLabels.length > 0` so trips without stops stay unchanged.
- Blank `stop.location` is safe (`stop.location?.trim()`); empty labels are filtered out.
- TRP003439 stops 2 and 3 are **duplicate indent rows**, not different Dindigul addresses: same `location` text, same lat/lng (`10.364137`, `77.97373`), same ₹500 charge on both indent and trip. Showing more than the city would not distinguish them.

## Tested
- Preprod (.env → `xbisiveavvbifbzyfhgy`): TRP003439 (`38228ceb-…`) has 3 trip stops (Perambalur; Dindigul ×2 duplicate).
- ESLint on touched files.
- gx-pulse screenshot: needs a logged-in session (redirects to marketing / terminal-website when anonymous).
