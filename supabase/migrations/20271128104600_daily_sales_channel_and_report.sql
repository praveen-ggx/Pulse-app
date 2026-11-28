-- Default #daily-sales channel for every org member + 08:00 IST MTD margin post.
-- Idempotent per org per calendar day (Asia/Kolkata). Documentation cost is
-- reported but does not affect margin (matches the ops Daily Margin Report).

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.fn_trip_sales_region(p_place text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_place IS NULL OR btrim(p_place) = '' THEN 'UNASSIGNED'
    WHEN p_place ~* '(tamil\s*nadu|\btn\b|kerala|\bkl\b|karnataka|\bka\b|andhra|\bap\b|telangana|\bts\b|\btg\b|puducherry|pondicherry|\bpy\b|andaman)' THEN 'SOUTH'
    WHEN p_place ~* '(maharashtra|\bmh\b|gujarat|\bgj\b|\bgoa\b|dadra|daman|diu)' THEN 'WEST'
    WHEN p_place ~* '(punjab|\bpb\b|haryana|\bhr\b|delhi|\bncr\b|himachal|\bhp\b|uttarakhand|\buk\b|jammu|kashmir|\bjk\b|ladakh|chandigarh|uttar\s*pradesh|\bup\b|rajasthan|\brj\b)' THEN 'NORTH'
    WHEN p_place ~* '(west\s*bengal|\bwb\b|odisha|orissa|\bod\b|bihar|\bbr\b|jharkhand|\bjh\b|assam|\bas\b|sikkim|tripura|manipur|meghalaya|mizoram|nagaland|arunachal)' THEN 'EAST'
    WHEN p_place ~* '(madhya\s*pradesh|\bmp\b|chhattisgarh|\bcg\b)' THEN 'CENTRAL'
    ELSE 'UNASSIGNED'
  END;
$$;

REVOKE ALL ON FUNCTION public.fn_trip_sales_region(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_trip_sales_region(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.ensure_org_daily_sales_channel(p_organization_id uuid)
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
    AND channel_key = 'daily-sales'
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
      'daily-sales',
      'Daily Sales',
      jsonb_build_object(
        'visibility', 'public',
        'topic', 'Month-to-date sales and margin, posted every morning at 8:00 AM.',
        'purpose', 'daily_sales',
        'default_channel', true,
        'created_via', 'daily_sales_default'
      )
    )
    ON CONFLICT (organization_id, channel_key) WHERE channel_key IS NOT NULL
    DO UPDATE SET
      title = COALESCE(NULLIF(btrim(public.chat_conversations.title), ''), 'Daily Sales'),
      metadata = COALESCE(public.chat_conversations.metadata, '{}'::jsonb)
        || jsonb_build_object(
          'purpose', 'daily_sales',
          'default_channel', true,
          'topic', COALESCE(
            NULLIF(btrim(public.chat_conversations.metadata->>'topic'), ''),
            'Month-to-date sales and margin, posted every morning at 8:00 AM.'
          )
        )
    RETURNING * INTO v_row;
  END IF;

  IF v_row.id IS NULL THEN
    SELECT * INTO v_row
    FROM public.chat_conversations
    WHERE organization_id = p_organization_id
      AND channel_key = 'daily-sales'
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

REVOKE ALL ON FUNCTION public.ensure_org_daily_sales_channel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_org_daily_sales_channel(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_build_daily_sales_report(
  p_organization_id uuid,
  p_through date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month_start date := date_trunc('month', p_through)::date;
  v_payload jsonb;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF NOT public.fn_chat_is_org_member(p_organization_id) THEN
      RAISE EXCEPTION 'Not authorized for organization' USING ERRCODE = '42501';
    END IF;
  END IF;

  WITH trip_base AS (
    SELECT
      coalesce(nullif(btrim(t.client_name), ''), 'Unassigned') AS client_name,
      public.fn_trip_sales_region(coalesce(t.pickup_area, t.drop_location)) AS region,
      1 AS trip_n,
      GREATEST(coalesce(t.client_price, 0), 0)::numeric AS revenue,
      GREATEST(coalesce(t.supplier_rate, 0), 0)::numeric AS cost,
      0::numeric AS doc
    FROM public.trips t
    WHERE t.organization_id = p_organization_id
      AND t.deleted_at IS NULL
      AND lower(coalesce(t.status, '')) NOT IN ('cancelled', 'canceled', 'expired', 'draft')
      AND coalesce(t.pickup_date, t.created_at)::date >= v_month_start
      AND coalesce(t.pickup_date, t.created_at)::date <= p_through
  ),
  client_rows AS (
    SELECT
      client_name,
      sum(trip_n)::int AS trips,
      round(sum(revenue), 0) AS revenue,
      round(sum(cost), 0) AS cost,
      round(sum(doc), 0) AS doc,
      round(sum(revenue) - sum(cost), 0) AS margin
    FROM trip_base
    GROUP BY client_name
  ),
  client_ranked AS (
    SELECT
      c.*,
      CASE WHEN c.revenue > 0 THEN round((c.margin / c.revenue) * 100, 2) ELSE 0 END AS margin_pct,
      row_number() OVER (ORDER BY c.revenue DESC, c.client_name) AS rk
    FROM client_rows c
  ),
  region_rows AS (
    SELECT
      region,
      client_name,
      sum(trip_n)::int AS trips,
      round(sum(revenue), 0) AS revenue,
      round(sum(cost), 0) AS cost,
      round(sum(doc), 0) AS doc,
      round(sum(revenue) - sum(cost), 0) AS margin
    FROM trip_base
    GROUP BY region, client_name
  ),
  region_ranked AS (
    SELECT
      r.*,
      CASE WHEN r.revenue > 0 THEN round((r.margin / r.revenue) * 100, 2) ELSE 0 END AS margin_pct,
      row_number() OVER (PARTITION BY r.region ORDER BY r.revenue DESC, r.client_name) AS rk
    FROM region_rows r
  ),
  region_totals AS (
    SELECT
      region,
      sum(trips)::int AS trips,
      sum(revenue) AS revenue,
      sum(cost) AS cost,
      sum(doc) AS doc,
      sum(margin) AS margin,
      CASE WHEN sum(revenue) > 0 THEN round((sum(margin) / sum(revenue)) * 100, 2) ELSE 0 END AS margin_pct
    FROM region_ranked
    GROUP BY region
  ),
  grand AS (
    SELECT
      coalesce(sum(trips), 0)::int AS trips,
      coalesce(sum(revenue), 0) AS revenue,
      coalesce(sum(cost), 0) AS cost,
      coalesce(sum(doc), 0) AS doc,
      coalesce(sum(margin), 0) AS margin,
      CASE WHEN coalesce(sum(revenue), 0) > 0
        THEN round((sum(margin) / sum(revenue)) * 100, 2)
        ELSE 0
      END AS margin_pct
    FROM client_ranked
  )
  SELECT jsonb_build_object(
    'kind', 'daily_sales_report',
    'report_date', p_through,
    'month_start', v_month_start,
    'through', p_through,
    'month_label', to_char(p_through, 'FMMonth YYYY'),
    'note', 'Documentation cost does not affect margin calculation.',
    'grand', (SELECT to_jsonb(g) FROM grand g),
    'clients', coalesce((
      SELECT jsonb_agg(to_jsonb(c) - 'rk' ORDER BY c.rk)
      FROM client_ranked c
      WHERE c.rk <= 40
    ), '[]'::jsonb),
    'regions', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'name', t.region,
          'total', jsonb_build_object(
            'trips', t.trips,
            'revenue', t.revenue,
            'cost', t.cost,
            'doc', t.doc,
            'margin', t.margin,
            'margin_pct', t.margin_pct
          ),
          'rows', coalesce((
            SELECT jsonb_agg(to_jsonb(r) - 'rk' - 'region' ORDER BY r.rk)
            FROM region_ranked r
            WHERE r.region = t.region AND r.rk <= 25
          ), '[]'::jsonb)
        )
        ORDER BY CASE t.region
          WHEN 'SOUTH' THEN 1
          WHEN 'WEST' THEN 2
          WHEN 'NORTH' THEN 3
          WHEN 'EAST' THEN 4
          WHEN 'CENTRAL' THEN 5
          ELSE 9
        END
      )
      FROM region_totals t
    ), '[]'::jsonb)
  )
  INTO v_payload;

  RETURN v_payload;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_build_daily_sales_report(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_build_daily_sales_report(uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.post_org_daily_sales_report(
  p_organization_id uuid,
  p_through date DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_through date := coalesce(
    p_through,
    (timezone('Asia/Kolkata', now()))::date
  );
  v_conv public.chat_conversations%ROWTYPE;
  v_payload jsonb;
  v_client_id uuid;
  v_msg_id uuid;
  v_preview text;
  v_trips int;
  v_margin numeric;
  v_pct numeric;
BEGIN
  v_conv := public.ensure_org_daily_sales_channel(p_organization_id);
  v_payload := public.fn_build_daily_sales_report(p_organization_id, v_through);
  v_client_id := md5(
    'daily-sales-report:' || p_organization_id::text || ':' || v_through::text
  )::uuid;

  SELECT id INTO v_msg_id
  FROM public.chat_messages
  WHERE conversation_id = v_conv.id
    AND client_message_id = v_client_id;
  IF v_msg_id IS NOT NULL THEN
    RETURN v_msg_id;
  END IF;

  v_trips := coalesce((v_payload->'grand'->>'trips')::int, 0);
  v_margin := coalesce((v_payload->'grand'->>'margin')::numeric, 0);
  v_pct := coalesce((v_payload->'grand'->>'margin_pct')::numeric, 0);
  v_preview := format(
    'Daily Sales · %s MTD · %s trips · %s%% margin',
    v_payload->>'month_label',
    v_trips,
    to_char(v_pct, 'FM999990.00')
  );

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

REVOKE ALL ON FUNCTION public.post_org_daily_sales_report(uuid, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.run_daily_sales_reports()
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
    PERFORM public.post_org_daily_sales_report(v_org, NULL);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.run_daily_sales_reports() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('pulse-daily-sales-report');
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
    -- 08:00 Asia/Kolkata = 02:30 UTC
    PERFORM cron.schedule(
      'pulse-daily-sales-report',
      '30 2 * * *',
      $cron$SELECT public.run_daily_sales_reports();$cron$
    );
  END IF;
END
$$;
