import crypto from "crypto";
import fs from "fs";
import path from "path";

const migrations = path.join(__dirname, "..");
const sets = path.join(migrations, "../release-sets");
const setFile = path.join(sets, "upsert-trip-workflow-event.versions");
const FILE = "20271202055106_upsert_trip_workflow_event.sql";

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

describe("upsert-trip-workflow-event release set", () => {
  const { versions, sums } = parse(setFile);
  const sql = fs.readFileSync(path.join(migrations, FILE), "utf8");

  it("lists only the new function migration", () => {
    expect(versions).toEqual(["20271202055106"]);
    expect(versions.every((v) => !v.endsWith("000000"))).toBe(true);
  });

  it("pins the migration file by SHA-256", () => {
    const pinned = sums.get("20271202055106");
    expect(pinned?.file).toBe(FILE);
    const actual = crypto.createHash("sha256").update(fs.readFileSync(path.join(migrations, FILE))).digest("hex");
    expect(actual).toBe(pinned?.sha);
  });

  it("does not name a frozen version", () => {
    const body = fs.readFileSync(setFile, "utf8");
    for (const v of parse(path.join(sets, "FROZEN.versions")).versions) expect(body).not.toContain(v);
  });

  it("is additive and keeps the security checks", () => {
    expect(sql).not.toMatch(/\b(DROP|TRUNCATE|DELETE\s+FROM|ALTER\s+TABLE|REVOKE\s+\w+\s+ON\s+TABLE)\b/i);
    expect(sql).toMatch(/SECURITY DEFINER/);
    expect(sql).toMatch(/SET search_path TO ''/);
    expect(sql).toMatch(/auth_staff_org_ids\(\)/);
    expect(sql).toMatch(/private\.org_is_trip_party\(p_org_id, p_trip_id\)/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.upsert_trip_workflow_event\([^)]*\) FROM PUBLIC, anon/);
    expect(sql).toMatch(/WHERE e\.trip_id = EXCLUDED\.trip_id\s+AND e\.org_id = EXCLUDED\.org_id/);
  });
});
