/**
 * 20271126104500: trips hub search checks raw LR / e-way text before parsing.
 * Must remain 20270918100002 plus exactly the prefilter.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");
const NEW = fs.readFileSync(path.join(ROOT, "20271126104500_trips_search_skips_unmatchable_documents.sql"), "utf8");
const OLD = fs.readFileSync(path.join(ROOT, "20270918100002_search_trips_for_org_after_dependencies.sql"), "utf8");
const SET = fs.readFileSync(path.join(__dirname, "../../release-sets/trips-search-document-prefilter.versions"), "utf8");
const body = (s: string) => s.match(/AS \$function\$([\s\S]*?)\$function\$;/)![1];

describe("trips search document prefilter", () => {
  it("is in its release set with a matching checksum", () => {
    expect([...SET.matchAll(/^(\d{14})$/gm)].map((m) => m[1])).toEqual(["20271126104500"]);
    const [, hash] = SET.match(/^# sha256 ([a-f0-9]{64})\s+\S+$/m)!;
    expect(crypto.createHash("sha256").update(NEW).digest("hex")).toBe(hash);
  });

  it("guards on the exact 20270918100002 body before replacing it", () => {
    const md5 = crypto.createHash("md5").update(body(OLD)).digest("hex");
    expect(NEW).toContain(`IS DISTINCT FROM '${md5}'`);
    expect(NEW.indexOf("$guard$")).toBeLessThan(NEW.indexOf("create or replace function"));
    expect(NEW).toMatch(/SET LOCAL lock_timeout = '5s';/);
  });

  it("differs from the old body only by the prefilter", () => {
    const stripped = body(NEW)
      .replace(/,\n(?:\s+--[^\n]*\n)+\s+btrim\(COALESCE\(p_query, ''\)\) ~ '\^\[A-Za-z0-9 \.-\]\+\$' AS raw_prefilter/, "")
      .replace(/(?:\s+--[^\n]*\n)+\s+AND \(\n\s+NOT p\.raw_prefilter[\s\S]*?\n\s+\)\n\s+\)\n(?=\s+AND \()/, "\n");
    expect(stripped).toBe(body(OLD));
  });

  it("keeps the signature, security and grants", () => {
    expect(NEW).toMatch(/RETURNS SETOF json\n LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO 'public'/);
    expect(NEW).toMatch(/revoke execute on function public\.search_trips_for_org\(uuid, text, integer\)\n  from public, anon;/);
    expect(NEW).toMatch(/grant execute on function public\.search_trips_for_org\(uuid, text, integer\)\n  to authenticated, service_role;/);
  });
});
