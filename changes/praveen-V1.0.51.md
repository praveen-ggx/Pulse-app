# praveen/V1.0.51

## What
- On Hard Copy POD, when the receipt is Lost, the log step asks for Mail Confirm Date and no longer asks for Received time. A saved Lost POD shows Confirmed by and Mail Confirm Date.

## Why
- The date on a lost POD is the date on the RBM approval mail, not a physical receipt time.

## Areas
- `features/trips/components/trip-detail/LogHardCopyPodModal.tsx`

## Migrations
- None.

## Tested
- Person receipt and courier still show Received date and Received time.
- UI: not clicked through after this label change.
