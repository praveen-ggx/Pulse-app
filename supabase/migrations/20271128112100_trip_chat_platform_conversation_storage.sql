-- Team / platform chat uploads live at trip_chat/{chat_conversations.id}/file.
-- Storage previously only resolved that folder as trip_conversations.id, so
-- signed URLs and previews failed for every workspace DM / channel file.

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.fn_trip_documents_storage_allowed(
  p_name text,
  p_op text,
  p_owner uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_parts text[];
  v_trip uuid;
  v_conv uuid;
BEGIN
  IF v_uid IS NULL OR p_op NOT IN ('select', 'insert', 'update', 'delete') THEN
    RETURN false;
  END IF;

  v_parts := storage.foldername(p_name);

  IF v_parts[1] = 'trip_chat' THEN
    BEGIN
      v_conv := v_parts[2]::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RETURN false;
    END;

    -- Platform team / DM threads store files at trip_chat/{chat_conversations.id}/
    IF EXISTS (
      SELECT 1
      FROM public.chat_conversations cc
      WHERE cc.id = v_conv
        AND public.fn_chat_can_access_conversation(cc.id)
    ) THEN
      IF p_op IN ('select', 'insert') THEN
        RETURN true;
      END IF;
      IF p_op IN ('update', 'delete') THEN
        RETURN p_owner IS NOT DISTINCT FROM v_uid;
      END IF;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.trip_conversations tc
      JOIN public.trips t ON t.id = tc.trip_id
      WHERE tc.id = v_conv
        AND (
          public.is_org_member(t.organization_id)
          OR EXISTS (
            SELECT 1
            FROM public.drivers d
            WHERE d.id = t.driver_id
              AND d.user_id = v_uid
          )
          OR EXISTS (
            SELECT 1
            FROM public.suppliers s
            WHERE s.id = t.supplier_id
              AND s.linked_organization_id IS NOT NULL
              AND public.is_org_member(s.linked_organization_id)
          )
          OR EXISTS (
            SELECT 1
            FROM public.clients c
            WHERE c.id = t.client_id
              AND c.linked_organization_id IS NOT NULL
              AND public.is_org_member(c.linked_organization_id)
          )
        )
    ) THEN
      RETURN false;
    END IF;

    IF p_op IN ('select', 'insert') THEN
      RETURN true;
    END IF;
    IF p_op = 'update' THEN
      RETURN p_owner IS NOT DISTINCT FROM v_uid;
    END IF;
    IF p_op = 'delete' THEN
      RETURN p_owner IS NOT DISTINCT FROM v_uid
        OR EXISTS (
          SELECT 1
          FROM public.trip_conversations tc
          JOIN public.trips t ON t.id = tc.trip_id
          JOIN public.drivers d ON d.id = t.driver_id
          WHERE tc.id = v_conv
            AND d.user_id = v_uid
        );
    END IF;
    RETURN false;
  END IF;

  BEGIN
    v_trip := v_parts[1]::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN false;
  END;

  IF NOT EXISTS (
    SELECT 1
    FROM public.trips t
    WHERE t.id = v_trip
      AND (
        public.is_org_member(t.organization_id)
        OR EXISTS (
          SELECT 1
          FROM public.suppliers s
          WHERE s.id = t.supplier_id
            AND s.linked_organization_id IS NOT NULL
            AND public.is_org_member(s.linked_organization_id)
        )
        OR EXISTS (
          SELECT 1
          FROM public.clients c
          WHERE c.id = t.client_id
            AND c.linked_organization_id IS NOT NULL
            AND public.is_org_member(c.linked_organization_id)
        )
        OR EXISTS (
          SELECT 1
          FROM public.drivers d
          WHERE d.id = t.driver_id
            AND d.user_id = v_uid
        )
      )
  ) THEN
    RETURN false;
  END IF;

  IF p_op = 'select' THEN
    RETURN true;
  END IF;

  IF p_op = 'insert' THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.trips t
      WHERE t.id = v_trip
        AND (
          EXISTS (
            SELECT 1
            FROM public.drivers d
            WHERE d.id = t.driver_id
              AND d.user_id = v_uid
          )
          OR EXISTS (
            SELECT 1
            FROM public.suppliers s
            WHERE s.id = t.supplier_id
              AND s.linked_organization_id IS NOT NULL
              AND public.is_org_member(s.linked_organization_id)
          )
          OR EXISTS (
            SELECT 1
            FROM public.clients c
            WHERE c.id = t.client_id
              AND c.linked_organization_id IS NOT NULL
              AND public.is_org_member(c.linked_organization_id)
          )
          OR EXISTS (
            SELECT 1
            FROM public.organization_members om
            JOIN public.organizations o ON o.id = om.organization_id
            WHERE om.organization_id = t.organization_id
              AND om.user_id = v_uid
              AND om.status = 'active'
              AND (
                COALESCE(om.permissions ->> 'platformRole', '') <> 'ground_ops'
                OR (
                  COALESCE((o.settings ->> 'groundOpsDocUploadEnabled')::boolean, false) IS TRUE
                  AND EXISTS (
                    SELECT 1
                    FROM public.organization_member_warehouses omw
                    JOIN public.indents i ON i.id = t.indent_id
                    WHERE omw.organization_member_id = om.id
                      AND (
                        i.warehouse_id = omw.warehouse_id
                        OR EXISTS (
                          SELECT 1
                          FROM public.sales_orders so
                          WHERE so.id = i.sales_order_id
                            AND (
                              so.pickup_warehouse_id = omw.warehouse_id
                              OR so.drop_warehouse_id = omw.warehouse_id
                            )
                        )
                        OR (
                          i.execution_plan_id IS NOT NULL
                          AND EXISTS (
                            SELECT 1
                            FROM public.shipment_allocations sa
                            JOIN public.sales_order_lines sol ON sol.id = sa.sales_order_line_id
                            JOIN public.sales_orders so2 ON so2.id = sol.sales_order_id
                            WHERE sa.execution_plan_id = i.execution_plan_id
                              AND (
                                so2.pickup_warehouse_id = omw.warehouse_id
                                OR so2.drop_warehouse_id = omw.warehouse_id
                              )
                          )
                        )
                      )
                  )
                )
              )
          )
        )
    );
  END IF;

  IF p_op = 'update' THEN
    RETURN p_owner IS NOT DISTINCT FROM v_uid;
  END IF;

  IF p_op = 'delete' THEN
    RETURN p_owner IS NOT DISTINCT FROM v_uid
      OR EXISTS (
        SELECT 1
        FROM public.trips t
        JOIN public.drivers d ON d.id = t.driver_id
        WHERE t.id = v_trip
          AND d.user_id = v_uid
      )
      OR EXISTS (
        SELECT 1
        FROM public.trips t
        JOIN public.organization_members om ON om.organization_id = t.organization_id
        WHERE t.id = v_trip
          AND om.user_id = v_uid
          AND om.status = 'active'
          AND COALESCE(om.permissions ->> 'platformRole', '') <> 'ground_ops'
      )
      OR (
        coalesce(v_parts[2], '') = 'eway_bill'
        AND public.ground_ops_can_correct_eway_bill(v_trip, NULL, NULL, NULL)
      );
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_trip_documents_storage_allowed(text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_trip_documents_storage_allowed(text, text, uuid) TO authenticated;
