SET LOCAL lock_timeout = '5s';

-- Chat V2 three-surface RBAC (server). Complements app tab gates.
--   team.chat     — direct + channel (default ON unless explicit false)
--   tripops.chat  — trip / trip_lane for host-org staff (+ legacy sales.chat)
--   sales.chat    — direct_org partner/network DM
-- Drivers and linked counterparty orgs keep trip access without host surfaces.

CREATE OR REPLACE FUNCTION public.has_chat_surface(
  p_org_id uuid,
  p_surface_id text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text;
  v_role text;
  v_surfaces jsonb;
  v_grant boolean;
  v_sales boolean;
  v_trips_view boolean;
BEGIN
  IF v_uid IS NULL OR p_org_id IS NULL OR p_surface_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT om.status, om.role, COALESCE(om.permissions -> 'surfaces', '{}'::jsonb)
    INTO v_status, v_role, v_surfaces
  FROM public.organization_members om
  WHERE om.organization_id = p_org_id
    AND om.user_id = v_uid;

  IF v_status IS NULL OR v_status <> 'active' THEN
    RETURN false;
  END IF;

  IF v_role IN ('owner', 'admin') THEN
    RETURN true;
  END IF;

  v_grant := (v_surfaces ->> p_surface_id)::boolean;

  IF p_surface_id = 'team.chat' THEN
    RETURN COALESCE(v_grant, true);
  END IF;

  IF p_surface_id = 'tripops.chat' THEN
    IF v_grant IS TRUE THEN
      RETURN true;
    END IF;
    IF v_grant IS FALSE THEN
      RETURN false;
    END IF;
    v_sales := (v_surfaces ->> 'sales.chat')::boolean;
    v_trips_view := (v_surfaces ->> 'tripops.trips.view')::boolean;
    RETURN COALESCE(v_sales, false) AND COALESCE(v_trips_view, false);
  END IF;

  RETURN COALESCE(v_grant, false);
END;
$$;

REVOKE ALL ON FUNCTION public.has_chat_surface(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_chat_surface(uuid, text) TO authenticated;

COMMENT ON FUNCTION public.has_chat_surface(uuid, text) IS
  'Chat surface grant for team.chat / tripops.chat / sales.chat. team.chat defaults ON; tripops.chat inherits legacy sales.chat+trips.view when unset.';

CREATE OR REPLACE FUNCTION public.fn_chat_can_access_conversation(p_conversation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.chat_conversations cc
    WHERE cc.id = p_conversation_id
      AND (
        CASE cc.conversation_type
          WHEN 'direct' THEN
            public.fn_chat_is_participant(cc.id)
            AND public.fn_chat_is_org_member(cc.organization_id)
            AND public.has_chat_surface(cc.organization_id, 'team.chat')
          WHEN 'channel' THEN
            public.fn_chat_is_participant(cc.id)
            AND public.fn_chat_is_org_member(cc.organization_id)
            AND public.has_chat_surface(cc.organization_id, 'team.chat')
          WHEN 'trip' THEN
            cc.trip_id IS NOT NULL
            AND public.fn_can_access_trip_for_chat(cc.trip_id)
            AND (
              NOT public.fn_chat_is_org_member(cc.organization_id)
              OR public.has_chat_surface(cc.organization_id, 'tripops.chat')
            )
          WHEN 'trip_lane' THEN
            (
              (
                cc.trip_id IS NOT NULL
                AND public.fn_can_access_trip_for_chat(cc.trip_id)
                AND (
                  NOT public.fn_chat_is_org_member(cc.organization_id)
                  OR public.has_chat_surface(cc.organization_id, 'tripops.chat')
                )
              )
              OR (
                public.fn_chat_is_participant(cc.id)
                AND public.fn_chat_is_org_member(cc.organization_id)
                AND public.has_chat_surface(cc.organization_id, 'tripops.chat')
              )
            )
          WHEN 'direct_org' THEN
            (
              public.fn_chat_is_org_member(cc.organization_id)
              AND public.has_chat_surface(cc.organization_id, 'sales.chat')
            )
            OR (
              public.fn_chat_is_participant(cc.id)
              AND NOT public.fn_chat_is_org_member(cc.organization_id)
            )
          ELSE
            public.fn_chat_is_participant(cc.id)
            AND public.fn_chat_is_org_member(cc.organization_id)
        END
      )
  );
$$;

COMMENT ON FUNCTION public.fn_chat_can_access_conversation(uuid) IS
  'Chat ACL + three-surface RBAC: team.chat (direct/channel), tripops.chat (trip), sales.chat (direct_org). External parties/drivers bypass host surface checks.';

-- ── Team entry RPCs: require team.chat (preserve live signatures/bodies) ──────

CREATE OR REPLACE FUNCTION public.list_team_chat_eligible_user_ids(p_organization_id uuid)
RETURNS SETOF uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE
  v_self uuid := auth.uid();
BEGIN
  IF v_self IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.fn_chat_is_org_member(p_organization_id) THEN
    RAISE EXCEPTION 'Not authorized for organization' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_chat_surface(p_organization_id, 'team.chat') THEN
    RAISE EXCEPTION 'chat_team_denied' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT om.user_id
  FROM public.organization_members om
  WHERE om.organization_id = p_organization_id
    AND om.user_id IS DISTINCT FROM v_self
    AND om.status = 'active'
    AND lower(coalesce(om.role, '')) IS DISTINCT FROM 'driver'
    AND EXISTS (
      SELECT 1 FROM auth.users au WHERE au.id = om.user_id
    )
  ORDER BY om.user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_direct_chat(
  p_organization_id uuid,
  p_peer_user_id uuid
)
RETURNS chat_conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE
  v_self uuid := auth.uid();
  v_key text;
  v_row public.chat_conversations%ROWTYPE;
BEGIN
  IF v_self IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_peer_user_id = v_self THEN
    RAISE EXCEPTION 'Cannot open a DM with yourself';
  END IF;
  IF NOT public.fn_chat_is_org_member(p_organization_id) THEN
    RAISE EXCEPTION 'Not authorized for organization' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_chat_surface(p_organization_id, 'team.chat') THEN
    RAISE EXCEPTION 'chat_team_denied' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users au WHERE au.id = v_self) THEN
    RAISE EXCEPTION 'Your account cannot open chat yet';
  END IF;
  IF NOT public.fn_chat_is_eligible_team_member(p_organization_id, p_peer_user_id) THEN
    RAISE EXCEPTION 'Peer is not an eligible active workspace member';
  END IF;

  v_key :=
    'dm:'
    || least(v_self, p_peer_user_id)::text
    || ':'
    || greatest(v_self, p_peer_user_id)::text;

  SELECT * INTO v_row
  FROM public.chat_conversations
  WHERE organization_id = p_organization_id
    AND channel_key = v_key;
  IF FOUND THEN
    INSERT INTO public.chat_participants (conversation_id, user_id)
    VALUES (v_row.id, v_self), (v_row.id, p_peer_user_id)
    ON CONFLICT DO NOTHING;
    RETURN v_row;
  END IF;

  INSERT INTO public.chat_conversations (
    organization_id,
    conversation_type,
    channel_key,
    created_by
  )
  VALUES (p_organization_id, 'direct', v_key, v_self)
  ON CONFLICT (organization_id, channel_key) WHERE channel_key IS NOT NULL
  DO NOTHING
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    SELECT * INTO v_row
    FROM public.chat_conversations
    WHERE organization_id = p_organization_id
      AND channel_key = v_key;
  END IF;

  INSERT INTO public.chat_participants (conversation_id, user_id)
  VALUES (v_row.id, v_self), (v_row.id, p_peer_user_id)
  ON CONFLICT DO NOTHING;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_team_chat_channel(
  p_organization_id uuid,
  p_channel_key text,
  p_title text DEFAULT NULL,
  p_topic text DEFAULT NULL,
  p_visibility text DEFAULT 'public',
  p_member_ids uuid[] DEFAULT NULL
)
RETURNS chat_conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE
  v_self uuid := auth.uid();
  v_key text := public.fn_normalize_team_channel_key(p_channel_key);
  v_title text := nullif(trim(coalesce(p_title, '')), '');
  v_topic text := nullif(trim(coalesce(p_topic, '')), '');
  v_vis text := lower(trim(coalesce(p_visibility, 'public')));
  v_row public.chat_conversations%ROWTYPE;
  v_uid uuid;
BEGIN
  IF v_self IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF v_key IS NULL OR v_key LIKE 'dm:%' THEN
    RAISE EXCEPTION 'Invalid channel name';
  END IF;
  IF v_vis NOT IN ('public', 'private') THEN
    RAISE EXCEPTION 'Visibility must be public or private';
  END IF;
  IF NOT public.fn_chat_is_org_member(p_organization_id) THEN
    RAISE EXCEPTION 'Not authorized for organization' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_chat_surface(p_organization_id, 'team.chat') THEN
    RAISE EXCEPTION 'chat_team_denied' USING ERRCODE = '42501';
  END IF;
  IF NOT public.fn_chat_is_eligible_team_member(p_organization_id, v_self) THEN
    RAISE EXCEPTION 'Not eligible to create channels' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.chat_conversations
    WHERE organization_id = p_organization_id
      AND channel_key = v_key
  ) THEN
    RAISE EXCEPTION 'A channel named #% already exists', v_key
      USING ERRCODE = '23505';
  END IF;

  IF v_title IS NULL THEN
    v_title := initcap(replace(replace(v_key, '-', ' '), '_', ' '));
  END IF;

  INSERT INTO public.chat_conversations (
    organization_id,
    conversation_type,
    channel_key,
    title,
    created_by,
    metadata
  )
  VALUES (
    p_organization_id,
    'channel',
    v_key,
    v_title,
    v_self,
    jsonb_strip_nulls(
      jsonb_build_object(
        'visibility', v_vis,
        'topic', v_topic,
        'purpose', v_topic,
        'created_via', 'team_channel_ui'
      )
    )
  )
  RETURNING * INTO v_row;

  INSERT INTO public.chat_participants (conversation_id, user_id, participant_role)
  VALUES (v_row.id, v_self, 'admin')
  ON CONFLICT DO NOTHING;

  IF p_member_ids IS NOT NULL THEN
    FOREACH v_uid IN ARRAY p_member_ids
    LOOP
      IF v_uid IS NULL OR v_uid = v_self THEN
        CONTINUE;
      END IF;
      IF NOT public.fn_chat_is_eligible_team_member(p_organization_id, v_uid) THEN
        CONTINUE;
      END IF;
      INSERT INTO public.chat_participants (conversation_id, user_id, participant_role)
      VALUES (v_row.id, v_uid, 'member')
      ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.list_team_chat_eligible_user_ids(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ensure_direct_chat(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_team_chat_channel(uuid, text, text, text, text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_team_chat_eligible_user_ids(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_direct_chat(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_team_chat_channel(uuid, text, text, text, text, uuid[]) TO authenticated;
