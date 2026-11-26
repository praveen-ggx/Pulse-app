# Pulse Chat V2 RBAC — Blocker Closure + Final Release Prompt

**Use this prompt as the sole next instruction set for the coding agent.**  
Do not reopen completed work unless a regression is observed.

---

## Context (do not re-implement)

| Item | Status | Reference |
|---|---|---|
| Three-surface RBAC (`team.chat` / `tripops.chat` / `sales.chat`) | PASS | commit `f738407007a1a09ad3ee22f0803008145ea32c88` |
| Preprod manager allowlist + server ACL + team RPC gates | PASS | project `xbisiveavvbifbzyfhgy` |
| Jest RBAC/tabs | PASS | 4 suites / 102 tests |
| Attachment signed URL TTL 300s | PASS (exposure reduced, not immediate revoke) | `resolveChatDocumentUrl.util.ts` |
| PR | OPEN — **do not merge yet** | https://github.com/nihas-gogox/Pulse-app/pull/186 |
| Production Supabase / Netlify | Untouched | keep that way until all P0 gates PASS |

**Branch:** `release/2026-11-26-chat-v2-rbac`  
**Acceptance doc:** `docs/PULSE_CHAT_V2_PRODUCTION_ACCEPTANCE.md`  
**CLI:** keep `project-ref.PROD-QUARANTINED.20261126`; never silently relink production.

---

## Objective

Close the five outstanding checks with evidence, update the acceptance report, then execute production release only if every P0 gate is **PASS**. Treat DB migrate, Git merge, and Netlify deploy as three independently verified steps.

---

## Safety (non-negotiable)

1. Do not merge PR #186 or deploy Netlify until all four P0 gates PASS.
2. Do not apply migrations to production (`nafxpivddesgsrthmosv`) until P0 gates PASS and an explicit GO is recorded in evidence.
3. Independently verify project ref before every DB operation (preprod `xbisiveavvbifbzyfhgy` vs prod `nafxpivddesgsrthmosv`).
4. Never log JWTs, service-role keys, passwords, or tokens.
5. Do not reopen passing RBAC unit tests or redo preprod Chat RBAC migrations without a regression signal.
6. Do not merge `wip/desktop-park-20261126-chat-v2-hazards` or unrelated driver WIP.
7. A green Netlify deploy is **not** proof that production DB authorization is correct.

---

## P0-1 — Three independent preprod sessions

**Goal:** Prove permission isolation with three separate authenticated identities and three separate browser (or API client) sessions. One JWT / one browser is not sufficient.

### Provision

Create or locate three controlled preprod org members (safe aliases only in logs):

| Alias | Surfaces |
|---|---|
| User A | `team.chat` only (explicit: tripops/sales false or absent after hydrate rules) |
| User B | `tripops.chat` only (+ required parents such as `tripops.trips.view`; no `sales.chat`) |
| User C | `sales.chat` only (+ `sales.tab`; no `tripops.chat`) |
| User N | no chat surfaces (and `team.chat` explicitly **false**) |

Prefer owner-driven Access Control toggles on a disposable preprod org. Do not mutate real customer permissions.

### Matrix (minimum)

For each user, test UI navigation **and** direct `/chat` + RPC/API access:

1. A sees Team only; denied Trips + Partner DM (UI + `ensure_direct_chat` / trip list / network paths).
2. B sees Trips only; denied Team create/DM and Partner DM.
3. C sees Partner DM only; denied Team and Trips.
4. N cannot open `/chat` and receives server deny on team/trip/partner entry RPCs.
5. Owner revokes A’s `team.chat` → A loses Team (UI + `ensure_direct_chat` / conversation SELECT).
6. Admin/owner revokes B’s `tripops.chat` → B loses trip conversation access server-side.
7. Legacy member with `sales.chat` + `tripops.trips.view` and unset `tripops.chat` retains Trips until `tripops.chat` is set false.

### Evidence

Write `changes/evidence/chat-v2-production-release/02-three-session-matrix.md` with aliases, timestamps, expected vs actual, RPC error codes. Mark gate PASS only with that file.

If identities cannot be provisioned: mark **BLOCKED**, record the exact missing credential/permission, stop release execution.

---

## P0-2 — Authenticated Realtime revocation harness

**Goal:** Prove WebSocket/Realtime delivery stops after revoke. SELECT RLS alone is not enough unless exercised through an authenticated Realtime client.

### Harness requirements

1. Authenticate as User B (or A for team channel).
2. Subscribe to a protected conversation channel / topic that currently delivers events.
3. Confirm at least one protected event is received.
4. Revoke the relevant surface (or remove membership) as owner/admin.
5. Assert: no further protected events arrive on the existing subscription.
6. Assert: reconnect / resubscribe with the same identity is denied or receives no payloads.
7. Assert: an authorized peer still receives events.
8. Optional but preferred: trip driver reassignment removes previous driver from future access; private team channel leave/revoke enforced.

### Evidence

`changes/evidence/chat-v2-production-release/03-realtime-revocation.md` — harness method, aliases, timestamps, expected vs actual. No JWTs.

