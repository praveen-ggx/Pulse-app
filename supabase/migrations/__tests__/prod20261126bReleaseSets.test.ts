import crypto from "crypto";
import fs from "fs";
import path from "path";

const migrations = path.join(__dirname, "..");
const sets = path.join(migrations, "../release-sets");

function parse(file: string) {
  const lines = fs.readFileSync(path.join(sets, file), "utf8").split("\n").map((l) => l.trim());
  const versions = lines.filter((l) => l !== "" && !l.startsWith("#"));
  const pins = lines
    .map((l) => /^# sha256 ([0-9a-f]{64}) {2}(\S+\.sql)$/.exec(l))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ sha: m[1]!, file: m[2]! }));
  return { versions, pins };
}

function expectPinned(file: string, versions: string[], pins: { sha: string; file: string }[]) {
  expect(pins.map((p) => p.file.split("_")[0])).toEqual(versions);
  for (const p of pins) {
    const actual = crypto.createHash("sha256").update(fs.readFileSync(path.join(migrations, p.file))).digest("hex");
    expect(actual).toBe(p.sha);
  }
  versions.forEach((v) => expect(v.endsWith("000000")).toBe(false));
}

describe("prod-2026-11-26-b (required): trip event functions", () => {
  const { versions, pins } = parse("prod-2026-11-26-b.versions");
  it("lists exactly the three function migrations in order and pins them", () => {
    expect(versions).toEqual(["20261125124952", "20261125132909", "20261125142041"]);
    expectPinned("prod-2026-11-26-b.versions", versions, pins);
  });
  it("adds only functions: no table, policy, index or data statements", () => {
    for (const p of pins) {
      const sql = fs.readFileSync(path.join(migrations, p.file), "utf8").replace(/--.*$/gm, "");
      expect(sql).not.toMatch(/\b(CREATE|ALTER|DROP)\s+(TABLE|POLICY|INDEX)\b/i);
      expect(sql).not.toMatch(/\b(UPDATE|DELETE\s+FROM|TRUNCATE)\b/i);
    }
  });
  it("does not include the trips RLS hoist", () => {
    expect(versions).not.toContain("20261125131559");
  });
});

describe("prod-v1037-dco-reminder-2026-11-26-b (optional): Gowtham", () => {
  const { versions, pins } = parse("prod-v1037-dco-reminder-2026-11-26-b.versions");
  it("lists exactly his three migrations in order and pins them", () => {
    expect(versions).toEqual(["20271127101550", "20271127101554", "20271127101557"]);
    expectPinned("prod-v1037-dco-reminder-2026-11-26-b.versions", versions, pins);
  });
  it("never drops or truncates data", () => {
    for (const p of pins) {
      const sql = fs.readFileSync(path.join(migrations, p.file), "utf8").replace(/--.*$/gm, "");
      expect(sql).not.toMatch(/\bDROP\s+TABLE\b/i);
      expect(sql).not.toMatch(/\bTRUNCATE\b/i);
      expect(sql).not.toMatch(/\bDELETE\s+FROM\b/i);
    }
  });
});
