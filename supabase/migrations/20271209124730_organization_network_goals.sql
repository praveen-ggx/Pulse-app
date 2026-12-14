-- Org-scoped Network hub Goals store (client/vehicle/driver monthly targets,
-- KAM assignments, regions, yearly/quarterly targets). Replaces browser-only
-- AsyncStorage so the same login sees the same Goals on every device.
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.organization_network_goals (
  org_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  store jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT organization_network_goals_store_object_chk
    CHECK (jsonb_typeof(store) = 'object')
);

COMMENT ON TABLE public.organization_network_goals IS
  'Network hub Goals: one JSON store per org (months, KAM, regions, yearly/quarterly). Synced across devices.';

ALTER TABLE public.organization_network_goals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_network_goals FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organization_network_goals TO authenticated;

CREATE POLICY "org_members_manage_organization_network_goals"
  ON public.organization_network_goals
  FOR ALL
  TO authenticated
  USING (public.is_org_member(org_id))
  WITH CHECK (public.is_org_member(org_id));
