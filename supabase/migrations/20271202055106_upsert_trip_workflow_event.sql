-- Save-or-replace for POD debit-control workflow events, done in one server step.
--
-- Why: debitControlPod.service.ts wrote trip_workflow_events from the browser
-- with "update, then insert". The UPDATE policy only allows
-- pod.debit_control_validated, so a repeat save of any other POD event
-- (for example the charges draft) updated 0 rows, the insert hit
-- trip_workflow_events_idempotency_key_unique (23505 in prod logs every ~40 s),
-- and the app still reported "saved". On prod (2026-12-01), 49 of 49 trips with a
-- later charges edit still held their first draft.
--
-- This function:
--   - checks the same things as record_trip_workflow_event: logged in, staff
--     member of p_org_id (auth_staff_org_ids: owner/admin/member/dispatcher/
--     finance, matching the INSERT policy), and p_org_id is a party to the trip;
--   - accepts only the POD debit-control event types that are saved repeatedly;
--   - requires idempotency_key = '<trip_id>:<event_type>' or '<trip_id>:<event_type>:<suffix>';
--   - inserts, or replaces payload + actor_id of the existing row, in one statement;
--   - never overwrites a row that belongs to another org, trip or event type: it
--     raises instead, so the app cannot report a save that did not happen;
--   - always records actor_id as the caller (not a value sent by the client).
--
-- Retries are safe: the same call twice leaves one row with the latest payload.
-- Additive only. Direct table writes are removed in a later migration, after the
-- app that calls this function is live.

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.upsert_trip_workflow_event(
  p_trip_id uuid,
  p_org_id uuid,
  p_event_type text,
  p_idempotency_key text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_prefix text;
  v_row public.trip_workflow_events%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_trip_id IS NULL OR p_org_id IS NULL OR p_event_type IS NULL
     OR p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  IF p_event_type NOT IN (
    'pod.debit_control_draft',
    'pod.debit_control_validated',
    'pod.debit_control_charges_changed',
    'pod.debit_control_revalidate',
    'pod.hard_copy_not_found',
    'pod.settlement_released'
  ) THEN
    RAISE EXCEPTION 'event_type_not_upsertable: %', p_event_type USING ERRCODE = '22023';
  END IF;

  v_prefix := p_trip_id::text || ':' || p_event_type;
  IF p_idempotency_key <> v_prefix AND left(p_idempotency_key, length(v_prefix) + 1) <> v_prefix || ':' THEN
    RAISE EXCEPTION 'invalid_idempotency_key' USING ERRCODE = '22023';
  END IF;

  IF NOT (p_org_id = ANY (public.auth_staff_org_ids()))
     OR NOT private.org_is_trip_party(p_org_id, p_trip_id) THEN
    RAISE EXCEPTION 'unauthorized: caller must be staff of an organization that is a party to this trip'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.trip_workflow_events AS e
    (trip_id, org_id, actor_id, event_type, payload, idempotency_key)
  VALUES
    (p_trip_id, p_org_id, v_uid, p_event_type, COALESCE(p_payload, '{}'::jsonb), p_idempotency_key)
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL
  DO UPDATE SET
    payload = EXCLUDED.payload,
    actor_id = EXCLUDED.actor_id
  WHERE e.trip_id = EXCLUDED.trip_id
    AND e.org_id = EXCLUDED.org_id
    AND e.event_type = EXCLUDED.event_type
  RETURNING e.* INTO v_row;

  IF v_row.id IS NULL THEN
    -- The key exists but belongs to another org / trip / event type.
    RAISE EXCEPTION 'workflow_event_owned_elsewhere' USING ERRCODE = '42501';
  END IF;

  RETURN to_jsonb(v_row);
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_trip_workflow_event(uuid, uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_trip_workflow_event(uuid, uuid, text, text, jsonb) TO authenticated;
