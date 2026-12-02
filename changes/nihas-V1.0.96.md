# nihas-V1.0.96

- Round started from V1 806e53cc9.

## POD draft charges now actually save (trip_workflow_events)
- What broke: re-saving POD charges (Debit Control) wrote from the browser with "update, then insert". The table only lets the browser update `pod.debit_control_validated`, so a repeat draft save changed 0 rows, the insert hit `trip_workflow_events_idempotency_key_unique` (23505 every ~40 s in prod logs) and the app still said "saved". Prod 1 Dec: 49 of 49 trips with a later charge edit still held their first draft; 44 were validated later (validated row is correct), 5 still show the old draft (TRP021, TRP001645, TRP503, TRP507, TRP001701).
- New migration `20271202055106_upsert_trip_workflow_event`: one server step that inserts or replaces the row; same checks as `record_trip_workflow_event` (logged in, staff of the org, org is a party to the trip); only the 6 POD debit-control event types; never overwrites another org's row; actor = caller. Behaviour test on a prod-schema copy: 12/12.
- App: Debit Control saves and the advance document-cost snapshot call the server functions; the old direct writes stay only as a fallback while the function is not deployed, and that fallback no longer reports a save that did not happen. Types added for both RPCs. Tests: 6 service tests (2 new: server refusal reported; old silent-save case fails loudly), plus a guard test that fails on any new direct write to trip_workflow_events.
- Release set `upsert-trip-workflow-event` (1 migration) with pinning test. Apply order: preprod, then prod, then the app.
