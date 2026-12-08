# nihas-V1.0.104

- Round started from V1 d628e9fb7.

## Compliance: one full load per open, not one per realtime change
- Prod 3 Dec 15:04 IST (before the 15:08 freeze): Dhira opening the app fired 555 requests in 31 s. The Compliance pipeline read inputs for all 1,685 pipeline trips (18 batches × 6 tables + documents) and then read all of them again: a realtime POD / settlement invalidation arrived while the background tail was still loading and restarted the full read.
- A refetch that is not the header Refresh no longer restarts a full read that is still loading (first page or tail); it is replayed once, incrementally, when the load completes (or after a successful Retry).
- After a failed load, realtime refetches wait for Retry / Refresh instead of starting another full read each (protects a struggling DB). Retry is also covered by the guard.
- Not changed: completed trips stay in the pipeline (business call); every realtime POD change still re-reads the Compliance trip list on every open screen (separate fix).
- Test fix (CI, 8 Dec): the "failure holds realtime refetches" test left the header Refresh's background tail pending; its timer fired in the next test after mockLoad was reset and failed there on the slower CI runner. The test now waits for and resolves that tail. App code unchanged.
