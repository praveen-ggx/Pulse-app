-- Rollback for 20271126101500_membership_checks_once_per_query.
-- Restores each rewritten policy to its exact production text of 2026-11-26,
-- then drops the two helpers. Not a migration: run deliberately, as one transaction.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER POLICY "org_members_read_feed" ON "public"."activity_stream"
  USING ((is_public OR is_org_staff(org_id) OR (actor_id = ( SELECT auth.uid() AS uid))));
ALTER POLICY "org_members_read_ai_settings" ON "public"."ai_settings"
  USING (is_org_staff(organization_id));
ALTER POLICY "b2b_operations_dismissals_select_member" ON "public"."b2b_operations_dismissals"
  USING (is_org_staff(organization_id));
ALTER POLICY "bids_insert" ON "public"."bids"
  WITH CHECK (is_org_staff(bidder_organization_id));
ALTER POLICY "org_members_read_branding" ON "public"."branding_settings"
  USING (is_org_staff(org_id));
ALTER POLICY "bulk_operation_batches_select" ON "public"."bulk_operation_batches"
  USING ((is_org_member(organization_id) AND (has_member_surface(organization_id, review_surface) OR has_member_surface(organization_id, execute_surface))));
ALTER POLICY "bulk_operation_events_select" ON "public"."bulk_operation_events"
  USING ((is_org_member(organization_id) AND (EXISTS ( SELECT 1
   FROM bulk_operation_batches b
  WHERE ((b.id = bulk_operation_events.batch_id) AND (b.organization_id = bulk_operation_events.organization_id) AND (has_member_surface(b.organization_id, b.review_surface) OR has_member_surface(b.organization_id, b.execute_surface)))))));
ALTER POLICY "bulk_operation_rows_select" ON "public"."bulk_operation_rows"
  USING ((is_org_member(organization_id) AND (EXISTS ( SELECT 1
   FROM bulk_operation_batches b
  WHERE ((b.id = bulk_operation_rows.batch_id) AND (b.organization_id = bulk_operation_rows.organization_id) AND (has_member_surface(b.organization_id, b.review_surface) OR has_member_surface(b.organization_id, b.execute_surface)))))));
ALTER POLICY "org_members_read_cashflow" ON "public"."cashflow_forecast"
  USING (is_org_staff(organization_id));
ALTER POLICY "Org members insert client audit log" ON "public"."client_audit_log"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members read client audit log" ON "public"."client_audit_log"
  USING (is_org_staff(organization_id));
ALTER POLICY "Org members manage client contacts" ON "public"."client_contacts"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage client contract agreements" ON "public"."client_contract_agreements"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage contract versions" ON "public"."client_contract_versions"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage contracts" ON "public"."client_contracts"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage client documents" ON "public"."client_documents"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage client finance profiles" ON "public"."client_finance_profiles"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage client kyc" ON "public"."client_kyc_documents"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage client lane rates" ON "public"."client_lane_rates"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "org_members_read_client_risk" ON "public"."client_risk_scores"
  USING (is_org_staff(organization_id));
ALTER POLICY "Org members manage warehouses" ON "public"."client_warehouses"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members can manage clients" ON "public"."clients"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "clients_select_where_linked_to_my_org" ON "public"."clients"
  USING (((linked_organization_id IS NOT NULL) AND is_org_staff(linked_organization_id)));
ALTER POLICY "commerce_inventory_insert" ON "public"."commerce_inventory"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "commerce_inventory_select" ON "public"."commerce_inventory"
  USING (is_org_staff(organization_id));
ALTER POLICY "commerce_inventory_update" ON "public"."commerce_inventory"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "dispute_insert_raiser" ON "public"."dispute"
  WITH CHECK (is_org_staff(raised_by_org_id));
ALTER POLICY "dispute_select_raiser_or_partner" ON "public"."dispute"
  USING ((is_org_staff(raised_by_org_id) OR is_org_staff(partner_org_id)));
ALTER POLICY "dispute_update_partner" ON "public"."dispute"
  USING (is_org_staff(partner_org_id))
  WITH CHECK (is_org_staff(partner_org_id));
ALTER POLICY "document_audit_log_org_member_insert" ON "public"."document_audit_log"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "document_audit_log_org_member_select" ON "public"."document_audit_log"
  USING (is_org_staff(organization_id));
