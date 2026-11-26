# Chat V2 RBAC — Gate-by-gate evidence report

**Verdict: BLOCKED** (do not merge PR #186; no production migrate/deploy)

| Field | Value |
|---|---|
| Report UTC | 2026-11-26 |
| Candidate tip | `1227c3e437059f82ed96d2b6e15232efec5c183b` (docs) |
| Implementation | `f738407007a1a09ad3ee22f0803008145ea32c88` |
| Branch | `release/2026-11-26-chat-v2-rbac` |
| PR | nihas-gogox/Pulse-app #186 (KEEP OPEN) |
| Preprod ref | `xbisiveavvbifbzyfhgy` |
| Prod ref | `nafxpivddesgsrthmosv` — **untouched** |

---

## P0-1 Three-session permission/revocation matrix

**Status: BLOCKED**

- Evidence: `02-three-session-matrix.md`
- Missing: independent browser sessions for Users A/B/C/N with controlled surface matrices
- No credentials/identities available to this agent

## P0-2 Authenticated Realtime subscribe → revoke → reconnect-deny

**Status: BLOCKED**

- Evidence: `03-realtime-revocation.md`
- SQL/RLS ACL probes are **not** accepted as live WebSocket revocation proof
- Missing: authenticated Realtime client harness + independent JWTs

## P0-3 Typecheck vs comparable baseline

**Status: PASS**

```
NODE_OPTIONS=--max-old-space-size=8192 ./node_modules/.bin/tsc --noEmit -p tsconfig.json
```

| Metric | Value |
|---|---|
| Merge-base (`39c4784b4` / nihas V1) | 346 errors |
| Candidate | 346 errors |
| NEW_ERROR_LOCATIONS | 0 |

Evidence: `04-typecheck.txt`. Historical ~344 re-established as **346**.

## P0-4 `build:ci`

**Status: PASS**

```
PULSE_SUPABASE_TARGET=preprod npm run build:ci
# BUILD_EXIT=0; total ~44.6s
# resolved host: xbisiveavvbifbzyfhgy.supabase.co
```

Ran from Desktop worktree `/Users/ggx/Desktop/pulse-build-chat-rbac-1227c3e` at detached `1227c3e43` because `metro.config.js` `blockList` includes `/\/\.cursor\//`, which excludes Cursor worktree paths under `~/.cursor/worktrees/`.

Evidence: `05-build-ci.txt`.

## P1 Legacy `send_trip_chat_message` / host-dispatcher path

**Status: PASS (preprod fixed; prod not applied)**

Audit on preprod: function body uses org membership, **not** `has_chat_surface` / `tripops.chat` → host dispatcher bypass.

Fix migration: `20271127101645_trip_messages_host_dispatcher_tripops_chat.sql`  
sha256: `d361f61f559afda73b5f25879527104888d1402ea6b3ed476388ced8bd2a0bb2`

Applied on preprod; trigger verified:

```sql
select tgname, tgenabled::text from pg_trigger
where tgname = 'trg_trip_messages_require_host_tripops_chat';
-- tgname=trg_trip_messages_require_host_tripops_chat, tgenabled=O
```

Evidence: `06-legacy-trip-send.md`.

## Migration checksums (candidate set)

| Version | sha256 |
|---|---|
| `20271127101323` | `3855a22f0fbb8612385eb54aea1018d5e48915e260ca5e6c822ca0b0a665bd04` |
| `20271127101430` | `d2f3e2a0efe17e5397370b363b094198f763ebef471828423107feff79861b31` |
| `20271127101645` | `d361f61f559afda73b5f25879527104888d1402ea6b3ed476388ced8bd2a0bb2` |

## Distinctions (do not conflate)

- Successful RLS SQL ≠ live WebSocket revocation
- Signed URL TTL 300s ≠ immediate attachment revocation

## Final release gates (not started — P0 open)

| Gate | Status |
|---|---|
| Independent prod migration target + checksum verify | NOT RUN |
| Merge PR #186 | NOT RUN (KEEP OPEN) |
| Netlify production deploy ID verify | NOT RUN |

**Overall: BLOCKED** — missing evidence on P0-1 and P0-2.
