# PR #161 isolated app-only release — readiness evidence

**PR #161 remains unmerged. Production remains unchanged.**

This file is release-branch evidence only. It does not replace `CLOSE_GATES_B_AND_E.md`.

## Identity

| Item | Value |
|---|---|
| PR | https://github.com/Vasanthgogox/Pulse-app/pull/161 |
| Branch | `release/driver-self-reported-app-only-20261127` |
| Recorded base | `V1.0.1` `79af7653a8a0c42087d73aead64674fb243f17d5` |
| Prior candidate SHA | `52e5b98e7e1ad39581f858cad3ec9a336a13fca1` |
| Current worktree SHA | `52e5b98e7e1ad39581f858cad3ec9a336a13fca1` |
| Preview | https://deploy-preview-161--pulse-gx.netlify.app |
| Production site | https://gogopulse.com — **not published** |

`personal/V1.0.1` tip at audit time: `66397963c` (PR #160 merged after `79af7653a`). This branch was **not** rebased. Merge-base with current `V1.0.1` remains `79af7653a`.

## Gate-by-gate

| Gate | Status |
|---|---|
| 1 GitHub CI on `52e5b98e7` | PASS |
| 2 HomeScreen FTL | FAIL on `52e5b98e7`; corrected locally by restoring Production HomeScreen |
| 3 Authenticated smoke | BLOCKED |
| 4 Scope / migrations / DCO | PASS (after HomeScreen restore) |
| 5 Local build/tests | PASS on restored HomeScreen (pre-push) |
| 6 Netlify preview | PASS for `52e5b98e7` deploy-preview / Preprod; new SHA not yet redeployed until push |

## Gate 1 — GitHub CI (`52e5b98e7`)

Workflow: https://github.com/Vasanthgogox/Pulse-app/actions/runs/45895941803

| Job | Conclusion |
|---|---|
| App TypeScript (strict) | success (6m56s) https://github.com/Vasanthgogox/Pulse-app/actions/runs/45895941803/job/140169721836 |
| App unit tests (Jest) | success (2m59s) https://github.com/Vasanthgogox/Pulse-app/actions/runs/45895941803/job/140169721609 |
| Circular dependency check | success |
| Domain boundary lint | success |
| Navigation policy gates | success |
| Pulse V2 isolation | success |
| lib/ root file count gate | success |
| Header / Redirect rules pulse-gx | success |
| Pages changed pulse-gx | neutral / skipping |
| netlify/pulse-gx/deploy-preview | success |

`V1.0.1` has no GitHub branch-protection rules (API 404).

## Gate 2 — HomeScreen FTL

**Finding (FAIL on `52e5b98e7`):** `DriverHomeScreen.tsx` dropped `isCommerceDriverTrip` and treated every `activeMission` as `fullPageJobTrip`. That hides the FTL map shell and forces edge-to-edge page cards for STANDARD_FTL assigned trips. Production (`79af7653a`) and `DriverDashboard` still gate full-page on Commerce origin (`is_commerce` / `execution_plan_id`) only.

The 123-line HomeScreen delta contained **no** self-reported / wallet / history logic.

**Correction (smallest safe change):** restore `features/drivers/screens/DriverHomeScreen.tsx` from `79af7653a`. Add `features/drivers/screens/__tests__/driverHomeFullPageJob.contract.test.ts`.

This commit changes the release SHA. It must be approved before treating it as the merge identity.

## Gate 3 — Authenticated smoke

**BLOCKED.** `e2e/.env.e2e` exists (dedicated QA keys `E2E_EMAIL` / `E2E_PASSWORD` / `E2E_MEMBER_ID`) and is documented for compliance table Playwright, not a verified Preprod driver or Finance operator. Credentials were not entered into the browser or this report.

Still required (human, Preprod only, never Production):

1. Sign in on https://deploy-preview-161--pulse-gx.netlify.app with a Preprod driver.
2. MY TRIPS — Assigned vs Self-Reported labels; open trip; history Other; receipt gate; wallet earnings/history; empty/loading/error.
3. Finance operator: ledger, receipts, receivables, passbook, payment↔trip; no duplicate commission.
4. Confirm RLS: other-org trips/ledgers stay hidden.

Unauthenticated: `/sign-in` rendered on the `52e5b98e7` preview.

## Gate 4 — Scope

Diff vs `79af7653a` (after HomeScreen restore): no `*.sql`, no `supabase/migrations` files.

Excluded as intended:

- `20261126174340_ensure_indie_self_workspace.sql`
- `20261126180946_driver_phone_active_trip_ignore_stale.sql`
- `20271127001130_driver_busy_only_when_actively_working.sql`
- `ensureIndieSelfWorkspace`
- hotfix `driverOfflinePaymentTrip.service` indie path
- `activeTripBusy` / assignment / phone wizard
- Chat, tab bar, Theme, ClientProfile, trip-detail mixed files

DCO: `isDcoOperatingTrip` remains `operating_mode === 'DCO'` (`features/trips/domain/tripDcoOperating.ts`). `trip_payout_mode` is not the DCO discriminator.

`team.chat`: Production `lib/memberSurfaces.ts` (`79af7653a` and `66397963c`) already sets `team.chat` default ON for every functional role (`hydrateMemberSurfaces` / `defaultSurfacesForRole`). PR #161 only adds `team.chat` to the Sourcing test allowlist and still expects `tripops.chat` and `sales.chat` false. Parity with PR #158 / current Production: **PASS**. PR #160 (`2c8255ec1`) already landed the same test alignment on `V1.0.1`.

## Gate 5 — Local checks (restored HomeScreen, uncommitted until this commit)

- `node scripts/ci-baseline.js typecheck` → current 345, baseline 347, PASS
- `npm run test:navigation-policy` → 10 suites / 69 tests, PASS
- Driver/wallet/RBAC/home contract Jest → 10 suites / 137 tests, PASS
- `npx jest --testPathPattern='features/finance'` → 53 suites / 322 tests, PASS
- `npm run build:web` last ran on `812edcba7` (pre-FTL-restore worktree). Re-run after the new SHA is approved/pushed.

## Gate 6 — Netlify (`52e5b98e7`)

- Site: pulse-gx
- Context: deploy-preview
- URL: https://deploy-preview-161--pulse-gx.netlify.app
- Commit: `52e5b98e7e1ad39581f858cad3ec9a336a13fca1`
- Data plane: Preprod (`xbisiveavvbifbzyfhgy` present in preview bundle). Not gogopulse.com.

## Known limitation — indie DRIVER Self-Reported create

PR #161 keeps Production `createDcoSelfOfflineTrip` → `ensureDcoWorkspace()`. There is no `ensure_indie_self_workspace` client path. Indie DRIVER Self-Reported **creation** that needs that RPC remains blocked with Gates B/E. Existing payment-only DCO Self create may still work. No client-side workspace workaround was added.

## Unresolved

1. Release SHA will change after the HomeScreen restore commit — requires explicit approval.
2. Authenticated driver/Finance smoke not executed.
3. Branch is behind current `V1.0.1` (`66397963c` / PR #160). Do not rebase without approval.
4. GitHub TypeScript on a new SHA is not yet run.

## Recommendation

**NOT READY** for merge/deploy authorization until:

1. The HomeScreen restore SHA is approved.
2. GitHub CI and Netlify preview match that SHA.
3. Authenticated Preprod driver + Finance smoke is completed.

Do not merge. Do not deploy gogopulse.com. Do not apply migrations.
