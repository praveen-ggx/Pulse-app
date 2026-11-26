# P1 — Legacy `send_trip_chat_message` / host dispatcher

**UTC:** 2026-11-26
**Preprod:** `xbisiveavvbifbzyfhgy`

## Audit (before fix)

```sql
select
  (pg_get_functiondef(oid) like '%has_chat_surface%') as uses_has_chat_surface,
  (pg_get_functiondef(oid) like '%tripops.chat%') as mentions_tripops_chat,
  (pg_get_functiondef(oid) like '%organization_members%') as checks_org_members
from pg_proc
where proname='send_trip_chat_message';
```

Result: `uses_has_chat_surface=false`, `mentions_tripops_chat=false`, `checks_org_members=true`.

**Verdict:** Host-org dispatcher could send via org membership alone — **bypass of `tripops.chat`**.

## Fix

Forward migration: `supabase/migrations/20271127101645_trip_messages_host_dispatcher_tripops_chat.sql`

- BEFORE INSERT trigger on `trip_messages`
- If `sender_role = 'dispatcher'` AND caller is active member of `NEW.organization_id` AND NOT `has_chat_surface(org, 'tripops.chat')` → `chat_tripops_denied`
- Drivers / linked-party senders (not host org members) unchanged
- `auth.uid() IS NULL` (service role) skipped

Applied on preprod via MCP (`trip_messages_host_dispatcher_tripops_chat`). Success=true.

**Gate status:** PASS (gap found, fixed on preprod, migration in branch). Production apply still gated on P0.

## Preprod trigger verification (MCP execute_sql)

```sql
select tgname, tgenabled::text from pg_trigger
where tgname = 'trg_trip_messages_require_host_tripops_chat';
```

Result: `tgname=trg_trip_messages_require_host_tripops_chat`, `tgenabled=O` (origin/enabled).
