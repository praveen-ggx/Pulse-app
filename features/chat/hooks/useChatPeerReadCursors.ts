import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/lib/queryKeys";
import { subscribeSharedPostgresChanges } from "@/lib/realtimeRegistry";
import {
  listChatParticipantCursors,
  type ChatParticipantCursor,
} from "@/features/chat/services/chatPlatform.service";
import { peerReadSummary } from "@/features/chat/utils/platformDeliveryStatus.util";

/**
 * Other members' `chat_participants.last_read_at` for outgoing ticks.
 * Live-updates when a peer opens the thread.
 */
export function useChatPeerReadCursors(
  conversationId: string | null,
  selfUserId: string | null,
) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.chatPlatform.participants(conversationId ?? "_"),
    queryFn: () => listChatParticipantCursors(conversationId!),
    enabled: Boolean(conversationId),
    staleTime: 15_000,
  });

  useEffect(() => {
    if (!conversationId) return;
    const key = queryKeys.chatPlatform.participants(conversationId);
    return subscribeSharedPostgresChanges(
      `chat_participants:conv:${conversationId}`,
      [
        {
          event: "*",
          schema: "public",
          table: "chat_participants",
          filter: `conversation_id=eq.${conversationId}`,
        },
      ],
      (payload) => {
        const row = (payload.new ?? payload.old) as {
          user_id?: string;
          last_read_at?: string | null;
        } | null;
        if (!row?.user_id) {
          void qc.invalidateQueries({ queryKey: key });
          return;
        }
        qc.setQueryData<ChatParticipantCursor[]>(key, (old) => {
          const next = [...(old ?? [])];
          const idx = next.findIndex((c) => c.userId === row.user_id);
          const prev = idx >= 0 ? next[idx] : null;
          const cursor: ChatParticipantCursor = {
            userId: row.user_id!,
            lastReadAt: row.last_read_at ?? null,
            name: prev?.name ?? "Member",
            avatarUrl: prev?.avatarUrl ?? null,
            avatarSeed: prev?.avatarSeed ?? null,
          };
          if (idx >= 0) next[idx] = cursor;
          else next.push(cursor);
          return next;
        });
      },
    );
  }, [conversationId, qc]);

  const cursors = query.data ?? [];
  return { ...peerReadSummary(cursors, selfUserId), cursors };
}
