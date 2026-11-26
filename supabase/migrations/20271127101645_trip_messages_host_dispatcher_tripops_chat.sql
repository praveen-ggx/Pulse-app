SET LOCAL lock_timeout = '5s';

-- P1: host-org dispatcher inserts into trip_messages must hold tripops.chat.
-- send_trip_chat_message is SECURITY DEFINER and previously only checked org
-- membership. Drivers and linked-party senders are unaffected (they are not
-- active members of the conversation host organization_id).

CREATE OR REPLACE FUNCTION public.fn_trip_messages_require_host_tripops_chat()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  -- System / non-dispatcher paths unchanged.
  IF NEW.sender_role IS DISTINCT FROM 'dispatcher' THEN
    RETURN NEW;
  END IF;

  -- Service role / no JWT: leave to existing RPC auth.
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  -- Only host-org staff need tripops.chat. Linked supplier/client dispatchers
  -- are members of a different org_id and skip this gate.
  IF EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.user_id = v_uid
      AND om.organization_id = NEW.organization_id
      AND om.status = 'active'
  ) AND NOT public.has_chat_surface(NEW.organization_id, 'tripops.chat') THEN
    RAISE EXCEPTION 'chat_tripops_denied' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trip_messages_require_host_tripops_chat ON public.trip_messages;
CREATE TRIGGER trg_trip_messages_require_host_tripops_chat
  BEFORE INSERT ON public.trip_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_trip_messages_require_host_tripops_chat();

REVOKE ALL ON FUNCTION public.fn_trip_messages_require_host_tripops_chat() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_trip_messages_require_host_tripops_chat() TO authenticated;

COMMENT ON FUNCTION public.fn_trip_messages_require_host_tripops_chat() IS
  'Host-org dispatcher trip_messages inserts require has_chat_surface(org, tripops.chat).';
