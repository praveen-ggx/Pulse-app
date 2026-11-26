# Chat V2 RBAC — Gate-by-gate evidence report

**Verdict: BLOCKED** (do not merge PR #186; no production migrate/deploy)

| Field | Value |
|---|---|
| Report UTC | 2026-11-26 |
| Branch tip | `ef4c2c1f0e3ff4c21f4968aceeb059785a2f0e0f` |
| Docs parent | `1227c3e437059f82ed96d2b6e15232efec5c183b` |
| Implementation | `f738407007a1a09ad3ee22f0803008145ea32c88` |
| Branch | `release/2026-11-26-chat-v2-rbac` |
| PR | https://github.com/nihas-gogox/Pulse-app/pull/186 (KEEP OPEN) |
| Preprod ref | `xbisiveavvbifbzyfhgy` |
| Prod ref | `nafxpivddesgsrthmosv` — **untouched** |
| Netlify deploy ID | n/a (not deployed) |

---

## P0-1 Three-session permission/revocation matrix

**Status: BLOCKED**

- Evidence: `02-three-session-matrix.md`
- Command/result: not run — no controlled preprod identities A/B/C/N
- Missing evidence ⇒ **BLOCKED** (not assumed PASS)

## P0-2 Authenticated Realtime subscribe → revoke → reconnect-deny

**Status: BLOCKED**

- Evidence: `03-realtime-revocation.md`
- Command/result: not run — no authenticated Realtime/JWT harness
- Note: RLS SQL / `fn_chat_can_access_conversation` probes ≠ live WebSocket revocation

## P0-3 Typecheck regression (not clean)

**Status: Typecheck regression: PASS (346 baseline, NEW=0)**

This is a **baseline match**, not a clean typecheck. `tsc` exit 2; 346 existing `error TS` locations remain.

```
NODE_OPTIONS=--max-old-space-size=8192 ./node_modules/.bin/tsc --noEmit -p tsconfig.json
```

| Tree | Error count |
|---|---|
| Merge-base `39c4784b4` (nihas V1) | 346 |
| Candidate (impl+docs) | 346 |
| NEW_ERROR_LOCATIONS | 0 |
| tsc exit (candidate) | 2 |

Evidence: `04-typecheck.txt`. Historical ~344 re-established as **346**.

## P0-4 `build:ci`

**Status: PASS**

```
# at detached 1227c3e43, outside ~/.cursor (metro blockList /\/\.cursor\//)
PULSE_SUPABASE_TARGET=preprod npm run build:ci
# BUILD_EXIT=0; ~44.6s; host xbisiveavvbifbzyfhgy.supabase.co
```

Evidence: `05-build-ci.txt`. Tip `700d562df` adds only migration SQL + markdown evidence (no app/TS change).

## P1 Legacy `send_trip_chat_message` host-dispatcher authorization

**Status: PASS (preprod); prod NOT applied**

Audit SQL (preprod): `send_trip_chat_message` lacked `has_chat_surface` / `tripops.chat` — org-membership bypass for host dispatcher.

Fix: `supabase/migrations/20271127101645_trip_messages_host_dispatcher_tripops_chat.sql`  
sha256 `d361f61f559afda73b5f25879527104888d1402ea6b3ed476388ced8bd2a0bb2`

Preprod verify:

```
select tgname, tgenabled::text from pg_trigger
where tgname = 'trg_trip_messages_require_host_tripops_chat';
→ tgname=trg_trip_messages_require_host_tripops_chat, tgenabled=O
```

Evidence: `06-legacy-trip-send.md`.

## Migration checksums

| Version | sha256 |
|---|---|
| `20271127101323` | `3855a22f0fbb8612385eb54aea1018d5e48915e260ca5e6c822ca0b0a665bd04` |
| `20271127101430` | `d2f3e2a0efe17e5397370b363b094198f763ebef471828423107feff79861b31` |
| `20271127101645` | `d361f61f559afda73b5f25879527104888d1402ea6b3ed476388ced8bd2a0bb2` |

## Distinctions preserved

- Successful RLS SQL probe ≠ live WebSocket revocation
- Signed URL TTL 300s ≠ immediate attachment revocation

## Final release (gated — not started)

| Gate | Status |
|---|---|
| Independent prod migration targets + checksums | NOT RUN |
| Merge PR #186 | NOT RUN — **KEEP OPEN** |
| Netlify production deployment ID | NOT RUN |

**Overall: BLOCKED** on P0-1 (three-session) and P0-2 (Realtime WS revocation). P0-3 regression PASS; P0-4 `build:ci` PASS. PR #186 stays open.
