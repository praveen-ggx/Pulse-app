# nihas prod sets 2026-11-26

- Prod apply sets for the migrations whose app code reached prod in Vasanth's #156 (26 Nov 18:29 IST) but whose database part is not on prod yet.
  - `prod-2026-11-26-b` (required): 20261125124952, 20261125132909, 20261125142041. Functions only. Without it the app falls back to the old inserts (same errors as before).
  - `prod-v1037-dco-reminder-2026-11-26-b` (required): Gowtham 20271127101550, 20271127101554, 20271127101557 (each starts with `SET LOCAL lock_timeout = '5s'`). Without it "Remind fleet" fails with PGRST202 and approve-before-leaving-fleet is not active. Adds DCO activation triggers on drivers / organization_members, dco_profiles status check (+DOCS_APPROVED), 3 nullable chat_push_outbox columns, table driver_expense_reminders, and 'expense_reminder' in the network_notifications event-type check. Prod sizes (read-only, 26 Nov): network_notifications 7,356 rows, dco_profiles 5, drivers 1,170, organization_members 293.
  - Not shipped: `trips-rls-hoist` (prod already has membership-checks-once-per-query on the same trips policy).
  - Jest test `prod20261126bReleaseSets.test.ts` pins list, order and SHA-256 of all six files.
