# nihas-V1.0.105

- Round started from V1 d628e9fb7.

## Realtime POD change no longer re-downloads the Compliance trip list
- Every POD change on any trip invalidated all of ["q","tripCompliance"], so each open Compliance screen re-read the whole trip catalog (7 keyset pages for ~1,700 GOGOVAN trips). Prod 3 Dec 15:04:00–26 IST: 6 screens refreshed at once, ~100 requests each, 4 min before the freeze (likely cause of that burst, not proven).
- The realtime handler already merges the trip's new POD columns into that catalog row. When the row holds the new values, the catalog refetch is skipped; detail / list / other Compliance views still refetch. A trip missing from the catalog or a skipped (older) event still refetches it.
- Code review fixes: the skip applies only while the catalog is idle (a download in flight would overwrite the patched row with older data), a POD column missing from the payload counts as unconfirmed (refetch), and the POD column list is shared from tripRealtimeChange.ts. Tests cover patched / absent / older event / mid-download / missing column.
