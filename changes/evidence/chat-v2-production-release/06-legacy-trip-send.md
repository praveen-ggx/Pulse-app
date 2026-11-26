# P1 — Legacy `send_trip_chat_message` / host dispatcher

**Status: PASS (preprod evidenced)**

## Audit

- RPC args: `(p_conversation_id, p_content, p_sender_role, p_sender_name, p_sender_user_id, p_message_type, p_metadata)`  
- EXECUTE granted to `authenticated` (narrow body checks + trigger).  
- BEFORE INSERT trigger `trg_trip_messages_require_host_tripops_chat` requires `has_chat_surface(org,'tripops.chat')` for host-org dispatcher sends.

## Authenticated probes (preprod fixture trip)

| Caller | Result |
|---|---|
| sales (no tripops.chat) | `chat_tripops_denied` |
| team (no tripops.chat) | `chat_tripops_denied` |
| tripops | SUCCESS (message inserted) |

Raw: `p1-send-trip-chat-message.json`
