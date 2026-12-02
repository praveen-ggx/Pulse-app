import crypto from "crypto";
import fs from "fs";
import path from "path";

const migrations = path.join(__dirname, "..");
const sets = path.join(migrations, "../release-sets");
const setFile = path.join(sets, "trips-load-tons-precision.versions");
const FILE = "20271202123000_trips_load_tons_keep_indent_precision.sql";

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

describe("trips-load-tons-precision release set", () => {
  const { versions, sums } = parse(setFile);
  const sql = fs.readFileSync(path.join(migrations, FILE), "utf8");

  it("lists only the load_tons precision migration", () => {
    expect(versions).toEqual(["20271202123000"]);
    expect(versions.every((v) => !v.endsWith("000000"))).toBe(true);
  });

  it("pins the migration file by SHA-256", () => {
    const pinned = sums.get("20271202123000");
    expect(pinned?.file).toBe(FILE);
    const actual = crypto.createHash("sha256").update(fs.readFileSync(path.join(migrations, FILE))).digest("hex");
    expect(actual).toBe(pinned?.sha);
  });

  it("does not name a frozen version", () => {
    const body = fs.readFileSync(setFile, "utf8");
    for (const v of parse(path.join(sets, "FROZEN.versions")).versions) expect(body).not.toContain(v);
  });

  // Prod already has this change from a hand apply; re-running must be a no-op there.
  it("is safe to re-run on a database that already has it", () => {
    expect(sql).toMatch(/DROP TRIGGER IF EXISTS trips_apply_sale_rate_snapshot ON public\.trips;/);
    expect(sql).toMatch(/AND numeric_scale IS NOT NULL\s*\)\s*THEN\s*ALTER TABLE public\.trips ALTER COLUMN load_tons TYPE numeric;/);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.trips_apply_sale_rate_snapshot\(\)/);
    expect(sql).toMatch(/AND t\.load_tons IS DISTINCT FROM \(i\.weight \/ 1000\.0\);/);
    expect(sql).not.toMatch(/\b(TRUNCATE|DELETE\s+FROM|DROP\s+TABLE|DROP\s+COLUMN)\b/i);
  });
});
