#!/usr/bin/env python3
"""Generate a read-only equivalence check for the membership policy rewrite.

For every rewritten policy and every probe user, counts rows where the current
expression and the rewritten expression disagree. The new helpers are inlined
as their exact bodies, so nothing has to be created first. Run inside
BEGIN READ ONLY; the DO block reports by raising an exception (always), so the
transaction cannot commit anything.
"""
import json
import re
import sys


CALL = re.compile(
    r"(?<![A-Za-z0-9_.])(?:public\.)?is_org_(staff|member)\(\s*"
    r"((?:[A-Za-z_][A-Za-z0-9_]*\.)?[A-Za-z_][A-Za-z0-9_]*)\s*\)"
)
BODY = {
    "staff": "(SELECT coalesce(array_agg(om_eq.organization_id), '{}'::uuid[]) FROM public.organization_members om_eq "
             "WHERE om_eq.user_id = (SELECT auth.uid()) AND om_eq.status = 'active' "
             "AND om_eq.role = ANY (ARRAY['owner','admin','member','dispatcher','finance']))",
    "member": "(SELECT coalesce(array_agg(om_eq.organization_id), '{}'::uuid[]) FROM public.organization_members om_eq "
              "WHERE om_eq.user_id = (SELECT auth.uid()) AND om_eq.status = 'active')",
}


def inline(expr):
    return CALL.sub(lambda m: f"COALESCE(({m.group(2)} = ANY ({BODY[m.group(1)]}::uuid[])), false)", expr)


def dq(s):
    return "$q$" + s + "$q$"


rows = json.load(open(sys.argv[1]))
rows = rows if isinstance(rows, list) else rows.get("rows", rows)
checks = []
for r in rows:
    if r["nspname"] != "public":
        continue
    for kind in ("qual", "wchk"):
        e = r[kind]
        if e is None or not CALL.search(e):
            continue
        checks.append(f"    ({dq(r['relname'])}, {dq(r['polname'] + ':' + kind)}, {dq(e)}, {dq(inline(e))})")

print("""begin read only;
set local statement_timeout = '600s';
set local lock_timeout = '2s';
DO $eq$
DECLARE
  c record;
  u uuid;
  v_bad bigint;
  v_rows bigint;
  v_checked int := 0;
  v_mismatch text := '';
  v_errors text := '';
  v_users uuid[];
BEGIN
  -- Probe users: one per distinct membership profile, every multi-org user,
  -- driver users, and NULL (anon / no session).
  SELECT array_agg(DISTINCT x) INTO v_users FROM (
    SELECT (array_agg(om.user_id ORDER BY om.user_id))[1] AS x
      FROM public.organization_members om
     GROUP BY om.role, om.status, coalesce(om.permissions->>'platformRole','')
    UNION
    SELECT om.user_id FROM public.organization_members om GROUP BY om.user_id HAVING count(*) > 1
    UNION
    (SELECT d.user_id FROM public.drivers d WHERE d.user_id IS NOT NULL AND d.user_id IN (SELECT id FROM auth.users) ORDER BY d.user_id LIMIT 3)
  ) s;
  v_users := v_users || ARRAY[NULL::uuid];
  FOR c IN SELECT * FROM (VALUES
""" + ",\n".join(checks) + """
  ) AS t(tbl, pol, old_e, new_e) LOOP
    FOREACH u IN ARRAY v_users LOOP
      PERFORM set_config('request.jwt.claim.sub', coalesce(u::text, ''), true);
      PERFORM set_config('request.jwt.claims', CASE WHEN u IS NULL THEN '' ELSE json_build_object('sub', u, 'role', 'authenticated')::text END, true);
      BEGIN
        EXECUTE format('SELECT count(*) FILTER (WHERE coalesce((%s), false) IS DISTINCT FROM coalesce((%s), false)), count(*) FROM public.%I',
                       c.old_e, c.new_e, c.tbl)
          INTO v_bad, v_rows;
        v_checked := v_checked + 1;
        IF v_bad > 0 THEN
          v_mismatch := v_mismatch || format('%s/%s user=%s rows=%s; ', c.tbl, c.pol, u, v_bad);
        END IF;
      EXCEPTION WHEN query_canceled OR lock_not_available THEN RAISE;
      WHEN others THEN
        v_errors := v_errors || format('%s/%s: %s; ', c.tbl, c.pol, SQLERRM);
      END;
    END LOOP;
  END LOOP;
  RAISE EXCEPTION 'EQUIVALENCE users=% checks=% mismatches=[%] errors=[%]',
    array_length(v_users, 1), v_checked, v_mismatch, left(v_errors, 3000);
END
$eq$;
rollback;""")
