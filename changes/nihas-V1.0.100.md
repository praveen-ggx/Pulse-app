# nihas-V1.0.100

- Round started from V1 8ffd5691c.

## Release set trips-load-tons-precision (Praveen PR #210)
- New set `trips-load-tons-precision` = 20271202123000 only, SHA-256 pinned, pinning test 4/4 (+ Praveen's 6 SQL tests).
- Prod already has this change: it was run by hand in the prod SQL editor on 2 Dec ~08:02 UTC (thought to be preprod). 4 per-MT trips' client_price went down ₹7.56–₹10.08 (TRP001333, TRP001967, TRP003353 completed; TRP003501 in transit). Not in migration history. Re-applying on prod changes 0 rows and records it.
- Preprod does not have it yet: 6 trips would change (2 per-MT). It also replaces preprod's parked Per-MT version of `trips_apply_sale_rate_snapshot` with the V1 version.
