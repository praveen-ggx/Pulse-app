/**
 * Hub lookup for Network Goals: the org's client Operations Hubs
 * (client_warehouses) and which hub each indent was raised from
 * (indents.warehouse_id). A trip's hub = its indent's hub; trips without an
 * indent hub show as "Not in a group" under their client.
 */
import { supabase } from "@/lib/supabase";

export type GoalsHub = {
  id: string;
  clientId: string;
  name: string;
};

export type GoalsHubIndex = {
  hubs: GoalsHub[];
  /** indentId → hubId */
  indentHub: Record<string, string>;
};

const PAGE_SIZE = 1000;
/** Safety stop for very large orgs (50k indents). */
const MAX_PAGES = 50;

type WarehouseRow = {
  id: string;
  client_id: string;
  name: string | null;
  warehouse_zone: string | null;
  city: string | null;
  state: string | null;
  warehouse_code: string | null;
};

/** Display name for a hub: name, else zone, else city/state, else code. */
export function goalsHubLabel(row: Omit<WarehouseRow, "id" | "client_id">): string {
  const name = row.name?.trim();
  if (name) return name;
  const zone = row.warehouse_zone?.trim();
  if (zone) return zone;
  const cityState = [row.city?.trim(), row.state?.trim()].filter(Boolean).join(", ");
  if (cityState) return cityState;
  return row.warehouse_code?.trim() || "Operations hub";
}

export async function fetchGoalsHubIndex(
  orgId: string,
): Promise<{ error: Error | null; index: GoalsHubIndex }> {
  const empty: GoalsHubIndex = { hubs: [], indentHub: {} };
  try {
    const { data: warehouses, error: whError } = await supabase()
      .from("client_warehouses")
      .select("id, client_id, name, warehouse_zone, city, state, warehouse_code")
      .eq("organization_id", orgId)
      .is("deleted_at", null);
    if (whError) return { error: new Error(whError.message), index: empty };

    const hubs: GoalsHub[] = ((warehouses ?? []) as WarehouseRow[]).map((row) => ({
      id: row.id,
      clientId: row.client_id,
      name: goalsHubLabel(row),
    }));

    const indentHub: Record<string, string> = {};
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const from = page * PAGE_SIZE;
      const { data, error } = await supabase()
        .from("indents")
        .select("id, warehouse_id")
        .eq("organization_id", orgId)
        .not("warehouse_id", "is", null)
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) return { error: new Error(error.message), index: { hubs, indentHub } };
      const rows = (data ?? []) as Array<{ id: string; warehouse_id: string | null }>;
      for (const row of rows) {
        if (row.warehouse_id) indentHub[row.id] = row.warehouse_id;
      }
      if (rows.length < PAGE_SIZE) break;
    }

    return { error: null, index: { hubs, indentHub } };
  } catch (e) {
    return { error: e instanceof Error ? e : new Error(String(e)), index: empty };
  }
}
