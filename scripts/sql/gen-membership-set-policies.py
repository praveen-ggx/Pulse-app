#!/usr/bin/env python3
"""Generate the "membership checks once per query" policy rewrite.

Input: JSON export of pg_policy rows (nspname, relname, polname, polcmd, qual,
wchk, qual_md5, wchk_md5) taken read-only from the target database.
Output (stdout): SQL body for the migration — a drift guard and ALTER POLICY
statements. Only calls whose argument is a plain column reference are
rewritten; every other call is left exactly as it is.

    is_org_staff(<col>)  -> COALESCE((<col> = ANY ((SELECT public.auth_staff_org_ids())::uuid[])), false)
    is_org_member(<col>) -> COALESCE((<col> = ANY ((SELECT public.auth_member_org_ids())::uuid[])), false)
"""
import json
import re
import sys

CALL = re.compile(
    r"(?<![A-Za-z0-9_.])(?:public\.)?is_org_(staff|member)\(\s*"
    r"((?:[A-Za-z_][A-Za-z0-9_]*\.)?[A-Za-z_][A-Za-z0-9_]*)\s*\)"
)


def rewrite(expr):
    if expr is None:
        return None, 0

    def sub(m):
        fn = "auth_staff_org_ids" if m.group(1) == "staff" else "auth_member_org_ids"
        return f"COALESCE(({m.group(2)} = ANY ((SELECT public.{fn}())::uuid[])), false)"

    return CALL.subn(sub, expr)


def ident(s):
    return '"' + s.replace('"', '""') + '"'


def lit(s):
    return "'" + s.replace("'", "''") + "'"


def main(path, schema_filter="public"):
    data = json.load(open(path))
    rows = data if isinstance(data, list) else data.get("rows", data)
    guards, alters, report = [], [], {"policies": 0, "calls": 0, "untouched_calls": 0}
    for r in rows:
        if r["nspname"] != schema_filter:
            continue
        q, nq = rewrite(r["qual"])
        w, nw = rewrite(r["wchk"])
        left = sum(len(re.findall(r"is_org_(?:staff|member)\(", x or "")) for x in (q, w))
        report["untouched_calls"] += left
        if nq + nw == 0:
            continue
        report["policies"] += 1
        report["calls"] += nq + nw
        tbl = f"{ident(r['nspname'])}.{ident(r['relname'])}"
        guards.append(
            f"    ({lit(r['nspname'])}, {lit(r['relname'])}, {lit(r['polname'])}, "
            f"{lit(r['qual_md5'])}, {lit(r['wchk_md5'])})"
        )
        parts = []
        if r["qual"] is not None:
            parts.append(f"  USING ({q})")
        if r["wchk"] is not None:
            parts.append(f"  WITH CHECK ({w})")
        alters.append(f"ALTER POLICY {ident(r['polname'])} ON {tbl}\n" + "\n".join(parts) + ";")
    out = []
    out.append("-- Drift guard: every policy must still read exactly as it did when this")
    out.append("-- migration was generated. Any difference aborts the whole migration.")
    out.append("DO $guard$")
    out.append("DECLARE")
    out.append("  v_bad text;")
    out.append("BEGIN")
    out.append("  SELECT string_agg(e.sch || '.' || e.tbl || ' / ' || e.pol, ', ')")
    out.append("    INTO v_bad")
    out.append("    FROM (VALUES")
    out.append(",\n".join(guards))
    out.append("    ) AS e(sch, tbl, pol, qual_md5, wchk_md5)")
    out.append("    LEFT JOIN pg_namespace n ON n.nspname = e.sch")
    out.append("    LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = e.tbl")
    out.append("    LEFT JOIN pg_policy p ON p.polrelid = c.oid AND p.polname = e.pol")
    out.append("   WHERE p.oid IS NULL")
    out.append("      OR md5(coalesce(pg_get_expr(p.polqual, p.polrelid), '')) <> e.qual_md5")
    out.append("      OR md5(coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')) <> e.wchk_md5;")
    out.append("  IF v_bad IS NOT NULL THEN")
    out.append("    RAISE EXCEPTION 'policies changed since this migration was generated: %', v_bad;")
    out.append("  END IF;")
    out.append("END")
    out.append("$guard$;")
    out.append("")
    out.extend(alters)
    sys.stdout.write("\n".join(out) + "\n")
    sys.stderr.write(json.dumps(report) + "\n")


if __name__ == "__main__":
    main(sys.argv[1], *(sys.argv[2:3] or []))
