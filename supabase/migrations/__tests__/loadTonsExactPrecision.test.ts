import fs from "fs";
import path from "path";

const sql = fs.readFileSync(
  path.join(__dirname, "../20271202123000_trips_load_tons_keep_indent_precision.sql"),
  "utf8",
);

describe("trips.load_tons keeps indent kilogram precision", () => {
  it("sets a 5s lock timeout before the first statement", () => {
    const firstStatement = sql
      .split("\n")
      .find((line) => line.trim() !== "" && !line.trim().startsWith("--"));
    expect(firstStatement).toBe("SET LOCAL lock_timeout = 5000;");
  });

  it("drops the sale-rate trigger before changing load_tons, then recreates it", () => {
    const dropAt = sql.indexOf("DROP TRIGGER IF EXISTS trips_apply_sale_rate_snapshot ON public.trips;");
    const alterAt = sql.indexOf("ALTER COLUMN load_tons TYPE numeric;");
    const createAt = sql.indexOf("CREATE TRIGGER trips_apply_sale_rate_snapshot");
    const updateAt = sql.indexOf("UPDATE public.trips AS t");
    expect(dropAt).toBeGreaterThan(-1);
    expect(alterAt).toBeGreaterThan(dropAt);
    expect(createAt).toBeGreaterThan(alterAt);
    expect(updateAt).toBeGreaterThan(createAt);
    expect(sql).toContain(
      "BEFORE INSERT OR UPDATE OF load_tons, sale_unit_rate, sale_rate_basis, indent_id",
    );
    expect(sql).not.toMatch(/load_tons numeric\(10,\s*2\)/);
    expect(sql).not.toMatch(/TYPE numeric\(\d+,\s*\d+\)/);
  });

  it("copies kilograms / 1000 with no tonnage rounding on every indent insert", () => {
    expect(sql).toContain("NEW.load_tons := v_indent.weight / 1000.0;");
    expect(sql).toContain("NEW.load_tons IS NULL");
    expect(sql).toContain("NEW.load_tons = round(v_indent.weight / 1000.0, 2)");
    expect(sql).toContain(
      "NEW.load_tons IS DISTINCT FROM (v_indent.weight / 1000.0)",
    );
    expect(sql).not.toMatch(/ROUND\(\(v_indent\.weight/);
    expect(sql).not.toMatch(/ROUND\(.*weight \/ 1000/);
  });

  it("still rounds the rupee product to paise after the exact tonnes", () => {
    expect(sql).toContain("NEW.client_price := ROUND(NEW.sale_unit_rate * NEW.load_tons, 2);");
  });

  it("keeps executable SQL free of single quotes that a paste can curl", () => {
    const executable = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    expect(executable).not.toMatch(/['\u2018\u2019]/);
    expect(executable).toContain("TG_OP = $insert$INSERT$insert$");
    expect(executable).toContain("NEW.sale_rate_basis = $per_mt$per_mt$per_mt$");
  });

  it("restores only rows that still hold the old 2-decimal rounding", () => {
    expect(sql).toContain("t.load_tons = round(i.weight / 1000.0, 2)");
    expect(sql).toContain("t.load_tons IS DISTINCT FROM (i.weight / 1000.0)");
    expect(sql).toContain("i.execution_plan_id IS NULL");
  });
});
