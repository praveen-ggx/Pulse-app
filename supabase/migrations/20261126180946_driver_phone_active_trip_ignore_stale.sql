-- Ignore soft-deleted and stale (no write in 14d) non-terminal trips in busy checks.
-- Zombie rows like TRP023 (in_transit, untouched for months) must not permanently
-- block Change Driver / assign-by-phone.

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
  );
$$;

COMMENT ON FUNCTION public.driver_has_other_active_trip(uuid, uuid) IS
  'True when driver has another non-terminal, non-deleted trip updated within 14 days.';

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
      AND right(regexp_replace(coalesce(d.phone, ''), '\D', '', 'g'), 10) <> ''
      AND right(regexp_replace(coalesce(d.phone, ''), '\D', '', 'g'), 10) = (
        SELECT right(regexp_replace(coalesce(d_self.phone, ''), '\D', '', 'g'), 10)
        FROM public.drivers d_self
        WHERE d_self.id = p_driver_id
      )
  );
$$;

COMMENT ON FUNCTION public.driver_phone_has_other_active_trip(uuid, uuid) IS
  'True when any driver row with the same last-10 phone has another fresh non-terminal trip.';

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
  'Phone busy check for aggregate assign; ignores soft-deleted and stale (>14d) open trips.';

REVOKE ALL ON FUNCTION public.get_driver_phone_active_trip(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_driver_phone_active_trip(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.release_stale_driver_phone_row(p_last10 text, p_requesting_org_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.drivers d
  SET left_at = now(), updated_at = now()
  WHERE d.phone_normalised = p_last10
    AND d.user_id IS NULL
    AND d.left_at IS NULL
    AND d.organization_id IS DISTINCT FROM p_requesting_org_id
    AND NOT EXISTS (
      SELECT 1 FROM public.trips t
      WHERE t.driver_id = d.id
        AND t.deleted_at IS NULL
        AND t.updated_at >= (now() - interval '14 days')
        AND lower(trim(coalesce(t.status::text, ''))) NOT IN ('completed', 'cancelled', 'done', 'delivered')
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.driver_invites i
      WHERE i.driver_id = d.id AND i.status = 'pending' AND i.expires_at > now()
    );
$$;

REVOKE ALL ON FUNCTION public.release_stale_driver_phone_row(text, uuid) FROM PUBLIC, anon, authenticated;


CREATE OR REPLACE FUNCTION public.assign_aggregate_trip_driver(p_trip_id uuid, p_driver_org_id uuid, p_driver_phone text, p_vehicle_display_number text DEFAULT NULL::text, p_vehicle_id uuid DEFAULT NULL::uuid, p_driver_name text DEFAULT NULL::text, p_execution_type text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_trip       public.trips%ROWTYPE;
  v_driver     public.drivers%ROWTYPE;
  v_phone_norm text;
  v_last10     text;
  v_driver_name text;
  v_profile_id uuid;
  v_profile_match_count int;
  v_status     text;
  v_name_arg   text;
  v_execution_type_arg text;
BEGIN
  v_name_arg := nullif(trim(coalesce(p_driver_name, '')), '');
  v_execution_type_arg := nullif(upper(trim(coalesce(p_execution_type, ''))), '');
  IF v_execution_type_arg IS NOT NULL AND v_execution_type_arg NOT IN ('ASSET', 'AGGREGATE') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid execution_type -- must be ASSET or AGGREGATE');
  END IF;
  v_phone_norm := trim(regexp_replace(coalesce(p_driver_phone, ''), '\s+', '', 'g'));
  IF length(v_phone_norm) < 10 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Phone required (at least 10 digits)');
  END IF;
  v_last10 := regexp_replace(v_phone_norm, '\D', '', 'g');
  IF length(v_last10) >= 10 THEN
    v_last10 := right(v_last10, 10);
  ELSE
    v_last10 := v_phone_norm;
  END IF;
  SELECT * INTO v_trip FROM public.trips WHERE id = p_trip_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Trip not found');
  END IF;
  IF lower(trim(coalesce(v_trip.status::text, ''))) IN ('completed', 'delivered', 'done')
     OR v_trip.completed_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Cannot change driver or vehicle after the trip is completed.'
    );
  END IF;
  IF NOT (
    public.is_org_staff(v_trip.organization_id)
    OR EXISTS (
      SELECT 1 FROM public.suppliers s
      WHERE s.id = v_trip.supplier_id
        AND s.linked_organization_id IS NOT NULL
        AND public.is_org_staff(s.linked_organization_id)
    )
    OR public.is_org_staff(p_driver_org_id)
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Not authorized to assign this trip');
  END IF;
  IF p_vehicle_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.trips t
      WHERE t.vehicle_id = p_vehicle_id
        AND t.id <> p_trip_id
        AND t.deleted_at IS NULL
        AND t.updated_at >= (now() - interval '14 days')
        AND lower(trim(coalesce(t.status::text, ''))) NOT IN (
          'completed', 'cancelled', 'done', 'delivered'
        )
    ) THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error',
        'Vehicle is already assigned to another active trip. Complete or unassign that trip first.'
      );
    END IF;
  END IF;
  SELECT * INTO v_driver
  FROM public.drivers
  WHERE organization_id = p_driver_org_id
    AND (
      phone = v_phone_norm
      OR right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) = v_last10
    )
  ORDER BY CASE WHEN phone = v_phone_norm THEN 0 ELSE 1 END
  LIMIT 1;
  IF NOT FOUND THEN
    -- idx_drivers_phone_normalised has no org scope -- serialize on the
    -- phone number globally, via the SAME lock namespace every other
    -- driver-by-phone creation path uses.
    PERFORM public.lock_driver_phone(v_last10);

    -- Re-check this org after acquiring the lock, in case a concurrent call
    -- for the SAME org just inserted a matching row.
    SELECT * INTO v_driver
    FROM public.drivers
    WHERE organization_id = p_driver_org_id
      AND (
        phone = v_phone_norm
        OR right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) = v_last10
      )
    ORDER BY CASE WHEN phone = v_phone_norm THEN 0 ELSE 1 END
    LIMIT 1;

    IF NOT FOUND THEN
      SELECT count(*) INTO v_profile_match_count
      FROM public.profiles p
      WHERE coalesce(p.role, '') = 'driver'
        AND p.phone IS NOT NULL
        AND length(regexp_replace(p.phone, '\D', '', 'g')) >= 10
        AND right(regexp_replace(p.phone, '\D', '', 'g'), 10) = v_last10;
      IF v_profile_match_count = 1 THEN
        SELECT p.id, nullif(trim(coalesce(p.full_name, '')), '')
          INTO v_profile_id, v_driver_name
        FROM public.profiles p
        WHERE coalesce(p.role, '') = 'driver'
          AND p.phone IS NOT NULL
          AND length(regexp_replace(p.phone, '\D', '', 'g')) >= 10
          AND right(regexp_replace(p.phone, '\D', '', 'g'), 10) = v_last10;
      ELSE
        v_profile_id := NULL;
        v_driver_name := NULL;
      END IF;
      v_driver_name := coalesce(v_name_arg, nullif(trim(coalesce(v_driver_name, '')), ''), 'Driver');

      IF v_profile_id IS NULL THEN
        -- Release a stale other-org unclaimed row first; block only if it is live.
        PERFORM public.release_stale_driver_phone_row(v_last10, p_driver_org_id);
        IF EXISTS (
          SELECT 1 FROM public.drivers d
          WHERE d.phone_normalised = v_last10
            AND d.user_id IS NULL
            AND d.left_at IS NULL
        ) THEN
          RETURN jsonb_build_object(
            'ok', false,
            'error', 'This phone number already has a pending driver entry in another organization. Ask that organization to link or remove it before assigning here.'
          );
        END IF;
      END IF;

      INSERT INTO public.drivers (
        organization_id, name, phone, user_id, status, tracking_only,
        relationship_origin, relationship_status
      )
      VALUES (
        p_driver_org_id, v_driver_name, v_phone_norm, v_profile_id, 'offline', true,
        'phone_assignment', 'independent'
      )
      ON CONFLICT (phone_normalised) WHERE (phone_normalised IS NOT NULL AND user_id IS NULL AND left_at IS NULL)
      DO NOTHING
      RETURNING * INTO v_driver;

      IF v_driver.id IS NULL THEN
        SELECT * INTO v_driver
        FROM public.drivers
        WHERE organization_id = p_driver_org_id
          AND (
            phone = v_phone_norm
            OR right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) = v_last10
          )
        LIMIT 1;
        IF NOT FOUND THEN
          RETURN jsonb_build_object(
            'ok', false,
            'error', 'This phone number already has a pending driver entry in another organization. Ask that organization to link or remove it before assigning here.'
          );
        END IF;
      END IF;
    END IF;
  ELSIF v_name_arg IS NOT NULL
        AND (
          v_driver.tracking_only IS TRUE
          OR coalesce(trim(v_driver.name), '') IN ('', 'Driver', '—')
        )
        AND coalesce(trim(v_driver.name), '') IS DISTINCT FROM v_name_arg THEN
    UPDATE public.drivers
    SET name = v_name_arg, updated_at = now()
    WHERE id = v_driver.id
    RETURNING * INTO v_driver;
  END IF;
  IF public.driver_has_other_active_trip(v_driver.id, p_trip_id)
     OR public.driver_phone_has_other_active_trip(v_driver.id, p_trip_id) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error',
      'Driver is already assigned to another active trip. Complete or unassign that trip first.'
    );
  END IF;
  v_status := lower(trim(coalesce(v_trip.status::text, '')));
  UPDATE public.trips
  SET
    driver_id = v_driver.id,
    vehicle_id = CASE
      WHEN p_vehicle_id IS NOT NULL THEN p_vehicle_id
      ELSE vehicle_id
    END,
    vehicle_display_number = CASE
      WHEN p_vehicle_id IS NOT NULL THEN NULL
      WHEN p_vehicle_display_number IS NOT NULL AND trim(p_vehicle_display_number) <> '' THEN trim(p_vehicle_display_number)
      ELSE vehicle_display_number
    END,
    execution_type = CASE
      WHEN v_execution_type_arg IS NOT NULL AND execution_type IS NULL THEN v_execution_type_arg
      ELSE execution_type
    END,
    status = CASE
      WHEN v_trip.started_at IS NOT NULL THEN v_trip.status
      WHEN v_trip.completed_at IS NOT NULL THEN v_trip.status
      WHEN v_status IN (
        'in_transit', 'in_progress', 'intransit', 'transit', 'picked_up', 'pickup',
        'at_pickup', 'at_drop', 'loading', 'unloading', 'dispatched', 'on_route',
        'going_to_pickup', 'moving', 'started', 's_in', 's_out', 'd_in', 'd_out',
        'pod_pending', 'arrived', 'at_destination'
      ) THEN v_trip.status
      WHEN v_status IN ('pending', 'assigned', 'draft', 'confirmed') OR v_status = '' THEN 'assigned'
      ELSE v_trip.status
    END,
    updated_at = now()
  WHERE id = p_trip_id;
  IF v_driver.user_id IS NULL THEN
    PERFORM public.generate_trip_otp(p_trip_id, 15);
  END IF;
  SELECT * INTO v_trip FROM public.trips WHERE id = p_trip_id;
  RETURN jsonb_build_object(
    'ok', true,
    'trip', to_jsonb(v_trip),
    'driver_id', v_driver.id,
    'driver_linked', v_driver.user_id IS NOT NULL
  );
END;
$function$;
