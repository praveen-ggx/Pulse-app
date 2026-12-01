-- Re-asserts two functions after release set prod-2026-12-01 so the release
-- does not roll them back to older definitions. Both bodies are copied
-- verbatim from what is live today (prod for standing_lane_key, preprod for
-- hub_tile_match); preprod already has both, so there this is a no-op.
--
-- standing_lane_key: 20271114173800 / 20271114174600 redefine it without
--   SET search_path; prod already has the hardened body from
--   20271114185200_indent_lane_index_without_revoked_pool_key.
-- hub_tile_match: 20271118143000 creates it with Unassigned counting
--   cancelled trips; 20271124132234_hub_unassigned_excludes_cancelled
--   (Vasanth's decision, Nov 2026) excludes them.
--
-- CREATE OR REPLACE keeps the grants set by the earlier migrations in the set.

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.standing_lane_key(p_pickup text, p_drop text, p_vehicle_type text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN k.pickup = '' OR k.drop = '' OR k.vehicle = '' THEN NULL
    ELSE k.pickup || '|' || k.drop || '|' || k.vehicle
  END
  FROM (
    SELECT
      pg_catalog.lower(pg_catalog.btrim(
        coalesce(p_pickup, ''),
        E' \t\n\u000B\f\r\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'
      )) AS pickup,
      pg_catalog.lower(pg_catalog.btrim(
        coalesce(p_drop, ''),
        E' \t\n\u000B\f\r\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'
      )) AS drop,
      pg_catalog.lower(pg_catalog.btrim(
        coalesce(p_vehicle_type, ''),
        E' \t\n\u000B\f\r\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'
      )) AS vehicle
  ) k;
$function$;

CREATE OR REPLACE FUNCTION public.hub_tile_match(p_status text, p_has_driver boolean, p_tile text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public'
AS $function$
  SELECT CASE coalesce(p_tile, 'all')
    WHEN 'all' THEN true
    WHEN 'active' THEN lower(coalesce(p_status, '')) NOT IN ('completed', 'delivered', 'done', 'cancelled')
    WHEN 'history' THEN lower(coalesce(p_status, '')) IN ('completed', 'delivered', 'done')
    WHEN 'cancelled' THEN lower(coalesce(p_status, '')) = 'cancelled'
    WHEN 'closed' THEN lower(coalesce(p_status, '')) IN ('completed', 'delivered', 'done', 'cancelled')
    WHEN 'unassigned' THEN lower(coalesce(p_status, '')) NOT IN ('completed', 'delivered', 'done', 'cancelled')
      AND (
        NOT coalesce(p_has_driver, false)
        OR lower(coalesce(p_status, '')) = 'draft'
      )
    WHEN 'assigned' THEN coalesce(p_has_driver, false)
      AND lower(coalesce(p_status, '')) = 'assigned'
    WHEN 'loading' THEN coalesce(p_has_driver, false)
      AND lower(coalesce(p_status, '')) IN ('picked_up', 'pickup', 'in_progress')
    WHEN 'in_transit' THEN coalesce(p_has_driver, false)
      AND lower(coalesce(p_status, '')) IN ('in_transit', 'dispatched', 'transit')
    WHEN 'unloading' THEN coalesce(p_has_driver, false)
      AND lower(coalesce(p_status, '')) IN ('unloading', 'arrived', 'at_destination', 'at_drop')
    ELSE false
  END;
$function$;