ALTER POLICY "Org members can insert driver invites for their org" ON "public"."driver_invites"
  WITH CHECK (is_org_staff(from_organization_id));
ALTER POLICY "Org members can read invites sent by their org" ON "public"."driver_invites"
  USING (is_org_staff(from_organization_id));
ALTER POLICY "Org members read org driver locations" ON "public"."driver_locations"
  USING (is_org_staff(organization_id));
ALTER POLICY "Trip partners read driver locations" ON "public"."driver_locations"
  USING (((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = driver_locations.trip_id) AND (is_org_member(t.organization_id) OR ((t.client_id IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM (clients c
             JOIN organization_members om ON (((om.organization_id = c.linked_organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text))))
          WHERE ((c.id = t.client_id) AND (c.linked_organization_id IS NOT NULL))))) OR ((t.supplier_id IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM (suppliers s
             JOIN organization_members om ON (((om.organization_id = s.linked_organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text))))
          WHERE ((s.id = t.supplier_id) AND (s.linked_organization_id IS NOT NULL)))))))))));
ALTER POLICY "Org members read driver presence" ON "public"."driver_presence"
  USING (is_org_staff(organization_id));
ALTER POLICY "Org members can read driver signup matches" ON "public"."driver_signup_matches"
  USING (is_org_staff(organization_id));
ALTER POLICY "Org members can update driver signup matches" ON "public"."driver_signup_matches"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "org_members_view_driver_tenures" ON "public"."driver_tenures"
  USING (is_org_staff(organization_id));
ALTER POLICY "Org members can manage drivers" ON "public"."drivers"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "entity_documents_org_member_all" ON "public"."entity_documents"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "org_members_read_anchors" ON "public"."entity_identity_anchors"
  USING (is_org_staff(org_id));
ALTER POLICY "org_members_read_events" ON "public"."event_store"
  USING (((org_id IS NULL) OR is_org_staff(org_id)));
ALTER POLICY "exchange_payments_select_parties" ON "public"."exchange_payments"
  USING ((is_org_staff(payer_organization_id) OR is_org_staff(payee_organization_id) OR _is_dco_payee_user(payee_dco_payee_id)));
ALTER POLICY "execution_plan_stops_insert" ON "public"."execution_plan_stops"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "execution_plan_stops_select" ON "public"."execution_plan_stops"
  USING (is_org_staff(organization_id));
ALTER POLICY "execution_plan_stops_update" ON "public"."execution_plan_stops"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "execution_plans_insert" ON "public"."execution_plans"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "execution_plans_select" ON "public"."execution_plans"
  USING (is_org_staff(organization_id));
ALTER POLICY "execution_plans_update" ON "public"."execution_plans"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org read geofence events" ON "public"."geofence_events"
  USING (is_org_staff(organization_id));
ALTER POLICY "org_members_manage_own_idempotency_keys" ON "public"."idempotency_keys"
  USING (is_org_staff(org_id))
  WITH CHECK (is_org_staff(org_id));
