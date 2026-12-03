-- Compliance pipeline list: same rows, fewer per-row permission checks.
--
-- Prod 3 Dec 2026: list_compliance_ops_pipeline_keyset was ~28% of all DB time
-- (avg ~0.8 s, Ground Ops ~1.6 s). For every trip in the org it called
-- compliance_ops_pipeline_visible(), a SECURITY DEFINER function that cannot be
-- inlined, so the caller's membership / Ground Ops role / warehouse list were
-- looked up again for each of ~3.7k rows, twice (count + page).
--
-- This version answers the caller-only questions once per call (Ground Ops?
-- which warehouses? include-assigned allowed?) and applies the same row rules
-- inline. It also builds the trip JSON only for the page (251 rows) instead of
-- every matching trip.
--
-- Unchanged: signature, SECURITY DEFINER, search_path, grants (CREATE OR
-- REPLACE keeps them), the is_org_member guard, the cursor check, the
-- cross-org masking of money fields, ordering, page size, total/has_more.
-- compliance_ops_pipeline_visible() itself is not changed (other callers).
-- Verified on prod data (read-only) for 43 users x include_assigned on/off x
-- page 1 + 2: rows and totals identical to the previous function.

CREATE OR REPLACE FUNCTION public.list_compliance_ops_pipeline_keyset(
  p_org_id uuid,
  p_limit integer DEFAULT 250,
  p_before_created_at timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_before_id uuid DEFAULT NULL::uuid,
  p_include_assigned boolean DEFAULT false
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_limit integer;
  v_include boolean;
  v_is_ground_ops boolean;
  v_warehouses uuid[];
  v_total bigint;
  v_rows jsonb;
BEGIN
  IF p_org_id IS NULL OR NOT public.is_org_member(p_org_id) THEN
    RETURN NULL;
  END IF;
  IF (p_before_created_at IS NULL) <> (p_before_id IS NULL) THEN
    RETURN jsonb_build_object('error', 'invalid_cursor', 'rows', '[]'::jsonb, 'has_more', false, 'total', null);
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 250), 1), 250);
  v_include := coalesce(p_include_assigned, false)
    AND EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.organization_id = p_org_id
        AND om.user_id = v_uid
        AND om.status = 'active'
        AND coalesce(om.permissions ->> 'platformRole', '') IN ('ground_ops', 'sourcing')
    );

  -- Caller-only parts of compliance_ops_pipeline_visible(), once per call.
  v_is_ground_ops := EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = p_org_id
      AND om.user_id = v_uid
      AND om.status = 'active'
      AND coalesce(om.permissions ->> 'platformRole', '') = 'ground_ops'
  );
  IF v_is_ground_ops THEN
    SELECT coalesce(array_agg(DISTINCT omw.warehouse_id), '{}'::uuid[])
      INTO v_warehouses
      FROM public.organization_members om3
      JOIN public.organization_member_warehouses omw
        ON omw.organization_member_id = om3.id
     WHERE om3.organization_id = p_org_id
       AND om3.user_id = v_uid
       AND om3.status = 'active';
  END IF;

  IF p_before_created_at IS NULL THEN
    SELECT count(*)
    INTO v_total
    FROM public.trips tr
    LEFT JOIN public.indents i ON i.id = tr.indent_id
    WHERE public.compliance_ops_pipeline_match(tr.status, tr.driver_id, v_include)
      AND (
        tr.organization_id = p_org_id
        OR (
          tr.supplier_id IS NOT NULL
          AND tr.indent_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.suppliers s
            WHERE s.id = tr.supplier_id
              AND s.linked_organization_id = p_org_id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.trips m
            WHERE m.organization_id = p_org_id
              AND m.source = 'mover_asset'
              AND m.source_indent_id = tr.indent_id
              AND m.deleted_at IS NULL
          )
        )
      )
      AND (
        NOT v_is_ground_ops
        OR i.warehouse_id = ANY (v_warehouses)
        OR EXISTS (
          SELECT 1 FROM public.sales_orders so
          WHERE so.id = i.sales_order_id
            AND (so.pickup_warehouse_id = ANY (v_warehouses) OR so.drop_warehouse_id = ANY (v_warehouses))
        )
        OR (
          i.execution_plan_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.shipment_allocations sa
            JOIN public.sales_order_lines sol ON sol.id = sa.sales_order_line_id
            JOIN public.sales_orders so2 ON so2.id = sol.sales_order_id
            WHERE sa.execution_plan_id = i.execution_plan_id
              AND (so2.pickup_warehouse_id = ANY (v_warehouses) OR so2.drop_warehouse_id = ANY (v_warehouses))
          )
        )
      );
  END IF;

  -- Page keys first (cheap), JSON only for the page.
  SELECT COALESCE(jsonb_agg(payload ORDER BY created_at DESC, id DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      k.created_at,
      k.id,
      CASE
        WHEN tr.organization_id = p_org_id THEN to_jsonb(tr)
        ELSE to_jsonb(tr) || jsonb_build_object(
          'client_price', NULL,
          'margin', NULL,
          'platform_fee', NULL,
          'driver_commission', NULL,
          'amount_paid', NULL,
          'payment_status', NULL,
          'client_id', NULL
        )
      END || jsonb_build_object('indent_number', i2.indent_number) AS payload
    FROM (
      SELECT tr.created_at, tr.id
      FROM public.trips tr
      LEFT JOIN public.indents i ON i.id = tr.indent_id
      WHERE public.compliance_ops_pipeline_match(tr.status, tr.driver_id, v_include)
        AND (
          tr.organization_id = p_org_id
          OR (
            tr.supplier_id IS NOT NULL
            AND tr.indent_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM public.suppliers s
              WHERE s.id = tr.supplier_id
                AND s.linked_organization_id = p_org_id
            )
            AND NOT EXISTS (
              SELECT 1 FROM public.trips m
              WHERE m.organization_id = p_org_id
                AND m.source = 'mover_asset'
                AND m.source_indent_id = tr.indent_id
                AND m.deleted_at IS NULL
            )
          )
        )
        AND (
          NOT v_is_ground_ops
          OR i.warehouse_id = ANY (v_warehouses)
          OR EXISTS (
            SELECT 1 FROM public.sales_orders so
            WHERE so.id = i.sales_order_id
              AND (so.pickup_warehouse_id = ANY (v_warehouses) OR so.drop_warehouse_id = ANY (v_warehouses))
          )
          OR (
            i.execution_plan_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.shipment_allocations sa
              JOIN public.sales_order_lines sol ON sol.id = sa.sales_order_line_id
              JOIN public.sales_orders so2 ON so2.id = sol.sales_order_id
              WHERE sa.execution_plan_id = i.execution_plan_id
                AND (so2.pickup_warehouse_id = ANY (v_warehouses) OR so2.drop_warehouse_id = ANY (v_warehouses))
            )
          )
        )
        AND (
          p_before_created_at IS NULL
          OR tr.created_at < p_before_created_at
          OR (tr.created_at = p_before_created_at AND tr.id < p_before_id)
        )
      ORDER BY tr.created_at DESC, tr.id DESC
      LIMIT v_limit + 1
    ) k
    JOIN public.trips tr ON tr.id = k.id
    LEFT JOIN public.indents i2 ON i2.id = tr.indent_id
  ) shaped;

  RETURN jsonb_build_object(
    'total', v_total,
    'has_more', jsonb_array_length(v_rows) > v_limit,
    'rows', (
      SELECT COALESCE(jsonb_agg(elem ORDER BY ord), '[]'::jsonb)
      FROM (
        SELECT elem, ord
        FROM jsonb_array_elements(v_rows) WITH ORDINALITY AS x(elem, ord)
        WHERE ord <= v_limit
      ) kept
    )
  );
END;
$function$;
