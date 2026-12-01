# gowtham V1.0.40 — release 2026-11-26-b follow-ups for V1.0.37

## What
- V1.0.37 migrations (`20271127101550`, `20271127101554`, `20271127101557`): each starts with `SET LOCAL lock_timeout = '5s'`, so on prod they give up after 5 s instead of queueing behind a long job and blocking the app. Content otherwise unchanged.
- Driver sign-up: a phone-only driver (no email typed) who reinstalls and signs up again with the same phone + password is signed back into their own account instead of "account already exists". Wrong password → "An account with this phone number already exists. Sign in with your phone number and password." Typed-email rule from V1.0.37 unchanged (an existing email is still refused).

## Why
- Release review 2026-11-26-b (Nihas): the V1.0.37 set had no lock timeout, and phone-only drivers were locked out after a reinstall (auth email is derived from the phone, so sign-up hit "already registered").

## Areas
- `supabase/migrations/20271127101550_dco_approve_before_leaving_fleet.sql`, `20271127101554_dco_block_new_fleet_while_awaiting_exit.sql`, `20271127101557_driver_expense_reminder_notify.sql` (+ `supabase/migrations/__tests__/gowthamV1037LockTimeout.test.ts`)
- `app/driver-signup.tsx`

## Migrations
- No new migration. The three V1.0.37 files gain one `SET LOCAL lock_timeout` line each, so the sha256 lines in `prod-v1037-dco-reminder-2026-11-26-b.versions` need updating. Function bodies are unchanged; preprod copies already applied behave the same.

## Tested
- Migration contract test + related suites pass; tsc / lint clean on changed files.
- Sign-up reinstall flow: not clicked through.