ALTER POLICY "indent_stops_manage" ON "public"."indent_stops"
  USING ((EXISTS ( SELECT 1
   FROM indents i
  WHERE ((i.id = indent_stops.indent_id) AND is_org_member(i.organization_id) AND (NOT (EXISTS ( SELECT 1
           FROM organization_members om
          WHERE ((om.organization_id = i.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM indents i
  WHERE ((i.id = indent_stops.indent_id) AND is_org_member(i.organization_id) AND (NOT (EXISTS ( SELECT 1
           FROM organization_members om
          WHERE ((om.organization_id = i.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))));
ALTER POLICY "Org members can manage indents" ON "public"."indents"
  USING ((is_org_staff(organization_id) AND (NOT (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = indents.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))
  WITH CHECK ((is_org_staff(organization_id) AND (NOT (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = indents.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))));
ALTER POLICY "invoice_bank_lines_select_member" ON "public"."invoice_bank_lines"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_control_events_select_member" ON "public"."invoice_control_events"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_credit_note_lines_select_member" ON "public"."invoice_credit_note_lines"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_credit_notes_select_member" ON "public"."invoice_credit_notes"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_customer_refunds_select_member" ON "public"."invoice_customer_refunds"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_delivery_jobs_select_member" ON "public"."invoice_delivery_jobs"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_email_events_select_member" ON "public"."invoice_email_events"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_finance_operations_select_member" ON "public"."invoice_finance_operations"
  USING (is_org_member(org_id));
ALTER POLICY "org_members_manage_invoice_numbering_settings" ON "public"."invoice_numbering_settings"
  USING (is_org_member(org_id))
  WITH CHECK (is_org_member(org_id));
ALTER POLICY "invoice_payment_allocations_select_member" ON "public"."invoice_payment_allocations"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_payment_events_select_member" ON "public"."invoice_payment_events"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_payment_operations_select_member" ON "public"."invoice_payment_operations"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_payments_select_member" ON "public"."invoice_payments"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_reminder_client_preferences_select_member" ON "public"."invoice_reminder_client_preferences"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_reminder_events_select_member" ON "public"."invoice_reminder_events"
  USING (is_org_member(org_id));
ALTER POLICY "invoice_reminder_rules_select_member" ON "public"."invoice_reminder_rules"
  USING (is_org_member(org_id));
ALTER POLICY "org_members_manage_invoice_seq" ON "public"."invoice_sequences"
  USING (is_org_staff(org_id))
  WITH CHECK (is_org_staff(org_id));
ALTER POLICY "org_members_manage_invoice_style_templates" ON "public"."invoice_style_templates"
  USING (is_org_member(organization_id))
  WITH CHECK (is_org_member(organization_id));
ALTER POLICY "org_members_manage_invoices" ON "public"."invoices"
  USING (is_org_staff(org_id))
  WITH CHECK (is_org_staff(org_id));
ALTER POLICY "lane_bid_invites_select" ON "public"."lane_bid_invites"
  USING ((is_org_staff(shipper_organization_id) OR ((channel = 'network'::text) AND (bidder_organization_id IS NOT NULL) AND is_org_staff(bidder_organization_id))));
ALTER POLICY "org_members_access_network_conversations" ON "public"."network_conversations"
  USING ((is_org_staff(org_a_id) OR is_org_staff(org_b_id)))
  WITH CHECK ((is_org_staff(org_a_id) OR is_org_staff(org_b_id)));
ALTER POLICY "org_members_access_network_messages" ON "public"."network_messages"
  USING ((conversation_id IN ( SELECT network_conversations.id
   FROM network_conversations
  WHERE (is_org_staff(network_conversations.org_a_id) OR is_org_staff(network_conversations.org_b_id)))))
  WITH CHECK ((conversation_id IN ( SELECT network_conversations.id
   FROM network_conversations
  WHERE (is_org_staff(network_conversations.org_a_id) OR is_org_staff(network_conversations.org_b_id)))));
ALTER POLICY "network_notifications_select_own_org" ON "public"."network_notifications"
  USING (is_org_staff(organization_id));
ALTER POLICY "network_notifications_update_own_org" ON "public"."network_notifications"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "network_pool_bid_commits_select" ON "public"."network_pool_bid_commits"
  USING ((is_org_staff(bidder_organization_id) OR (EXISTS ( SELECT 1
   FROM (direct_quotes dq
     JOIN indents i ON ((i.id = dq.indent_id)))
  WHERE ((dq.pool_commit_id = network_pool_bid_commits.id) AND is_org_staff(i.organization_id))))));
ALTER POLICY "ocr_jobs_trip_access" ON "public"."ocr_jobs"
  USING ((is_org_staff(organization_id) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = ocr_jobs.trip_id))))));
ALTER POLICY "ocr_jobs_trip_access_delete" ON "public"."ocr_jobs"
  USING ((is_org_staff(organization_id) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = ocr_jobs.trip_id))))));
ALTER POLICY "ocr_jobs_trip_access_insert" ON "public"."ocr_jobs"
  WITH CHECK ((is_org_member(organization_id) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = ocr_jobs.trip_id))))));
ALTER POLICY "ocr_jobs_trip_access_update" ON "public"."ocr_jobs"
  USING ((is_org_staff(organization_id) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = ocr_jobs.trip_id))))))
  WITH CHECK ((is_org_staff(organization_id) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = ocr_jobs.trip_id))))));
ALTER POLICY "operational_sequence_rollover_log_select_member" ON "public"."operational_sequence_rollover_log"
  USING (is_org_member(organization_id));
ALTER POLICY "org_document_charge_settings_select" ON "public"."org_document_charge_settings"
  USING (is_org_member(organization_id));
