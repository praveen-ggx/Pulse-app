-- Membership checks run once per query instead of once per row.
--
-- 172 RLS policies call public.is_org_staff(<col>) or public.is_org_member(<col>).
-- Both are SQL functions marked SECURITY DEFINER with their own search_path, so
-- Postgres can never inline or cache them: they run once for EVERY row a query
-- touches. On production (2026-11-26, read-only EXPLAIN ANALYZE as an org owner)
-- that per-row work was nearly all of the time:
--   network_notifications count (one org)   65 ms  ->  1.9 ms
--   indents list, 50 rows                    36 ms  ->  1.6 ms
--   indents code search                      42 ms  ->  5.1 ms
--
-- This migration adds two helpers that return the caller's org ids once, and
-- rewrites each policy call to compare against that set:
--   is_org_staff(x)  -> COALESCE((x = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)
--   is_org_member(x) -> COALESCE((x = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false)
-- The uncorrelated (SELECT ...) becomes an InitPlan: evaluated once per query.
--
-- No access rule changes. The helpers are the exact bodies of is_org_staff /
-- is_org_member with the org id taken out (same user, status and role filters),
-- and COALESCE keeps NULL org ids false as before. Proven on production data
-- before writing this (read-only, rolled back): 23 probe users (one per
-- role/status/platformRole profile, every multi-org user, drivers, anon) x 232
-- policy expressions = 5,336 checks, 0 rows differ; a deliberately wrong
-- rewrite (role filter dropped) is detected. See
-- scripts/sql/gen-membership-set-equivalence.py.
--
-- The ALTER POLICY statements were generated from production's own policy text
-- (scripts/sql/gen-membership-set-policies.py). The drift guard below aborts the
-- whole migration if any of those policies has changed since.
-- is_org_staff / is_org_member themselves are kept: functions and other code
-- still call them. storage.* policies are not touched.
--
-- Rollback: re-run the guard-free ALTER POLICY statements with the original
-- expressions (docs/runbooks/membership-checks-once-per-query-rollback.sql),
-- then drop the two helpers.

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.auth_staff_org_ids()
  RETURNS uuid[]
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = ''
AS $$
  SELECT coalesce(array_agg(om.organization_id), '{}'::uuid[])
    FROM public.organization_members om
   WHERE om.user_id = (SELECT auth.uid())
     AND om.status = 'active'
     AND om.role = ANY (ARRAY['owner','admin','member','dispatcher','finance']);
$$;

CREATE OR REPLACE FUNCTION public.auth_member_org_ids()
  RETURNS uuid[]
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = ''
AS $$
  SELECT coalesce(array_agg(om.organization_id), '{}'::uuid[])
    FROM public.organization_members om
   WHERE om.user_id = (SELECT auth.uid())
     AND om.status = 'active';
$$;

COMMENT ON FUNCTION public.auth_staff_org_ids() IS
  'Org ids where the caller is active staff (owner/admin/member/dispatcher/finance). Set form of is_org_staff(x) for RLS: x = ANY ((SELECT auth_staff_org_ids())::uuid[]).';
COMMENT ON FUNCTION public.auth_member_org_ids() IS
  'Org ids where the caller is an active member. Set form of is_org_member(x) for RLS.';

-- Same grants as is_org_staff / is_org_member (policies run as the caller).
REVOKE ALL ON FUNCTION public.auth_staff_org_ids() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.auth_member_org_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_staff_org_ids() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auth_member_org_ids() TO anon, authenticated, service_role;

-- Drift guard: every policy must still read exactly as it did when this
-- migration was generated. Any difference aborts the whole migration.
DO $guard$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(e.sch || '.' || e.tbl || ' / ' || e.pol, ', ')
    INTO v_bad
    FROM (VALUES
    ('public', 'activity_stream', 'org_members_read_feed', 'e40e830c9e8bcd8a34e4bc5e7738a052', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'ai_settings', 'org_members_read_ai_settings', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'b2b_operations_dismissals', 'b2b_operations_dismissals_select_member', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'bids', 'bids_insert', 'd41d8cd98f00b204e9800998ecf8427e', '10c52569f9621a9a52f7918836050581'),
    ('public', 'branding_settings', 'org_members_read_branding', '4bc6200b361f1e71f224ae0cf5135bde', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'bulk_operation_batches', 'bulk_operation_batches_select', 'bfa85d7bdaae4305a896802412f54dc8', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'bulk_operation_events', 'bulk_operation_events_select', 'ed8acb3329f876dc8125fcac54e618e6', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'bulk_operation_rows', 'bulk_operation_rows_select', '59003079ad5c8d5fa82704234921f75b', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'cashflow_forecast', 'org_members_read_cashflow', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'client_audit_log', 'Org members insert client audit log', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'client_audit_log', 'Org members read client audit log', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'client_contacts', 'Org members manage client contacts', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'client_contract_agreements', 'Org members manage client contract agreements', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'client_contract_versions', 'Org members manage contract versions', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'client_contracts', 'Org members manage contracts', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'client_documents', 'Org members manage client documents', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'client_finance_profiles', 'Org members manage client finance profiles', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'client_kyc_documents', 'Org members manage client kyc', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'client_lane_rates', 'Org members manage client lane rates', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'client_risk_scores', 'org_members_read_client_risk', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'client_warehouses', 'Org members manage warehouses', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'clients', 'Org members can manage clients', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'clients', 'clients_select_where_linked_to_my_org', 'a1144325dbf9405f8ced3ff76847d40d', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'commerce_inventory', 'commerce_inventory_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'commerce_inventory', 'commerce_inventory_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'commerce_inventory', 'commerce_inventory_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'dispute', 'dispute_insert_raiser', 'd41d8cd98f00b204e9800998ecf8427e', '771b806e979396c0bcd17b931b1da240'),
    ('public', 'dispute', 'dispute_select_raiser_or_partner', 'e7987231c87de124a70db1dc7988667d', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'dispute', 'dispute_update_partner', 'c8278fe497a8184d0bb55d7026d55dcc', 'c8278fe497a8184d0bb55d7026d55dcc'),
    ('public', 'document_audit_log', 'document_audit_log_org_member_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'document_audit_log', 'document_audit_log_org_member_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'driver_invites', 'Org members can insert driver invites for their org', 'd41d8cd98f00b204e9800998ecf8427e', 'd6f80b99a10474e45cb1183365cadeb6'),
    ('public', 'driver_invites', 'Org members can read invites sent by their org', 'd6f80b99a10474e45cb1183365cadeb6', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'driver_locations', 'Org members read org driver locations', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'driver_locations', 'Trip partners read driver locations', '05c5f554275d3612db27ec42c1503b65', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'driver_presence', 'Org members read driver presence', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'driver_signup_matches', 'Org members can read driver signup matches', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'driver_signup_matches', 'Org members can update driver signup matches', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'driver_tenures', 'org_members_view_driver_tenures', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'drivers', 'Org members can manage drivers', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'entity_documents', 'entity_documents_org_member_all', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'entity_identity_anchors', 'org_members_read_anchors', '4bc6200b361f1e71f224ae0cf5135bde', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'event_store', 'org_members_read_events', '156e12834bf3a8303c43cd158600d431', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'exchange_payments', 'exchange_payments_select_parties', 'b7f14bb67e699a07e653bbe9f2154c29', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'execution_plan_stops', 'execution_plan_stops_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'execution_plan_stops', 'execution_plan_stops_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'execution_plan_stops', 'execution_plan_stops_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'execution_plans', 'execution_plans_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'execution_plans', 'execution_plans_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'execution_plans', 'execution_plans_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'geofence_events', 'Org read geofence events', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'idempotency_keys', 'org_members_manage_own_idempotency_keys', '4bc6200b361f1e71f224ae0cf5135bde', '4bc6200b361f1e71f224ae0cf5135bde'),
    ('public', 'indent_stops', 'indent_stops_manage', '3a571afcb4bc2dfc331f22ad8447532f', '3a571afcb4bc2dfc331f22ad8447532f'),
    ('public', 'indents', 'Org members can manage indents', '8c64575192f591863a6418175b95ed58', '8c64575192f591863a6418175b95ed58'),
    ('public', 'invoice_bank_lines', 'invoice_bank_lines_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_control_events', 'invoice_control_events_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_credit_note_lines', 'invoice_credit_note_lines_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_credit_notes', 'invoice_credit_notes_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_customer_refunds', 'invoice_customer_refunds_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_delivery_jobs', 'invoice_delivery_jobs_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_email_events', 'invoice_email_events_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_finance_operations', 'invoice_finance_operations_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_numbering_settings', 'org_members_manage_invoice_numbering_settings', 'e3e5c5f893b60383eca40c2183823757', 'e3e5c5f893b60383eca40c2183823757'),
    ('public', 'invoice_payment_allocations', 'invoice_payment_allocations_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_payment_events', 'invoice_payment_events_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_payment_operations', 'invoice_payment_operations_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_payments', 'invoice_payments_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_reminder_client_preferences', 'invoice_reminder_client_preferences_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_reminder_events', 'invoice_reminder_events_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_reminder_rules', 'invoice_reminder_rules_select_member', 'e3e5c5f893b60383eca40c2183823757', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'invoice_sequences', 'org_members_manage_invoice_seq', '4bc6200b361f1e71f224ae0cf5135bde', '4bc6200b361f1e71f224ae0cf5135bde'),
    ('public', 'invoice_style_templates', 'org_members_manage_invoice_style_templates', 'cab0f1ba21833871a12c2bcefebe4d8d', 'cab0f1ba21833871a12c2bcefebe4d8d'),
    ('public', 'invoices', 'org_members_manage_invoices', '4bc6200b361f1e71f224ae0cf5135bde', '4bc6200b361f1e71f224ae0cf5135bde'),
    ('public', 'lane_bid_invites', 'lane_bid_invites_select', 'a9052aa78c61ca1f86311f9bc4a0129a', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'network_conversations', 'org_members_access_network_conversations', '95a18005d7d11843653d6d4a4b57b043', '95a18005d7d11843653d6d4a4b57b043'),
    ('public', 'network_messages', 'org_members_access_network_messages', '0ed0c61f3de66bf5f0a89f350ad2810d', '0ed0c61f3de66bf5f0a89f350ad2810d'),
    ('public', 'network_notifications', 'network_notifications_select_own_org', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'network_notifications', 'network_notifications_update_own_org', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'network_pool_bid_commits', 'network_pool_bid_commits_select', '0ee883bbbeb7a813e84e1805f055b17b', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'ocr_jobs', 'ocr_jobs_trip_access', '5a67e4952b175bb05ace5a978bfad3ef', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'ocr_jobs', 'ocr_jobs_trip_access_delete', '5a67e4952b175bb05ace5a978bfad3ef', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'ocr_jobs', 'ocr_jobs_trip_access_insert', 'd41d8cd98f00b204e9800998ecf8427e', '70adb67bba3a0f27339465b78c21dd66'),
    ('public', 'ocr_jobs', 'ocr_jobs_trip_access_update', '5a67e4952b175bb05ace5a978bfad3ef', '5a67e4952b175bb05ace5a978bfad3ef'),
    ('public', 'operational_sequence_rollover_log', 'operational_sequence_rollover_log_select_member', 'cab0f1ba21833871a12c2bcefebe4d8d', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'org_document_charge_settings', 'org_document_charge_settings_select', 'cab0f1ba21833871a12c2bcefebe4d8d', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'org_document_charge_slabs', 'org_document_charge_slabs_select', 'cab0f1ba21833871a12c2bcefebe4d8d', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'organization_domain_join_requests', 'org_domain_join_req_select', '43576fe73f7bad25b00117b0e9541017', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'organization_kyc_documents', 'org_kyc_documents_insert', 'd41d8cd98f00b204e9800998ecf8427e', '9d084f846a5df536da0fad22a6fbaca3'),
    ('public', 'organization_kyc_documents', 'org_kyc_documents_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'organization_kyc_documents', 'org_kyc_documents_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'organization_links', 'Linked org members can read links where they are linked', '5541a1fa1827acfe487f5c48282d8ffd', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'organization_links', 'Org members can manage their org links', 'b5f26454a0aa061e622356c1aad29310', 'b5f26454a0aa061e622356c1aad29310'),
    ('public', 'organization_locations', 'Org members manage organization locations', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'organization_members', 'org_members_read_roster', '743c95343bc94f5e91701074f4033351', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'organization_team_invites', 'org_team_invites_select', 'c1ec57ea2ca0d89fa38e73081bebd130', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'payment_request_transactions', 'payment_request_transactions_select_org_staff', '2ddd4bfa8df3c81a01c495ec6556519f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'payment_requests', 'payment_requests_select_org_staff', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'platform_identity_audit_events', 'platform_identity_audit_select', '1e0dba84019f61bd99284e7a6457f49b', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'posts', 'posts_delete', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'posts', 'posts_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'posts', 'posts_select_authenticated', '3ca25596c7baeec319260beb9c25dfd2', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'posts', 'posts_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'product_usage', 'org_members_view_usage', '4bc6200b361f1e71f224ae0cf5135bde', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'product_waitlist', 'users_manage_own_waitlist', '5be1de6406dba79e66492bcb88503422', '5be1de6406dba79e66492bcb88503422'),
    ('public', 'products', 'products_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'products', 'products_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'products', 'products_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'route_extra_stops', 'route_extra_stops_delete', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'route_extra_stops', 'route_extra_stops_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'c32bc574a53f69b0e437189a4ef28fbf'),
    ('public', 'route_extra_stops', 'route_extra_stops_select', 'ee05be3e641ef72d90bce3fc13b8f655', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'sales_order_lines', 'sales_order_lines_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'sales_order_lines', 'sales_order_lines_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'sales_order_lines', 'sales_order_lines_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'sales_orders', 'sales_orders_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'sales_orders', 'sales_orders_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'sales_orders', 'sales_orders_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'search_index', 'org_members_search', '156e12834bf3a8303c43cd158600d431', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'shared_ledger_connection', 'org_members_view_shared_ledger_connections', '95a18005d7d11843653d6d4a4b57b043', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'shared_ledger_notifications', 'shared_ledger_notifications_select_member', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'shared_ledger_notifications', 'shared_ledger_notifications_update_member', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'shipment_allocations', 'shipment_allocations_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'shipment_allocations', 'shipment_allocations_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'shipment_allocations', 'shipment_allocations_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'supplier_bills', 'org_members_manage_supplier_bills', '4bc6200b361f1e71f224ae0cf5135bde', '4bc6200b361f1e71f224ae0cf5135bde'),
    ('public', 'supplier_compliance_documents', 'Org members manage supplier compliance documents', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'supplier_contacts', 'Org members manage supplier contacts', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'supplier_contract_agreements', 'Org members manage supplier contract agreements', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'supplier_fleet', 'Org members manage supplier fleet', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'supplier_kyc_documents', 'Org members manage supplier kyc documents', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'supplier_tds_rates', 'Org members manage supplier tds rates', 'cab0f1ba21833871a12c2bcefebe4d8d', 'cab0f1ba21833871a12c2bcefebe4d8d'),
    ('public', 'supplier_warehouses', 'Org members manage supplier warehouses', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'suppliers', 'Org members can manage suppliers', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'transactions', 'Org members can manage transactions', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'trip_documents', 'trip_documents_counterparty_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'ce726527e220ed1777daf23ffde74628'),
    ('public', 'trip_finance_adjustments', 'Org members manage trip_finance_adjustments', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'trip_fuel_entries', 'trip_fuel_entries_insert', 'd41d8cd98f00b204e9800998ecf8427e', '86dd27aff7afce222bd61527e47cce97'),
    ('public', 'trip_fuel_entries', 'trip_fuel_entries_select', '86dd27aff7afce222bd61527e47cce97', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trip_fuel_entries', 'trip_fuel_entries_update', '86dd27aff7afce222bd61527e47cce97', '86dd27aff7afce222bd61527e47cce97'),
    ('public', 'trip_location_checkpoints', 'Trip partners read checkpoints', '2185f215f92375e6decac2dc0def0ab1', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trip_operational_timeline_events', 'trip operational timeline insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'trip_operational_timeline_events', 'trip operational timeline select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trip_other_expenses', 'trip_other_expenses_insert', 'd41d8cd98f00b204e9800998ecf8427e', '86dd27aff7afce222bd61527e47cce97'),
    ('public', 'trip_other_expenses', 'trip_other_expenses_select', '86dd27aff7afce222bd61527e47cce97', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trip_other_expenses', 'trip_other_expenses_update', '86dd27aff7afce222bd61527e47cce97', '86dd27aff7afce222bd61527e47cce97'),
    ('public', 'trip_predictions', 'org_members_read_trip_predictions', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trip_status_audit', 'trip_status_audit_org_read', '4bc6200b361f1e71f224ae0cf5135bde', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trip_stops', 'trip_stops_manage', '6f0fbac07d128e3c780818e31c857477', '6f0fbac07d128e3c780818e31c857477'),
    ('public', 'trip_subcontracts', 'Org members can delete pending trip subcontracts', '64aea7cab207db0661ecfb7bcad8b233', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trip_subcontracts', 'Org members can insert their trip subcontracts', 'd41d8cd98f00b204e9800998ecf8427e', 'bbec815190540a17b8a171253ffad6c3'),
    ('public', 'trip_subcontracts', 'Org members can read their trip subcontracts', 'bbec815190540a17b8a171253ffad6c3', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trip_subcontracts', 'Org members can update their trip subcontracts', 'bbec815190540a17b8a171253ffad6c3', 'bbec815190540a17b8a171253ffad6c3'),
    ('public', 'trip_toll_entries', 'trip_toll_entries_insert', 'd41d8cd98f00b204e9800998ecf8427e', '86dd27aff7afce222bd61527e47cce97'),
    ('public', 'trip_toll_entries', 'trip_toll_entries_select', '86dd27aff7afce222bd61527e47cce97', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trip_toll_entries', 'trip_toll_entries_update', '86dd27aff7afce222bd61527e47cce97', '86dd27aff7afce222bd61527e47cce97'),
    ('public', 'trip_tracking_sessions', 'Org read tracking sessions', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trip_workflow_events', 'trip_workflow_org_insert', 'd41d8cd98f00b204e9800998ecf8427e', '4bc6200b361f1e71f224ae0cf5135bde'),
    ('public', 'trip_workflow_events', 'trip_workflow_org_read', '4bc6200b361f1e71f224ae0cf5135bde', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'trips', 'Org members can manage trips', '7684d6f5ec0785c8b53bd9c6db12bf3d', '7684d6f5ec0785c8b53bd9c6db12bf3d'),
    ('public', 'vehicle_health_scores', 'org_members_read_vehicle_health', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'vehicle_ledger_entries', 'vehicle_ledger_entries_org_member_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'vehicle_ledger_entries', 'vehicle_ledger_entries_org_member_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'vehicle_ledger_entries', 'vehicle_ledger_entries_org_member_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'vehicle_maintenance_entries', 'vehicle maintenance insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'vehicle_maintenance_entries', 'vehicle maintenance select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'vehicle_maintenance_entries', 'vehicle maintenance update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'vehicle_odometer_events', 'vehicle_odometer_events_trip_access', 'fa65a18ef73951072345dff4c27ae635', 'fa65a18ef73951072345dff4c27ae635'),
    ('public', 'vehicle_operation_ledger_entries', 'vehicle_ops_ledger_org_member_insert', 'd41d8cd98f00b204e9800998ecf8427e', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'vehicle_operation_ledger_entries', 'vehicle_ops_ledger_org_member_select', 'd23e5b8d15723e64ca6ddd477fab9971', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'vehicle_operation_ledger_entries', 'vehicle_ops_ledger_org_member_update', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'vehicles', 'Org members can manage vehicles', 'd23e5b8d15723e64ca6ddd477fab9971', 'd23e5b8d15723e64ca6ddd477fab9971'),
    ('public', 'verification_documents', 'Org members read own verification documents', '4bc6200b361f1e71f224ae0cf5135bde', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'workspace_products', 'org_members_view_products', '4bc6200b361f1e71f224ae0cf5135bde', 'd41d8cd98f00b204e9800998ecf8427e')
    ) AS e(sch, tbl, pol, qual_md5, wchk_md5)
    LEFT JOIN pg_namespace n ON n.nspname = e.sch
    LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = e.tbl
    LEFT JOIN pg_policy p ON p.polrelid = c.oid AND p.polname = e.pol
   WHERE p.oid IS NULL
      OR md5(coalesce(pg_get_expr(p.polqual, p.polrelid), '')) <> e.qual_md5
      OR md5(coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')) <> e.wchk_md5;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'policies changed since this migration was generated: %', v_bad;
  END IF;
END
$guard$;

ALTER POLICY "org_members_read_feed" ON "public"."activity_stream"
  USING ((is_public OR COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR (actor_id = ( SELECT auth.uid() AS uid))));
ALTER POLICY "org_members_read_ai_settings" ON "public"."ai_settings"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "b2b_operations_dismissals_select_member" ON "public"."b2b_operations_dismissals"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "bids_insert" ON "public"."bids"
  WITH CHECK (COALESCE((bidder_organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_read_branding" ON "public"."branding_settings"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "bulk_operation_batches_select" ON "public"."bulk_operation_batches"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false) AND (has_member_surface(organization_id, review_surface) OR has_member_surface(organization_id, execute_surface))));
ALTER POLICY "bulk_operation_events_select" ON "public"."bulk_operation_events"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false) AND (EXISTS ( SELECT 1
   FROM bulk_operation_batches b
  WHERE ((b.id = bulk_operation_events.batch_id) AND (b.organization_id = bulk_operation_events.organization_id) AND (has_member_surface(b.organization_id, b.review_surface) OR has_member_surface(b.organization_id, b.execute_surface)))))));
ALTER POLICY "bulk_operation_rows_select" ON "public"."bulk_operation_rows"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false) AND (EXISTS ( SELECT 1
   FROM bulk_operation_batches b
  WHERE ((b.id = bulk_operation_rows.batch_id) AND (b.organization_id = bulk_operation_rows.organization_id) AND (has_member_surface(b.organization_id, b.review_surface) OR has_member_surface(b.organization_id, b.execute_surface)))))));
ALTER POLICY "org_members_read_cashflow" ON "public"."cashflow_forecast"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members insert client audit log" ON "public"."client_audit_log"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members read client audit log" ON "public"."client_audit_log"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage client contacts" ON "public"."client_contacts"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage client contract agreements" ON "public"."client_contract_agreements"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage contract versions" ON "public"."client_contract_versions"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage contracts" ON "public"."client_contracts"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage client documents" ON "public"."client_documents"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage client finance profiles" ON "public"."client_finance_profiles"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage client kyc" ON "public"."client_kyc_documents"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage client lane rates" ON "public"."client_lane_rates"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_read_client_risk" ON "public"."client_risk_scores"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage warehouses" ON "public"."client_warehouses"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can manage clients" ON "public"."clients"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "clients_select_where_linked_to_my_org" ON "public"."clients"
  USING (((linked_organization_id IS NOT NULL) AND COALESCE((linked_organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)));
ALTER POLICY "commerce_inventory_insert" ON "public"."commerce_inventory"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "commerce_inventory_select" ON "public"."commerce_inventory"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "commerce_inventory_update" ON "public"."commerce_inventory"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "dispute_insert_raiser" ON "public"."dispute"
  WITH CHECK (COALESCE((raised_by_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "dispute_select_raiser_or_partner" ON "public"."dispute"
  USING ((COALESCE((raised_by_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR COALESCE((partner_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)));
ALTER POLICY "dispute_update_partner" ON "public"."dispute"
  USING (COALESCE((partner_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((partner_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "document_audit_log_org_member_insert" ON "public"."document_audit_log"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "document_audit_log_org_member_select" ON "public"."document_audit_log"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can insert driver invites for their org" ON "public"."driver_invites"
  WITH CHECK (COALESCE((from_organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can read invites sent by their org" ON "public"."driver_invites"
  USING (COALESCE((from_organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members read org driver locations" ON "public"."driver_locations"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Trip partners read driver locations" ON "public"."driver_locations"
  USING (((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = driver_locations.trip_id) AND (COALESCE((t.organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false) OR ((t.client_id IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM (clients c
             JOIN organization_members om ON (((om.organization_id = c.linked_organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text))))
          WHERE ((c.id = t.client_id) AND (c.linked_organization_id IS NOT NULL))))) OR ((t.supplier_id IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM (suppliers s
             JOIN organization_members om ON (((om.organization_id = s.linked_organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text))))
          WHERE ((s.id = t.supplier_id) AND (s.linked_organization_id IS NOT NULL)))))))))));
ALTER POLICY "Org members read driver presence" ON "public"."driver_presence"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can read driver signup matches" ON "public"."driver_signup_matches"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can update driver signup matches" ON "public"."driver_signup_matches"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_view_driver_tenures" ON "public"."driver_tenures"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can manage drivers" ON "public"."drivers"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "entity_documents_org_member_all" ON "public"."entity_documents"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_read_anchors" ON "public"."entity_identity_anchors"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_read_events" ON "public"."event_store"
  USING (((org_id IS NULL) OR COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)));
ALTER POLICY "exchange_payments_select_parties" ON "public"."exchange_payments"
  USING ((COALESCE((payer_organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR COALESCE((payee_organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR _is_dco_payee_user(payee_dco_payee_id)));
ALTER POLICY "execution_plan_stops_insert" ON "public"."execution_plan_stops"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "execution_plan_stops_select" ON "public"."execution_plan_stops"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "execution_plan_stops_update" ON "public"."execution_plan_stops"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "execution_plans_insert" ON "public"."execution_plans"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "execution_plans_select" ON "public"."execution_plans"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "execution_plans_update" ON "public"."execution_plans"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org read geofence events" ON "public"."geofence_events"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_manage_own_idempotency_keys" ON "public"."idempotency_keys"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "indent_stops_manage" ON "public"."indent_stops"
  USING ((EXISTS ( SELECT 1
   FROM indents i
  WHERE ((i.id = indent_stops.indent_id) AND COALESCE((i.organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false) AND (NOT (EXISTS ( SELECT 1
           FROM organization_members om
          WHERE ((om.organization_id = i.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM indents i
  WHERE ((i.id = indent_stops.indent_id) AND COALESCE((i.organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false) AND (NOT (EXISTS ( SELECT 1
           FROM organization_members om
          WHERE ((om.organization_id = i.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))));
ALTER POLICY "Org members can manage indents" ON "public"."indents"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) AND (NOT (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = indents.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))
  WITH CHECK ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) AND (NOT (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = indents.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))));
ALTER POLICY "invoice_bank_lines_select_member" ON "public"."invoice_bank_lines"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_control_events_select_member" ON "public"."invoice_control_events"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_credit_note_lines_select_member" ON "public"."invoice_credit_note_lines"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_credit_notes_select_member" ON "public"."invoice_credit_notes"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_customer_refunds_select_member" ON "public"."invoice_customer_refunds"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_delivery_jobs_select_member" ON "public"."invoice_delivery_jobs"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_email_events_select_member" ON "public"."invoice_email_events"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_finance_operations_select_member" ON "public"."invoice_finance_operations"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "org_members_manage_invoice_numbering_settings" ON "public"."invoice_numbering_settings"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_payment_allocations_select_member" ON "public"."invoice_payment_allocations"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_payment_events_select_member" ON "public"."invoice_payment_events"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_payment_operations_select_member" ON "public"."invoice_payment_operations"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_payments_select_member" ON "public"."invoice_payments"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_reminder_client_preferences_select_member" ON "public"."invoice_reminder_client_preferences"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_reminder_events_select_member" ON "public"."invoice_reminder_events"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "invoice_reminder_rules_select_member" ON "public"."invoice_reminder_rules"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "org_members_manage_invoice_seq" ON "public"."invoice_sequences"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_manage_invoice_style_templates" ON "public"."invoice_style_templates"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "org_members_manage_invoices" ON "public"."invoices"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "lane_bid_invites_select" ON "public"."lane_bid_invites"
  USING ((COALESCE((shipper_organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR ((channel = 'network'::text) AND (bidder_organization_id IS NOT NULL) AND COALESCE((bidder_organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "org_members_access_network_conversations" ON "public"."network_conversations"
  USING ((COALESCE((org_a_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR COALESCE((org_b_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)))
  WITH CHECK ((COALESCE((org_a_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR COALESCE((org_b_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)));
ALTER POLICY "org_members_access_network_messages" ON "public"."network_messages"
  USING ((conversation_id IN ( SELECT network_conversations.id
   FROM network_conversations
  WHERE (COALESCE((network_conversations.org_a_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR COALESCE((network_conversations.org_b_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)))))
  WITH CHECK ((conversation_id IN ( SELECT network_conversations.id
   FROM network_conversations
  WHERE (COALESCE((network_conversations.org_a_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR COALESCE((network_conversations.org_b_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)))));
ALTER POLICY "network_notifications_select_own_org" ON "public"."network_notifications"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "network_notifications_update_own_org" ON "public"."network_notifications"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "network_pool_bid_commits_select" ON "public"."network_pool_bid_commits"
  USING ((COALESCE((bidder_organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR (EXISTS ( SELECT 1
   FROM (direct_quotes dq
     JOIN indents i ON ((i.id = dq.indent_id)))
  WHERE ((dq.pool_commit_id = network_pool_bid_commits.id) AND COALESCE((i.organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))))));
ALTER POLICY "ocr_jobs_trip_access" ON "public"."ocr_jobs"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = ocr_jobs.trip_id))))));
ALTER POLICY "ocr_jobs_trip_access_delete" ON "public"."ocr_jobs"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = ocr_jobs.trip_id))))));
ALTER POLICY "ocr_jobs_trip_access_insert" ON "public"."ocr_jobs"
  WITH CHECK ((COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = ocr_jobs.trip_id))))));
ALTER POLICY "ocr_jobs_trip_access_update" ON "public"."ocr_jobs"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = ocr_jobs.trip_id))))))
  WITH CHECK ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = ocr_jobs.trip_id))))));
ALTER POLICY "operational_sequence_rollover_log_select_member" ON "public"."operational_sequence_rollover_log"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "org_document_charge_settings_select" ON "public"."org_document_charge_settings"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "org_document_charge_slabs_select" ON "public"."org_document_charge_slabs"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "org_domain_join_req_select" ON "public"."organization_domain_join_requests"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR (user_id = ( SELECT auth.uid() AS uid))));
ALTER POLICY "org_kyc_documents_insert" ON "public"."organization_kyc_documents"
  WITH CHECK ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) AND (uploaded_by = ( SELECT auth.uid() AS uid))));
ALTER POLICY "org_kyc_documents_select" ON "public"."organization_kyc_documents"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_kyc_documents_update" ON "public"."organization_kyc_documents"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Linked org members can read links where they are linked" ON "public"."organization_links"
  USING (COALESCE((linked_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can manage their org links" ON "public"."organization_links"
  USING (COALESCE((owner_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((owner_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage organization locations" ON "public"."organization_locations"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_read_roster" ON "public"."organization_members"
  USING (((user_id = ( SELECT auth.uid() AS uid)) OR COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)));
ALTER POLICY "org_team_invites_select" ON "public"."organization_team_invites"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR (invited_by = ( SELECT auth.uid() AS uid))));
ALTER POLICY "payment_request_transactions_select_org_staff" ON "public"."payment_request_transactions"
  USING ((EXISTS ( SELECT 1
   FROM payment_requests r
  WHERE ((r.id = payment_request_transactions.request_id) AND COALESCE((r.organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)))));
ALTER POLICY "payment_requests_select_org_staff" ON "public"."payment_requests"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "platform_identity_audit_select" ON "public"."platform_identity_audit_events"
  USING (((person_id = ( SELECT auth.uid() AS uid)) OR ((organization_id IS NOT NULL) AND COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "posts_delete" ON "public"."posts"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "posts_insert" ON "public"."posts"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "posts_select_authenticated" ON "public"."posts"
  USING (((is_active = true) OR COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)));
ALTER POLICY "posts_update" ON "public"."posts"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_view_usage" ON "public"."product_usage"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "users_manage_own_waitlist" ON "public"."product_waitlist"
  USING (((user_id = ( SELECT auth.uid() AS uid)) OR COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)))
  WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) OR COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)));
ALTER POLICY "products_insert" ON "public"."products"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "products_select" ON "public"."products"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "products_update" ON "public"."products"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "route_extra_stops_delete" ON "public"."route_extra_stops"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "route_extra_stops_insert" ON "public"."route_extra_stops"
  WITH CHECK ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) AND (((indent_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM indents i
  WHERE ((i.id = route_extra_stops.indent_id) AND (i.organization_id = route_extra_stops.organization_id))))) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = route_extra_stops.trip_id) AND (t.organization_id = route_extra_stops.organization_id))))))));
ALTER POLICY "route_extra_stops_select" ON "public"."route_extra_stops"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR ((indent_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM indents i
  WHERE (i.id = route_extra_stops.indent_id)))) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = route_extra_stops.trip_id))))));
ALTER POLICY "sales_order_lines_insert" ON "public"."sales_order_lines"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "sales_order_lines_select" ON "public"."sales_order_lines"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "sales_order_lines_update" ON "public"."sales_order_lines"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "sales_orders_insert" ON "public"."sales_orders"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "sales_orders_select" ON "public"."sales_orders"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "sales_orders_update" ON "public"."sales_orders"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_search" ON "public"."search_index"
  USING (((org_id IS NULL) OR COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)));
ALTER POLICY "org_members_view_shared_ledger_connections" ON "public"."shared_ledger_connection"
  USING ((COALESCE((org_a_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR COALESCE((org_b_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)));
ALTER POLICY "shared_ledger_notifications_select_member" ON "public"."shared_ledger_notifications"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "shared_ledger_notifications_update_member" ON "public"."shared_ledger_notifications"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "shipment_allocations_insert" ON "public"."shipment_allocations"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "shipment_allocations_select" ON "public"."shipment_allocations"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "shipment_allocations_update" ON "public"."shipment_allocations"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_manage_supplier_bills" ON "public"."supplier_bills"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage supplier compliance documents" ON "public"."supplier_compliance_documents"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage supplier contacts" ON "public"."supplier_contacts"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage supplier contract agreements" ON "public"."supplier_contract_agreements"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage supplier fleet" ON "public"."supplier_fleet"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage supplier kyc documents" ON "public"."supplier_kyc_documents"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage supplier tds rates" ON "public"."supplier_tds_rates"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false));
ALTER POLICY "Org members manage supplier warehouses" ON "public"."supplier_warehouses"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can manage suppliers" ON "public"."suppliers"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can manage transactions" ON "public"."transactions"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "trip_documents_counterparty_insert" ON "public"."trip_documents"
  WITH CHECK ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_documents.trip_id) AND ((EXISTS ( SELECT 1
           FROM suppliers s
          WHERE ((s.id = t.supplier_id) AND (s.linked_organization_id IS NOT NULL) AND COALESCE((s.linked_organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false)))) OR (EXISTS ( SELECT 1
           FROM clients c
          WHERE ((c.id = t.client_id) AND (c.organization_id IS NOT NULL) AND COALESCE((c.organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false)))))))));
ALTER POLICY "Org members manage trip_finance_adjustments" ON "public"."trip_finance_adjustments"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "trip_fuel_entries_insert" ON "public"."trip_fuel_entries"
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "trip_fuel_entries_select" ON "public"."trip_fuel_entries"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "trip_fuel_entries_update" ON "public"."trip_fuel_entries"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))))
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "Trip partners read checkpoints" ON "public"."trip_location_checkpoints"
  USING ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_location_checkpoints.trip_id) AND (COALESCE((t.organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false) OR ((t.client_id IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM (clients c
             JOIN organization_members om ON (((om.organization_id = c.linked_organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text))))
          WHERE ((c.id = t.client_id) AND (c.linked_organization_id IS NOT NULL))))) OR ((t.supplier_id IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM (suppliers s
             JOIN organization_members om ON (((om.organization_id = s.linked_organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text))))
          WHERE ((s.id = t.supplier_id) AND (s.linked_organization_id IS NOT NULL))))))))));
ALTER POLICY "trip operational timeline insert" ON "public"."trip_operational_timeline_events"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "trip operational timeline select" ON "public"."trip_operational_timeline_events"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "trip_other_expenses_insert" ON "public"."trip_other_expenses"
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "trip_other_expenses_select" ON "public"."trip_other_expenses"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "trip_other_expenses_update" ON "public"."trip_other_expenses"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))))
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "org_members_read_trip_predictions" ON "public"."trip_predictions"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "trip_status_audit_org_read" ON "public"."trip_status_audit"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "trip_stops_manage" ON "public"."trip_stops"
  USING ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_stops.trip_id) AND COALESCE((t.organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false) AND (NOT (EXISTS ( SELECT 1
           FROM organization_members om
          WHERE ((om.organization_id = t.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_stops.trip_id) AND COALESCE((t.organization_id = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false) AND (NOT (EXISTS ( SELECT 1
           FROM organization_members om
          WHERE ((om.organization_id = t.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))));
ALTER POLICY "Org members can delete pending trip subcontracts" ON "public"."trip_subcontracts"
  USING ((COALESCE((viewer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) AND (status = 'pending'::text)));
ALTER POLICY "Org members can insert their trip subcontracts" ON "public"."trip_subcontracts"
  WITH CHECK (COALESCE((viewer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can read their trip subcontracts" ON "public"."trip_subcontracts"
  USING (COALESCE((viewer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can update their trip subcontracts" ON "public"."trip_subcontracts"
  USING (COALESCE((viewer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((viewer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "trip_toll_entries_insert" ON "public"."trip_toll_entries"
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "trip_toll_entries_select" ON "public"."trip_toll_entries"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "trip_toll_entries_update" ON "public"."trip_toll_entries"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))))
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND COALESCE((employer_org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))));
ALTER POLICY "Org read tracking sessions" ON "public"."trip_tracking_sessions"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "trip_workflow_org_insert" ON "public"."trip_workflow_events"
  WITH CHECK (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "trip_workflow_org_read" ON "public"."trip_workflow_events"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can manage trips" ON "public"."trips"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) AND (NOT (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = trips.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))
  WITH CHECK ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) AND (NOT (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = trips.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))));
ALTER POLICY "org_members_read_vehicle_health" ON "public"."vehicle_health_scores"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "vehicle_ledger_entries_org_member_insert" ON "public"."vehicle_ledger_entries"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "vehicle_ledger_entries_org_member_select" ON "public"."vehicle_ledger_entries"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "vehicle_ledger_entries_org_member_update" ON "public"."vehicle_ledger_entries"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "vehicle maintenance insert" ON "public"."vehicle_maintenance_entries"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "vehicle maintenance select" ON "public"."vehicle_maintenance_entries"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "vehicle maintenance update" ON "public"."vehicle_maintenance_entries"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "vehicle_odometer_events_trip_access" ON "public"."vehicle_odometer_events"
  USING ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = vehicle_odometer_events.trip_id))))))
  WITH CHECK ((COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = vehicle_odometer_events.trip_id))))));
ALTER POLICY "vehicle_ops_ledger_org_member_insert" ON "public"."vehicle_operation_ledger_entries"
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "vehicle_ops_ledger_org_member_select" ON "public"."vehicle_operation_ledger_entries"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "vehicle_ops_ledger_org_member_update" ON "public"."vehicle_operation_ledger_entries"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members can manage vehicles" ON "public"."vehicles"
  USING (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false))
  WITH CHECK (COALESCE((organization_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "Org members read own verification documents" ON "public"."verification_documents"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
ALTER POLICY "org_members_view_products" ON "public"."workspace_products"
  USING (COALESCE((org_id = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false));
