/**
 * Workspace Team channels — Slack-like create / browse / join / invite / leave.
 * Backed by SECURITY DEFINER RPCs in `team_chat_channel_management` migration.
 */
import { supabase } from "@/lib/supabase";

import type { ChatConversationRow } from "../types/chatPlatform.types";
import {
  DAILY_SALES_CHANNEL_KEY,
  buildDailySalesReportFromTrips,
  emptyDailySalesReport,
  previousIstCalendarDate,
  type DailySalesHubInput,
  type DailySalesReportPayload,
  type DailySalesTripInput,
} from "../utils/dailySalesReport.util";
import {
  DEFAULT_OPS_CHANNELS,
  hoursBetween,
  isLoadingYardStatus,
  LOADING_CHANNEL_KEY,
  LOADING_YARD_STATUSES,
  loadingDwellStartedAt,
  pickTripRemarks,
  tripRefLabel,
  type DefaultOpsChannel,
  type LoadingWatchPayload,
  type OpsBriefing,
  loadingWatchToBriefing,
  salesReportToBriefing,
} from "../utils/opsBriefing.util";
import { normalizeTeamChannelKey } from "../utils/teamChannelSlug.util";

export type TeamChannelVisibility = "public" | "private";

export type TeamChannelListItem = {
  id: string;
  organizationId: string;
  channelKey: string;
  title: string;
  topic: string | null;
  visibility: TeamChannelVisibility;
  isArchived: boolean;
  isMember: boolean;
  isAdmin: boolean;
  memberCount: number;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  createdAt: string | null;
  createdBy: string | null;
};

export type TeamChannelMember = {
  userId: string;
  participantRole: string;
  joinedAt: string | null;
  fullName: string;
  avatarUrl: string | null;
  avatarSeed: string | null;
  orgRole: string | null;
};

export type CreateTeamChannelInput = {
  organizationId: string;
  name: string;
  title?: string;
  topic?: string;
  visibility?: TeamChannelVisibility;
  memberIds?: string[];
};

function mapChannelRow(row: Record<string, unknown>): TeamChannelListItem {
  const visRaw = String(row.visibility ?? "public").toLowerCase();
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    channelKey: String(row.channel_key ?? ""),
    title: String(row.title ?? row.channel_key ?? "channel"),
    topic: row.topic != null ? String(row.topic) : null,
    visibility: visRaw === "private" ? "private" : "public",
    isArchived: Boolean(row.is_archived),
    isMember: Boolean(row.is_member),
    isAdmin: Boolean(row.is_admin),
    memberCount: Number(row.member_count ?? 0),
    lastMessageAt:
      row.last_message_at != null ? String(row.last_message_at) : null,
    lastMessagePreview:
      row.last_message_preview != null
        ? String(row.last_message_preview)
        : null,
    createdAt: row.created_at != null ? String(row.created_at) : null,
    createdBy: row.created_by != null ? String(row.created_by) : null,
  };
}

function isMissingRpcError(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code ?? "");
  const msg = String(error.message ?? "").toLowerCase();
  return (
    code === "PGRST202" ||
    code === "42883" ||
    msg.includes("could not find the function") ||
    msg.includes("schema cache")
  );
}

async function findChannelByKey(
  organizationId: string,
  channelKey: string,
): Promise<TeamChannelListItem | null> {
  const listed = await listTeamChannels(organizationId);
  return listed.find((c) => c.channelKey === channelKey) ?? null;
}

async function joinIfNeeded(
  existing: TeamChannelListItem,
): Promise<ChatConversationRow> {
  if (!existing.isMember) {
    try {
      return await joinTeamChannel(existing.id);
    } catch {
      return { id: existing.id } as ChatConversationRow;
    }
  }
  return { id: existing.id } as ChatConversationRow;
}

