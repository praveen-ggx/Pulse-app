# nihas-V1.0.101

- Round started from V1 c189b5ab1.

## Network mutuals skip the call without a session
- `get_mutual_connections` was called after the login expired: 47 × 42501 / 401 on prod in 24 h (2 Dec, 4 bursts of ~12). The service now returns a local "Not authenticated" without calling the database, like `get_connection_partner_display`; the query retries after sign-in.

## Compliance Activity stops previewing deleted files
- Activity offered a preview on every created / verified / rejected / updated history row of a document that was later deleted. The file is gone, so each one failed (×2, both buckets): ~330 storage 400s in 24 h on prod for 26 files, all with a `deleted` history row. Those rows now show without a preview; the deleted row already had none.
