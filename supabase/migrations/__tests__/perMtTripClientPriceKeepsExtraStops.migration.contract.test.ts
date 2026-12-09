import { readFileSync } from "fs";
import { join } from "path";

const MIGRATION =
  "supabase/migrations/20271208124500_per_mt_trip_client_price_keeps_extra_stops.sql";
const PREVIOUS =
  "supabase/migrations/20271202123000_trips_load_tons_keep_indent_precision.sql";

const sql = readFileSync(join(process.cwd(), MIGRATION), "utf8");

describe("per-MT trip client price keeps extra stop charges", () => {
  it("sorts after the snapshot it replaces and is not a midnight version", () => {
    expect(MIGRATION.localeCompare(PREVIOUS)).toBeGreaterThan(0);
    expect(MIGRATION).not.toMatch(/000000_/);
  });

  it("defines one charge lookup: trip stops win, otherwise the indent stops", () => {
    expect(sql).toContain(
      "CREATE OR REPLACE FUNCTION public.trip_extra_stop_client_charge(",
    );
    expect(sql).toContain("WHERE s.trip_id = p_trip_id");
    expect(sql).toContain("WHERE s.indent_id = p_indent_id");
    expect(sql).toContain(
      "NEW.client_price := v_product + v_stop_client;",
    );
    expect(sql).not.toContain(
      "NEW.client_price := ROUND(NEW.sale_unit_rate * NEW.load_tons, 2);",
    );
  });

  it("recomputes when stop rows change, and only for a Per MT trip", () => {
    expect(sql).toContain(
      "CREATE OR REPLACE FUNCTION public.sync_per_mt_trip_client_price_from_stops()",
    );
    expect(sql).toContain(
      "AFTER INSERT OR UPDATE OR DELETE ON public.route_extra_stops",
    );
    expect(sql).toContain("t.sale_rate_basis = $per_mt$per_mt$per_mt$");
    expect(sql).not.toMatch(/supplier_rate/);
  });

  it("still zeros a Commerce plan trip and keeps a create that already included the charges", () => {
    expect(sql).toContain("NEW.client_price := 0;");
    expect(sql).toContain("NEW.client_price - v_product");
  });

  it("repairs only stripped per-MT totals and skips Commerce plans", () => {
    expect(sql).toContain(
      "t.client_price = ROUND(t.sale_unit_rate * t.load_tons, 2)",
    );
    expect(sql).toContain("i.execution_plan_id IS NOT NULL");
    expect(sql).toContain(
      "public.trip_extra_stop_client_charge(t.id, t.indent_id) > 0",
    );
  });
});
