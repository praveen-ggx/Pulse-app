-- Default #loading ops channel: trips stuck in loading > 24h, with remarks.
-- Same briefing-post pattern as #daily-sales so future ops channels can clone it.

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.ensure_org_loading_channel(p_organization_id uuid)
RETURNS public.chat_conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.chat_conversations%ROWTYPE;
  v_uid uuid;
BEGIN
  IF p_organization_id IS NULL THEN
    RAISE EXCEPTION 'organization required';
  END IF;
  IF auth.uid() IS NOT NULL THEN
    IF NOT public.fn_chat_is_org_member(p_organization_id) THEN
      RAISE EXCEPTION 'Not authorized for organization' USING ERRCODE = '42501';
    END IF;
    IF NOT public.has_chat_surface(p_organization_id, 'team.chat') THEN
      RAISE EXCEPTION 'chat_team_denied' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT * INTO v_row
  FROM public.chat_conversations
  WHERE organization_id = p_organization_id
    AND conversation_type = 'channel'
    AND channel_key = 'loading'
  LIMIT 1;

  IF NOT FOUND THEN
    INSERT INTO public.chat_conversations (
      organization_id,
      conversation_type,
      channel_key,
      title,
      metadata
    )
    VALUES (
      p_organization_id,
      'channel',
      'loading',
      'Loading',
      jsonb_build_object(
        'visibility', 'public',
        'topic', 'Trips stuck in loading over 24 hours — remarks and who needs a nudge.',
        'purpose', 'loading_watch',
        'default_channel', true,
        'created_via', 'ops_briefing_default'
      )
    )
    ON CONFLICT (organization_id, channel_key) WHERE channel_key IS NOT NULL
    DO UPDATE SET
      title = COALESCE(NULLIF(btrim(public.chat_conversations.title), ''), 'Loading'),
      metadata = COALESCE(public.chat_conversations.metadata, '{}'::jsonb)
        || jsonb_build_object(
          'purpose', 'loading_watch',
          'default_channel', true,
          'topic', COALESCE(
            NULLIF(btrim(public.chat_conversations.metadata->>'topic'), ''),
            'Trips stuck in loading over 24 hours — remarks and who needs a nudge.'
          )
        )
    RETURNING * INTO v_row;
  END IF;

  IF v_row.id IS NULL THEN
    SELECT * INTO v_row
    FROM public.chat_conversations
    WHERE organization_id = p_organization_id
      AND channel_key = 'loading'
    LIMIT 1;
  END IF;

  FOR v_uid IN
    SELECT om.user_id
    FROM public.organization_members om
    WHERE om.organization_id = p_organization_id
      AND om.status = 'active'
      AND lower(coalesce(om.role, '')) IS DISTINCT FROM 'driver'
      AND EXISTS (SELECT 1 FROM auth.users au WHERE au.id = om.user_id)
  LOOP
    INSERT INTO public.chat_participants (conversation_id, user_id, participant_role)
    VALUES (
      v_row.id,
      v_uid,
      CASE WHEN v_uid = v_row.created_by THEN 'admin' ELSE 'member' END
    )
    ON CONFLICT DO NOTHING;
  END LOOP;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_org_loading_channel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_org_loading_channel(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_build_loading_watch(p_organization_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payload jsonb;
  v_through date := (timezone('Asia/Kolkata', now()))::date;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF NOT public.fn_chat_is_org_member(p_organization_id) THEN
      RAISE EXCEPTION 'Not authorized for organization' USING ERRCODE = '42501';
    END IF;
  END IF;

  WITH base AS (
    SELECT
      t.id,
      coalesce(
        nullif(btrim(t.trip_operational_code), ''),
        nullif(btrim(t.booking_ref), ''),
        nullif(btrim(t.trip_code), ''),
        nullif(btrim(t.trip_number), ''),
        'Trip'
      ) AS trip_ref,
      coalesce(nullif(btrim(t.client_name), ''), 'Client') AS client_name,
      concat_ws(
        ' → ',
        nullif(btrim(t.pickup_area), ''),
        nullif(btrim(t.drop_location), '')
      ) AS lane,
      nullif(btrim(t.vehicle_display_number), '') AS vehicle,
      nullif(btrim(t.driver_display_name), '') AS driver,
      round(
        extract(
          epoch FROM (
            now() - coalesce(
              t.started_at,
              t.updated_at,
              t.pickup_date::timestamptz,
              t.created_at,
              now()
            )
          )
        ) / 3600.0
      )::int AS hours,
      nullif(
        btrim(
          coalesce(
            nullif(btrim(t.notes), ''),
            nullif(btrim(t.finance_flag_note), ''),
            nullif(btrim(t.compliance_exception_reason), ''),
            nullif(btrim(t.compliance_resubmit_note), '')
          )
        ),
        ''
      ) AS remarks
    FROM public.trips t
    WHERE t.organization_id = p_organization_id
      AND t.deleted_at IS NULL
      AND lower(coalesce(t.status, '')) = 'loading'
  ),
  stale AS (
    SELECT *
    FROM base
    WHERE hours >= 24
    ORDER BY hours DESC, trip_ref
    LIMIT 40
  )
  SELECT jsonb_build_object(
    'kind', 'loading_watch',
    'report_date', v_through,
    'stale_hours', 24,
    'count', (SELECT count(*)::int FROM stale),
    'note', CASE
      WHEN (SELECT count(*) FROM stale) = 0
        THEN 'No trips have been in loading for more than 24 hours.'
      ELSE 'Trips still loading after 24 hours. Remarks come from trip notes when present.'
    END,
    'trips', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'trip_id', s.id,
          'trip_ref', s.trip_ref,
          'client_name', s.client_name,
          'lane', s.lane,
          'vehicle', s.vehicle,
          'driver', s.driver,
          'hours', s.hours,
          'remarks', s.remarks
        )
        ORDER BY s.hours DESC, s.trip_ref
      )
      FROM stale s
    ), '[]'::jsonb)
  )
  INTO v_payload;

  RETURN v_payload;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_build_loading_watch(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_build_loading_watch(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.post_org_loading_watch(
  p_organization_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_through date := (timezone('Asia/Kolkata', now()))::date;
  v_conv public.chat_conversations%ROWTYPE;
  v_payload jsonb;
  v_client_id uuid;
  v_msg_id uuid;
  v_preview text;
  v_count int;
BEGIN
  v_conv := public.ensure_org_loading_channel(p_organization_id);
  v_payload := public.fn_build_loading_watch(p_organization_id);
  v_client_id := md5(
    'loading-watch:' || p_organization_id::text || ':' || v_through::text
  )::uuid;

  SELECT id INTO v_msg_id
  FROM public.chat_messages
  WHERE conversation_id = v_conv.id
    AND client_message_id = v_client_id;
  IF v_msg_id IS NOT NULL THEN
    RETURN v_msg_id;
  END IF;

  v_count := coalesce((v_payload->>'count')::int, 0);
  v_preview := CASE
    WHEN v_count = 0 THEN 'Loading watch · yard is clear'
    ELSE format('Loading watch · %s trip%s over 24h', v_count, CASE WHEN v_count = 1 THEN '' ELSE 's' END)
  END;

  INSERT INTO public.chat_messages (
    conversation_id,
    organization_id,
    sender_user_id,
    sender_type,
    sender_name,
    sender_role,
    message_type,
    content,
    metadata,
    client_message_id
  )
  VALUES (
    v_conv.id,
    p_organization_id,
    NULL,
    'system',
    'Pulse',
    'system',
    'system',
    v_preview,
    v_payload,
    v_client_id
  )
  ON CONFLICT (conversation_id, client_message_id) WHERE client_message_id IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_msg_id;

  IF v_msg_id IS NULL THEN
    SELECT id INTO v_msg_id
    FROM public.chat_messages
    WHERE conversation_id = v_conv.id
      AND client_message_id = v_client_id;
    RETURN v_msg_id;
  END IF;

  UPDATE public.chat_conversations
  SET
    last_message_at = now(),
    last_message_preview = v_preview,
    message_count = coalesce(message_count, 0) + 1,
    updated_at = now()
  WHERE id = v_conv.id;

  RETURN v_msg_id;
END;
$$;

REVOKE ALL ON FUNCTION public.post_org_loading_watch(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.run_loading_watch_reports()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid;
  v_n integer := 0;
BEGIN
  FOR v_org IN
    SELECT DISTINCT om.organization_id
    FROM public.organization_members om
    WHERE om.status = 'active'
      AND public.has_chat_surface(om.organization_id, 'team.chat')
  LOOP
    PERFORM public.post_org_loading_watch(v_org);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.run_loading_watch_reports() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('pulse-loading-watch');
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
    PERFORM cron.schedule(
      'pulse-loading-watch',
      '30 2 * * *',
      $cron$SELECT public.run_loading_watch_reports();$cron$
    );
  END IF;
END
$$;