Mark **BLOCKED** if no authenticated Realtime client can be run; do not claim PASS from SQL-only ACL inspection.

---

## P0-3 — Typecheck vs ~344 baseline

**Goal:** Compare the exact candidate commit against the correct comparable V1/CI baseline (reported ~344; re-establish if the tree moved).

1. Check out / verify HEAD is `f738407007a1a09ad3ee22f0803008145ea32c88` (or a fast-forward that only adds evidence/docs — note any new SHA).
2. Establish baseline: typecheck on merge-base with `nihas/V1` (or documented CI baseline), record error count.
3. Typecheck candidate; record error count and diff vs baseline.
4. Investigate every **new** error. Do not broaden `tsconfig` exclusions or suppress errors to go green.

### Evidence

`changes/evidence/chat-v2-production-release/04-typecheck.txt` — baseline SHA + count, candidate SHA + count, new errors list or “none”.

PASS only if candidate ≤ baseline (or only pre-existing errors) with no new Chat RBAC regressions.

---

## P0-4 — Production build on exact candidate

**Goal:** `npm run build:ci` (or the Netlify-equivalent command from `netlify.toml`) succeeds on the exact release SHA.

1. Run from a clean tree at the candidate commit.
2. Confirm env resolves to intended hosts for a production-shaped build without printing secrets.
3. Capture exit code and key log tail.

### Evidence

`changes/evidence/chat-v2-production-release/05-build-ci.txt`

PASS only on exit 0 for that SHA.

---

## P1 — Legacy `send_trip_chat_message` host-dispatcher path

**Goal:** Verify host-org dispatcher authorization cannot bypass `tripops.chat`.

1. Read live preprod function body.
2. Determine whether a host `dispatcher` send is possible without `tripops.chat`.
3. If yes: ship a forward migration that denies host-staff sends without `has_chat_surface(org, 'tripops.chat')`, preserving driver/linked-party paths; apply to **preprod only**; add SQL probe evidence.
4. If already enforced: document proof in `06-legacy-trip-send.md` and mark PASS.

Do not weaken existing trip ACL for drivers or counterparties.

---

## Update acceptance report

Update `docs/PULSE_CHAT_V2_PRODUCTION_ACCEPTANCE.md` and `docs/PULSE_CHAT_V2_RELEASE_READINESS.md`:

- Every gate: PASS / FAIL / BLOCKED / NOT RUN with evidence paths.
- Note: 300s signed URL TTL reduces exposure; it does **not** prove immediate attachment revocation. Residual risk must remain explicit.
- Record final candidate SHA if evidence-only commits land on the branch.

Commit evidence + doc updates to the same PR branch. Do not squash shared history.

---

## Final release execution (only if all P0 = PASS)

Execute as **three separately verified operations**. Stop on any failure.

### Step A — Production database migrations

1. Independently verify target project is `nafxpivddesgsrthmosv`.
2. Preserve CLI quarantine; use approved explicit targeting (MCP / authorized prod apply), never silent relink.
3. Dry-run / confirm only these reviewed versions (or their equivalent applied bodies):
   - `20271127101323_chat_rbac_tripops_chat_manager_allowlist`
   - `20271127101430_chat_rbac_surface_acl`
4. Apply; verify history + `manager_department_surfaces` + `has_chat_surface` / ACL probes on prod.
5. Evidence: `07-prod-migration.txt`

### Step B — Git merge to production path

1. Confirm Netlify production branch from site config (do not guess; historically Vasanth `V1.0.1` / team workflow).
2. Merge PR #186 into `nihas` `V1` only when CI green and P0 PASS (Nihas process).
3. Open/merge the release PR into the actual production branch per team workflow (`team-git-workflow.mdc`).
4. Record merge SHAs. Evidence: `08-git-merge.txt`

### Step C — Netlify production deploy (`pulse-gx`)

1. Verify site identity, production branch, build command, publish dir, env host = prod Supabase (no values printed).
2. Deploy / wait for production deploy of the merge SHA.
3. Smoke: `/chat` loads; tabs permission-scoped; unauthorized denied server-side; no new critical console/API errors. Use controlled accounts only.
4. Evidence: `09-netlify-prod.txt` — deploy ID + published SHA.

**Independent verification rule:** Step C success does not imply Step A succeeded. If deploy is live but prod migration history lacks the two versions, mark release **FAILED** and follow rollback readiness (app rollback ≠ DB rollback).

---

## Final response format (agent must use)

### Blocker closure result
PASS / CONDITIONAL PASS / BLOCKED / FAILED

### P0/P1 table
Each gate with status + evidence path

### Release execution
Whether A / B / C ran; SHAs; deploy ID; prod migration versions

### Outstanding issues
Exact blockers and next action

### Safety confirmation
What changed on preprod vs production (Supabase + Netlify + Git)

---

## Out of scope

- Re-running already-green RBAC Jest suites unless they fail as a regression signal
- Re-applying preprod Chat RBAC migrations already present
- Desktop park branch, driver-offline WIP, Chat V2 Phase A–L re-audit from scratch
- Broadening typecheck exclusions to force green
