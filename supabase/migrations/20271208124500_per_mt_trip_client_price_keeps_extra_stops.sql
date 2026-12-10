-- Permanent Per MT client total: sale_unit_rate x load_tons, plus the
-- lump-sum extra-stop client charges. The stop rows are the breakdown.
-- Indent save already folds them into indents.client_price. The trip
-- snapshot was replacing that total with the bare product, on create and
-- again whenever the tonnes or the unit rate changed.
--
-- Trip stop rows win once they exist (the trip's own breakdown). Until
-- then the indent's stop charges are used. A create that already included
-- the charges in client_price, before the stop rows are written, keeps
-- that difference. Later stop inserts, edits, and deletes recompute the
-- same total. Per trip totals are not recomputed. A Commerce plan trip
-- stays at 0. Supplier rate is not touched.
--
-- Existing Per MT trips are repaired only when client_price is still
-- exactly the stripped product.

SET LOCAL lock_timeout = 5000;

CREATE OR REPLACE FUNCTION public.trip_extra_stop_client_charge(
  p_trip_id uuid,
  p_indent_id uuid
)
RETURNS numeric
LANGUAGE sql
STABLE
SET search_path TO public
AS $$
  SELECT CASE
    WHEN p_trip_id IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.route_extra_stops s
      WHERE s.trip_id = p_trip_id
    ) THEN (
      SELECT COALESCE(SUM(s.client_charge), 0)
      FROM public.route_extra_stops s
      WHERE s.trip_id = p_trip_id
    )
    WHEN p_indent_id IS NOT NULL THEN (
      SELECT COALESCE(SUM(s.client_charge), 0)
      FROM public.route_extra_stops s
      WHERE s.indent_id = p_indent_id
    )
    ELSE 0
  END;
$$;

REVOKE ALL ON FUNCTION public.trip_extra_stop_client_charge(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.trip_extra_stop_client_charge(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trips_apply_sale_rate_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO public
AS $$
DECLARE
  v_indent public.indents%ROWTYPE;
  v_product numeric;
  v_stop_client numeric;
BEGIN
  IF NEW.indent_id IS NOT NULL THEN
    SELECT * INTO v_indent FROM public.indents WHERE id = NEW.indent_id;
  END IF;

  IF TG_OP = $insert$INSERT$insert$ AND NEW.indent_id IS NOT NULL AND v_indent.id IS NOT NULL THEN
    NEW.client_id := COALESCE(NEW.client_id, v_indent.client_id);
    NEW.lane_id := COALESCE(NEW.lane_id, v_indent.lane_id);
    NEW.sale_rate_basis := COALESCE(NEW.sale_rate_basis, v_indent.sale_rate_basis);
    NEW.sale_unit_rate := COALESCE(NEW.sale_unit_rate, v_indent.sale_unit_rate);
    -- Every indent-created trip. Null tonnes, or tonnes that are only the
    -- old numeric(10,2) rounding of this indent, become kilograms / 1000.
    -- A different loaded weight supplied at creation is kept.
    IF COALESCE(v_indent.weight, 0) > 0
       AND (
         NEW.load_tons IS NULL
         OR (
           NEW.load_tons = round(v_indent.weight / 1000.0, 2)
           AND NEW.load_tons IS DISTINCT FROM (v_indent.weight / 1000.0)
         )
       )
    THEN
      NEW.load_tons := v_indent.weight / 1000.0;
    END IF;
  END IF;

  IF NEW.sale_rate_basis = $per_mt$per_mt$per_mt$
     AND COALESCE(NEW.sale_unit_rate, 0) > 0
     AND COALESCE(NEW.load_tons, 0) > 0
     AND (
       TG_OP = $insert$INSERT$insert$
       OR OLD.load_tons IS DISTINCT FROM NEW.load_tons
       OR OLD.sale_unit_rate IS DISTINCT FROM NEW.sale_unit_rate
       OR OLD.sale_rate_basis IS DISTINCT FROM NEW.sale_rate_basis
     )
  THEN
    v_product := ROUND(NEW.sale_unit_rate * NEW.load_tons, 2);
    v_stop_client := public.trip_extra_stop_client_charge(NEW.id, NEW.indent_id);
    -- Stop rows are written after the trip insert. The amount already
    -- folded into client_price is that same lump sum.
    IF TG_OP = $insert$INSERT$insert$
       AND v_stop_client = 0
       AND COALESCE(NEW.client_price, 0) > v_product
    THEN
      v_stop_client := NEW.client_price - v_product;
    END IF;
    NEW.client_price := v_product + v_stop_client;
  END IF;

  IF NEW.indent_id IS NOT NULL AND v_indent.execution_plan_id IS NOT NULL THEN
    NEW.client_price := 0;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_per_mt_trip_client_price_from_stops()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO public
AS $$
DECLARE
  v_trip_id uuid;
  v_indent_id uuid;
BEGIN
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

DROP TRIGGER IF EXISTS trg_route_extra_stops_sync_per_mt_client_price ON public.route_extra_stops;
CREATE TRIGGER trg_route_extra_stops_sync_per_mt_client_price
  AFTER INSERT OR UPDATE OR DELETE ON public.route_extra_stops
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_per_mt_trip_client_price_from_stops();

UPDATE public.trips AS t
SET client_price = ROUND(t.sale_unit_rate * t.load_tons, 2)
  + public.trip_extra_stop_client_charge(t.id, t.indent_id)
WHERE t.sale_rate_basis = $per_mt$per_mt$per_mt$
  AND COALESCE(t.sale_unit_rate, 0) > 0
  AND COALESCE(t.load_tons, 0) > 0
  AND public.trip_extra_stop_client_charge(t.id, t.indent_id) > 0
  AND t.client_price = ROUND(t.sale_unit_rate * t.load_tons, 2)
  AND NOT EXISTS (
    SELECT 1
    FROM public.indents AS i
    WHERE i.id = t.indent_id
      AND i.execution_plan_id IS NOT NULL
  );
