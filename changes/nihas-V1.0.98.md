# nihas-V1.0.98

- Round started from V1 f47c4c655.

## Get V1 CI green
- Driver tests updated to the 28 Nov driver UI: Mission card FTL header is city-first ("Chennai → Kanchipuram" + place line + trip code); POD page entrance still never replays on canComplete, the removed progress bar is no longer asserted.
- Lint: removed 10 unused imports / variables added by the 26–30 Nov syncs (no behaviour change); the other 2 (`buildTripAuditLog`) are used by PR #208.
- Typecheck 469 → 319 (baseline 347): one invalid `justifyContent: "stretch"` was breaking every style in the supplier vendor-onboarding vault (93 errors); restored style keys 249ace5ea deleted while screens still use them (Mission card hero / map / navigate chips, Self receivables party + due text, trip flow page action dock — those were rendering unstyled); removed duplicate style keys where the later value already wins (no visual change); declared the odometer `onCaptured` / `onPick` props; null / Json type fixes in chat services.
- Baselines lowered: lint 100 → 98, typecheck 347 → 338 (CI count; local node_modules reports 319 — CI install resolves different types, so the baseline follows CI).
- Added `expo-asset` ~12.0.14 as a direct dependency (Nihas OK 2 Dec): `AppLoadingSplash` imported it but it was only reachable through Expo's nested 12.0.13 copy; now hoisted and deduped.