ALTER POLICY "org_document_charge_slabs_select" ON "public"."org_document_charge_slabs"
  USING (is_org_member(organization_id));
ALTER POLICY "org_domain_join_req_select" ON "public"."organization_domain_join_requests"
  USING ((is_org_staff(organization_id) OR (user_id = ( SELECT auth.uid() AS uid))));
ALTER POLICY "org_kyc_documents_insert" ON "public"."organization_kyc_documents"
  WITH CHECK ((is_org_staff(organization_id) AND (uploaded_by = ( SELECT auth.uid() AS uid))));
ALTER POLICY "org_kyc_documents_select" ON "public"."organization_kyc_documents"
  USING (is_org_staff(organization_id));
ALTER POLICY "org_kyc_documents_update" ON "public"."organization_kyc_documents"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Linked org members can read links where they are linked" ON "public"."organization_links"
  USING (is_org_staff(linked_org_id));
ALTER POLICY "Org members can manage their org links" ON "public"."organization_links"
  USING (is_org_staff(owner_org_id))
  WITH CHECK (is_org_staff(owner_org_id));
ALTER POLICY "Org members manage organization locations" ON "public"."organization_locations"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "org_members_read_roster" ON "public"."organization_members"
  USING (((user_id = ( SELECT auth.uid() AS uid)) OR is_org_staff(organization_id)));
ALTER POLICY "org_team_invites_select" ON "public"."organization_team_invites"
  USING ((is_org_staff(organization_id) OR (invited_by = ( SELECT auth.uid() AS uid))));
ALTER POLICY "payment_request_transactions_select_org_staff" ON "public"."payment_request_transactions"
  USING ((EXISTS ( SELECT 1
   FROM payment_requests r
  WHERE ((r.id = payment_request_transactions.request_id) AND is_org_staff(r.organization_id)))));
ALTER POLICY "payment_requests_select_org_staff" ON "public"."payment_requests"
  USING (is_org_staff(organization_id));
ALTER POLICY "platform_identity_audit_select" ON "public"."platform_identity_audit_events"
  USING (((person_id = ( SELECT auth.uid() AS uid)) OR ((organization_id IS NOT NULL) AND is_org_staff(organization_id))));
ALTER POLICY "posts_delete" ON "public"."posts"
  USING (is_org_staff(organization_id));
ALTER POLICY "posts_insert" ON "public"."posts"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "posts_select_authenticated" ON "public"."posts"
  USING (((is_active = true) OR is_org_staff(organization_id)));
ALTER POLICY "posts_update" ON "public"."posts"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "org_members_view_usage" ON "public"."product_usage"
  USING (is_org_staff(org_id));
ALTER POLICY "users_manage_own_waitlist" ON "public"."product_waitlist"
  USING (((user_id = ( SELECT auth.uid() AS uid)) OR is_org_staff(org_id)))
  WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) OR is_org_staff(org_id)));
ALTER POLICY "products_insert" ON "public"."products"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "products_select" ON "public"."products"
  USING (is_org_staff(organization_id));
ALTER POLICY "products_update" ON "public"."products"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "route_extra_stops_delete" ON "public"."route_extra_stops"
  USING (is_org_staff(organization_id));
ALTER POLICY "route_extra_stops_insert" ON "public"."route_extra_stops"
  WITH CHECK ((is_org_staff(organization_id) AND (((indent_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM indents i
  WHERE ((i.id = route_extra_stops.indent_id) AND (i.organization_id = route_extra_stops.organization_id))))) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = route_extra_stops.trip_id) AND (t.organization_id = route_extra_stops.organization_id))))))));
ALTER POLICY "route_extra_stops_select" ON "public"."route_extra_stops"
  USING ((is_org_staff(organization_id) OR ((indent_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM indents i
  WHERE (i.id = route_extra_stops.indent_id)))) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = route_extra_stops.trip_id))))));
ALTER POLICY "sales_order_lines_insert" ON "public"."sales_order_lines"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "sales_order_lines_select" ON "public"."sales_order_lines"
  USING (is_org_staff(organization_id));
ALTER POLICY "sales_order_lines_update" ON "public"."sales_order_lines"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "sales_orders_insert" ON "public"."sales_orders"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "sales_orders_select" ON "public"."sales_orders"
  USING (is_org_staff(organization_id));
