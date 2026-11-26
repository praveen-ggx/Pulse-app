/**
 * 20271126101500: RLS membership checks run once per query. The policy rewrite
 * must stay a pure substitution of is_org_staff / is_org_member calls.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");
const FILE = "20271126101500_membership_checks_once_per_query.sql";
const SET = path.join(__dirname, "../../release-sets/membership-checks-once-per-query.versions");
const ROLLBACK = path.join(__dirname, "../../../docs/runbooks/membership-checks-once-per-query-rollback.sql");
const raw = fs.readFileSync(path.join(ROOT, FILE), "utf8");
const sql = raw.replace(/--[^\n]*/g, "");
const alters = [...sql.matchAll(/^ALTER POLICY "((?:[^"]|"")+)" ON "public"\."([^"]+)"$/gm)];
const policySection = sql.slice(sql.indexOf("\nALTER POLICY"));

describe("membership checks once per query", () => {
  it("is listed in its release set with a matching checksum", () => {
    const set = fs.readFileSync(SET, "utf8");
    expect([...set.matchAll(/^(\d{14})$/gm)].map((m) => m[1])).toEqual(["20271126101500"]);
    const [, hash] = set.match(/^# sha256 ([a-f0-9]{64})\s+\S+$/m)!;
    expect(crypto.createHash("sha256").update(raw).digest("hex")).toBe(hash);
  });

  it("bounds lock waits and guards every policy against drift before altering", () => {
    expect(sql).toMatch(/SET LOCAL lock_timeout = '5s';/);
    const guard = sql.indexOf("$guard$");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(sql.indexOf("ALTER POLICY"));
    const guarded = [...sql.matchAll(/^\s+\('public', '([^']+)', '((?:[^']|'')+)', '[0-9a-f]{32}', '[0-9a-f]{32}'\)/gm)].map(
      (m) => `${m[1]}/${m[2].replace(/''/g, "'")}`,
    );
    expect(alters.length).toBe(172);
    expect(new Set(guarded)).toEqual(new Set(alters.map((a) => `${a[2]}/${a[1].replace(/""/g, '"')}`)));
  });

  it("only touches public policies and leaves no direct helper call behind", () => {
    expect(sql).not.toMatch(/ON "storage"\./);
    expect([...sql.matchAll(/^ALTER POLICY /gm)].length).toBe(alters.length);
    expect(policySection).not.toMatch(/(?<![A-Za-z0-9_.])(?:public\.)?is_org_(?:staff|member)\(/);
  });

  it("helpers keep the exact filters of is_org_staff / is_org_member", () => {
    const fn = (name: string) => sql.match(new RegExp(`FUNCTION public\\.${name}\\(\\)[\\s\\S]*?AS \\$\\$([\\s\\S]*?)\\$\\$;`))![1];
    const staff = fn("auth_staff_org_ids").replace(/\s+/g, " ");
    const member = fn("auth_member_org_ids").replace(/\s+/g, " ");
    for (const body of [staff, member]) {
      expect(body).toContain("om.user_id = (SELECT auth.uid())");
      expect(body).toContain("om.status = 'active'");
      expect(body).toContain("coalesce(array_agg(om.organization_id), '{}'::uuid[])");
    }
    expect(staff).toContain("om.role = ANY (ARRAY['owner','admin','member','dispatcher','finance'])");
    expect(member).not.toContain("om.role");
    expect(sql).toMatch(/FUNCTION public\.auth_staff_org_ids\(\)\s+RETURNS uuid\[\]\s+LANGUAGE sql\s+STABLE\s+SECURITY DEFINER\s+SET search_path = ''/);
  });

  it("each rewritten call is the set form, NULL-safe", () => {
    const calls = [...sql.matchAll(/COALESCE\(\(([A-Za-z_][A-Za-z0-9_.]*) = ANY \(\(SELECT public\.auth_(staff|member)_org_ids\(\)\)::uuid\[\]\)\), false\)/g)];
    expect(calls.length).toBe(242);
  });

  it("has a rollback that restores the same 172 policies and drops the helpers", () => {
    const rb = fs.readFileSync(ROLLBACK, "utf8");
    expect([...rb.matchAll(/^ALTER POLICY /gm)].length).toBe(172);
    expect(rb).not.toMatch(/auth_(staff|member)_org_ids\(\)\)::uuid/);
    expect(rb).toMatch(/DROP FUNCTION public\.auth_staff_org_ids\(\);/);
    expect(rb).toMatch(/DROP FUNCTION public\.auth_member_org_ids\(\);/);
  });
});
