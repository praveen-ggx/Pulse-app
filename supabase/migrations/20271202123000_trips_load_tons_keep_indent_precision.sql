-- trips.load_tons was numeric(10,2). Indent weight is kilograms
-- (numeric(12,2)), so 30.116 MT is stored as 30116 kg and 30116 / 1000
-- is exactly 30.116. Assigning that into numeric(10,2) rounded it to
-- 30.12, and trips_apply_sale_rate_snapshot then saved
-- client_price as sale_unit_rate x 30.12 (2520 x 30.12 = 75902.40
-- instead of 2520 x 30.116 = 75892.32).
--
-- Keep every digit of kilograms / 1000. Paise rounding of the rupee
-- product stays, because client_price is numeric(12,2). A later loaded
-- weight that is not the old 2-decimal rounding of the indent is left
-- as entered.

SET LOCAL lock_timeout = 5000;

-- Postgres refuses ALTER TYPE while a trigger's UPDATE OF list names the
-- column (0A000: trigger trips_apply_sale_rate_snapshot depends on load_tons).
-- Drop that dependency, change the type, then create the same trigger again.
DROP TRIGGER IF EXISTS trips_apply_sale_rate_snapshot ON public.trips;

DO $widen_load_tons$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = $schema$public$schema$
      AND table_name = $table$trips$table$
      AND column_name = $column$load_tons$column$
      AND numeric_scale IS NOT NULL
  ) THEN
    ALTER TABLE public.trips ALTER COLUMN load_tons TYPE numeric;
  END IF;
END
$widen_load_tons$;

COMMENT ON COLUMN public.trips.load_tons IS
  $load_tons_comment$Load weight in metric tonnes. Indent kilograms / 1000 with no scale rounding. Per-MT client_price is sale_unit_rate times this value, then rounded to paise.$load_tons_comment$;

CREATE OR REPLACE FUNCTION public.trips_apply_sale_rate_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO public
AS $$
DECLARE
  v_indent public.indents%ROWTYPE;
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
    NEW.client_price := ROUND(NEW.sale_unit_rate * NEW.load_tons, 2);
  END IF;

  IF NEW.indent_id IS NOT NULL AND v_indent.execution_plan_id IS NOT NULL THEN
    NEW.client_price := 0;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trips_apply_sale_rate_snapshot
  BEFORE INSERT OR UPDATE OF load_tons, sale_unit_rate, sale_rate_basis, indent_id
  ON public.trips
  FOR EACH ROW
  EXECUTE FUNCTION public.trips_apply_sale_rate_snapshot();

-- Rows whose tons are only the old 2-decimal rounding of the linked indent.
-- The sale-rate trigger then recalculates per-MT client_price from the
-- restored tonnes. A different loaded weight is not rewritten.
UPDATE public.trips AS t
SET load_tons = i.weight / 1000.0
FROM public.indents AS i
WHERE t.indent_id = i.id
  AND i.execution_plan_id IS NULL
  AND i.weight IS NOT NULL
  AND i.weight > 0
  AND t.load_tons IS NOT NULL
  AND t.load_tons = round(i.weight / 1000.0, 2)
  AND t.load_tons IS DISTINCT FROM (i.weight / 1000.0);
