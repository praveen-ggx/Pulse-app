import crypto from "crypto";
import fs from "fs";
import path from "path";

const migrations = path.join(__dirname, "..");
const sets = path.join(migrations, "../release-sets");
const setFile = path.join(sets, "network-goals.versions");
const FILE = "20271209124730_organization_network_goals.sql";
const WRITE_FILE = "20271214045641_network_goals_write_owner_admin_only.sql";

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

describe("network-goals release set", () => {
  const { versions, sums } = parse(setFile);
  const sql = fs.readFileSync(path.join(migrations, FILE), "utf8");
  const writeSql = fs.readFileSync(path.join(migrations, WRITE_FILE), "utf8");

  it("lists the table migration, then the owner/admin write limit", () => {
    expect(versions).toEqual(["20271209124730", "20271214045641"]);
    expect(versions.every((v) => !v.endsWith("000000"))).toBe(true);
  });

  it.each([
    ["20271209124730", FILE],
    ["20271214045641", WRITE_FILE],
  ])("pins %s by SHA-256", (version, file) => {
    const pinned = sums.get(version);
    expect(pinned?.file).toBe(file);
    const actual = crypto.createHash("sha256").update(fs.readFileSync(path.join(migrations, file))).digest("hex");
    expect(actual).toBe(pinned?.sha);
  });

  it("does not name a frozen version", () => {
    const body = fs.readFileSync(setFile, "utf8");
    for (const v of parse(path.join(sets, "FROZEN.versions")).versions) expect(body).not.toContain(v);
  });

  it("comes after the per-MT extra-stops set already on prod", () => {
    const prior = parse(path.join(sets, "per-mt-extra-stops-client-price.versions")).versions;
    expect(prior).toEqual(["20271208124500"]);
    expect(Number(versions[0])).toBeGreaterThan(Number(prior[0]));
  });

  it("only adds one table, with RLS limited to org members", () => {
    expect(sql).toMatch(/CREATE TABLE public\.organization_network_goals \(/);
    expect(sql).toMatch(/ALTER TABLE public\.organization_network_goals ENABLE ROW LEVEL SECURITY;/);
    expect(sql).toMatch(/REVOKE ALL ON public\.organization_network_goals FROM PUBLIC, anon;/);
    expect(sql).toMatch(/USING \(public\.is_org_member\(org_id\)\)\s+WITH CHECK \(public\.is_org_member\(org_id\)\)/);
    expect(sql).not.toMatch(/\b(TRUNCATE|DELETE\s+FROM|DROP\s+TABLE|DROP\s+COLUMN|UPDATE\s+public\.)\b/i);
    expect(sql).not.toMatch(/ALTER TABLE public\.(?!organization_network_goals)/);
  });

  it("limits writes to active owner/admin and keeps member read", () => {
    expect(writeSql).toMatch(/DROP POLICY IF EXISTS "org_members_manage_organization_network_goals"/);
    expect(writeSql).toMatch(/FOR SELECT\s+TO authenticated\s+USING \(public\.is_org_member\(org_id\)\)/);
    for (const cmd of ["INSERT", "UPDATE", "DELETE"]) {
      expect(writeSql).toMatch(new RegExp(`FOR ${cmd}\\s+TO authenticated[\\s\\S]*?public\\.is_org_admin\\(org_id\\)`));
    }
    expect(writeSql).not.toMatch(/FOR ALL/);
    expect(writeSql).not.toMatch(/\b(TRUNCATE|DELETE\s+FROM|DROP\s+TABLE|UPDATE\s+public\.)\b/i);
  });
});
