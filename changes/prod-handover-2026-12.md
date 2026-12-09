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

## 4. Findings, no change made (2026-12-01)

### Vehicle document 400s are not missing files
- **What looks wrong:** prod logs show storage 400s for 4 vehicle documents.
- **What actually happened:** all 4 were rejected or deleted in the app on purpose. Both vehicles now have verified RC and insurance. **Ops has nothing to re-upload.**
- All 4 are in org GOGOVAN INDIA PVT LTD (`5b471ecb-fbfb-470e-95cf-525d789c761a`).

| Vehicle | Trip | File | What happened |
|---|---|---|---|
| TN39DL7878 (`56327f2b-…`) | TRP003013 (`4d3f665d-…`) | `insurance_1a207254dd7-…jpg` | Rejected by Vaishnave ("Wrong vehicle Insurance copy"), deleted by Sanjay 24 Nov |
| TN39DL7878 | TRP003013 | `rc_1a20c55ddad-…jpeg` | Deleted by Sanjay 24 Nov (replaced) |
| TN39DL7878 | TRP003013 | `insurance_1a20c57f8cd-…jpeg` | Rejected by Vaishnave, deleted by Sanjay 27 Nov |
| TS02UC5553 (`bbb78259-…`) | TRP003453 (`1d8036e4-…`) | `insurance_1a22bca21b9-…jpeg` | Deleted by Rithwik Anand 30 Nov |

- **Cause:** the compliance Activity history (`features/tripCompliance/utils/complianceCardActivity.util.ts`) builds a preview from `document_audit_log.metadata.storage_path`, including deleted documents.
  - The file is gone, so each view gives 2–4 storage 400s (`compliance-documents` first, then the `vehicle-documents` fallback).
  - It's harmless: just a missing thumbnail.
- **Possible fix (not done):** skip the preview for deleted documents and show "File deleted". Low priority.

### Prod migration history: 4 versions with no file in `V1.0.1`
- `20261126125552`, `20261126125602`, `20261126125606`, `20261126125607`: your 26 Nov chat-permission changes, applied directly at the time.
- Their files exist in the repo under `20271127101323`, `20271127101430`, `20271127101645`, `20271127115230`.
- Nothing is broken. Just don't re-apply the `20271127…` files, and tidy up when convenient.

### Intermittent slow requests
- Since at least 05:40 UTC on 1 Dec, prod has short stalls where unrelated requests all wait ~7 s or ~14 s at once. That usually points to waiting for a database connection.
- This started **before** the 1 Dec apply. Cause unknown; not investigated yet.
- Between 05:30 and 05:45 UTC there was also ~10× normal traffic. Source unknown.

### Netlify
- Production publishing was **locked** on deploy `V1.0.1@21f7c79` (avatar fix) while checking.
- If it's still locked when you're back, unlock it ("Unlock to start auto publishing") or later merges won't go live.

## 5. Database: release set `upsert-trip-workflow-event` (2026-12-02)

- **Why:** Debit Control re-saves of POD draft charges were silently lost. The browser's "update, then insert" can't update `pod.debit_control_draft` (the UPDATE policy only allows `validated`). That caused the 23505 duplicate-key errors in logs every ~40 s.
- **Prod data:** 49 of 49 trips with a later charge edit kept their first draft. 44 were validated later (correct). 5 still show the old draft and need a Finance re-check: TRP021, TRP001645, TRP503, TRP507, TRP001701.
- **Applied:** `20271202055106_upsert_trip_workflow_event`. It's one new SECURITY DEFINER function: insert-or-replace in one step.
  - It has the same checks as `record_trip_workflow_event`: staff of the org, and the org is a party to the trip.
  - It only accepts the 6 POD debit-control event types.
  - It never overwrites another org's row.
- **Tested on preprod 2026-12-02:**
  - TRP002007's 4 Nov draft re-saved with new values through the new function.
  - 0 duplicate-key errors.
- **Backup before apply:** `prod-pre-20261202.dump`, SHA-256 `b81270c4…118c` (kept by Nihas).
- **Phase 2 (later, separate):** remove the browser's INSERT/UPDATE rights on `trip_workflow_events` and the app's legacy fallback. A guard test already blocks new direct writes.

## 6. App: release `release/2026-12-02` (POD saves + admin warehouse assignment)

