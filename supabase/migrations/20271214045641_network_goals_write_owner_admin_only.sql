-- Network Goals: only an active org owner/admin may write; every active org
-- member may still read. Matches the Goals screen's edit rule, which until now
-- was enforced in the UI only (the first policy let any member write).
SET LOCAL lock_timeout = '5s';

DROP POLICY IF EXISTS "org_members_manage_organization_network_goals"
  ON public.organization_network_goals;

CREATE POLICY "org_members_read_organization_network_goals"
  ON public.organization_network_goals
  FOR SELECT
  TO authenticated
  USING (public.is_org_member(org_id));

CREATE POLICY "org_admins_insert_organization_network_goals"
  ON public.organization_network_goals
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_org_admin(org_id));

CREATE POLICY "org_admins_update_organization_network_goals"
  ON public.organization_network_goals
  FOR UPDATE
  TO authenticated
  USING (public.is_org_admin(org_id))
  WITH CHECK (public.is_org_admin(org_id));

CREATE POLICY "org_admins_delete_organization_network_goals"
  ON public.organization_network_goals
  FOR DELETE
  TO authenticated
  USING (public.is_org_admin(org_id));
