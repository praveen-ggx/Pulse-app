SET LOCAL lock_timeout = '5s';

-- Independent DRIVER Self tip workspace: caller-owned org for payment-only tips.
-- Mirrors ensure_dco_workspace but gated by is_independent_driver_eligible.
-- Never reuses a staffed fleet org with other active members.

CREATE OR REPLACE FUNCTION public.indie_self_workspace_id(p_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO public, pg_temp
AS $$
  SELECT o.id
  FROM public.organizations o
  WHERE p_user_id IS NOT NULL
    AND o.owner_id = p_user_id
    AND NOT EXISTS (
      SELECT 1
      FROM public.organization_members om
      WHERE om.organization_id = o.id
        AND om.user_id IS DISTINCT FROM p_user_id
        AND om.status = 'active'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.drivers d
      WHERE d.organization_id = o.id
        AND d.left_at IS NULL
        AND lower(coalesce(d.relationship_status, '')) = 'active_employee'
        AND coalesce(d.tracking_only, false) IS NOT TRUE
    )
  ORDER BY o.created_at ASC NULLS LAST
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.indie_self_workspace_id(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.indie_self_workspace_id(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.indie_self_workspace_id(uuid) FROM authenticated;

CREATE OR REPLACE FUNCTION public.ensure_indie_self_workspace()
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  owner_id uuid,
  operating_model text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_name text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT coalesce(public.is_independent_driver_eligible(v_uid), false) THEN
    RAISE EXCEPTION 'indie_workspace_denied: Self tip workspace is for independent drivers only.';
  END IF;

  v_org_id := public.indie_self_workspace_id(v_uid);

  IF v_org_id IS NULL THEN
    SELECT COALESCE(
      NULLIF(TRIM(p.company_name), ''),
      NULLIF(TRIM(p.full_name), '') || '''s workspace',
      'Self tip workspace'
    )
      INTO v_name
    FROM public.profiles p
    WHERE p.id = v_uid;

    v_org_id := gen_random_uuid();
    INSERT INTO public.organizations (id, owner_id, name, operating_model)
    VALUES (v_org_id, v_uid, COALESCE(v_name, 'Self tip workspace'), 'ASSET_BASED');
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role, status)
  VALUES (v_org_id, v_uid, 'owner', 'active')
  ON CONFLICT (organization_id, user_id) DO UPDATE
    SET status = 'active',
        role = 'owner';

  RETURN QUERY
  SELECT o.id, o.name, o.slug, o.owner_id, o.operating_model
  FROM public.organizations o
  WHERE o.id = v_org_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_indie_self_workspace() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ensure_indie_self_workspace() FROM anon;
GRANT EXECUTE ON FUNCTION public.ensure_indie_self_workspace() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_indie_self_workspace() TO service_role;

COMMENT ON FUNCTION public.indie_self_workspace_id(uuid) IS
  'Oldest caller-owned org with no other active members and no employee roster. Internal; not granted to clients.';

COMMENT ON FUNCTION public.ensure_indie_self_workspace() IS
  'Independent DRIVER: return or create the caller-owned Self tip workspace. Never reuses a staffed fleet org.';
