/**
 * Lightweight network DM helpers — safe to import from Story / Network UI
 * without pulling the full chat.service graph (compose, lanes, ratings, …).
 */
import type { Json } from "@/lib/database.types";
import { supabase } from "@/lib/supabase";
import type { ConversationImagePreview } from "../utils/conversationImagePreview.util";
import { resolveDocumentShareDisplay } from "../utils/documentShareDisplay.util";
import type {
  NetworkConversationRow,
  NetworkMessageRow,
} from "../types/chat.types";

const CONV_SELECT =
  "id,org_a_id,org_b_id,org_a_name,org_b_name,last_message_at,last_message_preview,unread_count_a,unread_count_b,created_at,updated_at";

const MSG_SELECT =
  "id, conversation_id, content, sender_org_id, sender_name, sender_user_id, created_at, is_read_by_other, read_at, metadata";

export async function getOrCreateNetworkConversation(params: {
  orgId: string;
  orgName: string;
  partnerOrgId: string;
  partnerOrgName: string;
}): Promise<NetworkConversationRow> {
  const { orgId, orgName, partnerOrgId, partnerOrgName } = params;
  // Canonical ordering ensures one row per pair
  const [aId, bId] = [orgId, partnerOrgId].sort();
  const [aName, bName] =
    aId === orgId ? [orgName, partnerOrgName] : [partnerOrgName, orgName];

  const { data: existing, error: selectError } = await supabase()
    .from("network_conversations")
    .select(CONV_SELECT)
    .eq("org_a_id", aId)
    .eq("org_b_id", bId)
    .maybeSingle();

  if (selectError) throw selectError;
  if (existing) return existing;

  const { data, error } = await supabase()
    .from("network_conversations")
    .insert({
      org_a_id: aId,
      org_b_id: bId,
      org_a_name: aName,
      org_b_name: bName,
    })
    .select(CONV_SELECT)
    .single();

  if (error) throw error;
  return data;
}

export async function sendNetworkMessage(params: {
  conversationId: string;
  senderOrgId: string;
  senderUserId: string | null;
  senderName: string;
  content: string;
  metadata?: Record<string, unknown> | null;
}): Promise<NetworkMessageRow> {
  const {
    conversationId,
    senderOrgId,
    senderUserId,
    senderName,
    content,
    metadata,
  } = params;

  const { data, error } = await supabase()
    .from("network_messages")
    .insert({
      conversation_id: conversationId,
      sender_org_id: senderOrgId,
      sender_user_id: senderUserId,
      sender_name: senderName,
      content,
      ...(metadata && Object.keys(metadata).length > 0 ? { metadata: metadata as Json } : {}),
    })
    .select(MSG_SELECT)
    .single();

  if (error) throw error;
  return data as NetworkMessageRow;
}

/** Unsend an unread DM. No-op if the other org has already seen it. */
export async function unsendNetworkMessage(params: {
  messageId: string;
  senderUserId: string;
}): Promise<void> {
  const { error } = await supabase()
    .from("network_messages")
    .delete()
    .eq("id", params.messageId)
    .eq("sender_user_id", params.senderUserId)
    .eq("is_read_by_other", false);
  if (error) throw new Error(`Could not delete message: ${error.message}`);
  await supabase()
    .from("chat_messages")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", params.messageId)
    .is("deleted_at", null);
}

/** Newest shared photo per partner DM, for the inbox thumbnail. */
export async function listLatestNetworkImagePreviews(
  conversationIds: string[],
): Promise<Record<string, ConversationImagePreview>> {
  const ids = [...new Set(conversationIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return {};
  const { data, error } = await supabase()
    .from("network_messages")
    .select("conversation_id, content, metadata, created_at")
    .in("conversation_id", ids)
    .or(
      "content.ilike.Shared document:%,content.ilike.%.png%,content.ilike.%.jpg%,content.ilike.%.jpeg%,content.ilike.%.webp%",
    )
    .order("created_at", { ascending: false })
    .limit(Math.min(ids.length * 4, 200));
  if (error) return {};

  const out: Record<string, ConversationImagePreview> = {};
  for (const row of data ?? []) {
    const conversationId = String(
      (row as { conversation_id?: string }).conversation_id ?? "",
    );
    if (!conversationId || out[conversationId]) continue;
    const content = (row as { content?: string | null }).content ?? null;
    const metadata =
      (row as { metadata?: Record<string, unknown> | null }).metadata ?? null;
    const display = resolveDocumentShareDisplay({ content: content ?? "", metadata });
    if (display?.isImage && display.storagePath) {
      out[conversationId] = { url: "", storagePath: display.storagePath };
      continue;
    }
    const raw = String(content ?? "").trim();
    if (/^https?:\/\/.+\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(raw)) {
      out[conversationId] = { url: raw, storagePath: null };
    }
  }
  return out;
}
