import crypto from "crypto";
import fs from "fs";
import path from "path";

const migrations = path.join(__dirname, "..");
const sets = path.join(migrations, "../release-sets");
const setFile = path.join(sets, "prod-2026-12-01.versions");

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

const LANE_RATE = [
  "20271114173800",
  "20271114174600",
  "20271114201500",
  "20271116144500",
  "20271117013000",
  "20271117021500",
  "20271117144500",
];

describe("prod-2026-12-01 release set", () => {
  const { versions, sums } = parse(setFile);

  it("lists exactly the 11 versions in apply order", () => {
    expect(versions).toEqual([
      "20271102184500",
      ...LANE_RATE,
      "20271118123000",
      "20271118143000",
      "20271201060838",
    ]);
    expect(versions.every((v) => !v.endsWith("000000"))).toBe(true);
  });

  it("ships the whole marketplace-lane-rate set, in its own order", () => {
    expect(parse(path.join(sets, "marketplace-lane-rate.versions")).versions).toEqual(LANE_RATE);
    const start = versions.indexOf(LANE_RATE[0]!);
    expect(versions.slice(start, start + LANE_RATE.length)).toEqual(LANE_RATE);
  });

  it("applies the reassert last, after every migration that redefines its functions", () => {
    expect(versions[versions.length - 1]).toBe("20271201060838");
    const reassert = fs.readFileSync(
      path.join(migrations, "20271201060838_reassert_standing_lane_key_and_hub_tile_match.sql"),
      "utf8",
    );
    expect(reassert).toMatch(/FUNCTION public\.standing_lane_key[\s\S]*SET search_path TO ''/);
    expect(reassert).toMatch(
      /WHEN 'unassigned' THEN lower\(coalesce\(p_status, ''\)\) NOT IN \('completed', 'delivered', 'done', 'cancelled'\)/,
    );
  });

  it("holds the daily-sales / loading channel migrations", () => {
    for (const v of ["20271128104600", "20271128112100", "20271128134500", "20271128141000"]) {
      expect(versions).not.toContain(v);
    }
  });

  it("does not name a frozen version", () => {
    const body = fs.readFileSync(setFile, "utf8");
    for (const v of parse(path.join(sets, "FROZEN.versions")).versions) {
      expect(body).not.toContain(v);
    }
  });

  it("preprod parity set holds only the reassert, pinned to the same file", () => {
    const pre = parse(path.join(sets, "preprod-2026-12-01-reassert.versions"));
    expect(pre.versions).toEqual(["20271201060838"]);
    expect(pre.sums.get("20271201060838")).toEqual(sums.get("20271201060838"));
  });

  it("pins every migration file by SHA-256", () => {
    const all = fs.readdirSync(migrations);
    for (const version of versions) {
      const files = all.filter((f) => f.startsWith(`${version}_`) && f.endsWith(".sql"));
      expect(files).toHaveLength(1);
      const pinned = sums.get(version);
      expect(pinned?.file).toBe(files[0]);
      const actual = crypto
        .createHash("sha256")
        .update(fs.readFileSync(path.join(migrations, files[0]!)))
        .digest("hex");
      expect(actual).toBe(pinned?.sha);
    }
  });
});
