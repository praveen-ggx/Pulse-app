# Prod handover: December 2026 (Nihas, while Vasanth is away)

Every change made to prod (gogopulse.com app or the prod database) while Vasanth is away.
Newest at the bottom. One entry per change.

**Before you start work, Vasanth:**
- Pull the latest `V1.0.1`.
- Read this file.
- Don't run `db push` without checking with Nihas.
- Check your older open PRs against the entries below before merging.

---

## 1. Database: release set `prod-2026-12-01` (applied 2026-12-01, ~06:36 UTC)

- **Why:** prod's app (`1553cd4db`) called database functions that were not on prod, so they returned 404:
  - `driver_save_offline_trip_notes`
  - `preview_standing_lane_bids`
  - `list_marketplace_lane_bootstrap`
  - `list_trips_where_org_is_supplier_keyset`
  - `list_compliance_ops_pipeline_keyset`
- **Applied (11):**
  - offline trip book
  - the full `marketplace-lane-rate` set (7, in order)
  - supplier trips keyset
  - compliance ops pipeline keyset
  - reassert `20271201060838`
- **Why the reassert:** the old files would have rolled back `standing_lane_key` (search_path hardening) and `hub_tile_match` (Unassigned excludes cancelled, your 24 Nov rule). The reassert puts both back exactly as they were live.
- **How it was applied:**
  - `scripts/db-push-set.sh prod-2026-12-01` via a direct DB URL. Prod was never linked.
  - Run from V1 `b98b12976`.
- **Checks:**
  - Before: fresh `pg_dump`, restored locally with row counts compared (SHA-256 `e997be9f…f8cf`, kept by Nihas).
  - After: history 1082, max `20271201060838`. All 14 affected functions and the `indents`/`market_bids` triggers are identical to preprod.
  - Logs: 30 minutes clean. The fixed functions return 200.
- **Note:** there was a short burst of slow requests during the apply (~06:40 UTC). Intermittent ~7 s stalls existed before the apply; cause unknown.
- **Overlap:** your open PR #123 (lane migrations) — these are already on prod.
- **Not applied (held):** your 28 Nov daily-sales / loading-channel migrations.
  - The 8 AM job never posts: it checks for a logged-in user, and cron has none.
  - The margin report is readable by every member.
  - Waiting for your OK to limit margin to owner, admin, finance, RBM and sales.

## 2. App: avatar fix, PR #172 (merged 2026-12-01, `V1.0.1` = `21f7c79a5`)

- **Why:** Google-login users' photo URLs were signed as storage paths, causing 2 × 400 per avatar.
- **Change:** `lib/avatarUpload.ts` (+12 lines) plus a test. External URLs are returned as-is.
- **Scope:** only `1553cd4db` + 1 commit. V1 was not shipped. No migrations.
- **Rollback:** in Netlify, publish deploy `V1.0.1@1553cd4`.

## 3. Repo: this file + reassert migration file into `V1.0.1` (this PR)

- Adds `20271201060838` (already applied on prod) and the release-set files, so `V1.0.1` matches prod's migration history.
- Code and docs only. Nothing to apply.
