# nihas-V1.0.103

- Round started from V1 994e39200.

## Compliance pipeline list: permission checks once per call (DB load)
- Prod 3 Dec: the database server ran out of memory and froze (15:08–15:11 IST, hard restart; smaller stalls at 12:49 and 15:22). `list_compliance_ops_pipeline_keyset` was ~28% of all database time (avg ~0.8 s; Ground Ops ~1.6 s) because it re-checked the caller's membership / Ground Ops role / warehouses for every one of ~3.7k trips, twice per call. It now answers those once per call and builds trip data only for the 250-row page. Same rows, totals, cross-org masking and Ground Ops warehouse limits — verified on a 2 Dec prod copy: 628 calls (279 users, 159 orgs, include-assigned on/off, pages 1–2) identical before/after; 3 min 3 s → 11.3 s. On prod (read-only): Compliance user 887 ms → ~140 ms, Ground Ops ~1.6 s → ~120 ms.
- Migration `20271203101930`, release set `compliance-pipeline-hoist` with pinning test. Preprod dry-run = exactly this migration.
