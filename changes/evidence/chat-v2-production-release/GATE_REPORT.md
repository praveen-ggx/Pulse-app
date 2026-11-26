# Chat V2 RBAC — Gate-by-gate evidence report

## A. Final release verdict

**BLOCKED — ACTIONS BILLING**

Security P0/P1 remain PASS on preprod. Local `build:ci` PASS. Required GitHub Actions jobs still do not start. Production migration approval is **not** established (prior rejection stands; this deployment request does not override it). PR #186 stays open. Production DB and Netlify untouched.

| Field | Value |
|---|---|
| Report UTC | 2026-11-26T12:20Z |
| Branch tip / PR head | `7b1c25fad03709fbd61ce4bb454cf3e9937ae1b3` |
| Implementation | `f738407007a1a09ad3ee22f0803008145ea32c88` |
| PR | https://github.com/nihas-gogox/Pulse-app/pull/186 (**OPEN**, MERGEABLE) |
| Base | `V1` |
| Preprod | `xbisiveavvbifbzyfhgy` |
| Prod | `nafxpivddesgsrthmosv` — **untouched** |
| Netlify | n/a |
| CLI quarantine | `project-ref.PROD-QUARANTINED.20261126` preserved |

## Exact unblocker (owner action required)

| Item | Detail |
|---|---|
| Failure | Check annotation on run `45818044333`: *“The job was not started because recent account payments have failed or your spending limit needs to be increased.”* |
| Account | GitHub org/user that bills Actions for `nihas-gogox/Pulse-app` |
| Responsible role | **Organization/repo admin with Billing access** — collaborator `nihas-gogox` is `admin` on the repo; authenticated agent identity `Vasanthgogox` has **write only** (`admin:false`) and **no** `admin:org` / billing API access (404) |
| Required action | Owner opens GitHub **Billing & plans** for the Actions-paying account, fix failed payment and/or raise Actions spending limit, then re-run Architecture Check on PR #186 head `7b1c25fad` |
| Agent cannot | Modify billing, bypass branch protection, fake check statuses, merge, or apply production migrations without separate explicit prod GO |

Latest failed workflow: https://github.com/nihas-gogox/Pulse-app/actions/runs/45818044333

## B. Gate matrix

| Gate | Result | Evidence |
|---|---|---|
| Three independent sessions | **PASS** | `02-three-session-matrix.md` (5 distinct JWTs) |
| Permission matrix | **PASS** | `p0-matrix-realtime-raw.json` 21/21 + driver reassignment |
| Realtime WebSocket revoke | **PASS** | `03-realtime-revocation.md` |
| Typecheck regression | **PASS** | Typecheck regression: PASS (346 baseline, NEW=0) — tsc exit 2 |
| `build:ci` (local) | **PASS** | `05-build-ci.txt` BUILD_EXIT=0 @ `54308d2ed` (app-equivalent tip; docs-only after) |
| Legacy host dispatcher | **PASS** | `p1-send-trip-chat-message.json` |
| GitHub required checks | **BLOCKED** | Actions billing — jobs never started |
| Production migration approval | **UNAVAILABLE** | Prior rejection; not overridden |
| Production migrations | **NOT RUN** | |
| PR merge | **NOT RUN** | |
| Netlify / smoke | **NOT RUN** | |

## C. CI evidence

- PR head SHA: `7b1c25fad03709fbd61ce4bb454cf3e9937ae1b3`
- Workflow run: `45818044333` — all Architecture Check jobs FAILURE in ~2s, empty steps, empty runner
- Annotation: account payments failed / spending limit
- Typecheck: 346 baseline, NEW=0, tsc exit 2
- Local build: BUILD_EXIT=0

## D. Security evidence (unchanged PASS)

- Three-session + matrix + live WS revoke + reconnect deny: PASS
- Former driver / null / restore: PASS
- Legacy dispatcher: sales/team `chat_tripops_denied`; tripops OK
- Residual: signed URL TTL **300s** ≠ immediate attachment revoke

## E. Database evidence

### Preprod (`xbisiveavvbifbzyfhgy`)

| Version | Full sha256 | File |
|---|---|---|
| `20271127101323` | `3855a22f0fbb8612385eb54aea1018d5e48915e260ca5e6c822ca0b0a665bd04` | `…_chat_rbac_tripops_chat_manager_allowlist.sql` |
| `20271127101430` | `d2f3e2a0efe17e5397370b363b094198f763ebef471828423107feff79861b31` | `…_chat_rbac_surface_acl.sql` |
| `20271127101645` | `d361f61f559afda73b5f25879527104888d1402ea6b3ed476388ced8bd2a0bb2` | `…_trip_messages_host_dispatcher_tripops_chat.sql` |
| `20271127115230` | `bbf48295d839df6afab1da61d4da9edf5c6dead5ddb11fbf6f5be9b890228077` | `…_chat_rbac_ensure_channel_team_chat.sql` |

Trigger present: `trg_trip_messages_require_host_tripops_chat`.

### Production (`nafxpivddesgsrthmosv`)

Not queried/applied — approval unavailable; quarantine preserved.

## F. Git / deployment

- Working tree: release worktree on tip; desktop WIP/stashes preserved
- Merge SHA: n/a
- Netlify deploy ID: n/a