export async function ensureOrgDefaultOpsChannel(
  organizationId: string,
  spec: DefaultOpsChannel,
): Promise<ChatConversationRow | null> {
  const rpcName =
    spec.key === DAILY_SALES_CHANNEL_KEY
      ? "ensure_org_daily_sales_channel"
      : spec.key === LOADING_CHANNEL_KEY
        ? "ensure_org_loading_channel"
        : "ensure_org_ops_briefing_channel";
  const { data, error } = await supabase().rpc(
    rpcName as never,
    (spec.key === DAILY_SALES_CHANNEL_KEY || spec.key === LOADING_CHANNEL_KEY
      ? { p_organization_id: organizationId }
      : {
          p_organization_id: organizationId,
          p_channel_key: spec.key,
          p_title: spec.title,
          p_topic: spec.topic,
        }) as never,
  );
  if (!error) return (data ?? null) as ChatConversationRow | null;

  const existing = await findChannelByKey(organizationId, spec.key);
  if (existing) return joinIfNeeded(existing);

  if (!isMissingRpcError(error)) {
    throw new Error(`Failed to open #${spec.key}: ${error.message}`);
  }

  try {
    return await createTeamChannel({
      organizationId,
      name: spec.key,
      title: spec.title,
      topic: spec.topic,
      visibility: "public",
    });
  } catch (createErr) {
    const again = await findChannelByKey(organizationId, spec.key);
    if (again) return joinIfNeeded(again);
    if (__DEV__) {
      console.warn(
        `[ops-channel] could not create #${spec.key}`,
        createErr instanceof Error ? createErr.message : createErr,
      );
    }
    return null;
  }
}

export async function ensureOrgDailySalesChannel(
  organizationId: string,
): Promise<ChatConversationRow | null> {
  const spec = DEFAULT_OPS_CHANNELS.find((c) => c.key === DAILY_SALES_CHANNEL_KEY);
  return spec
    ? ensureOrgDefaultOpsChannel(organizationId, spec)
    : null;
}

export async function ensureDefaultOpsChannels(
  organizationId: string,
): Promise<void> {
  for (const spec of DEFAULT_OPS_CHANNELS) {
    await ensureOrgDefaultOpsChannel(organizationId, spec);
  }
}

async function fetchAllOrgRows<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const size = 200;
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}

export async function fetchOrgDailySalesReport(
  organizationId: string,
  through = previousIstCalendarDate(),
): Promise<DailySalesReportPayload | null> {
  const monthStart = `${through.slice(0, 7)}-01`;
  const monthEndIst = `${through}T23:59:59.999+05:30`;
  const monthStartIst = `${monthStart}T00:00:00+05:30`;
  const tripCols =
    "id, client_id, client_name, client_price, supplier_rate, sale_unit_rate, sale_rate_basis, load_tons, platform_fee, pickup_area, drop_location, pickup_date, created_at, status";

  const byPickup = await fetchAllOrgRows<DailySalesTripInput>((from, to) =>
    supabase()
      .from("trips")
      .select(tripCols)
      .eq("organization_id", organizationId)
      .is("deleted_at", null)
      .gte("pickup_date", monthStart)
      .lte("pickup_date", monthEndIst)
      .order("id", { ascending: true })
      .range(from, to)
      .then((res) => ({
        data: (res.data ?? null) as DailySalesTripInput[] | null,
        error: res.error,
      })),
  );

  const byCreated = await fetchAllOrgRows<DailySalesTripInput>((from, to) =>
    supabase()
      .from("trips")
      .select(tripCols)
      .eq("organization_id", organizationId)
      .is("deleted_at", null)
      .gte("created_at", monthStartIst)
      .lte("created_at", monthEndIst)
      .order("id", { ascending: true })
      .range(from, to)
      .then((res) => ({
        data: (res.data ?? null) as DailySalesTripInput[] | null,
        error: res.error,
      })),
  );

  const seen = new Set<string>();
  const trips: DailySalesTripInput[] = [];
  for (const row of [...byPickup, ...byCreated]) {
    const id = String((row as DailySalesTripInput & { id?: string }).id ?? "");
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    trips.push(row);
  }

  const missingNames = [
    ...new Set(
      trips
        .filter((t) => !String(t.client_name ?? "").trim())
        .map((t) => String(t.client_id ?? "").trim())
        .filter(Boolean),
    ),
  ];
  if (missingNames.length > 0) {
    const names = await fetchClientNamesById(missingNames);
    for (const trip of trips) {
      if (String(trip.client_name ?? "").trim()) continue;
      const n = names.get(String(trip.client_id ?? ""));
      if (n) trip.client_name = n;
    }
  }

  let hubs: DailySalesHubInput[] = [];
  try {
    hubs = await fetchAllOrgRows<DailySalesHubInput>((from, to) =>
      supabase()
        .from("client_warehouses")
        .select("client_id, city, state, name")
        .eq("organization_id", organizationId)
        .is("deleted_at", null)
        .order("id", { ascending: true })
        .range(from, to)
        .then((res) => ({
          data: (res.data ?? null) as DailySalesHubInput[] | null,
          error: res.error,
        })),
    );
  } catch {
    hubs = [];
  }

  if (trips.length === 0) return emptyDailySalesReport(through);
  return buildDailySalesReportFromTrips(trips, hubs, through);
}

function todayIstDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function sortTeamChannelsForInbox(
  channels: TeamChannelListItem[],
): TeamChannelListItem[] {
  const rank = (key: string) =>
    DEFAULT_OPS_CHANNELS.find((c) => c.key === key)?.sort ?? 80;
  return [...channels].sort((a, b) => {
    const diff = rank(a.channelKey) - rank(b.channelKey);
    if (diff !== 0) return diff;
    return (a.channelKey || a.title).localeCompare(b.channelKey || b.title);
  });
}

type LoadingTripRow = {
  id: string;
  trip_number: string | null;
  trip_code: string | null;
  trip_operational_code: string | null;
  booking_ref: string | null;
  client_id: string | null;
  client_name: string | null;
  pickup_area: string | null;
  drop_location: string | null;
  vehicle_display_number: string | null;
  driver_display_name: string | null;
  notes: string | null;
  finance_flag_note: string | null;
  compliance_exception_reason: string | null;
  compliance_resubmit_note: string | null;
  started_at: string | null;
  created_at: string | null;
  pickup_date: string | null;
  status: string | null;
};

async function fetchLoadingSinceByTrip(
  tripIds: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (tripIds.length === 0) return out;
  const { data, error } = await supabase()
    .from("trip_status_audit")
    .select("trip_id, status_to, changed_at")
    .in("trip_id", tripIds)
    .in("status_to", [...LOADING_YARD_STATUSES]);
  if (error || !data?.length) return out;
  for (const row of data as Array<{
    trip_id: string;
    status_to: string | null;
    changed_at: string | null;
  }>) {
    if (!isLoadingYardStatus(row.status_to)) continue;
    const at = String(row.changed_at ?? "").trim();
    if (!at) continue;
    const prev = out.get(row.trip_id);
    if (!prev || Date.parse(at) < Date.parse(prev)) out.set(row.trip_id, at);
  }
  return out;
}

