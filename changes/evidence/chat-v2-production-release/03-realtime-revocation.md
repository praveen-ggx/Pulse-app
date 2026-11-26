# P0-2 — Authenticated Realtime revocation

**Status: BLOCKED**

No authenticated Realtime / WebSocket client harness was executed. Prior SQL ACL probes and `fn_chat_can_access_conversation` updates are **not** accepted as proof of live WebSocket revocation.

Missing: Realtime client + independent JWTs for subscribe → revoke → reconnect-deny.

Note: SELECT RLS now consults `has_chat_surface`; that is necessary but not sufficient evidence for this gate.
