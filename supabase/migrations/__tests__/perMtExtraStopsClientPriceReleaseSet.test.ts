import crypto from "crypto";
import fs from "fs";
import path from "path";

const migrations = path.join(__dirname, "..");
const sets = path.join(migrations, "../release-sets");
const setFile = path.join(sets, "per-mt-extra-stops-client-price.versions");
const FILE = "20271208124500_per_mt_trip_client_price_keeps_extra_stops.sql";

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

describe("per-mt-extra-stops-client-price release set", () => {
  const { versions, sums } = parse(setFile);
  const sql = fs.readFileSync(path.join(migrations, FILE), "utf8");

  it("lists only the per-MT extra-stop migration", () => {
    expect(versions).toEqual(["20271208124500"]);
    expect(versions.every((v) => !v.endsWith("000000"))).toBe(true);
  });

  it("pins the migration file by SHA-256", () => {
    const pinned = sums.get("20271208124500");
    expect(pinned?.file).toBe(FILE);
    const actual = crypto.createHash("sha256").update(fs.readFileSync(path.join(migrations, FILE))).digest("hex");
    expect(actual).toBe(pinned?.sha);
  });

  it("does not name a frozen version", () => {
    const body = fs.readFileSync(setFile, "utf8");
    for (const v of parse(path.join(sets, "FROZEN.versions")).versions) expect(body).not.toContain(v);
  });

  it("comes after the load_tons precision set it builds on", () => {
    const prior = parse(path.join(sets, "trips-load-tons-precision.versions")).versions;
    expect(prior).toEqual(["20271202123000"]);
    expect(Number(versions[0])).toBeGreaterThan(Number(prior[0]));
  });

  // Prod and preprod already have this from a hand apply; re-running must be a no-op there.
  it("is safe to re-run on a database that already has it", () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.trip_extra_stop_client_charge\(/);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.trips_apply_sale_rate_snapshot\(\)/);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.sync_per_mt_trip_client_price_from_stops\(\)/);
    expect(sql).toMatch(
      /DROP TRIGGER IF EXISTS trg_route_extra_stops_sync_per_mt_client_price ON public\.route_extra_stops;\s+CREATE TRIGGER trg_route_extra_stops_sync_per_mt_client_price/,
    );
    // Backfill only touches totals still equal to the stripped product.
    expect(sql).toMatch(/AND t\.client_price = ROUND\(t\.sale_unit_rate \* t\.load_tons, 2\)/);
    expect(sql).not.toMatch(/\b(TRUNCATE|DELETE\s+FROM|DROP\s+TABLE|DROP\s+COLUMN|ALTER\s+TABLE)\b/i);
  });

  // Money rules: Commerce plan trips stay at 0; supplier side untouched.
  it("keeps Commerce plan trips at 0 and does not touch supplier rate", () => {
    expect(sql).toMatch(/IF NEW\.indent_id IS NOT NULL AND v_indent\.execution_plan_id IS NOT NULL THEN\s+NEW\.client_price := 0;/);
    expect(sql.match(/i\.execution_plan_id IS NOT NULL/g)?.length).toBe(3);
    expect(sql).not.toMatch(/supplier_rate\s*:?=/);
  });
});
