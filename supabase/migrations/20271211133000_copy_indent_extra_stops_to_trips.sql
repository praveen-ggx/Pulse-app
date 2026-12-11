-- Copy indent extra stops to trips automatically on trip insert, and backfill
-- existing indent-created trips that are missing their route_extra_stops rows.
--
-- Why:
--   SQL award/conversion RPCs (award_indent_to_trip, batch_award_indents_to_trips,
--   create_trip_from_assigned_indent, create_trip_from_direct_quote,
--   award_market_bid) insert into public.trips without copying route_extra_stops.
--   Moving the copy into an AFTER INSERT trigger on public.trips makes every
--   trip-creation path preserve stops, runs under SECURITY DEFINER so supplier-org
--   trips can read the shipper's indent stops under RLS, and fails the trip insert
--   if the stop copy fails.
--
-- Price freeze:
--   Trip freight already includes stop charges; stop rows are only the breakdown.
--   Both the trigger and the backfill turn on a transaction-local GUC
--   (app.copying_indent_stops = 'on'), copy the stops, then immediately turn it
--   back off ('off') so later stop edits in the same transaction still recalculate
--   normally. sync_per_mt_trip_client_price_from_stops() skips while the GUC is on.

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.sync_per_mt_trip_client_price_from_stops()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO public
AS $$
DECLARE
  v_trip_id uuid;
  v_indent_id uuid;
BEGIN
  IF current_setting('app.copying_indent_stops', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_trip_id := COALESCE(NEW.trip_id, OLD.trip_id);
  v_indent_id := COALESCE(NEW.indent_id, OLD.indent_id);

  IF v_trip_id IS NOT NULL THEN
    UPDATE public.trips AS t
    SET client_price = ROUND(t.sale_unit_rate * t.load_tons, 2)
      + public.trip_extra_stop_client_charge(t.id, t.indent_id)
    WHERE t.id = v_trip_id
      AND t.sale_rate_basis = $per_mt$per_mt$per_mt$
      AND COALESCE(t.sale_unit_rate, 0) > 0
      AND COALESCE(t.load_tons, 0) > 0
      AND NOT EXISTS (
        SELECT 1
        FROM public.indents AS i
        WHERE i.id = t.indent_id
          AND i.execution_plan_id IS NOT NULL
      );
  ELSIF v_indent_id IS NOT NULL THEN
    UPDATE public.trips AS t
    SET client_price = ROUND(t.sale_unit_rate * t.load_tons, 2)
      + public.trip_extra_stop_client_charge(t.id, t.indent_id)
    WHERE t.indent_id = v_indent_id
      AND t.sale_rate_basis = $per_mt$per_mt$per_mt$
      AND COALESCE(t.sale_unit_rate, 0) > 0
      AND COALESCE(t.load_tons, 0) > 0
      AND NOT EXISTS (
        SELECT 1
        FROM public.route_extra_stops AS s
        WHERE s.trip_id = t.id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.indents AS i
        WHERE i.id = t.indent_id
          AND i.execution_plan_id IS NOT NULL
      );
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.sync_per_mt_trip_client_price_from_stops() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_per_mt_trip_client_price_from_stops() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trips_copy_indent_extra_stops()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
BEGIN
  IF NEW.indent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.route_extra_stops existing
    WHERE existing.trip_id = NEW.id
  ) THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.route_extra_stops src
    WHERE src.indent_id = NEW.indent_id
  ) THEN
    RETURN NEW;
  END IF;

  PERFORM set_config('app.copying_indent_stops', 'on', true);

  INSERT INTO public.route_extra_stops (
    organization_id,
    indent_id,
    trip_id,
    sequence,
    stop_type,
    location,
    latitude,
    longitude,
    client_charge,
    supplier_charge,
    created_by
  )
  SELECT
    NEW.organization_id,
    NULL,
    NEW.id,
    s.sequence,
    s.stop_type,
    s.location,
    s.latitude,
    s.longitude,
    CASE WHEN s.organization_id = NEW.organization_id THEN s.client_charge ELSE s.supplier_charge END,
    CASE WHEN s.organization_id = NEW.organization_id THEN s.supplier_charge ELSE 0 END,
    COALESCE(NEW.created_by_user_id, s.created_by)
  FROM public.route_extra_stops s
  WHERE s.indent_id = NEW.indent_id
    AND NOT EXISTS (
      SELECT 1
      FROM public.route_extra_stops existing
      WHERE existing.trip_id = NEW.id
    )
  ORDER BY s.sequence;

  PERFORM set_config('app.copying_indent_stops', 'off', true);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trips_copy_indent_extra_stops() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.trips_copy_indent_extra_stops() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_trips_copy_indent_extra_stops ON public.trips;
CREATE TRIGGER trg_trips_copy_indent_extra_stops
  AFTER INSERT ON public.trips
  FOR EACH ROW
  WHEN (NEW.indent_id IS NOT NULL)
  EXECUTE FUNCTION public.trips_copy_indent_extra_stops();

-- Idempotent backfill for existing indent-created trips missing route_extra_stops.
-- Includes invoiced/ledgered trips (no money changes; before/after snapshot enforces 0 diff).
DO $$
DECLARE
  v_before jsonb;
  v_diff_count integer;
BEGIN
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'trip_id', t.id,
        'client_price', t.client_price,
        'supplier_rate', t.supplier_rate,
        'supplier_target', i.supplier_target
      )
      ORDER BY t.id
    ),
    '[]'::jsonb
  )
  INTO v_before
  FROM public.trips t
  JOIN public.indents i ON i.id = t.indent_id
  WHERE t.indent_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.route_extra_stops s
      WHERE s.indent_id = t.indent_id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.route_extra_stops existing
      WHERE existing.trip_id = t.id
    );

  PERFORM set_config('app.copying_indent_stops', 'on', true);

  INSERT INTO public.route_extra_stops (
    organization_id,
    indent_id,
    trip_id,
    sequence,
    stop_type,
    location,
    latitude,
    longitude,
    client_charge,
    supplier_charge,
    created_by
  )
  SELECT
    t.organization_id,
    NULL,
    t.id,
    s.sequence,
    s.stop_type,
    s.location,
    s.latitude,
    s.longitude,
    CASE WHEN s.organization_id = t.organization_id THEN s.client_charge ELSE s.supplier_charge END,
    CASE WHEN s.organization_id = t.organization_id THEN s.supplier_charge ELSE 0 END,
    COALESCE(t.created_by_user_id, s.created_by)
  FROM public.trips t
  JOIN public.route_extra_stops s ON s.indent_id = t.indent_id
  WHERE t.indent_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.route_extra_stops existing
      WHERE existing.trip_id = t.id
    )
  ORDER BY t.id, s.sequence;

  PERFORM set_config('app.copying_indent_stops', 'off', true);

  SELECT COUNT(*)
  INTO v_diff_count
  FROM jsonb_to_recordset(v_before) AS b(
    trip_id uuid,
    client_price numeric,
    supplier_rate numeric,
    supplier_target numeric
  )
  JOIN public.trips t ON t.id = b.trip_id
  JOIN public.indents i ON i.id = t.indent_id
  WHERE t.client_price IS DISTINCT FROM b.client_price
     OR t.supplier_rate IS DISTINCT FROM b.supplier_rate
     OR i.supplier_target IS DISTINCT FROM b.supplier_target;

  IF v_diff_count > 0 THEN
    RAISE EXCEPTION 'Backfill of route_extra_stops moved prices on % trip(s); aborting.', v_diff_count;
  END IF;
END;
$$;
