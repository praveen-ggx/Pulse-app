-- Daily sales region split uses the client's hub (warehouse) city/state,
-- matching pickup city when the client has more than one hub.

SET LOCAL lock_timeout = '5s';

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
      public.fn_trip_sales_region(
        concat_ws(
          ' ',
          hub.city,
          hub.state,
          t.pickup_area
        )
      ) AS region,
      1 AS trip_n,
      GREATEST(coalesce(t.client_price, 0), 0)::numeric AS revenue,
      GREATEST(coalesce(t.supplier_rate, 0), 0)::numeric AS cost,
      0::numeric AS doc
    FROM public.trips t
    LEFT JOIN LATERAL (
      SELECT cw.city, cw.state
      FROM public.client_warehouses cw
      WHERE cw.client_id = t.client_id
        AND cw.organization_id = t.organization_id
        AND cw.deleted_at IS NULL
      ORDER BY
        CASE
          WHEN coalesce(cw.city, '') <> ''
           AND t.pickup_area ILIKE '%' || cw.city || '%' THEN 0
          ELSE 1
        END,
        cw.created_at ASC NULLS LAST
      LIMIT 1
    ) hub ON true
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
    'note', 'Region is the client hub city/state. Documentation cost does not affect margin.',
    'grand', (SELECT to_jsonb(g) FROM grand g),
    'clients', coalesce((
      SELECT jsonb_agg(to_jsonb(c) - 'rk' ORDER BY c.rk)
      FROM client_ranked c
      WHERE c.rk <= 200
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
            WHERE r.region = t.region AND r.rk <= 80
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
