# Pulse Chat V2 — Release Readiness (RBAC close-out)

**Date:** 2026-11-26  
**Environment:** Preprod `xbisiveavvbifbzyfhgy` (MCP verified)  
**Production:** untouched this session  

## Executive verdict

### BLOCKED for production merge/deploy

App + server three-surface Chat RBAC is on preprod. Remaining blockers: three independent browser sessions, Realtime WebSocket revoke harness, typecheck/build, then controlled prod migration + Netlify.

Canonical acceptance: [`docs/PULSE_CHAT_V2_PRODUCTION_ACCEPTANCE.md`](./PULSE_CHAT_V2_PRODUCTION_ACCEPTANCE.md).

## What shipped to preprod (DB)

1. `manager_department_surfaces` includes `tripops.chat` for Sales + Trip Ops (not `team.chat`).
2. `has_chat_surface(org, surface)` — `team.chat` defaults ON; `tripops.chat` legacy from `sales.chat`+`tripops.trips.view`; `sales.chat` explicit.
3. `fn_chat_can_access_conversation` enforces surfaces (Realtime SELECT path).
4. Team RPCs `ensure_direct_chat` / `create_team_chat_channel` / `list_team_chat_eligible_user_ids` raise `chat_team_denied` without `team.chat`.

## App

- Surfaces + presets + hydrate in `lib/memberSurfaces.ts`.
- Route/nav/ChatScreen tab gating.
- Chat attachment signed URL TTL **300s** (was 3600s).

## Exact next actions before GO production

1. Provision three independent preprod identities; run matrix (team-only / tripops-only / sales-only / none / revoke).
2. Authenticated Realtime harness: subscribe → revoke surface → assert no further events + reconnect deny.
3. Gate or document residual `send_trip_chat_message` host-dispatcher path.
4. Typecheck vs comparable V1 baseline (~344) + `npm run build:ci` on release SHA.
5. Explicit GO → apply both migrations to `nafxpivddesgsrthmosv` with quarantined CLI / explicit targeting → merge to production branch → Netlify `pulse-gx`.

## Update 2026-11-26 — P0 closure

P0-1 three-session matrix **PASS**; P0-2 authenticated Realtime revoke **PASS**; P1 host-dispatcher **PASS** on preprod. See `changes/evidence/chat-v2-production-release/GATE_REPORT.md`. Production migrate/merge/deploy still gated on verified prod apply.


## Update 2026-11-26 — CI billing block

**BLOCKED — ACTIONS BILLING.** Security P0/P1 PASS; required GitHub Actions jobs do not start (payment/spending limit on Actions-paying account). Owner `nihas-gogox` (repo admin) must fix Billing & plans, then re-run checks. Production migrate/merge/deploy not started. See `changes/evidence/chat-v2-production-release/GATE_REPORT.md`.