- **POD saves:** `debitControlPod.service.ts` saves through `upsert_trip_workflow_event`. The advance document-cost snapshot goes through `record_trip_workflow_event`. (V1 PR #207.)
- **Warehouses:** org **admins** can now assign warehouses to Ground Ops / Sourcing members in Member access. They can't change the owner or themselves, and role/toggles stay owner-only. (V1 PR #206.)
  - The database already allowed this: `org_member_warehouses_admin_manage` → `is_org_admin`, same-org warehouses only.
- **Scope:** prod `3dfeeac05` + these 2 PRs only. The rest of V1 is not included.
- **Rollback:** publish the previous Netlify deploy. The database function is additive, so it can stay.

## 7. App: Journey log crash + driver screen styles (added to `release/2026-12-02`, 2026-12-02)

- **Journey log crash (prod bug since 28 Nov):** `249ace5ea` called `journeyKeyForDriverFlowStep` but never defined it, so any trip with a driver "stepped back to …" note threw a `ReferenceError` while building the Journey log (2 trips on prod). Now defined; unknown steps are skipped. Step-backs also show in the trip activity log. (V1 PR #208.)
- **Driver screen styles:** the same commit deleted styles that screens still use, so these have rendered unstyled since 28 Nov: Mission card hero earnings / icon / map / navigate chips, Self receivables party name + due value, trip flow page action dock. Restored to the pre-28 Nov styles. (V1 PR #209.)
- **Also in #209:** test, lint and type cleanup with no behaviour change, and `expo-asset` ~12.0.14 added as a direct dependency (the loading splash imported it through Expo's nested copy).
- **No migrations.**
- **Check after deploy:** open a trip with a driver step-back (e.g. via Trips → Journey log); look at the Mission card and Self receivables on a phone.

## 8. App: LR step-backs show under Pickup (2026-12-02)

- Follow-up to section 7. An LR (pickup proof) step-back was filed under a "Loading" Journey log row that is never shown, so those lines disappeared. Now shown under Pickup. Checked on the real notes of the 2 affected trips (TRP053, TRP057, Godrej India): every step-back line shows. (V1 PR #211.)
- No migrations. Rollback = publish the previous Netlify deploy.

## 9. Database: `trips.load_tons` keeps exact indent tonnes (set `trips-load-tons-precision`, 2026-12-02)

- **What:** migration `20271202123000` (V1 PR #210, Praveen). `trips.load_tons` was `numeric(10,2)`, so 30.116 MT became 30.12 and per-MT client price was a few rupees high. Now kilograms / 1000 with no rounding; client price still rounded to paise.
- **How it reached prod:** run by hand in the prod SQL editor at ~08:02 UTC (meant for preprod). It changed 4 per-MT trips' client price by -₹7.56 to -₹10.08: TRP001333, TRP001967, TRP003353 (completed), TRP003501 (in transit). Kept on purpose (Nihas).
- **Recorded properly at 11:03 UTC:** set `trips-load-tons-precision` applied with `db-push-set.sh` (no link). History 1083 → 1084. Column, triggers, function, trip count and client price total unchanged (re-run was a no-op).
- **Backup before:** `prod-pre-loadtons-20261202.dump`, SHA-256 `7b45ad59…5d9f` (10:58 UTC), restored and row-counted locally.
- **Preprod:** applied the same day (its parked Per-MT lock trigger had to be dropped and restored around the apply; preprod's price function now matches prod).
- **Open:** Finance to confirm whether the 3 completed trips were invoiced at the old price.
- **No app code. No Netlify publish needed.**

## 10. App: two recurring prod errors (2026-12-02)

From a 24 h prod log review (to 2 Dec 11:26 UTC). V1 PR #214. No migrations.
- **Mutual connections without a login:** `get_mutual_connections` was called after the session expired, 47 × permission denied (401) a day. The app now skips the call with no session and retries after sign-in.
- **Previews of deleted documents:** Compliance Activity tried to load the file on every history row of a document that was later deleted, ~290 failed file loads a day (each tried in 2 buckets). Those rows now show without a preview.
- **Not fixed by this:** ~90 failed loads a day from 7 vehicle/driver documents (HR38Z7291 / MANIK, 23 Oct) and 1 e-way bill on TRP001329 whose files are missing. Ops asked on 2 Dec to cancel the trip or re-upload.
- **Rollback:** publish the previous Netlify deploy.

## 11. App: E-LR in the loading step + Ground Ops delete lock (2026-12-03)

V1 PR #217. No migrations.
- **E-LR only during loading:** trip detail let a new E-LR be generated only from in transit onward. It now opens only while the trip is `in_progress` / `loading`, when Ground Ops upload the loading documents. Before loading it shows "E-LR available from loading", after it shows "E-LR only during loading". An E-LR already made stays viewable at every stage.
- **Ground Ops delete on locked files:** 3 Dec 08:57 IST, 2 × `42501 Ground Ops cannot change this document: trip is in transit` — a Ground Ops user pressed Delete on TRP003535's LR from the slot file list, which did not check the lock (the database refused it correctly). The list now hides Delete on locked files, same rule as the database.
- **Note:** trips already past loading without an E-LR (54 in transit, 29 at drop on 3 Dec) can no longer get one.
- **Rollback:** publish the previous Netlify deploy.

## 12. App: Vasanth's 5–6 Dec asks — Ground Ops buttons + mobile party pages (2026-12-06)

- **Ground Ops: no Delete / Add on documents the server refuses** (V1 PR #223). On 4 Dec 15:49 IST a Ground Ops user tried to add a memo once and delete one 3 times on a trip whose advance was processed; the server refused each. Trip detail never checked "advance processed" (a `compliance_advance` ledger row it doesn't load). It now asks the database's own rule (`ground_ops_trip_document_lock_reason`, one call per trip open, Ground Ops only) and hides Delete / Add another / slot-file Delete when locked. The Trips hub LR edit checks the same lock on tap and shows "LR is locked" instead of an editor the server refuses.
- **Workspace party pages on mobile** (V1 PR #222). Customer and supplier already used the new layout. The driver page's tabs rendered as half-screen boxes and the vehicle page used different "Explore" pills. Both now use the same slim tab bar as customer / supplier on phones. Desktop unchanged.
- **No migrations. Rollback:** publish the previous Netlify deploy (`0aeccf596`).
- **Open:** the audit log records a refused delete as "deleted" (separate fix).

## 13. App: Compliance page freeze + POD refresh + supplier names on Hold cards (2026-12-08)

- **Compliance list stops reloading everything on realtime updates** (V1 PR #220). Each live update restarted the full pipeline load (all pages), so on busy days the page kept reloading and froze. Now only one full load runs at a time; updates during it reuse what's on screen and refresh once it finishes. A failed load no longer loops.
- **POD changes refresh only the affected trip** (V1 PR #221). A hard-copy POD update used to refresh the whole Compliance list. It now refreshes just that trip, and skips it when nothing POD-related changed.
- **Supplier name on Hold / Declined by finance cards** (V1 PR #225). Those cards showed no supplier because the names were loaded only for the visible tab. Now loaded for these cards too.
- **No migrations. Rollback:** publish the previous Netlify deploy (`bcd88fba3`).

## 14. Database: release set `compliance-pipeline-hoist` (2026-12-09)

- **Why:** Prod 3 Dec: the database server ran out of memory and froze. `list_compliance_ops_pipeline_keyset` was ~28% of all database time because it re-checked membership / Ground Ops / warehouses for every trip, twice per call. It now answers those once per call and builds trip JSON only for the page. Same rows, totals, masking and Ground Ops warehouse limits.
- **Migration:** `20271203101930` (V1 PR #219). Function replace only — no table, data or grant changes. Release set `compliance-pipeline-hoist` with pinning test.
- **Apply:** schema before code for this release. `MIGRATION_APPLY_CONFIRM=compliance-pipeline-hoist npm run db:push-set -- compliance-pipeline-hoist` after dry-run. Never plain `db push`.
- **Rollback:** publish the previous Netlify deploy for the app. The function can stay (additive replace).

## 15. App: debit delete, bulk POD by LR, trip header LRs, morning clock, Lost POD mail date (2026-12-09)

V1 PRs #228, #216, #218, #229. App only (after the hoist migration above).
- **Delete a logged debit charge** (#228): each charge on the POD Verification card has Delete; last charge → "No debit".
- **Log Bulk POD by LR number** (#228): search trips that still need a hard-copy POD by LR (spaces/dashes/slashes ignored).
- **Every LR on the trip header** (#216): LR No wraps instead of cutting off after one line.
- **Morning completion times** (#218): the simulate-completion clock keeps AM when a morning time is still after the previous stage.
- **Lost POD = Mail Confirm Date** (#229): Lost receipt asks for Mail Confirm Date, not Received time.
- **Not in this release:** #230 (E-LR — shipped later same day in §16), #205 (Gowtham, CI red), #192/#193 (Vasanth, CI red / old runs).
- **Rollback:** publish the previous Netlify deploy (`bd5e9aaae`).

## 16. App: E-LR Asik updates — no client rate, multi docs/e-way, org logo (2026-12-09)

V1 PR #230. No migrations.
- **No client rate on E-LR:** Freight field removed from form; Freight/Basis not printed. Older receipts hide freight when re-opened; saved PDFs unchanged.
- **Several documents, each with e-way bills:** up to 10 documents; each has up to 10 e-way bills (first optional). Duplicates flagged. Prints every document + e-way lines.
- **Org logo:** workspace `organizations.logo_url` at top of preview/PDF when available (8 s download timeout → still generates without logo).
- **Rollback:** publish the previous Netlify deploy (`4582272f8` / #181).
