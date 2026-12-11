import fs from "fs";
import path from "path";

const MIGRATION_PATH = path.join(
  __dirname,
  "..",
  "20271211133000_copy_indent_extra_stops_to_trips.sql",
);

describe("20271211133000_copy_indent_extra_stops_to_trips migration contract", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");

  it("runs trips_copy_indent_extra_stops as SECURITY DEFINER with search_path locked and PUBLIC/authenticated revoked", () => {
    expect(sql).toMatch(
      /CREATE OR REPLACE FUNCTION public\.trips_copy_indent_extra_stops\(\)[\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path TO public/,
    );
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.trips_copy_indent_extra_stops() FROM PUBLIC, authenticated;",
    );
    expect(sql).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.trips_copy_indent_extra_stops\(\) TO authenticated/);
  });

  it("uses AFTER INSERT trigger on public.trips gated on NEW.indent_id IS NOT NULL", () => {
    expect(sql).toMatch(
      /CREATE TRIGGER trg_trips_copy_indent_extra_stops\s+AFTER INSERT ON public\.trips\s+FOR EACH ROW\s+WHEN \(NEW\.indent_id IS NOT NULL\)\s+EXECUTE FUNCTION public\.trips_copy_indent_extra_stops\(\);/,
    );
  });

  it("turns app.copying_indent_stops on before copy and off immediately after in both trigger and backfill", () => {
    expect(sql).toContain("IF current_setting('app.copying_indent_stops', true) = 'on' THEN");
    const onMatches = sql.match(/PERFORM set_config\('app\.copying_indent_stops', 'on', true\);/g) ?? [];
    const offMatches = sql.match(/PERFORM set_config\('app\.copying_indent_stops', 'off', true\);/g) ?? [];
    expect(onMatches).toHaveLength(2);
    expect(offMatches).toHaveLength(2);
  });

  it("uses NOT EXISTS for idempotency instead of bare ON CONFLICT DO NOTHING", () => {
    expect(sql).not.toMatch(/ON CONFLICT/i);
    expect(sql).toMatch(/AND NOT EXISTS \(\s+SELECT 1\s+FROM public\.route_extra_stops existing\s+WHERE existing\.trip_id = NEW\.id/);
    expect(sql).toMatch(/AND NOT EXISTS \(\s+SELECT 1\s+FROM public\.route_extra_stops existing\s+WHERE existing\.trip_id = t\.id/);
  });

  it("propagates copy failures so trip insert/award fails rather than succeeding with missing stops", () => {
    const fnMatch = sql.match(
      /CREATE OR REPLACE FUNCTION public\.trips_copy_indent_extra_stops\(\)[\s\S]*?END;\s*\$\$;/,
    );
    expect(fnMatch).not.toBeNull();
    expect(fnMatch?.[0]).not.toMatch(/\bEXCEPTION\s+WHEN\b/i);
  });

  it("preserves org charge split and copies sequence, stop_type, location, latitude, longitude", () => {
    expect(sql).toContain(
      "CASE WHEN s.organization_id = NEW.organization_id THEN s.client_charge ELSE s.supplier_charge END",
    );
    expect(sql).toContain(
      "CASE WHEN s.organization_id = NEW.organization_id THEN s.supplier_charge ELSE 0 END",
    );
    expect(sql).toContain("s.sequence");
    expect(sql).toContain("s.stop_type");
    expect(sql).toContain("s.location");
    expect(sql).toContain("s.latitude");
    expect(sql).toContain("s.longitude");
  });

  it("verifies before/after snapshot of client_price, supplier_rate, and supplier_target in backfill", () => {
    expect(sql).toContain("'client_price', t.client_price");
    expect(sql).toContain("'supplier_rate', t.supplier_rate");
    expect(sql).toContain("'supplier_target', i.supplier_target");
    expect(sql).toContain("OR t.supplier_rate IS DISTINCT FROM b.supplier_rate");
    expect(sql).toContain("OR i.supplier_target IS DISTINCT FROM b.supplier_target");
    expect(sql).toContain("RAISE EXCEPTION 'Backfill of route_extra_stops moved prices");
  });
});
