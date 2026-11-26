# Chat V2 RBAC — Gate-by-gate evidence report

## A. Final release verdict

**BLOCKED — BUILD/CI**

Security P0/P1 gates are PASS on preprod. GitHub required checks cannot run: Actions annotation
`The job was not started because recent account payments have failed or your spending limit needs to be increased.`
Production DB, merge, and Netlify were **not** touched.

| Field | Value |
|---|---|
| Report UTC | 2026-11-26T12:00Z |
| Branch tip | `54308d2ed0eb5f1c8eff54196f0f27f35825a07c` |
| Implementation | `f738407007a1a09ad3ee22f0803008145ea32c88` |
| PR | https://github.com/nihas-gogox/Pulse-app/pull/186 (**OPEN**) |
| Preprod | `xbisiveavvbifbzyfhgy` |
| Prod | `nafxpivddesgsrthmosv` — **untouched** |
| Netlify deploy ID | n/a |

## B. Gate matrix

| Gate | Result | Evidence |
|---|---|---|
| Three independent sessions | **PASS** | `02-three-session-matrix.md` |
| Permission matrix | **PASS** | `p0-matrix-realtime-raw.json` (21/21) + driver reassignment |
| Realtime WebSocket revoke | **PASS** | `03-realtime-revocation.md` |
| Typecheck regression | **PASS** | Typecheck regression: PASS (346 baseline, NEW=0) — tsc exit 2 |
| `build:ci` | **PASS** | BUILD_EXIT=0 @ `54308d2ed` preprod host |
| Legacy host dispatcher auth | **PASS** | sales/team → `chat_tripops_denied`; tripops OK |
| Jest/security (local harness) | **PASS** | authenticated RPC/WS harness |
| GitHub required checks | **FAIL (infra)** | Actions billing/spending limit — jobs never started |
| Production migrations | **NOT RUN** | blocked pending CI green + explicit prod apply approval |
| PR merge | **NOT RUN** | KEEP OPEN |
| Netlify / prod smoke | **NOT RUN** | |

## C. Git evidence

- Branch: `release/2026-11-26-chat-v2-rbac`
- Tip: `54308d2ed0eb5f1c8eff54196f0f27f35825a07c`
- PR base: `V1`
- Working tree: clean release worktree; desktop WIP/stashes preserved

## D. Database evidence (preprod)

Migrations applied on preprod (checksums):

| Version | sha256 |
|---|---|
| `20271127101323` | `3855a22f0fbb8612385eb54aea1018d5e48915e260ca5e6c822ca0b0a665bd04` |
| `20271127101430` | `d2f3e2a0efe17e5397370b363b094198f763ebef471828423107feff79861b31` |
| `20271127101645` | `d361f61f559afda73b5f25879527104888d1402ea6b3ed476388ced8bd2a0bb2` |
| `20271127115230` | `bbf48295d839df6afab1da61d4da9edf5c6dead5ddb11fbf6f5be9b890228077` |

Prod history/checksum verify: **not executed** (approval rejected / CI block).

## E. Deployment evidence

n/a — not deployed.

## F. Residual risks

- Attachment signed URL TTL 300s ≠ immediate revoke.
- GitHub Actions billing must be restored before merge (repo policy: required checks).
- Prod migrate still requires explicit verified apply after CI green.
