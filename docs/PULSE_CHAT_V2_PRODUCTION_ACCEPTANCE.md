# Pulse Chat V2 — Production Acceptance (RBAC release)

**Date (UTC):** 2026-11-26T10:30Z  
**Release branch:** `release/2026-11-26-chat-v2-rbac`  
**Base:** `nihas/V1` @ `39c4784b4`  
**Preprod project (verified via MCP):** `xbisiveavvbifbzyfhgy`  
**Production project:** `nafxpivddesgsrthmosv` — **not modified this session**  
**Local CLI:** remains quarantined (`project-ref.PROD-QUARANTINED.20261126`); no relink.

## Executive verdict

### BLOCKED — do not merge/deploy to production yet

Server + app three-surface RBAC is implemented and applied on **preprod**. Critical acceptance gates remain open: independent three-session matrix, authenticated WebSocket revocation harness, full typecheck/build against the 344 baseline, and production migration/deploy authorization after those pass.

## Gate matrix

| Gate | Status | Evidence |
|---|---|---|
| Three-surface catalog (`team.chat` / `tripops.chat` / `sales.chat`) | **PASS** | `lib/memberSurfaces.ts`; Jest salesLocked / memberAccess |
| `/chat` + nav any-of entry | **PASS** | `app/chat.tsx`, DemoTabBar, PulseProductChromeHeader |
| ChatScreen tab filter | **PASS** | `chatSlackStreamTabs.ts` + ChatScreen wiring; Jest tabs |
| Manager allowlist DB | **PASS** | Preprod: `sales_ok=true`, `tripops_ok=true`; migration applied |
| Server ACL `has_chat_surface` + `fn_chat_can_access_conversation` | **PASS** | Preprod probe: team default ON, trip/sales default OFF |
| Team RPC gates (`ensure_direct_chat`, create channel, list eligible) | **PASS** | Preprod functions contain `chat_team_denied` |
| Legacy `send_trip_chat_message` host-staff surface gate | **NOT RUN** | Residual — V2 path gated; legacy dispatcher path still org-membership only |
| Attachment signed URL TTL | **PASS** (risk reduced) | 3600s → **300s**; residual ≤5m post-revoke exposure |
| Multi-session (3 independent identities) | **BLOCKED** | No provisioned test users/credentials in this environment |
| WebSocket revoke / reconnect harness | **BLOCKED** | SELECT RLS updated; no authenticated Realtime client harness executed |
| Typecheck vs ~344 baseline | **NOT RUN** | Pending on release SHA |
| Expo web production build | **NOT RUN** | Pending |
| Production migration apply | **NOT RUN** | Blocked by open gates; CLI quarantine preserved |
| Netlify production deploy | **NOT RUN** | Blocked by open gates |

## Migrations

| Repo file | SHA-256 | Preprod MCP history name | Status |
|---|---|---|---|
| `20271127101323_chat_rbac_tripops_chat_manager_allowlist.sql` | `3855a22f0fbb8612385eb54aea1018d5e48915e260ca5e6c822ca0b0a665bd04` | `chat_rbac_tripops_chat_manager_allowlist` (`20261126102414`) | Applied preprod |
| `20271127101430_chat_rbac_surface_acl.sql` | `d2f3e2a0efe17e5397370b363b094198f763ebef471828423107feff79861b31` | Split MCP applies: `chat_rbac_surface_acl_core`, `chat_rbac_team_rpc_surface_gates`, `chat_rbac_create_channel_surface_gate` | Applied preprod |

**Production:** none of the above applied.

## Jest (release worktree)

4 suites / 102 tests PASS (`rbac.salesLocked`, `rbac.departmentManager`, `rbac.memberAccess`, `chatSlackStreamTabs`).

## Safety

- Desktop park branch not merged.
- Local production CLI link not restored.
- Production Supabase not queried for writes; production Netlify not deployed.
- Preprod DB modified: manager allowlist + chat surface ACL only.

## Update 2026-11-26 — P0 closure

P0-1 three-session matrix **PASS**; P0-2 authenticated Realtime revoke **PASS**; P1 host-dispatcher **PASS** on preprod. See `changes/evidence/chat-v2-production-release/GATE_REPORT.md`. Production migrate/merge/deploy still gated on verified prod apply.


## Update 2026-11-26 — CI billing block

**BLOCKED — ACTIONS BILLING.** Security P0/P1 PASS; required GitHub Actions jobs do not start (payment/spending limit on Actions-paying account). Owner `nihas-gogox` (repo admin) must fix Billing & plans, then re-run checks. Production migrate/merge/deploy not started. See `changes/evidence/chat-v2-production-release/GATE_REPORT.md`.
