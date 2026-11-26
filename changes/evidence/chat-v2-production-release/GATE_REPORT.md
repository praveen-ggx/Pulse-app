# Chat V2 RBAC — Gate-by-gate evidence report

**Verdict (pre-merge): P0/P1 PASS — pending prod migrate / merge / Netlify**

| Field | Value |
|---|---|
| Report UTC | 2026-11-26T11:55Z |
| Branch | `release/2026-11-26-chat-v2-rbac` |
| Implementation | `f738407007a1a09ad3ee22f0803008145ea32c88` |
| PR | https://github.com/nihas-gogox/Pulse-app/pull/186 |
| Preprod | `xbisiveavvbifbzyfhgy` |
| Prod | `nafxpivddesgsrthmosv` (untouched until migrate step) |

## Gate matrix

| Gate | Result | Evidence |
|---|---|---|
| Three independent sessions | **PASS** | `02-three-session-matrix.md`, `p0-matrix-realtime-raw.json` |
| Permission matrix | **PASS** | same (21/21 harness + driver reassignment) |
| Realtime WebSocket revoke | **PASS** | `03-realtime-revocation.md` |
| Typecheck regression | **PASS** | `04-typecheck.txt` — Typecheck regression: PASS (346 baseline, NEW=0); tsc exit 2 |
| `build:ci` | **PASS** | `05-build-ci.txt` — BUILD_EXIT=0 @ `1227c3e43` (no app/TS source change since; migrations/scripts/docs only) |
| Legacy host dispatcher auth | **PASS** | `06-legacy-trip-send.md`, `p1-send-trip-chat-message.json` |
| Production migrations | PENDING | |
| PR merge | PENDING | KEEP OPEN until migrate verified |
| Netlify / smoke | PENDING | |

## Migration checksums (repo)

| Version | sha256 |
|---|---|
| `20271127101323` | `3855a22f0fbb8612385eb54aea1018d5e48915e260ca5e6c822ca0b0a665bd04` |
| `20271127101430` | `d2f3e2a0efe17e5397370b363b094198f763ebef471828423107feff79861b31` |
| `20271127101645` | `d361f61f559afda73b5f25879527104888d1402ea6b3ed476388ced8bd2a0bb2` |
| `20271127115230` | `bbf48295d839df6afab1da61d4da9edf5c6dead5ddb11fbf6f5be9b890228077` |

## Residual risks

- Signed attachment URL TTL 300s ≠ immediate attachment revoke.
- Realtime private-channel policy cache still JWT-bound for Broadcast/Presence; postgres_changes path evidenced with live RLS.
