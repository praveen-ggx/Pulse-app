-- Busy checks: only block when the driver is actually working a trip.
-- Parked open statuses (assigned / draft / pending / confirmed) must not lock
-- Change Driver / assign-by-phone. Aligns with client isTripActivelyWorking().

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.driver_has_other_active_trip(
  p_driver_id uuid,
  p_current_trip_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.trips t
    WHERE t.driver_id = p_driver_id
      AND (p_current_trip_id IS NULL OR t.id <> p_current_trip_id)
      AND t.deleted_at IS NULL
      AND t.updated_at >= (now() - interval '14 days')
      AND lower(trim(coalesce(t.status::text, ''))) NOT IN ('completed', 'cancelled', 'done', 'delivered')
      AND (
        t.started_at IS NOT NULL
        OR lower(trim(coalesce(t.status::text, ''))) IN (
          'in_progress', 'in_transit', 'intransit', 'transit', 'picked_up', 'pickup',
          'at_pickup', 'at_drop', 'loading', 'unloading', 'dispatched', 'on_route',
          'going_to_pickup', 'moving', 'started', 'pod_pending', 'arrived', 'at_destination'
        )
      )
  );
$$;

COMMENT ON FUNCTION public.driver_has_other_active_trip(uuid, uuid) IS
  'True when driver has another fresh trip that is actually in progress (not merely assigned/draft).';

CREATE OR REPLACE FUNCTION public.driver_phone_has_other_active_trip(
  p_driver_id uuid,
  p_current_trip_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.trips t
    JOIN public.drivers d ON d.id = t.driver_id
    WHERE (p_current_trip_id IS NULL OR t.id <> p_current_trip_id)
      AND t.deleted_at IS NULL
      AND t.updated_at >= (now() - interval '14 days')
      AND lower(trim(coalesce(t.status::text, ''))) NOT IN ('completed', 'cancelled', 'done', 'delivered')
      AND (
        t.started_at IS NOT NULL
        OR lower(trim(coalesce(t.status::text, ''))) IN (
          'in_progress', 'in_transit', 'intransit', 'transit', 'picked_up', 'pickup',
          'at_pickup', 'at_drop', 'loading', 'unloading', 'dispatched', 'on_route',
          'going_to_pickup', 'moving', 'started', 'pod_pending', 'arrived', 'at_destination'
        )
      )
      AND right(regexp_replace(coalesce(d.phone, ''), '\D', '', 'g'), 10) <> ''
      AND right(regexp_replace(coalesce(d.phone, ''), '\D', '', 'g'), 10) = (
        SELECT right(regexp_replace(coalesce(d_self.phone, ''), '\D', '', 'g'), 10)
        FROM public.drivers d_self
        WHERE d_self.id = p_driver_id
      )
  );
$$;

COMMENT ON FUNCTION public.driver_phone_has_other_active_trip(uuid, uuid) IS
  'True when any same last-10 phone has another fresh in-progress trip (not merely assigned/draft).';

CREATE OR REPLACE FUNCTION public.get_driver_phone_active_trip(
  p_phone text,
  p_exclude_trip_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_last10 text;
  v_trip_id uuid;
  v_trip_number text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('is_busy', false);
  END IF;

  v_last10 := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
  IF length(v_last10) < 10 THEN
    RETURN jsonb_build_object('is_busy', false);
  END IF;

  SELECT t.id, coalesce(nullif(trim((to_jsonb(t) ->> 'display_trip_id')), ''), t.trip_number)
  INTO v_trip_id, v_trip_number
  FROM public.trips t
  JOIN public.drivers d ON d.id = t.driver_id
  WHERE (p_exclude_trip_id IS NULL OR t.id <> p_exclude_trip_id)
    AND t.deleted_at IS NULL
    AND t.updated_at >= (now() - interval '14 days')
    AND right(regexp_replace(coalesce(d.phone, ''), '\D', '', 'g'), 10) = v_last10
    AND lower(trim(coalesce(t.status::text, ''))) NOT IN ('completed', 'cancelled', 'done', 'delivered')
    AND (
      t.started_at IS NOT NULL
      OR lower(trim(coalesce(t.status::text, ''))) IN (
        'in_progress', 'in_transit', 'intransit', 'transit', 'picked_up', 'pickup',
        'at_pickup', 'at_drop', 'loading', 'unloading', 'dispatched', 'on_route',
        'going_to_pickup', 'moving', 'started', 'pod_pending', 'arrived', 'at_destination'
      )
    )
  ORDER BY t.updated_at DESC
  LIMIT 1;

  IF v_trip_id IS NULL THEN
    RETURN jsonb_build_object('is_busy', false);
  END IF;

  RETURN jsonb_build_object(
    'is_busy', true,
    'trip_id', v_trip_id,
    'trip_label', coalesce(v_trip_number, 'another active trip')
  );
END;
$$;

COMMENT ON FUNCTION public.get_driver_phone_active_trip(text, uuid) IS
  'Phone busy check: only in-progress/started trips. Parked assigned/draft do not block.';

REVOKE ALL ON FUNCTION public.get_driver_phone_active_trip(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_driver_phone_active_trip(text, uuid) TO authenticated;
