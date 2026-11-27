SET LOCAL lock_timeout = '5s';

-- Preprod still has PR #65-era NOT NULL columns on dco_self_parties
-- (dco_owner_id, workspace_organization_id) that the workspace_id-era
-- upsert_dco_self_party(text,text,text) never populates → 400
-- "null value in column dco_owner_id". Prod (20271102003100 shape) has
-- neither column. Populate them when present; keep the lean INSERT otherwise.

CREATE OR REPLACE FUNCTION public.upsert_dco_self_party(
  p_name text,
  p_phone text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ws uuid;
  v_name text;
  v_phone text;
  v_id uuid;
  v_has_owner boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'dco_self_denied' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_dco_eligible(v_uid) THEN
    RAISE EXCEPTION 'dco_self_denied' USING ERRCODE = '42501';
  END IF;
  v_ws := public.dco_self_workspace_id(v_uid);
  IF v_ws IS NULL THEN
    RAISE EXCEPTION 'dco_self_workspace_missing' USING ERRCODE = '42501';
  END IF;
  v_name := nullif(trim(p_name), '');
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'dco_self_party_name_required' USING ERRCODE = '22023';
  END IF;
  v_phone := nullif(trim(p_phone), '');

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'dco_self_parties'
      AND c.column_name = 'dco_owner_id'
  ) INTO v_has_owner;

  IF v_has_owner THEN
    INSERT INTO public.dco_self_parties (
      workspace_id,
      workspace_organization_id,
      dco_owner_id,
      name,
      phone,
      created_by
    )
    VALUES (v_ws, v_ws, v_uid, v_name, v_phone, v_uid)
    RETURNING id INTO v_id;
  ELSE
    INSERT INTO public.dco_self_parties (workspace_id, name, phone, created_by)
    VALUES (v_ws, v_name, v_phone, v_uid)
    RETURNING id INTO v_id;
  END IF;

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'name', v_name, 'phone', v_phone);
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_dco_self_party(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_dco_self_party(text, text, text) TO authenticated;
