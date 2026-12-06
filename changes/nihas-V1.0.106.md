# nihas-V1.0.106

- Round started from V1 d628e9fb7.

## Ground Ops: no Delete / Add on documents the server will refuse (Vasanth, 5 Dec)
- Prod 4 Dec 15:49–15:50 IST: Zahoor (Ground Ops) tried to add a memo once and delete a memo 3 times on a trip whose advance was processed; the trip_documents guard refused each (403 / 42501 in the logs).
- Cause: Trip detail checked the Ground Ops lock without "advance processed" (a compliance_advance ledger row it never loads), so it showed Delete / Add another / slot-file Delete. The Compliance desk already passed it.
- Trip detail now asks the database's own lock (`ground_ops_trip_document_lock_reason`, Ground Ops only, one call per open) and hides those buttons exactly when the server would refuse. The Trips hub LR edit checks the same lock on tap and says why instead of opening an editor the server refuses.
- Not changed: the audit log still records a refused delete as "deleted" (3 such rows for this memo) — separate fix.
