SET LOCAL lock_timeout = '5s';

-- Close legacy ensure_chat_channel bypass: require team.chat for host members.
CREATE OR REPLACE FUNCTION public.ensure_chat_channel(
  p_organization_id uuid,
  p_channel_key     text,
  p_title           text DEFAULT NULL
)
RETURNS public.chat_conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text := lower(trim(p_channel_key));
  v_row public.chat_conversations%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF v_key IS NULL OR v_key = '' OR v_key LIKE 'dm:%' THEN
    RAISE EXCEPTION 'Invalid channel key';
  END IF;
  IF NOT public.fn_chat_is_org_member(p_organization_id) THEN
    RAISE EXCEPTION 'Not authorized for organization' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_chat_surface(p_organization_id, 'team.chat') THEN
    RAISE EXCEPTION 'chat_team_denied' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row
  FROM chat_conversations
  WHERE organization_id = p_organization_id AND channel_key = v_key;
  IF FOUND THEN RETURN v_row; END IF;

  INSERT INTO chat_conversations (organization_id, conversation_type, channel_key, title, created_by)
  VALUES (p_organization_id, 'channel', v_key, coalesce(p_title, initcap(replace(v_key, '_', ' '))), auth.uid())
  ON CONFLICT (organization_id, channel_key) WHERE channel_key IS NOT NULL
  DO NOTHING
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    SELECT * INTO v_row
    FROM chat_conversations
    WHERE organization_id = p_organization_id AND channel_key = v_key;
  END IF;

  INSERT INTO chat_participants (conversation_id, user_id, participant_role)
  VALUES (v_row.id, auth.uid(), 'admin')
  ON CONFLICT DO NOTHING;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_chat_channel(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_chat_channel(uuid, text, text) TO authenticated;

COMMENT ON FUNCTION public.ensure_chat_channel(uuid, text, text) IS
  'Ensure channel conversation; requires has_chat_surface(org, team.chat).';

-- Realtime RLS evaluation for postgres_changes needs full row images.
ALTER TABLE public.chat_messages REPLICA IDENTITY FULL;
ALTER TABLE public.chat_conversations REPLICA IDENTITY FULL;