ALTER POLICY "sales_orders_update" ON "public"."sales_orders"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "org_members_search" ON "public"."search_index"
  USING (((org_id IS NULL) OR is_org_staff(org_id)));
ALTER POLICY "org_members_view_shared_ledger_connections" ON "public"."shared_ledger_connection"
  USING ((is_org_staff(org_a_id) OR is_org_staff(org_b_id)));
ALTER POLICY "shared_ledger_notifications_select_member" ON "public"."shared_ledger_notifications"
  USING (is_org_staff(organization_id));
ALTER POLICY "shared_ledger_notifications_update_member" ON "public"."shared_ledger_notifications"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "shipment_allocations_insert" ON "public"."shipment_allocations"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "shipment_allocations_select" ON "public"."shipment_allocations"
  USING (is_org_staff(organization_id));
ALTER POLICY "shipment_allocations_update" ON "public"."shipment_allocations"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "org_members_manage_supplier_bills" ON "public"."supplier_bills"
  USING (is_org_staff(org_id))
  WITH CHECK (is_org_staff(org_id));
ALTER POLICY "Org members manage supplier compliance documents" ON "public"."supplier_compliance_documents"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage supplier contacts" ON "public"."supplier_contacts"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage supplier contract agreements" ON "public"."supplier_contract_agreements"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage supplier fleet" ON "public"."supplier_fleet"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage supplier kyc documents" ON "public"."supplier_kyc_documents"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members manage supplier tds rates" ON "public"."supplier_tds_rates"
  USING (is_org_member(organization_id))
  WITH CHECK (is_org_member(organization_id));
ALTER POLICY "Org members manage supplier warehouses" ON "public"."supplier_warehouses"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members can manage suppliers" ON "public"."suppliers"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members can manage transactions" ON "public"."transactions"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "trip_documents_counterparty_insert" ON "public"."trip_documents"
  WITH CHECK ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_documents.trip_id) AND ((EXISTS ( SELECT 1
           FROM suppliers s
          WHERE ((s.id = t.supplier_id) AND (s.linked_organization_id IS NOT NULL) AND is_org_member(s.linked_organization_id)))) OR (EXISTS ( SELECT 1
           FROM clients c
          WHERE ((c.id = t.client_id) AND (c.organization_id IS NOT NULL) AND is_org_member(c.organization_id)))))))));
ALTER POLICY "Org members manage trip_finance_adjustments" ON "public"."trip_finance_adjustments"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "trip_fuel_entries_insert" ON "public"."trip_fuel_entries"
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))));
ALTER POLICY "trip_fuel_entries_select" ON "public"."trip_fuel_entries"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))));
ALTER POLICY "trip_fuel_entries_update" ON "public"."trip_fuel_entries"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))))
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))));
ALTER POLICY "Trip partners read checkpoints" ON "public"."trip_location_checkpoints"
  USING ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_location_checkpoints.trip_id) AND (is_org_member(t.organization_id) OR ((t.client_id IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM (clients c
             JOIN organization_members om ON (((om.organization_id = c.linked_organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text))))
          WHERE ((c.id = t.client_id) AND (c.linked_organization_id IS NOT NULL))))) OR ((t.supplier_id IS NOT NULL) AND (EXISTS ( SELECT 1
           FROM (suppliers s
             JOIN organization_members om ON (((om.organization_id = s.linked_organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text))))
          WHERE ((s.id = t.supplier_id) AND (s.linked_organization_id IS NOT NULL))))))))));
ALTER POLICY "trip operational timeline insert" ON "public"."trip_operational_timeline_events"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "trip operational timeline select" ON "public"."trip_operational_timeline_events"
  USING (is_org_staff(organization_id));
ALTER POLICY "trip_other_expenses_insert" ON "public"."trip_other_expenses"
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))));
ALTER POLICY "trip_other_expenses_select" ON "public"."trip_other_expenses"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))));
ALTER POLICY "trip_other_expenses_update" ON "public"."trip_other_expenses"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))))
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))));
ALTER POLICY "org_members_read_trip_predictions" ON "public"."trip_predictions"
  USING (is_org_staff(organization_id));
ALTER POLICY "trip_status_audit_org_read" ON "public"."trip_status_audit"
  USING (is_org_staff(org_id));
