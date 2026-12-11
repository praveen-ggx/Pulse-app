import crypto from "crypto";
import fs from "fs";
import path from "path";

const migrations = path.join(__dirname, "..");
const sets = path.join(migrations, "../release-sets");
const setFile = path.join(sets, "copy-indent-extra-stops-to-trips.versions");
const FILE = "20271211133000_copy_indent_extra_stops_to_trips.sql";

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

describe("copy-indent-extra-stops-to-trips release set", () => {
  const { versions, sums } = parse(setFile);
  const sql = fs.readFileSync(path.join(migrations, FILE), "utf8");

  it("lists only the copy-indent-extra-stops migration and avoids midnight timestamps", () => {
    expect(versions).toEqual(["20271211133000"]);
    expect(versions.every((v) => !v.endsWith("000000"))).toBe(true);
  });

  it("pins the migration file by SHA-256", () => {
    const pinned = sums.get("20271211133000");
    expect(pinned?.file).toBe(FILE);
    const actual = crypto
      .createHash("sha256")
      .update(fs.readFileSync(path.join(migrations, FILE)))
      .digest("hex");
    expect(actual).toBe(pinned?.sha);
  });

  it("does not name a frozen version", () => {
    const body = fs.readFileSync(setFile, "utf8");
    for (const v of parse(path.join(sets, "FROZEN.versions")).versions) {
      expect(body).not.toContain(v);
    }
  });

  it("comes after the per-mt-extra-stops-client-price set it builds on", () => {
    const prior = parse(path.join(sets, "per-mt-extra-stops-client-price.versions")).versions;
    expect(prior).toEqual(["20271208124500"]);
    expect(Number(versions[0])).toBeGreaterThan(Number(prior[0]));
  });

  it("is additive and safe to re-run", () => {
    expect(sql).toMatch(/SET LOCAL lock_timeout = '5s';/);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.sync_per_mt_trip_client_price_from_stops\(\)/);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.trips_copy_indent_extra_stops\(\)/);
    expect(sql).toMatch(
      /DROP TRIGGER IF EXISTS trg_trips_copy_indent_extra_stops ON public\.trips;\s+CREATE TRIGGER trg_trips_copy_indent_extra_stops/,
    );
    expect(sql).not.toMatch(/\b(TRUNCATE|DELETE\s+FROM|DROP\s+TABLE|DROP\s+COLUMN|ALTER\s+TABLE)\b/i);
  });
});
