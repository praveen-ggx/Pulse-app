## What
- Trip finance "+ Sale" / "+ Cost/Driver" buttons are 44pt tall on mobile (were 26px after #159); desktop unchanged at 32px. Added accessibility labels and a contract test.

## Why
CLAUDE.md requires ≥44pt touch targets; #159's restyle took them to 26px.

## Areas
features/trips/components/trip-detail/adjustment/TripFinanceAdjustmentsPanel.tsx

## Migrations
None.

## Tested
Jest (adjustment tests + new contract test), tsc on the touched file.