ALTER POLICY "trip_stops_manage" ON "public"."trip_stops"
  USING ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_stops.trip_id) AND is_org_member(t.organization_id) AND (NOT (EXISTS ( SELECT 1
           FROM organization_members om
          WHERE ((om.organization_id = t.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM trips t
  WHERE ((t.id = trip_stops.trip_id) AND is_org_member(t.organization_id) AND (NOT (EXISTS ( SELECT 1
           FROM organization_members om
          WHERE ((om.organization_id = t.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))));
ALTER POLICY "Org members can delete pending trip subcontracts" ON "public"."trip_subcontracts"
  USING ((is_org_staff(viewer_org_id) AND (status = 'pending'::text)));
ALTER POLICY "Org members can insert their trip subcontracts" ON "public"."trip_subcontracts"
  WITH CHECK (is_org_staff(viewer_org_id));
ALTER POLICY "Org members can read their trip subcontracts" ON "public"."trip_subcontracts"
  USING (is_org_staff(viewer_org_id));
ALTER POLICY "Org members can update their trip subcontracts" ON "public"."trip_subcontracts"
  USING (is_org_staff(viewer_org_id))
  WITH CHECK (is_org_staff(viewer_org_id));
ALTER POLICY "trip_toll_entries_insert" ON "public"."trip_toll_entries"
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))));
ALTER POLICY "trip_toll_entries_select" ON "public"."trip_toll_entries"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))));
ALTER POLICY "trip_toll_entries_update" ON "public"."trip_toll_entries"
  USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))))
  WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((expense_context = 'employer'::text) AND is_org_staff(employer_org_id))));
ALTER POLICY "Org read tracking sessions" ON "public"."trip_tracking_sessions"
  USING (is_org_staff(organization_id));
ALTER POLICY "trip_workflow_org_insert" ON "public"."trip_workflow_events"
  WITH CHECK (is_org_staff(org_id));
ALTER POLICY "trip_workflow_org_read" ON "public"."trip_workflow_events"
  USING (is_org_staff(org_id));
ALTER POLICY "Org members can manage trips" ON "public"."trips"
  USING ((is_org_staff(organization_id) AND (NOT (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = trips.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))))
  WITH CHECK ((is_org_staff(organization_id) AND (NOT (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = trips.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.status = 'active'::text) AND (COALESCE((om.permissions ->> 'platformRole'::text), ''::text) = 'ground_ops'::text)))))));
ALTER POLICY "org_members_read_vehicle_health" ON "public"."vehicle_health_scores"
  USING (is_org_staff(organization_id));
ALTER POLICY "vehicle_ledger_entries_org_member_insert" ON "public"."vehicle_ledger_entries"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "vehicle_ledger_entries_org_member_select" ON "public"."vehicle_ledger_entries"
  USING (is_org_staff(organization_id));
ALTER POLICY "vehicle_ledger_entries_org_member_update" ON "public"."vehicle_ledger_entries"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "vehicle maintenance insert" ON "public"."vehicle_maintenance_entries"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "vehicle maintenance select" ON "public"."vehicle_maintenance_entries"
  USING (is_org_staff(organization_id));
ALTER POLICY "vehicle maintenance update" ON "public"."vehicle_maintenance_entries"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "vehicle_odometer_events_trip_access" ON "public"."vehicle_odometer_events"
  USING ((is_org_staff(organization_id) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = vehicle_odometer_events.trip_id))))))
  WITH CHECK ((is_org_staff(organization_id) OR ((trip_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM trips t
  WHERE (t.id = vehicle_odometer_events.trip_id))))));
ALTER POLICY "vehicle_ops_ledger_org_member_insert" ON "public"."vehicle_operation_ledger_entries"
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "vehicle_ops_ledger_org_member_select" ON "public"."vehicle_operation_ledger_entries"
  USING (is_org_staff(organization_id));
ALTER POLICY "vehicle_ops_ledger_org_member_update" ON "public"."vehicle_operation_ledger_entries"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members can manage vehicles" ON "public"."vehicles"
  USING (is_org_staff(organization_id))
  WITH CHECK (is_org_staff(organization_id));
ALTER POLICY "Org members read own verification documents" ON "public"."verification_documents"
  USING (is_org_staff(org_id));
ALTER POLICY "org_members_view_products" ON "public"."workspace_products"
  USING (is_org_staff(org_id));

DROP FUNCTION public.auth_staff_org_ids();
DROP FUNCTION public.auth_member_org_ids();
COMMIT;
