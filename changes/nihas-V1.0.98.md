# nihas-V1.0.98

- Round started from V1 f47c4c655.

## Get V1 CI green
- Driver tests updated to the 28 Nov driver UI: Mission card FTL header is city-first ("Chennai → Kanchipuram" + place line + trip code); POD page entrance still never replays on canComplete, the removed progress bar is no longer asserted.
- Lint: removed 10 unused imports / variables added by the 26–30 Nov syncs (no behaviour change); the other 2 (`buildTripAuditLog`) are used by PR #208.