async function fetchClientNamesById(
  clientIds: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(clientIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return out;
  const { data, error } = await supabase()
    .from("clients")
    .select("id, name, legal_name")
    .in("id", ids);
  if (error || !data?.length) return out;
  for (const row of data as Array<{
    id: string;
    name: string | null;
    legal_name: string | null;
  }>) {
    const label =
      String(row.name ?? "").trim() ||
      String(row.legal_name ?? "").trim();
    if (label) out.set(row.id, label);
  }
  return out;
}

export async function fetchOrgLoadingWatch(
  organizationId: string,
): Promise<LoadingWatchPayload | null> {
  const tripCols =
    "id, trip_number, trip_code, trip_operational_code, booking_ref, client_id, client_name, pickup_area, drop_location, vehicle_display_number, driver_display_name, notes, finance_flag_note, compliance_exception_reason, compliance_resubmit_note, started_at, created_at, pickup_date, status";

  const trips = await fetchAllOrgRows<LoadingTripRow>((from, to) =>
    supabase()
      .from("trips")
      .select(tripCols)
      .eq("organization_id", organizationId)
      .is("deleted_at", null)
      .in("status", [...LOADING_YARD_STATUSES])
      .order("id", { ascending: true })
      .range(from, to)
      .then((res) => ({
        data: (res.data ?? null) as LoadingTripRow[] | null,
        error: res.error,
      })),
  );

  const yard = trips.filter((row) => isLoadingYardStatus(row.status));
  const sinceByTrip = await fetchLoadingSinceByTrip(yard.map((t) => t.id));
  const namesByClient = await fetchClientNamesById(
    yard.map((t) => String(t.client_id ?? "")),
  );

  const rows = yard
    .map((row) => {
      const started = loadingDwellStartedAt({
        loading_since: sinceByTrip.get(row.id) ?? null,
        started_at: row.started_at,
        pickup_date: row.pickup_date,
        created_at: row.created_at,
      });
      const hours = hoursBetween(started);
      const pickup = String(row.pickup_area ?? "").trim();
      const drop = String(row.drop_location ?? "").trim();
      const fromTrip = String(row.client_name ?? "").trim();
      const fromMaster = namesByClient.get(String(row.client_id ?? "")) ?? "";
      return {
        trip_id: row.id,
        trip_ref: tripRefLabel(row),
        client_name: fromTrip || fromMaster || "",
        lane: [pickup, drop].filter(Boolean).join(" → "),
        vehicle: String(row.vehicle_display_number ?? "").trim() || null,
        driver: String(row.driver_display_name ?? "").trim() || null,
        hours,
        remarks: pickTripRemarks(row),
      };
    })
    .filter((row) => row.hours >= 24)
    .sort((a, b) => b.hours - a.hours || a.trip_ref.localeCompare(b.trip_ref));

  const allClear = rows.length === 0;
  return {
    kind: "loading_watch",
    report_date: todayIstDate(),
    stale_hours: 24,
    count: rows.length,
    trips: rows.slice(0, 80),
    note: allClear
      ? "Live check of trips in loading / at pickup. Nothing has sat 24 hours. Clock uses start or pickup time, not the last save."
      : "Still at loading past 24 hours — call the plant, driver, or client. Missing fields are marked not on file.",
  };
}

export async function fetchOrgOpsBriefing(
  organizationId: string,
  channelKey: string,
): Promise<OpsBriefing | null> {
  if (channelKey === LOADING_CHANNEL_KEY) {
    const watch = await fetchOrgLoadingWatch(organizationId);
    return watch ? loadingWatchToBriefing(watch) : null;
  }
  if (channelKey === DAILY_SALES_CHANNEL_KEY) {
    const sales = await fetchOrgDailySalesReport(organizationId);
    return sales ? salesReportToBriefing(sales) : null;
  }
  return null;
}

export async function listTeamChannels(
  organizationId: string,
  options?: { limit?: number },
): Promise<TeamChannelListItem[]> {
  const { data, error } = await supabase().rpc("list_team_chat_channels", {
    p_organization_id: organizationId,
    p_limit: Math.min(Math.max(options?.limit ?? 50, 1), 100),
  });
  if (error) {
    // Soft-empty when RPC not deployed yet (avoids Team tab hard-fail).
    if (isMissingRpcError(error)) return [];
    throw new Error(`Failed to load channels: ${error.message}`);
  }
  return ((data ?? []) as Record<string, unknown>[]).map(mapChannelRow);
}

export async function createTeamChannel(
  input: CreateTeamChannelInput,
): Promise<ChatConversationRow> {
  const key = normalizeTeamChannelKey(input.name);
  if (!key) throw new Error("Enter a channel name");
  const visibility = input.visibility === "private" ? "private" : "public";
  const title = input.title?.trim() || input.name.trim() || null;
  const topic = input.topic?.trim() || null;
  const memberIds =
    input.memberIds && input.memberIds.length > 0 ? input.memberIds : null;

  const { data, error } = await supabase().rpc("create_team_chat_channel", {
    p_organization_id: input.organizationId,
    p_channel_key: key,
    p_title: title,
    p_topic: topic,
    p_visibility: visibility,
    p_member_ids: memberIds,
  });

  if (!error) return data as ChatConversationRow;

  const msg = String(error.message ?? "");
  if (/already exists|23505/i.test(msg)) {
    throw new Error(`#${key} is taken — try another name`);
  }

  // Legacy ensure_chat_channel has no visibility metadata — never silently
  // downgrade an explicit private create. Refuse until team RPCs are live.
  if (isMissingRpcError(error)) {
    if (visibility === "private") {
      throw new Error(
        "Private channels require the team channel API. Try again after sync, or create a public channel.",
      );
    }
    const { ensureChatChannel } = await import("./chatPlatform.service");
    const row = await ensureChatChannel(
      input.organizationId,
      key,
      title ?? undefined,
    );
    if (memberIds && memberIds.length > 0) {
      try {
        await inviteTeamChannelMembers(row.id, memberIds);
      } catch {
        // Invite RPC may also be missing — channel still created for self.
      }
    }
    return row;
  }

  throw new Error(msg || "Failed to create channel");
}

export async function joinTeamChannel(
  conversationId: string,
): Promise<ChatConversationRow> {
  const { data, error } = await supabase().rpc("join_team_chat_channel", {
    p_conversation_id: conversationId,
  });
  if (error) throw new Error(error.message || "Failed to join channel");
  return data as ChatConversationRow;
}

export async function leaveTeamChannel(conversationId: string): Promise<void> {
  const { error } = await supabase().rpc("leave_team_chat_channel", {
    p_conversation_id: conversationId,
  });
  if (error) throw new Error(error.message || "Failed to leave channel");
}

export async function inviteTeamChannelMembers(
  conversationId: string,
  memberIds: string[],
): Promise<number> {
  if (memberIds.length === 0) return 0;
  const { data, error } = await supabase().rpc(
    "invite_team_chat_channel_members",
    {
      p_conversation_id: conversationId,
      p_member_ids: memberIds,
    },
  );
  if (error) throw new Error(error.message || "Failed to invite members");
  return Number(data ?? 0);
}

export async function listTeamChannelMembers(
  conversationId: string,
): Promise<TeamChannelMember[]> {
  const { data, error } = await supabase().rpc(
    "list_team_chat_channel_members",
    {
      p_conversation_id: conversationId,
    },
  );
  if (error) throw new Error(error.message || "Failed to load members");
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    userId: String(row.user_id),
    participantRole: String(row.participant_role ?? "member"),
    joinedAt: row.joined_at != null ? String(row.joined_at) : null,
    fullName: String(row.full_name ?? "Member"),
    avatarUrl: row.avatar_url != null ? String(row.avatar_url) : null,
    avatarSeed: row.avatar_seed != null ? String(row.avatar_seed) : null,
    orgRole: row.org_role != null ? String(row.org_role) : null,
  }));
}

export async function updateTeamChannel(
  conversationId: string,
  patch: {
    title?: string;
    topic?: string;
    visibility?: TeamChannelVisibility;
  },
): Promise<ChatConversationRow> {
  const { data, error } = await supabase().rpc("update_team_chat_channel", {
    p_conversation_id: conversationId,
    p_title: patch.title?.trim() || null,
    p_topic: patch.topic?.trim() || null,
    p_visibility: patch.visibility ?? null,
  });
  if (error) throw new Error(error.message || "Failed to update channel");
  return data as ChatConversationRow;
}

export async function archiveTeamChannel(
  conversationId: string,
): Promise<void> {
  const { error } = await supabase().rpc("archive_team_chat_channel", {
    p_conversation_id: conversationId,
  });
  if (error) throw new Error(error.message || "Failed to archive channel");
}
