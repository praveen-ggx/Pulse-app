import type { MessageDeliveryStatus } from "@/features/chat/types/chat.types";
import type { ChatParticipantCursor } from "@/features/chat/services/chatPlatform.service";

export function peerReadSummary(
  cursors: ChatParticipantCursor[],
  selfUserId: string | null,
): { minReadAt: string | null; peerHasOpened: boolean } {
  const peers = cursors.filter((c) => c.userId && c.userId !== selfUserId);
  let minReadAt: string | null = null;
  let peerHasOpened = false;
  for (const peer of peers) {
    const at = (peer.lastReadAt ?? "").trim();
    if (!at) continue;
    peerHasOpened = true;
    if (!minReadAt || at < minReadAt) minReadAt = at;
  }
  return { minReadAt, peerHasOpened };
}

/**
 * Team / platform ticks: ✓ sent, ✓✓ delivered, blue ✓✓ seen.
 * Seen uses the slowest other participant's `last_read_at`.
 */
export function resolvePlatformOutgoingDeliveryStatus(params: {
  messageId: string;
  createdAt: string;
  failed?: boolean;
  minPeerReadAt: string | null;
  peerHasOpened: boolean;
}): MessageDeliveryStatus {
  if (params.failed) return "failed";
  if (params.messageId.startsWith("optimistic-")) return "sending";
  const created = Date.parse(params.createdAt);
  const readAt = params.minPeerReadAt ? Date.parse(params.minPeerReadAt) : NaN;
  if (Number.isFinite(created) && Number.isFinite(readAt) && readAt >= created) {
    return "read";
  }
  if (params.peerHasOpened) return "delivered";
  return "sent";
}

/** Unsend is allowed until the other party has seen the message. */
export function canUnsendOutgoing(
  status?: MessageDeliveryStatus | null,
): boolean {
  return status !== "read";
}

export type ChatSeenViewer = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  avatarSeed: string | null;
  seenAt: string | null;
};

function isPlaceholderPersonName(name: string | null | undefined): boolean {
  const n = String(name ?? "").trim().toLowerCase();
  return !n || n === "member" || n === "teammate" || n === "user";
}

export type CursorIdentityOverlay = {
  userId: string;
  name?: string | null;
  avatarUrl?: string | null;
  avatarSeed?: string | null;
};

/** Fill names/avatars from the team roster so seen-by never shows a blank Member. */
export function overlayCursorIdentities(
  cursors: ChatParticipantCursor[],
  people: CursorIdentityOverlay[],
): ChatParticipantCursor[] {
  if (cursors.length === 0) return cursors;
  const byId = new Map<string, CursorIdentityOverlay>();
  for (const person of people) {
    if (person.userId) byId.set(person.userId, person);
  }
  return cursors.map((cursor) => {
    const overlay = byId.get(cursor.userId);
    const overlayName = String(overlay?.name ?? "").trim();
    const currentName = String(cursor.name ?? "").trim();
    const name =
      !isPlaceholderPersonName(overlayName)
        ? overlayName
        : !isPlaceholderPersonName(currentName)
          ? currentName
          : overlayName || currentName || "Member";
    const avatarUrl =
      (overlay?.avatarUrl ?? "").trim() ||
      (cursor.avatarUrl ?? "").trim() ||
      null;
    const avatarSeed =
      (overlay?.avatarSeed ?? "").trim() ||
      (cursor.avatarSeed ?? "").trim() ||
      null;
    return { ...cursor, name, avatarUrl, avatarSeed };
  });
}

export function viewersForOutgoingMessage(params: {
  createdAt: string;
  selfUserId: string | null;
  cursors: ChatParticipantCursor[];
}): { seen: ChatSeenViewer[]; waiting: ChatSeenViewer[] } {
  const created = Date.parse(params.createdAt);
  const seen: ChatSeenViewer[] = [];
  const waiting: ChatSeenViewer[] = [];
  for (const cursor of params.cursors) {
    if (!cursor.userId || cursor.userId === params.selfUserId) continue;
    const person: ChatSeenViewer = {
      userId: cursor.userId,
      name: cursor.name?.trim() || "Member",
      avatarUrl: cursor.avatarUrl ?? null,
      avatarSeed: cursor.avatarSeed ?? null,
      seenAt: cursor.lastReadAt,
    };
    const readAt = cursor.lastReadAt ? Date.parse(cursor.lastReadAt) : NaN;
    if (Number.isFinite(created) && Number.isFinite(readAt) && readAt >= created) {
      seen.push(person);
    } else {
      waiting.push(person);
    }
  }
  seen.sort((a, b) => String(b.seenAt ?? "").localeCompare(String(a.seenAt ?? "")));
  waiting.sort((a, b) => a.name.localeCompare(b.name));
  return { seen, waiting };
}

export function formatReceiptTime(iso: string | null, now = Date.now()): string {
  if (!iso) return "Unread";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "Unread";
  const delta = now - t;
  if (delta < 45_000) return "Just now";
  if (delta < 3_600_000) {
    const m = Math.max(1, Math.round(delta / 60_000));
    return `${m} min ago`;
  }
  const d = new Date(t);
  const time = d.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  if (t >= startOfToday.getTime()) return time;
  const yday = startOfToday.getTime() - 86_400_000;
  if (t >= yday) return `Yesterday ${time}`;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function receiptHeadline(seen: ChatSeenViewer[], waiting: ChatSeenViewer[]): string {
  if (seen.length === 0 && waiting.length === 0) return "No one else is in this thread";
  if (seen.length === 0) {
    if (waiting.length === 1) return `Waiting on ${waiting[0]?.name ?? "teammate"}`;
    return `Sent · ${waiting.length} unread`;
  }
  if (waiting.length === 0) {
    if (seen.length === 1) return `Seen by ${seen[0]?.name ?? "teammate"}`;
    return `Seen by everyone · ${seen.length}`;
  }
  return `Seen by ${seen.length} · ${waiting.length} unread`;
}
