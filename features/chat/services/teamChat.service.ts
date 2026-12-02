/**
 * Workspace Team chat — Phase A client helpers.
 *
 * Uses existing identity / membership + `ensure_direct_chat` / `chat_conversations`.
 * No schema changes. Authorization remains server-side; UI filters are not a security boundary.
 */
import { supabase } from "@/lib/supabase";
import { resolveDocumentShareDisplay } from "@/features/chat/utils/documentShareDisplay.util";
import type { ConversationImagePreview } from "@/features/chat/utils/conversationImagePreview.util";
import { getOrganizationMembersShared } from "@/features/organization/services/members.service";
import type { OrgMember } from "@/types/organization";

import { ensureDirectChat } from "./chatPlatform.service";
import type { ChatConversationRow } from "../types/chatPlatform.types";

export type TeamMemberCandidate = {
  userId: string;
  fullName: string;
  role: OrgMember["role"];
  avatarUrl: string | null;
  avatarSeed: string | null;
};

export type TeamDirectConversation = {
  id: string;
  organizationId: string;
  channelKey: string | null;
  peerUserId: string | null;
  title: string | null;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  metadata: Record<string, unknown>;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isActiveNonDriverMember(m: OrgMember, selfUserId: string): boolean {
  if (!m.user_id || m.user_id === selfUserId) return false;
  if (m.status !== "active") return false;
  if (String(m.role).toLowerCase() === "driver") return false;
  return true;
}

/**
 * `ensure_direct_chat` stores peers as `dm:<uuidA>:<uuidB>` (sorted), not in metadata.
 * Resolve the other participant relative to the signed-in user.
 */
export function peerUserIdFromDirectChannelKey(
  channelKey: string | null | undefined,
  selfUserId: string,
): string | null {
  const key = String(channelKey ?? "").trim();
  const self = String(selfUserId ?? "").trim();
  if (!key || !self) return null;
  const m = /^dm:([^:]+):([^:]+)$/i.exec(key);
  if (!m) return null;
  const a = String(m[1] ?? "").trim();
  const b = String(m[2] ?? "").trim();
  if (!UUID_RE.test(a) || !UUID_RE.test(b)) return null;
  if (a === self) return b;
  if (b === self) return a;
  return null;
}

/**
 * Active workspace members eligible for Team 1:1 (excludes self + drivers).
 * Prefers `list_team_chat_eligible_user_ids` so roster matches chat_participants
 * FK (auth.users). Falls back to org roster when the RPC is not deployed yet.
 */
/**
 * Overlay avatar_url / avatar_seed from public.profiles so Team chat matches
 * Workspace Account (profile page) — never invent seeds from user ids.
 */
async function enrichTeamMemberAvatars(
  candidates: TeamMemberCandidate[],
): Promise<TeamMemberCandidate[]> {
  const ids = candidates.map((m) => m.userId).filter(Boolean);
  if (ids.length === 0) return candidates;

  // Cosmetic overlay only — a profiles lookup failure must never drop the roster.
  let data: unknown[] | null = null;
  try {
    const res = await supabase()
      .from("profiles")
      .select("id, avatar_url, avatar_seed, full_name")
      .in("id", ids);
    if (res.error) return candidates;
    data = res.data;
  } catch {
    return candidates;
  }
  if (!data?.length) return candidates;

  const byId = new Map(
    data.map((row) => [
      String((row as { id: string }).id),
      row as {
        id: string;
        avatar_url: string | null;
        avatar_seed: string | null;
        full_name: string | null;
      },
    ]),
  );

  return candidates.map((m) => {
    const row = byId.get(m.userId);
    if (!row) return m;
    // Prefer live profiles row (source of truth for Account / Edit profile).
    const avatarUrl = (row.avatar_url ?? "").trim() || (m.avatarUrl ?? "").trim() || null;
    const avatarSeed =
      (row.avatar_seed ?? "").trim() || (m.avatarSeed ?? "").trim() || null;
    const fullName =
      (row.full_name ?? "").trim() ||
      (m.fullName.trim() && m.fullName !== "Teammate" ? m.fullName : "") ||
      m.fullName;
    return { ...m, avatarUrl, avatarSeed, fullName };
  });
}

export async function listTeamChatMembers(
  organizationId: string,
  selfUserId: string,
): Promise<TeamMemberCandidate[]> {
  const { error, members } = await getOrganizationMembersShared(organizationId);
  if (error) throw error;

  const base = (members ?? [])
    .filter((m) => isActiveNonDriverMember(m, selfUserId))
    .map((m) => ({
      userId: m.user_id,
      fullName: (m.full_name || m.email || "Teammate").trim(),
      role: m.role,
      avatarUrl: (m.avatar_url ?? "").trim() || null,
      avatarSeed: (m.avatar_seed ?? "").trim() || null,
    }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  const { data: eligibleIds, error: eligibleErr } = await supabase().rpc(
    "list_team_chat_eligible_user_ids",
    { p_organization_id: organizationId },
  );

  let roster = base;
  if (!eligibleErr && Array.isArray(eligibleIds)) {
    // SETOF uuid → string[]; legacy uuid[] scalar also arrives as string[].
    const allow = new Set(
      (eligibleIds as unknown[])
        .map((id) => {
          if (id == null) return "";
          if (typeof id === "string" || typeof id === "number") return String(id);
          if (typeof id === "object" && "user_id" in (id as object)) {
            return String((id as { user_id: unknown }).user_id ?? "");
          }
          return String(id);
        })
        .filter(Boolean),
    );
    roster = base.filter((m) => allow.has(m.userId));
  }

  return enrichTeamMemberAvatars(roster);
}

/**
 * Workspace direct conversations only (`conversation_type = direct`, no trip).
 * Deliberately avoids raw `get_chat_inbox` (mixes trip rooms).
 */
export async function listTeamDirectConversations(
  organizationId: string,
  selfUserId: string,
  options?: { limit?: number; before?: string },
): Promise<TeamDirectConversation[]> {
  const limit = Math.min(Math.max(options?.limit ?? 40, 1), 50);
  let q = supabase()
    .from("chat_conversations")
    .select(
      "id, organization_id, conversation_type, channel_key, title, trip_id, last_message_at, last_message_preview, metadata, created_at",
    )
    .eq("organization_id", organizationId)
    .eq("conversation_type", "direct")
    .is("trip_id", null)
    .eq("is_archived", false)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(limit);

  if (options?.before) {
    q = q.lt("last_message_at", options.before);
  }

  const { data, error } = await q;
  if (error) throw new Error(`Failed to load team conversations: ${error.message}`);

  return (data ?? []).map((row) => {
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    const channelKey =
      row.channel_key != null ? String(row.channel_key) : null;
    const peerFromMeta = meta.peer_user_id ?? meta.peerUserId ?? null;
    const peerFromKey = peerUserIdFromDirectChannelKey(channelKey, selfUserId);
    const peerUserId =
      peerFromKey ||
      (peerFromMeta != null ? String(peerFromMeta) : null);

    return {
      id: String(row.id),
      organizationId: String(row.organization_id),
      channelKey,
      peerUserId,
      title: row.title != null ? String(row.title) : null,
      lastMessageAt: row.last_message_at != null ? String(row.last_message_at) : null,
      lastMessagePreview:
        row.last_message_preview != null ? String(row.last_message_preview) : null,
      metadata: meta,
    };
  });
}

/**
 * Newest image document per conversation, for inbox thumbnail strips.
 * One bounded read across the visible channels and direct messages.
 */
export async function listLatestImageDocumentPreviews(
  conversationIds: string[],
): Promise<Record<string, ConversationImagePreview>> {
  const ids = [...new Set(conversationIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return {};
  const { data, error } = await supabase()
    .from("chat_messages")
    .select("conversation_id, content, metadata, message_type, created_at")
    .in("conversation_id", ids)
    .in("message_type", ["image", "document", "document_share", "document_upload"])
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(Math.min(ids.length * 4, 200));
  if (error) return {};

  const out: Record<string, ConversationImagePreview> = {};
  for (const row of data ?? []) {
    const conversationId = String((row as { conversation_id?: string }).conversation_id ?? "");
    if (!conversationId || out[conversationId]) continue;
    const messageType = String((row as { message_type?: string }).message_type ?? "");
    const content = (row as { content?: string | null }).content ?? null;
    const metadata = (row as { metadata?: Record<string, unknown> | null }).metadata ?? null;
    if (messageType === "image") {
      const path =
        (typeof metadata?.storage_path === "string" && metadata.storage_path.trim()) ||
        (content && !/^https?:\/\//i.test(content) ? content.trim() : "");
      if (!path) continue;
      out[conversationId] = { url: "", storagePath: path };
      continue;
    }
    const display = resolveDocumentShareDisplay({ content: content ?? "", metadata });
    if (!display?.isImage || !display.storagePath) continue;
    out[conversationId] = { url: "", storagePath: display.storagePath };
  }
  return out;
}

export async function openTeamDirectChat(
  organizationId: string,
  peerUserId: string,
): Promise<ChatConversationRow> {
  return ensureDirectChat(organizationId, peerUserId);
}

/**
 * Resolve teammate profile avatars for DM peers missing from the eligible roster
 * (e.g. historical chats). Same fields as Workspace Account.
 */
export type TeamPeerProfileSlice = Pick<
  TeamMemberCandidate,
  "fullName" | "avatarUrl" | "avatarSeed"
>;

/** Persist/Query restore turns Map into a plain object — always coerce before `.get`. */
export function asTeamPeerProfileMap(raw: unknown): Map<string, TeamPeerProfileSlice> {
  if (raw instanceof Map) {
    return raw as Map<string, TeamPeerProfileSlice>;
  }
  const map = new Map<string, TeamPeerProfileSlice>();
  if (!raw || typeof raw !== "object") return map;
  const maybeMap = raw as { get?: unknown; entries?: () => Iterable<[string, TeamPeerProfileSlice]> };
  if (typeof maybeMap.entries === "function") {
    try {
      for (const [key, value] of maybeMap.entries()) {
        if (value) map.set(String(key), value);
      }
      if (map.size > 0) return map;
    } catch {
      /* fall through to Object.entries */
    }
  }
  for (const [key, value] of Object.entries(
    raw as Record<string, TeamPeerProfileSlice>,
  )) {
    if (value && typeof value === "object") map.set(key, value);
  }
  return map;
}

export async function resolveTeamPeerProfiles(
  userIds: string[],
): Promise<Record<string, TeamPeerProfileSlice>> {
  const out: Record<string, TeamPeerProfileSlice> = {};
  const ids = [...new Set(userIds.map((id) => String(id ?? "").trim()).filter(Boolean))];
  if (ids.length === 0) return out;

  const { data, error } = await supabase()
    .from("profiles")
    .select("id, full_name, avatar_url, avatar_seed")
    .in("id", ids);
  if (error || !data?.length) return out;

  for (const row of data as Array<{
    id: string;
    full_name: string | null;
    avatar_url: string | null;
    avatar_seed: string | null;
  }>) {
    out[String(row.id)] = {
      fullName: (row.full_name ?? "").trim() || "Teammate",
      avatarUrl: (row.avatar_url ?? "").trim() || null,
      avatarSeed: (row.avatar_seed ?? "").trim() || null,
    };
  }
  return out;
}
