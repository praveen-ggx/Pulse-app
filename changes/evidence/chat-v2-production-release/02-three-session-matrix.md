# P0-1 — Three independent authenticated sessions

**Status: PASS**  
**UTC:** 2026-11-26T11:47:50Z–11:53:23Z  
**Project:** `xbisiveavvbifbzyfhgy` (preprod)  
**Harness:** `scripts/chat-rbac-p0/run-p0-matrix-and-realtime.mjs`  
**Raw:** `p0-matrix-realtime-raw.json`, `p0-driver-reassignment.json`

## Identities (labels only; credentials not committed)

| Label | userId |
|---|---|
| team | `3c21d670-6b67-41e1-b0d8-d7c96f3aba10` |
| tripops | `ea28a08e-589c-4c0d-9a50-672c8ad9fa01` |
| sales | `523c9be8-c546-4686-8729-317f38e00027` |
| owner | `7c903092-1db7-4771-9bf4-a5800536d05e` |
| peer | `ea45fc1d-43c5-4e38-8702-0d84b2e9ea0f` |
| driver_a | `06ce78bd-4274-4954-ba25-f6bdb2ca716e` |
| driver_b | `b3792404-eb78-4d6f-a5b4-f7f722645924` |

`distinctJwtCount=5` for core matrix sessions (independent sign-ins; no JWT reuse).

## Surface configuration (host org `aaaaaaaa-bbbb-4ccc-8ddd-111111111111`)

- team: `team.chat=true`, tripops/sales=false  
- tripops: `tripops.chat=true`, team/sales=false  
- sales: `sales.chat=true`, team/tripops=false  
- owner: role owner (all surfaces)

## Matrix results

All required surface ACL cases **PASS** (see raw JSON). Includes:

- Team-only: channel/DM allow; trip/partner deny  
- Trips-only: trip allow; team/partner deny  
- Sales-only: partner DM allow; team/trip deny  
- Cross-workspace unknown conversation deny  
- Unauthorized channel create deny (`chat_team_denied` after `20271127115230`)  
- Revocation of `team.chat` → subsequent `fn_chat_can_access_conversation` false  
- Unauthorized `chat_participants` insert denied by RLS  
- Driver A/B reassignment / null / restore ACL cases PASS

## Command

```bash
PULSE_SUPABASE_TARGET=preprod node scripts/chat-rbac-p0/run-p0-matrix-and-realtime.mjs
# SUMMARY pass=21 fail=0
```
