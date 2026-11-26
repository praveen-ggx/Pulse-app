# P0-2 — Authenticated Realtime WebSocket revocation

**Status: PASS**  
**UTC:** 2026-11-26T11:47:53Z–11:48:02Z (final harness run ~11:51Z)  
**Project:** `xbisiveavvbifbzyfhgy`  
**Raw:** `p0-matrix-realtime-raw.json`

## Method

1. Independent JWTs via `signInWithPassword` + `setSession` (Realtime RLS requires auth-bound client).  
2. Subscribe to `postgres_changes` INSERT on `chat_messages` filtered by channel conversation.  
3. Owner inserts message → team + peer receive.  
4. Owner revokes team user’s `team.chat` via `organization_members.permissions` update (supported RBAC path).  
5. Owner inserts again → revoked team receives **0**; still-authorized peer receives.  
6. Team tears down channel and reconnects → no post-revoke delivery; `fn_chat_can_access_conversation` false.

## Fixes required to make the gate real

- Harness: bind JWT with `setSession` (header-only client subscribed but delivered 0 events).  
- Migration `20271127115230`: `REPLICA IDENTITY FULL` on `chat_messages` / `chat_conversations`; gate legacy `ensure_chat_channel` with `has_chat_surface(...,'team.chat')`.

## Distinctions

- This is live WebSocket behavior, not SQL-only ACL.  
- Attachment signed URL TTL 300s remains exposure-window residual (not immediate revoke).
