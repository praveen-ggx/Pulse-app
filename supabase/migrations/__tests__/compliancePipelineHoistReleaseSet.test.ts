import crypto from "crypto";
import fs from "fs";
import path from "path";

const migrations = path.join(__dirname, "..");
const sets = path.join(migrations, "../release-sets");
const setFile = path.join(sets, "compliance-pipeline-hoist.versions");
const FILE = "20271203101930_compliance_pipeline_hoist_permission_checks.sql";

function parse(file: string) {
  const lines = fs.readFileSync(file, "utf8").split("\n").map((line) => line.trim());
  const versions: string[] = [];
  const sums = new Map<string, { sha: string; file: string }>();
  lines.forEach((line, i) => {
    if (line === "" || line.startsWith("#")) return;
    versions.push(line);
    const pinned = /^# sha256 ([0-9a-f]{64}) {2}(\S+\.sql)$/.exec(lines[i - 1] ?? "");
    if (pinned) sums.set(line, { sha: pinned[1], file: pinned[2] });
  });
  return { versions, sums };
}

describe("compliance-pipeline-hoist release set", () => {
  const { versions, sums } = parse(setFile);
  const sql = fs.readFileSync(path.join(migrations, FILE), "utf8");

  it("lists only the compliance pipeline migration", () => {
    expect(versions).toEqual(["20271203101930"]);
    expect(versions.every((v) => !v.endsWith("000000"))).toBe(true);
  });

  it("pins the migration file by SHA-256", () => {
    const pinned = sums.get("20271203101930");
    expect(pinned?.file).toBe(FILE);
    const actual = crypto.createHash("sha256").update(fs.readFileSync(path.join(migrations, FILE))).digest("hex");
    expect(actual).toBe(pinned?.sha);
  });

  it("does not name a frozen version", () => {
    const body = fs.readFileSync(setFile, "utf8");
    for (const v of parse(path.join(sets, "FROZEN.versions")).versions) expect(body).not.toContain(v);
  });

  // Permission boundary: the replacement must keep every access rule of the old function.
  it("keeps the access rules of the previous function", () => {
    expect(sql).toMatch(/STABLE SECURITY DEFINER\s+SET search_path TO 'public'/);
    expect(sql).toMatch(/IF p_org_id IS NULL OR NOT public\.is_org_member\(p_org_id\) THEN\s+RETURN NULL;/);
    expect(sql).toMatch(/'invalid_cursor'/);
    // Ground Ops only see trips of their warehouses; others are not limited.
    expect(sql).toMatch(/coalesce\(om\.permissions ->> 'platformRole', ''\) = 'ground_ops'/);
    expect(sql.match(/NOT v_is_ground_ops/g)?.length).toBe(2);
    // Cross-org rows hide money fields.
    for (const field of ["client_price", "margin", "platform_fee", "driver_commission", "amount_paid", "payment_status", "client_id"]) {
      expect(sql).toContain(`'${field}', NULL`);
    }
    // Same visibility for supplier-linked trips, minus ones the org re-ran as its own mover trip.
    expect(sql.match(/s\.linked_organization_id = p_org_id/g)?.length).toBe(2);
    expect(sql.match(/m\.source = 'mover_asset'/g)?.length).toBe(2);
  });

  it("only replaces the function", () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.list_compliance_ops_pipeline_keyset\(/);
    expect(sql).not.toMatch(/\b(TRUNCATE|DELETE\s+FROM|DROP\s+|ALTER\s+TABLE|GRANT|REVOKE|CREATE\s+TEMP)\b/i);
  });
});
