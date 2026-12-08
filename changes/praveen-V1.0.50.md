# praveen/V1.0.50

## What
- Each logged charge on the POD Verification debit card has a Delete button. It asks for confirmation, then removes that charge through the same save path as Edit. Deleting the last charge leaves the POD as "No debit".
- Log Bulk POD has an "LR number" option next to Supplier and Driver. Typing an LR number finds trips that still need a hard-copy POD (spaces, dashes and slashes ignored), across parties, and several trips can be selected.
- Lost POD is not in this branch.

## Why
- A logged debit charge could only be edited. Removing one meant clearing the amount and saving, which was easy to miss.
- Log Bulk POD only let the team start from a supplier or a driver, so finding a trip by LR number meant scanning those lists.

## Areas
- `features/tripCompliance/components/PodVerificationPane.tsx`
- `features/debit-control/utils/podExceptionDebit.util.ts`
- `features/debit-control/utils/__tests__/podExceptionDeleteCharge.util.test.ts`
- `features/tripCompliance/components/LogBulkPodModal.tsx`
- `features/tripCompliance/utils/bulkHardCopyPod.util.ts`
- `features/tripCompliance/utils/__tests__/bulkHardCopyPod.util.test.ts`
- `.github/ci-baseline.json` (lint 98 → 96)

## Migrations
- None.

## Tested
- `npx jest --ci --silent features/debit-control features/tripCompliance/utils/__tests__/bulkHardCopyPod.util.test.ts`: 10 suites, 65 tests, all passed.
- `npm run test:navigation-policy`: 10 suites, 69 tests, all passed.
- Typecheck on this machine: 317 errors, under the baseline of 338. None of the errors are new in the files this branch changes. `debitControlPod.service.ts` and the existing `PodVerificationPane` amount-key lines were already on V1.
- Cycles: 98, equal to the baseline. None are in the debit-delete or LR-search files.
- Lint errors on this machine: 46, under the baseline of 96. No lint errors in the files this branch changes.
- `git diff --check` clean. lib-files 178, equal to the baseline.
- UI: not clicked through. gx-pulse does not have this branch until it is merged.
