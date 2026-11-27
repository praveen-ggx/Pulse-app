/**
 * Workspace Team scope — Slack-like channels + 1:1 member chats.
 *
 * `inbox`  — channels + DMs + member strip
 * `thread` — conversation detail (desktop main / mobile push)
 * `full`   — mobile self-contained (inbox until a chat is opened)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import {
  ArrowLeft,
  Hash,
  Lock,
  Plus,
  Settings,
  Users,
} from "lucide-react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import Theme from "@/constants/Theme";
import { ROUTES } from "@/lib/routes";
import { useAuth } from "@/contexts/AuthContext";
import { ChatPartyAvatar } from "@/features/chat/components/ChatPartyAvatar";
import { ChatMobileComposer } from "@/features/chat/components/ChatMobileComposer";
import {
  DocumentShareSheet,
  type ChatTripReference,
  type DocumentSharePayload,
} from "@/features/chat/components/DocumentShareSheet";
import { useDocumentPreview } from "@/features/chat/components/DocumentPreviewModal";
import { ChatSlackDesktopThreadHeader } from "@/features/chat/components/desktop/ChatSlackDesktopChrome";
import {
  ChatSlackPeopleStrip,
  type SlackPeopleItem,
} from "@/features/chat/components/mobile/ChatSlackMobileChrome";
import {
  SLACK_AVATAR,
  SLACK_MOBILE,
  SLACK_TYPE,
} from "@/features/chat/components/mobile/chatSlackMobile.styles";
import { ChatSlackMessageRow } from "@/features/chat/components/mobile/ChatSlackMessageRow";
import { ChatOpsBriefingImage } from "@/features/chat/components/shared/ChatOpsBriefingImage";
import { ChatDateDivider } from "@/features/chat/components/shared/ChatDateDivider";
import { ChatHistoryExpiryNotice } from "@/features/chat/components/shared/ChatHistoryExpiryNotice";
import { ChatInboxImagePreviewStrip } from "@/features/chat/components/shared/ChatInboxImagePreviewStrip";
import {
  ChatSlackDocumentAttachment,
  ChatSlackDocumentAttachmentCompact,
} from "@/features/chat/components/shared/ChatSlackDocumentAttachment";
import { NetworkTabErrorBoundary } from "@/components/network/NetworkTabErrorBoundary";
import { ChatListSkeleton } from "@/features/chat/components/shared/ChatListSkeleton";
import { ChatThreadSkeleton } from "@/features/chat/components/shared/ChatThreadSkeleton";
import { BrowseTeamChannelsModal } from "@/features/chat/components/team/BrowseTeamChannelsModal";
import { CreateTeamChannelModal } from "@/features/chat/components/team/CreateTeamChannelModal";
import { TeamChannelSettingsModal } from "@/features/chat/components/team/TeamChannelSettingsModal";
import { useChatPeerReadCursors } from "@/features/chat/hooks/useChatPeerReadCursors";
import { useChatThreadRealtime } from "@/features/chat/hooks/useChatThreadRealtime";
import { useTeamChannels } from "@/features/chat/hooks/useTeamChannels";
import { useTeamConversations } from "@/features/chat/hooks/useTeamConversations";
import { listLatestImageDocumentPreviews } from "@/features/chat/services/teamChat.service";
import {
  deletePlatformChatMessage,
  listChatReactions,
  markChatConversationRead,
  sendPlatformChatMessage,
  toggleChatReaction,
} from "@/features/chat/services/chatPlatform.service";
import { toggleReactionOptimistic } from "@/features/chat/utils/toggleReactionOptimistic.util";
import {
  asTeamPeerProfileMap,
  resolveTeamPeerProfiles,
  type TeamMemberCandidate,
} from "@/features/chat/services/teamChat.service";
import {
  fetchOrgOpsBriefing,
  listTeamChannelMembers,
  type TeamChannelListItem,
} from "@/features/chat/services/teamChannel.service";
import { listChatHubRecentTrips } from "@/features/chat/services/chatDocumentHub.service";
import type { ReplyPreviewData } from "@/features/chat/components/shared/ChatReplyPreview";
import type { ChatComposerSendMeta } from "@/features/chat/hooks/useChatMentionComposer";
import {
  hasBroadcastMention,
  splitMentionSegments,
  toMentionHandle,
  type ChatMentionCandidate,
} from "@/features/chat/utils/chatMentions.util";
import type { ChatPlatformMessageRow } from "@/features/chat/types/chatPlatform.types";
import { generateClientMessageId } from "@/features/chat/utils/chatOutbox.util";
import {
  canUnsendOutgoing,
  overlayCursorIdentities,
  resolvePlatformOutgoingDeliveryStatus,
} from "@/features/chat/utils/platformDeliveryStatus.util";
import { queryKeys } from "@/lib/queryKeys";
import {
  isChatDocumentShareMessage,
  resolveDocumentShareDisplay,
} from "@/features/chat/utils/documentShareDisplay.util";
import {
  resolveChatDocumentStorageUrl,
  tryChatDocumentBlobObjectUrl,
} from "@/features/chat/utils/resolveChatDocumentUrl.util";
import { buildDocumentRuns } from "@/features/chat/utils/documentAttachmentRun.util";
import { formatChatInboxTime } from "@/features/chat/utils/formatChatInboxTime.util";
import { formatChatPartyHandle } from "@/features/chat/utils/partyDisplay";
import { buildSlackMessageGroupMap } from "@/features/chat/utils/slackMessageGroup.util";
import {
  DAILY_SALES_CHANNEL_KEY,
  emptyDailySalesReport,
} from "@/features/chat/utils/dailySalesReport.util";
import {
  isDefaultOpsChannel,
  loadingWatchToBriefing,
  opsChannelSpec,
  parseOpsBriefing,
  sampleOpsBriefing,
  salesReportToBriefing,
} from "@/features/chat/utils/opsBriefing.util";
/** Keep in-file: Metro/Hermes can drop the named import and throw at runtime. */
const LOADING_CHANNEL_KEY = "loading";
import {
  channelDisplayTitle,
  formatChannelHandle,
} from "@/features/chat/utils/teamChannelSlug.util";
import type { ResolvedPartyAvatarIdentity } from "@/lib/entityIdentity";

export type TeamChatScopeVariant = "full" | "inbox" | "thread";

type Props = {
  bottomPad?: number;
  /** `inbox` = list only; `thread` = detail only; `full` = mobile list↔thread. */
  variant?: TeamChatScopeVariant;
  selectedId?: string | null;
  onSelectConversation?: (conversationId: string | null) => void;
  /** Shown on thread variant (e.g. mobile detail back). */
  onBack?: () => void;
  onComposeOpenChange?: (open: boolean) => void;
};

type OptimisticRow = ChatPlatformMessageRow & { _failed?: boolean };

type TeamThreadListItem =
  | OptimisticRow
  | { __dateDivider: true; dateStr: string; id: string };

function isTeamDateDivider(
  item: TeamThreadListItem,
): item is { __dateDivider: true; dateStr: string; id: string } {
  return "__dateDivider" in item && item.__dateDivider === true;
}

/** "Shared document: POD.pdf · TRP037 (Apollo)" → compact file chip data. */
function inboxDocPreview(preview: string): {
  documentName: string;
  extension: string;
  isImage: boolean;
} {
  const body = preview.replace(/^Shared document:\s*/i, "");
  const name = body.split(" · ")[0]?.trim() || body;
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  return {
    documentName: body,
    extension: ext,
    isImage: ["png", "jpg", "jpeg", "gif", "webp", "heic"].includes(ext),
  };
}

/** Caption above a shared file — the tagged trip reference, if any. */
/** Card size inside a side-by-side multi-file row (Slack file grid). */
const DOC_RUN_CARD_W = 232;
const DOC_RUN_PREVIEW_H = 140;

function docCaption(row: { metadata?: Record<string, unknown> | null }): string {
  const label = String(row.metadata?.trip_label ?? "").trim();
  if (!label) return "";
  const party = String(row.metadata?.party_name ?? "").trim();
  return `#${toMentionHandle(label)}${party ? ` · ${party}` : ""}`;
}

function memberIdentity(m: TeamMemberCandidate): ResolvedPartyAvatarIdentity {
  // Use the same profile fields as Workspace / Account — never invent a seed
  // from userId (that hashes to a random Memoji and hides the real avatar).
  return {
    displayName: m.fullName,
    entityType: "client",
    avatarUrl: m.avatarUrl,
    avatarSeed: m.avatarSeed,
  };
}

function shortDisplayName(fullName: string): string {
  const t = fullName.trim();
  if (!t) return "Teammate";
  return t.split(/\s+/)[0] || t;
}

function teamRoleBadge(role?: string | null): string {
  return (
    String(role ?? "teammate")
      .replace(/_/g, " ")
      .trim()
      .toUpperCase() || "TEAM"
  );
}

function teamPartyLine(fullName: string, role?: string | null): string {
  const handle = formatChatPartyHandle(fullName);
  const roleLabel = teamRoleBadge(role);
  if (handle) return `${roleLabel} · ${handle}`;
  return roleLabel;
}

function TeamMemberStripSkeleton() {
  return (
    <View style={styles.memberStripSkeleton} accessibilityLabel="Loading team members">
      <Text style={styles.memberStripSkeletonLabel}>Team members</Text>
      <View style={styles.memberStripSkeletonRow}>
        {Array.from({ length: 8 }, (_, i) => (
          <View key={i} style={styles.memberStripSkeletonItem}>
            <View style={styles.memberStripSkeletonAvatar} />
            <View style={styles.memberStripSkeletonName} />
          </View>
        ))}
      </View>
    </View>
  );
}

function formatTeamTime(iso: string | null | undefined): string {
  return formatChatInboxTime(iso) ?? "";
}

function teamLocalDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown";
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function TeamChatScopeView({
  bottomPad = 24,
  variant = "full",
  selectedId: controlledSelectedId,
  onSelectConversation,
  onBack,
  onComposeOpenChange,
}: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const isDesktopSlack = windowWidth >= 900;
  const router = useRouter();
  const { profile } = useAuth();
  const selfUid = profile?.uid ?? "";
  const {
    enabled,
    orgId,
    members,
    rows,
    isLoading,
    isError,
    refetch,
    openWithPeer,
    isOpening,
  } = useTeamConversations();

  const {
    channels,
    joinedChannels,
    isLoading: channelsLoading,
    isError: channelsError,
    refetch: refetchChannels,
    createChannel,
    isCreating,
    joinChannel,
    leaveChannel,
    isLeaving,
    inviteMembers,
    isInviting,
    updateChannel,
    isUpdating,
    archiveChannel,
    isArchiving,
  } = useTeamChannels();

  const previewConversationIds = useMemo(() => {
    const ids = [
      ...joinedChannels.map((ch) => ch.id),
      ...rows.map((item) => item.conversation.id),
    ];
    return [...new Set(ids)].sort();
  }, [joinedChannels, rows]);
  const imagePreviewsQ = useQuery({
    queryKey: ["q", "chat-team", "image-previews", orgId, previewConversationIds.join(",")],
    queryFn: () => listLatestImageDocumentPreviews(previewConversationIds),
    enabled: Boolean(orgId) && previewConversationIds.length > 0,
    staleTime: 30_000,
  });
  const imagePreviewFor = useCallback(
    (conversationId: string) => imagePreviewsQ.data?.[conversationId] ?? null,
    [imagePreviewsQ.data],
  );

  const [uncontrolledSelectedId, setUncontrolledSelectedId] = useState<
    string | null
  >(null);
  const selectedId =
    controlledSelectedId !== undefined
      ? controlledSelectedId
      : uncontrolledSelectedId;

  const setSelectedId = useCallback(
    (id: string | null) => {
      if (controlledSelectedId === undefined) {
        setUncontrolledSelectedId(id);
      }
      onSelectConversation?.(id);
    },
    [controlledSelectedId, onSelectConversation],
  );

  const [composeOpen, setComposeOpen] = useState(false);
  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [browseChannelsOpen, setBrowseChannelsOpen] = useState(false);
  const [channelSettingsOpen, setChannelSettingsOpen] = useState(false);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ReplyPreviewData | null>(null);
  const [reportPreviewToken, setReportPreviewToken] = useState(0);
  const [jumpHighlightId, setJumpHighlightId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [showDocShare, setShowDocShare] = useState(false);
  const [optimistic, setOptimistic] = useState<OptimisticRow[]>([]);
  const stickToBottomRef = useRef(true);
  const listRef = useRef<FlatList>(null);
  const { open: openDocPreview, node: docPreviewNode } = useDocumentPreview();

  const selectedRow = rows.find((r) => r.conversation.id === selectedId) ?? null;
  const selectedChannel =
    joinedChannels.find((c) => c.id === selectedId) ??
    channels.find((c) => c.id === selectedId && c.isMember) ??
    null;
  const isChannelThread = Boolean(selectedChannel);
  const channelMembersQ = useQuery({
    queryKey: ["q", "chat-team", "channel-members", selectedChannel?.id ?? ""],
    queryFn: () => listTeamChannelMembers(selectedChannel!.id),
    enabled: Boolean(selectedChannel?.id) && variant !== "inbox",
    staleTime: 60_000,
  });
  const recentTripsQ = useQuery({
    queryKey: ["q", "chat-team", "tag-trips", orgId],
    queryFn: () => listChatHubRecentTrips(orgId),
    enabled: Boolean(orgId) && Boolean(selectedId) && variant !== "inbox",
    staleTime: 5 * 60_000,
  });
  const opsChannel = opsChannelSpec(selectedChannel?.channelKey);
  const isOpsBriefingThread = Boolean(opsChannel);
  const opsBriefingPreviewQ = useQuery({
    queryKey: ["q", "chat-team", "ops-briefing", orgId, opsChannel?.key ?? ""],
    queryFn: () => fetchOrgOpsBriefing(orgId, opsChannel!.key),
    enabled: Boolean(orgId) && isOpsBriefingThread && variant !== "inbox",
    staleTime: opsChannel?.key === LOADING_CHANNEL_KEY ? 15_000 : 60_000,
    refetchInterval:
      opsChannel?.key === LOADING_CHANNEL_KEY
        ? 30_000
        : opsChannel?.key === DAILY_SALES_CHANNEL_KEY
          ? 60_000
          : false,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const thread = useChatThreadRealtime(
    variant === "inbox" ? null : selectedId,
    orgId || null,
  );
  const peerReads = useChatPeerReadCursors(
    variant === "inbox" ? null : selectedId,
    selfUid || null,
  );

  useEffect(() => {
    if (variant !== "thread") return;
    if (selectedId) return;
    const daily = joinedChannels.find(
      (c) => c.channelKey === DAILY_SALES_CHANNEL_KEY,
    );
    if (daily) setSelectedId(daily.id);
  }, [variant, selectedId, joinedChannels, setSelectedId]);

  const openChannel = useCallback(
    (channel: TeamChannelListItem) => {
      setComposeOpen(false);
      setBrowseChannelsOpen(false);
      setSelectedId(channel.id);
      setOptimistic([]);
    },
    [setSelectedId],
  );

  useEffect(() => {
    onComposeOpenChange?.(composeOpen);
  }, [composeOpen, onComposeOpenChange]);

  useEffect(() => {
    if (!selectedId || variant === "inbox") return;
    void markChatConversationRead(selectedId).catch(() => {});
  }, [selectedId, thread.data?.length, variant]);

  const serverMessages = useMemo(() => {
    const rowsAsc = [...(thread.data ?? [])].sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );
    return rowsAsc;
  }, [thread.data]);

  const displayMessages = useMemo(() => {
    const byKey = new Map<string, OptimisticRow>();
    for (const m of serverMessages) {
      byKey.set(m.client_message_id || m.id, m);
    }
    for (const o of optimistic) {
      const key = o.client_message_id || o.id;
      if (!byKey.has(key)) byKey.set(key, o);
    }
    return [...byKey.values()].sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );
  }, [serverMessages, optimistic]);

  const membersById = useMemo(() => {
    const map = new Map<string, TeamMemberCandidate>();
    for (const m of members) map.set(m.userId, m);
    return map;
  }, [members]);

  /** Channel / historical senders missing from the DM-eligible roster. */
  const threadSenderIdsMissing = useMemo(() => {
    const ids: string[] = [];
    for (const m of displayMessages) {
      const sid = String(m.sender_user_id ?? "").trim();
      if (!sid || sid === selfUid) continue;
      if (!membersById.has(sid)) ids.push(sid);
    }
    return [...new Set(ids)];
  }, [displayMessages, membersById, selfUid]);

  const threadSenderProfilesQ = useQuery({
    queryKey: [
      "q",
      "chat-team",
      "thread-senders",
      orgId,
      selectedId ?? "",
      threadSenderIdsMissing.join("|"),
    ],
    queryFn: () => resolveTeamPeerProfiles(threadSenderIdsMissing),
    enabled: Boolean(orgId) && threadSenderIdsMissing.length > 0,
    staleTime: 60_000,
  });
  const threadSenderProfiles = useMemo(
    () => asTeamPeerProfileMap(threadSenderProfilesQ.data),
    [threadSenderProfilesQ.data],
  );

  const seenByCursors = useMemo(
    () =>
      overlayCursorIdentities(peerReads.cursors, [
        ...members.map((m) => ({
          userId: m.userId,
          name: m.fullName,
          avatarUrl: m.avatarUrl,
          avatarSeed: m.avatarSeed,
        })),
        ...(channelMembersQ.data ?? []).map((m) => ({
          userId: m.userId,
          name: m.fullName,
          avatarUrl: m.avatarUrl,
          avatarSeed: m.avatarSeed,
        })),
        ...[...threadSenderProfiles].map(([userId, p]) => ({
          userId,
          name: p.fullName,
          avatarUrl: p.avatarUrl,
          avatarSeed: p.avatarSeed,
        })),
      ]),
    [
      peerReads.cursors,
      members,
      channelMembersQ.data,
      threadSenderProfiles,
    ],
  );

  useEffect(() => {
    if (optimistic.length === 0) return;
    setOptimistic((prev) =>
      prev.filter((o) => {
        if (o._failed) return true;
        return !serverMessages.some(
          (s) =>
            s.id === o.id ||
            (o.client_message_id != null &&
              s.client_message_id === o.client_message_id),
        );
      }),
    );
  }, [serverMessages, optimistic.length]);

  const openPeer = useCallback(
    async (peerUserId: string) => {
      try {
        const conv = await openWithPeer(peerUserId);
        setComposeOpen(false);
        setSelectedId(conv.id);
        setOptimistic([]);
        setDraft("");
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Couldn’t open this chat. Try another teammate.";
        // Avoid Alert.alert on web (known stuck confirm sheets).
        if (Platform.OS === "web" && typeof window !== "undefined") {
          window.alert(message);
        } else {
          Alert.alert("Can’t open chat", message);
        }
      }
    },
    [openWithPeer, setSelectedId],
  );

  const memberStripItems = useMemo((): SlackPeopleItem[] => {
    return members.slice(0, 24).map((m) => ({
      id: m.userId,
      name:
        formatChatPartyHandle(m.fullName)?.replace(/^@/, "") ||
        shortDisplayName(m.fullName).toLowerCase(),
      identity: memberIdentity(m),
      onPress: () => {
        void openPeer(m.userId);
      },
    }));
  }, [members, openPeer]);

  const send = useCallback(
    async (overrideText?: string, meta?: ChatComposerSendMeta) => {
      const text = (overrideText ?? draft).trim();
      if (!text || !selectedId || sending) return;
      const clientMessageId = generateClientMessageId();
      const reply = replyTo;
      setReplyTo(null);
      const mentionIds = new Set(
        (meta?.mentionUserIds ?? []).filter((id) => id && id !== selfUid),
      );
      const broadcast = isChannelThread && hasBroadcastMention(text);
      if (broadcast) {
        for (const m of channelMembersQ.data ?? []) {
          if (m.userId !== selfUid) mentionIds.add(m.userId);
        }
      }
      const mentionUserIds = [...mentionIds];
      const metadata: Record<string, unknown> = {
        ...(reply
          ? {
              reply_preview: {
                message_id: reply.messageId,
                sender_name: reply.senderName,
                content: reply.content.slice(0, 280),
                message_type: reply.messageType ?? "text",
                ...(reply.fileName ? { file_name: reply.fileName } : {}),
                ...(reply.fileMeta ? { file_meta: reply.fileMeta } : {}),
              },
            }
          : {}),
        ...(mentionUserIds.length > 0 ? { mention_user_ids: mentionUserIds } : {}),
        ...(broadcast ? { mention_broadcast: true } : {}),
      };
      const optimisticRow: OptimisticRow = {
        id: `optimistic-${clientMessageId}`,
        conversation_id: selectedId,
        organization_id: orgId,
        sender_user_id: selfUid || null,
        sender_type: "user",
        sender_name: profile?.full_name || profile?.displayName || "You",
        sender_role: null,
        message_type: "text",
        content: text,
        metadata,
        reply_to_id: reply?.messageId ?? null,
        client_message_id: clientMessageId,
        edited_at: null,
        deleted_at: null,
        legacy_source: null,
        created_at: new Date().toISOString(),
      };
      setDraft("");
      setOptimistic((prev) => [...prev, optimisticRow]);
      stickToBottomRef.current = true;
      setSending(true);
      try {
        await sendPlatformChatMessage({
          conversationId: selectedId,
          content: text,
          clientMessageId,
          metadata,
          ...(reply ? { replyToId: reply.messageId } : {}),
          ...(mentionUserIds.length > 0 ? { mentionUserIds } : {}),
        });
      } catch {
        setOptimistic((prev) =>
          prev.map((m) =>
            m.client_message_id === clientMessageId
              ? { ...m, _failed: true }
              : m,
          ),
        );
      } finally {
        setSending(false);
      }
    },
    [
      draft,
      selectedId,
      sending,
      orgId,
      selfUid,
      profile,
      replyTo,
      isChannelThread,
      channelMembersQ.data,
    ],
  );

  const shareDocument = useCallback(
    async (doc: DocumentSharePayload) => {
      if (!selectedId || !orgId) {
        throw new Error("Open a conversation before sharing a document.");
      }
      const clientMessageId = generateClientMessageId();
      const ref = doc.trip_ref ?? null;
      const refSuffix = ref
        ? ` · ${ref.label}${ref.party_name ? ` (${ref.party_name})` : ""}`
        : "";
      const content = `Shared document: ${doc.label}${refSuffix}`;
      const metadata = {
        document_type: doc.document_type ?? doc.label,
        storage_path: doc.storage_path,
        document_name: doc.label,
        mime_type: doc.mime_type ?? null,
        entity_type: doc.entity_type,
        entity_id: doc.entity_id,
        ...(ref
          ? {
              trip_id: ref.trip_id,
              trip_label: ref.label,
              trip_route: ref.route,
              party_name: ref.party_name,
            }
          : {}),
      };
      const optimisticRow: OptimisticRow = {
        id: `optimistic-${clientMessageId}`,
        conversation_id: selectedId,
        organization_id: orgId,
        sender_user_id: selfUid || null,
        sender_type: "user",
        sender_name: profile?.full_name || profile?.displayName || "You",
        sender_role: null,
        message_type: "document",
        content,
        metadata,
        reply_to_id: null,
        client_message_id: clientMessageId,
        edited_at: null,
        deleted_at: null,
        legacy_source: null,
        created_at: new Date().toISOString(),
      };
      setOptimistic((prev) => [...prev, optimisticRow]);
      stickToBottomRef.current = true;
      try {
        await sendPlatformChatMessage({
          conversationId: selectedId,
          content,
          messageType: "document",
          metadata,
          clientMessageId,
        });
      } catch (e) {
        setOptimistic((prev) =>
          prev.map((m) =>
            m.client_message_id === clientMessageId
              ? { ...m, _failed: true }
              : m,
          ),
        );
        throw e instanceof Error
          ? e
          : new Error("Document was not shared in chat.");
      }
    },
    [selectedId, orgId, selfUid, profile],
  );

  /** "Tag trip" from the attach sheet — prefix the composer with the trip reference. */
  const tagTripInDraft = useCallback((ref: ChatTripReference) => {
    const tag = [
      `#${ref.label}`,
      ref.party_name,
      ref.route && ref.route !== "Route not set" ? ref.route : null,
    ]
      .filter(Boolean)
      .join(" · ");
    setDraft((prev) => (prev.trim() ? `${tag} — ${prev.trim()}` : tag));
  }, []);

  // ── Reply / mention derived state ─────────────────────────────────────────
  useEffect(() => {
    setReplyTo(null);
    setJumpHighlightId(null);
  }, [selectedId]);

  const selfHandles = useMemo(() => {
    const full = String(profile?.full_name || profile?.displayName || "").trim();
    if (!full) return new Set<string>();
    return new Set(
      [toMentionHandle(full.split(/\s+/)[0] ?? ""), toMentionHandle(full)].map((h) =>
        h.toLowerCase(),
      ),
    );
  }, [profile?.full_name, profile?.displayName]);

  const senderLabel = useCallback(
    (row: OptimisticRow) =>
      row.sender_user_id === selfUid
        ? "You"
        : row.sender_name ||
          membersById.get(String(row.sender_user_id ?? ""))?.fullName ||
          "Teammate",
    [selfUid, membersById],
  );

  /** Stable per-message reply previews (row memo compares by reference). */
  const replyPreviews = useMemo(() => {
    const byId = new Map<string, OptimisticRow>();
    for (const m of displayMessages) byId.set(m.id, m);
    const out = new Map<string, ReplyPreviewData>();
    for (const m of displayMessages) {
      if (!m.reply_to_id) continue;
      const orig = byId.get(m.reply_to_id);
      if (orig) {
        const briefing = parseOpsBriefing(
          (orig.metadata ?? null) as Record<string, unknown> | null,
        );
        if (briefing) {
          const sales = briefing.kpis.find(
            (kpi) => kpi.label === "Sales" || kpi.label === "Revenue",
          );
          out.set(m.id, {
            messageId: orig.id,
            senderName: senderLabel(orig),
            content: briefing.fileName,
            messageType: "ops_briefing",
            fileName: briefing.fileName,
            fileMeta: [briefing.title, sales?.value].filter(Boolean).join(" · "),
          });
        } else {
          out.set(m.id, {
            messageId: orig.id,
            senderName: senderLabel(orig),
            content: orig.content,
            messageType: orig.message_type,
          });
        }
        continue;
      }
      const stored = m.metadata?.reply_preview as
        | {
            sender_name?: string;
            content?: string;
            message_type?: string;
            file_name?: string;
            file_meta?: string;
          }
        | undefined;
      out.set(m.id, {
        messageId: m.reply_to_id,
        senderName: stored?.sender_name || "Earlier message",
        content: stored?.content || "Scroll up to load the original",
        messageType: stored?.message_type ?? "text",
        fileName: stored?.file_name ?? null,
        fileMeta: stored?.file_meta ?? null,
      });
    }
    return out;
  }, [displayMessages, senderLabel]);

  /** Messages that @mention the viewer (explicitly, by handle, or @channel). */
  const mentionsMeIds = useMemo(() => {
    const out = new Set<string>();
    if (!selfUid) return out;
    for (const m of displayMessages) {
      if (m.sender_user_id === selfUid) continue;
      const ids = m.metadata?.mention_user_ids;
      if (Array.isArray(ids) && ids.includes(selfUid)) {
        out.add(m.id);
        continue;
      }
      if (m.metadata?.mention_broadcast) {
        out.add(m.id);
        continue;
      }
      const hit = splitMentionSegments(m.content ?? "").some(
        (seg) => seg.mention === "@" && selfHandles.has(seg.text.slice(1).toLowerCase()),
      );
      if (hit) out.add(m.id);
    }
    return out;
  }, [displayMessages, selfUid, selfHandles]);

  const mentionCandidates = useMemo((): ChatMentionCandidate[] => {
    const lastSpoke = new Map<string, number>();
    for (const m of displayMessages) {
      const uid = String(m.sender_user_id ?? "");
      if (!uid) continue;
      const t = Date.parse(m.created_at);
      if (!Number.isNaN(t)) lastSpoke.set(uid, Math.max(lastSpoke.get(uid) ?? 0, t));
    }
    const inThread = new Set<string>(lastSpoke.keys());
    if (isChannelThread) {
      for (const cm of channelMembersQ.data ?? []) inThread.add(cm.userId);
    } else if (selectedRow?.peer?.userId) {
      inThread.add(selectedRow.peer.userId);
    }

    const roleLabel = (role: string | null | undefined) => {
      const r = String(role ?? "").replace(/_/g, " ").trim();
      return r ? r.charAt(0).toUpperCase() + r.slice(1) : "Teammate";
    };

    const people: ChatMentionCandidate[] = [];
    const seen = new Set<string>();
    for (const m of members) {
      if (!m.userId || m.userId === selfUid) continue;
      seen.add(m.userId);
      const here = inThread.has(m.userId);
      people.push({
        id: m.userId,
        trigger: "@",
        label: m.fullName || "Teammate",
        subtitle: here ? roleLabel(m.role) : `${roleLabel(m.role)} · Not in this chat`,
        inThread: here,
        lastActiveAt: lastSpoke.get(m.userId) ?? null,
        avatar: memberIdentity(m),
      });
    }
    for (const cm of channelMembersQ.data ?? []) {
      if (!cm.userId || cm.userId === selfUid || seen.has(cm.userId)) continue;
      seen.add(cm.userId);
      people.push({
        id: cm.userId,
        trigger: "@",
        label: cm.fullName || "Member",
        subtitle: roleLabel(cm.orgRole ?? cm.participantRole),
        inThread: true,
        lastActiveAt: lastSpoke.get(cm.userId) ?? null,
        avatar: {
          displayName: cm.fullName || "Member",
          entityType: "client",
          avatarUrl: cm.avatarUrl,
          avatarSeed: cm.avatarSeed,
        } satisfies ResolvedPartyAvatarIdentity,
      });
    }
    for (const [uid, p] of threadSenderProfiles) {
      if (!uid || uid === selfUid || seen.has(uid)) continue;
      people.push({
        id: uid,
        trigger: "@",
        label: p.fullName || "Teammate",
        subtitle: "In this chat",
        inThread: true,
        lastActiveAt: lastSpoke.get(uid) ?? null,
        avatar: {
          displayName: p.fullName || "Teammate",
          entityType: "client",
          avatarUrl: p.avatarUrl,
          avatarSeed: p.avatarSeed,
        } satisfies ResolvedPartyAvatarIdentity,
      });
    }

    const broadcasts: ChatMentionCandidate[] = isChannelThread
      ? [
          {
            id: "@channel",
            trigger: "@",
            label: "channel",
            subtitle: "Notify everyone in this channel",
            broadcast: true,
            handle: "channel",
          },
          {
            id: "@here",
            trigger: "@",
            label: "here",
            subtitle: "Notify channel members",
            broadcast: true,
            handle: "here",
          },
        ]
      : [];

    const trips: ChatMentionCandidate[] = (recentTripsQ.data ?? []).map((t) => ({
      id: t.id,
      trigger: "#",
      label: t.label,
      subtitle: [t.route, t.party_name, t.status?.replace(/_/g, " ")]
        .filter(Boolean)
        .join(" · "),
      keywords: [t.route, t.party_name, t.vehicle_number].filter(
        (v): v is string => Boolean(v),
      ),
      lastActiveAt: t.date ? Date.parse(t.date) || null : null,
      handle: toMentionHandle(t.label),
    }));

    return [...broadcasts, ...people, ...trips];
  }, [
    displayMessages,
    isChannelThread,
    channelMembersQ.data,
    selectedRow?.peer?.userId,
    members,
    selfUid,
    threadSenderProfiles,
    recentTripsQ.data,
  ]);

  const startReply = useCallback(
    (row: OptimisticRow) => {
      const briefing = parseOpsBriefing(
        (row.metadata ?? null) as Record<string, unknown> | null,
      );
      if (briefing) {
        const sales = briefing.kpis.find(
          (kpi) => kpi.label === "Sales" || kpi.label === "Revenue",
        );
        setReplyTo({
          messageId: row.id,
          senderName: senderLabel(row),
          content: briefing.fileName,
          messageType: "ops_briefing",
          fileName: briefing.fileName,
          fileMeta: [briefing.title, sales?.value].filter(Boolean).join(" · "),
        });
        return;
      }
      setReplyTo({
        messageId: row.id,
        senderName: senderLabel(row),
        content: row.content,
        messageType: row.message_type,
      });
    },
    [senderLabel],
  );

  const replyToLiveReport = useCallback(() => {
    const briefing = opsBriefingPreviewQ.data;
    if (!briefing || !opsChannel) return;
    const sales = briefing.kpis.find(
      (kpi) => kpi.label === "Sales" || kpi.label === "Revenue",
    );
    setReplyTo({
      messageId: `ops-report:${opsChannel.key}`,
      senderName: briefing.systemLine,
      content: briefing.fileName,
      messageType: "ops_briefing",
      fileName: briefing.fileName,
      fileMeta: [briefing.title, sales?.value].filter(Boolean).join(" · "),
    });
  }, [opsBriefingPreviewQ.data, opsChannel]);

  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const openSharedDocument = useCallback(
    async (row: OptimisticRow) => {
      const display = resolveDocumentShareDisplay(row);
      if (!display?.storagePath) {
        Alert.alert("Preview unavailable", "This file has no stored path to open.");
        return;
      }
      setOpeningDocId(row.id);
      try {
        let url = await resolveChatDocumentStorageUrl(display.storagePath);
        if (!url) {
          const blob = await tryChatDocumentBlobObjectUrl(display.storagePath);
          url = blob?.url ?? null;
        }
        if (!url) {
          Alert.alert(
            "Preview unavailable",
            "Could not open this file. Try again, or open it from the trip documents tab.",
          );
          return;
        }
        await openDocPreview(url, display.mimeType, display.documentName);
      } finally {
        setOpeningDocId(null);
      }
    },
    [openDocPreview],
  );

  // ── Reactions (chat_reactions; polled — not in the realtime publication) ──
  const queryClient = useQueryClient();
  const reactionMessageIds = useMemo(
    () => serverMessages.map((m) => m.id),
    [serverMessages],
  );
  const reactionsQueryKey = useMemo(
    () => ["q", "chat-team", "reactions", selectedId ?? "", reactionMessageIds.join(",")],
    [selectedId, reactionMessageIds],
  );
  const reactionsQ = useQuery({
    queryKey: reactionsQueryKey,
    queryFn: () => listChatReactions(reactionMessageIds),
    enabled: Boolean(selectedId) && variant !== "inbox" && reactionMessageIds.length > 0,
    staleTime: 15_000,
    refetchInterval: 30_000,
    placeholderData: (prev) => prev,
  });
  const [reactionOverrides, setReactionOverrides] = useState<
    Record<string, Record<string, string[]>>
  >({});
  useEffect(() => {
    setReactionOverrides({});
  }, [selectedId]);

  const reactionsFor = useCallback(
    (messageId: string) =>
      reactionOverrides[messageId] ?? reactionsQ.data?.[messageId] ?? null,
    [reactionOverrides, reactionsQ.data],
  );

  const toggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!selfUid || messageId.startsWith("optimistic-")) return;
      const before = reactionsFor(messageId) ?? {};
      setReactionOverrides((p) => ({
        ...p,
        [messageId]: toggleReactionOptimistic(before, emoji, selfUid),
      }));
      try {
        const server = await toggleChatReaction(messageId, emoji);
        queryClient.setQueryData<Record<string, Record<string, string[]>>>(
          reactionsQueryKey,
          (prev) => ({ ...(prev ?? {}), [messageId]: server }),
        );
        setReactionOverrides((p) => {
          const next = { ...p };
          delete next[messageId];
          return next;
        });
      } catch {
        setReactionOverrides((p) => ({ ...p, [messageId]: before }));
      }
    },
    [selfUid, reactionsFor, queryClient, reactionsQueryKey],
  );

  // Back-to-back files from one sender → one message, files side by side.
  const docRuns = useMemo(
    () =>
      buildDocumentRuns(displayMessages, {
        isDocument: (m) =>
          !m.deleted_at &&
          isChatDocumentShareMessage(m) &&
          Boolean(resolveDocumentShareDisplay(m)?.storagePath),
        senderKey: (m) => m.sender_user_id || m.sender_name || m.id,
        caption: (m) => docCaption(m),
        createdAt: (m) => m.created_at,
        canFold: (m) =>
          !m._failed &&
          !m.reply_to_id &&
          Object.keys(reactionsFor(m.id) ?? {}).length === 0,
      }),
    [displayMessages, reactionsFor],
  );
  const visibleMessages = useMemo(
    () =>
      docRuns.leadOf.size === 0
        ? displayMessages
        : displayMessages.filter((m) => !docRuns.leadOf.has(m.id)),
    [displayMessages, docRuns],
  );

  const teamSlackGroupMap = useMemo(
    () =>
      buildSlackMessageGroupMap(visibleMessages, {
        isGroupable: (m) =>
          !m.deleted_at &&
          (m.message_type === "text" ||
            m.message_type === "document" ||
            m.message_type === "document_share" ||
            !m.message_type) &&
          Boolean(m.sender_user_id || m.sender_name),
        senderKey: (m) =>
          m.sender_user_id || m.sender_name || m.id,
        createdAt: (m) => m.created_at,
      }),
    [visibleMessages],
  );

  const teamThreadListItems = useMemo((): TeamThreadListItem[] => {
    const out: TeamThreadListItem[] = [];
    let lastKey = "";
    for (const m of visibleMessages) {
      const key = teamLocalDateKey(m.created_at);
      if (key !== lastKey) {
        lastKey = key;
        out.push({
          __dateDivider: true,
          dateStr: m.created_at,
          id: `date-${key}`,
        });
      }
      out.push(m);
    }
    return out;
  }, [visibleMessages]);

  // ── Jump to the original message from a reply quote ───────────────────────
  const pendingJumpRef = useRef<{ id: string; attempts: number } | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollToMessage = useCallback(
    (requestedId: string): boolean => {
      // A folded-in file lives inside its lead message's row.
      const messageId = docRuns.leadOf.get(requestedId) ?? requestedId;
      const index = teamThreadListItems.findIndex(
        (it) => !isTeamDateDivider(it) && it.id === messageId,
      );
      if (index < 0) return false;
      stickToBottomRef.current = false;
      try {
        listRef.current?.scrollToIndex({ index, viewPosition: 0.35, animated: true });
      } catch {
        // onScrollToIndexFailed retries below.
      }
      setJumpHighlightId(messageId);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => setJumpHighlightId(null), 1800);
      return true;
    },
    [teamThreadListItems, docRuns],
  );

  const jumpToMessage = useCallback(
    (messageId: string) => {
      if (scrollToMessage(messageId)) {
        pendingJumpRef.current = null;
        return;
      }
      if (thread.hasMoreOlder) {
        pendingJumpRef.current = { id: messageId, attempts: 0 };
        void thread.loadOlder();
      }
    },
    [scrollToMessage, thread],
  );

  // Older page arrived — continue a pending jump (bounded).
  useEffect(() => {
    const pending = pendingJumpRef.current;
    if (!pending) return;
    if (scrollToMessage(pending.id)) {
      pendingJumpRef.current = null;
      return;
    }
    if (pending.attempts >= 5 || !thread.hasMoreOlder) {
      pendingJumpRef.current = null;
      return;
    }
    pending.attempts += 1;
    void thread.loadOlder();
  }, [teamThreadListItems, scrollToMessage, thread]);

  useEffect(
    () => () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    },
    [],
  );

  const deleteOwnMessage = useCallback(
    async (row: OptimisticRow) => {
      if (!selectedId) return;
      const status = resolvePlatformOutgoingDeliveryStatus({
        messageId: row.id,
        createdAt: row.created_at,
        failed: Boolean(row._failed),
        minPeerReadAt: peerReads.minReadAt,
        peerHasOpened: peerReads.peerHasOpened,
      });
      if (!canUnsendOutgoing(status)) {
        Alert.alert("Already seen", "This message can’t be deleted after it’s been seen.");
        return;
      }
      if (row.id.startsWith("optimistic-") || row._failed) {
        setOptimistic((prev) =>
          prev.filter((m) => (m.client_message_id || m.id) !== (row.client_message_id || row.id)),
        );
        return;
      }
      const now = new Date().toISOString();
      queryClient.setQueryData<ChatPlatformMessageRow[]>(
        queryKeys.chatPlatform.messages(selectedId),
        (old) =>
          (old ?? []).map((m) => (m.id === row.id ? { ...m, deleted_at: now } : m)),
      );
      try {
        await deletePlatformChatMessage(row.id);
      } catch (e) {
        queryClient.setQueryData<ChatPlatformMessageRow[]>(
          queryKeys.chatPlatform.messages(selectedId),
          (old) =>
            (old ?? []).map((m) => (m.id === row.id ? { ...m, deleted_at: null } : m)),
        );
        Alert.alert(
          "Couldn’t delete",
          e instanceof Error ? e.message : "Try again before the other person opens it.",
        );
      }
    },
    [selectedId, peerReads.minReadAt, peerReads.peerHasOpened, queryClient],
  );

  const retryFailed = useCallback(
    async (row: OptimisticRow) => {
      if (!selectedId || !row.client_message_id) return;
      setOptimistic((prev) =>
        prev.map((m) =>
          m.client_message_id === row.client_message_id
            ? { ...m, _failed: false }
            : m,
        ),
      );
      try {
        const isDoc = isChatDocumentShareMessage(row);
        const retryMentions = Array.isArray(row.metadata?.mention_user_ids)
          ? (row.metadata.mention_user_ids as unknown[]).filter(
              (v): v is string => typeof v === "string",
            )
          : [];
        await sendPlatformChatMessage({
          conversationId: selectedId,
          content: row.content,
          clientMessageId: row.client_message_id,
          metadata: row.metadata ?? {},
          ...(isDoc ? { messageType: "document" as const } : null),
          ...(row.reply_to_id ? { replyToId: row.reply_to_id } : null),
          ...(retryMentions.length > 0 ? { mentionUserIds: retryMentions } : null),
        });
      } catch {
        setOptimistic((prev) =>
          prev.map((m) =>
            m.client_message_id === row.client_message_id
              ? { ...m, _failed: true }
              : m,
          ),
        );
      }
    },
    [selectedId],
  );

  if (!enabled) {
    return (
      <View style={[styles.empty, { paddingBottom: bottomPad }]}>
        <Users size={28} color={Theme.textSecondary} />
        <Text style={styles.emptyTitle}>Team chat is unavailable</Text>
        <Text style={styles.emptySub}>
          Turn on workspace Team messaging to chat with teammates.
        </Text>
      </View>
    );
  }

  const showThread =
    variant === "thread" ||
    (variant === "full" &&
      Boolean(selectedId && (selectedRow || selectedChannel)));
  const showInbox = variant === "inbox" || (variant === "full" && !showThread);

  if (showThread) {
    if (!selectedId || (!selectedRow && !selectedChannel)) {
      return (
        <View style={[styles.empty, { paddingBottom: bottomPad }]}>
          <Users size={32} color="#CBD5E1" strokeWidth={1.6} />
          <Text style={styles.emptyTitle}>Select a channel or teammate</Text>
          <Text style={styles.emptySub}>
            Open a channel to track the plan — or start a 1:1 with a teammate.
          </Text>
        </View>
      );
    }

    const peer = selectedRow?.peer ?? null;
    const peerName = selectedRow?.title ?? selectedChannel?.title ?? "Teammate";
    const peerIdentity: ResolvedPartyAvatarIdentity = peer
      ? memberIdentity(peer)
      : {
          displayName: peerName,
          entityType: "client",
          // Prefer roster-backed identity; bare title falls through to initials
          // via Avatar — never hash conversation id into a fake Memoji seed.
          avatarUrl: null,
          avatarSeed: null,
        };
    const composerHint = isChannelThread
      ? `Message ${formatChannelHandle(selectedChannel?.channelKey)}`
      : `Message ${shortDisplayName(peerName)}`;
    const showBack = variant === "full" || Boolean(onBack);
    const ChannelIcon =
      selectedChannel?.visibility === "private" ? Lock : Hash;

    const threadTitle = isChannelThread
      ? formatChannelHandle(selectedChannel?.channelKey)
      : peerName;
    const threadSubtitle = isChannelThread
      ? selectedChannel?.topic?.trim() ||
        `${selectedChannel?.memberCount ?? 0} members`
      : formatChatPartyHandle(peerName) || undefined;
    const compactRoleTag = isChannelThread
      ? selectedChannel?.visibility === "private"
        ? "PRIVATE"
        : "CHANNEL"
      : String(peer?.role ?? "teammate")
          .replace(/_/g, " ")
          .trim()
          .toUpperCase() || "TEAM";
    const channelLeading = (
      <View
        style={[
          styles.channelAvatar,
          {
            width: SLACK_AVATAR.list,
            height: SLACK_AVATAR.list,
            borderRadius: 12,
          },
        ]}
      >
        <ChannelIcon size={18} color={Theme.primary} strokeWidth={2.2} />
      </View>
    );

    const goBack = () => {
      setOptimistic([]);
      setChannelSettingsOpen(false);
      if (onBack) {
        onBack();
        return;
      }
      setSelectedId(null);
    };

    return (
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        {isDesktopSlack && !showBack ? (
          <View>
            <ChatSlackDesktopThreadHeader
              title={threadTitle}
              subtitle={threadSubtitle}
              avatarIdentity={isChannelThread ? undefined : peerIdentity}
              leading={isChannelThread ? channelLeading : undefined}
              compactRoleTag={compactRoleTag}
            />
            {isChannelThread ? (
              <Pressable
                onPress={() => setChannelSettingsOpen(true)}
                style={styles.threadSettingsAbs}
                hitSlop={8}
                accessibilityLabel="Channel settings"
              >
                <Settings
                  size={18}
                  color={Theme.textSecondary}
                  strokeWidth={2.2}
                />
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.threadHeader}>
            {showBack ? (
              <Pressable
                onPress={goBack}
                hitSlop={10}
                style={styles.backBtn}
                accessibilityRole="button"
                accessibilityLabel="Back to team list"
              >
                <ArrowLeft
                  size={18}
                  color={Theme.textPrimary}
                  strokeWidth={2.2}
                />
              </Pressable>
            ) : null}
            {isChannelThread ? (
              <View style={styles.channelAvatar}>
                <ChannelIcon size={18} color={Theme.primary} strokeWidth={2.4} />
              </View>
            ) : (
              <ChatPartyAvatar identity={peerIdentity} size={36} />
            )}
            <Pressable
              style={styles.threadHeaderText}
              onPress={() => {
                if (isChannelThread) setChannelSettingsOpen(true);
              }}
              disabled={!isChannelThread}
            >
              <Text style={styles.threadTitle} numberOfLines={1}>
                {threadTitle}
              </Text>
              <Text style={styles.threadSub} numberOfLines={1}>
                {isChannelThread
                  ? selectedChannel?.topic?.trim() ||
                    `${selectedChannel?.memberCount ?? 0} members · tap for details`
                  : teamPartyLine(peerName, peer?.role)}
              </Text>
            </Pressable>
            {isChannelThread ? (
              <Pressable
                onPress={() => setChannelSettingsOpen(true)}
                style={styles.backBtn}
                hitSlop={8}
                accessibilityLabel="Channel settings"
              >
                <Settings
                  size={18}
                  color={Theme.textSecondary}
                  strokeWidth={2.2}
                />
              </Pressable>
            ) : null}
          </View>
        )}

        {selectedChannel ? (
          <TeamChannelSettingsModal
            visible={channelSettingsOpen}
            channel={selectedChannel}
            roster={members}
            saving={isUpdating}
            leaving={isLeaving}
            inviting={isInviting}
            archiving={isArchiving}
            onClose={() => setChannelSettingsOpen(false)}
            onSave={async (patch) => {
              await updateChannel({
                conversationId: selectedChannel.id,
                ...patch,
              });
            }}
            onInvite={async (memberIds) => {
              await inviteMembers({
                conversationId: selectedChannel.id,
                memberIds,
              });
            }}
            onLeave={async () => {
              await leaveChannel(selectedChannel.id);
              setChannelSettingsOpen(false);
              setSelectedId(null);
            }}
            onArchive={async () => {
              await archiveChannel(selectedChannel.id);
              setChannelSettingsOpen(false);
              setSelectedId(null);
            }}
            lockedDefault={isDefaultOpsChannel(selectedChannel.channelKey)}
          />
        ) : null}

        {thread.isLoading && displayMessages.length === 0 ? (
          <ChatThreadSkeleton showHeader={false} />
        ) : thread.isError && displayMessages.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Couldn’t load messages</Text>
            <Pressable onPress={() => void thread.refetch()}>
              <Text style={styles.retry}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            style={styles.flex}
            contentContainerStyle={[
              styles.msgsSlack,
              displayMessages.length === 0 && styles.msgsSlackEmpty,
            ]}
            ListHeaderComponent={
              isOpsBriefingThread &&
              displayMessages.length > 0 &&
              opsBriefingPreviewQ.data ? (
                <ChatOpsBriefingImage
                  variant="file"
                  briefing={opsBriefingPreviewQ.data}
                  previewToken={reportPreviewToken}
                  onReply={replyToLiveReport}
                  onOpenTrip={(tripId) => router.push(ROUTES.tripDetail(tripId))}
                />
              ) : null
            }
            data={teamThreadListItems}
            extraData={`${jumpHighlightId ?? ""}|${reactionsQ.dataUpdatedAt}|${Object.keys(reactionOverrides).length}|${openingDocId ?? ""}`}
            onScrollToIndexFailed={(info) => {
              listRef.current?.scrollToOffset({
                offset: Math.max(0, info.averageItemLength * info.index - 120),
                animated: false,
              });
              setTimeout(() => {
                try {
                  listRef.current?.scrollToIndex({
                    index: info.index,
                    viewPosition: 0.35,
                    animated: true,
                  });
                } catch {
                  // give up quietly
                }
              }, 120);
            }}
            keyExtractor={(item) =>
              isTeamDateDivider(item)
                ? item.id
                : item.client_message_id || item.id
            }
            onContentSizeChange={() => {
              if (stickToBottomRef.current) {
                listRef.current?.scrollToEnd({ animated: false });
              }
            }}
            onScroll={(e) => {
              const { contentOffset, contentSize, layoutMeasurement } =
                e.nativeEvent;
              stickToBottomRef.current =
                contentSize.height -
                  layoutMeasurement.height -
                  contentOffset.y <
                80;
              if (contentOffset.y < 72 && thread.hasMoreOlder) {
                void thread.loadOlder();
              }
            }}
            scrollEventThrottle={16}
            ListFooterComponent={
              displayMessages.length > 0 ? (
                <ChatHistoryExpiryNotice
                  variant={isDesktopSlack ? "desktop" : "mobile"}
                  slackLayout
                  persistent={!isChannelThread}
                />
              ) : null
            }
            renderItem={({ item }) => {
              if (isTeamDateDivider(item)) {
                return (
                  <ChatDateDivider
                    dateStr={item.dateStr}
                    variant={isDesktopSlack ? "desktop" : "mobile"}
                  />
                );
              }
              const own = item.sender_user_id === selfUid;
              const opsBriefing = parseOpsBriefing(
                (item.metadata ?? null) as Record<string, unknown> | null,
              );
              if (opsBriefing) {
                return (
                  <View style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
                    <ChatOpsBriefingImage
                      briefing={opsBriefing}
                      openImagePreview={openDocPreview}
                      onOpenTrip={(tripId) =>
                        router.push(ROUTES.tripDetail(tripId))
                      }
                    />
                  </View>
                );
              }
              if (item.deleted_at) {
                return (
                  <View style={styles.deletedRow}>
                    <Text style={styles.deletedText}>Message deleted</Text>
                  </View>
                );
              }
              const senderName = item.sender_name || (own ? "You" : peerName);
              const senderId = String(item.sender_user_id ?? "").trim();
              const senderMember = senderId
                ? membersById.get(senderId) ?? null
                : null;
              const senderProfile =
                !senderMember && senderId && !own
                  ? threadSenderProfiles.get(senderId) ?? null
                  : null;
              const ownAvatarUrl =
                (profile?.avatar_url ?? "").trim() || null;
              const ownAvatarSeed =
                (profile?.avatar_seed ?? "").trim() || null;
              const avatar: ResolvedPartyAvatarIdentity = senderMember
                ? memberIdentity(senderMember)
                : own
                  ? {
                      displayName:
                        profile?.full_name ||
                        profile?.displayName ||
                        senderName,
                      entityType: "client",
                      avatarUrl: ownAvatarUrl,
                      avatarSeed: ownAvatarSeed,
                    }
                  : senderProfile
                    ? {
                        displayName: senderProfile.fullName || senderName,
                        entityType: "client",
                        avatarUrl: senderProfile.avatarUrl,
                        avatarSeed: senderProfile.avatarSeed,
                      }
                    : {
                        displayName: senderName,
                        entityType: "client",
                        avatarUrl: null,
                        avatarSeed: null,
                      };
              const group = teamSlackGroupMap.get(item.id);
              const docDisplay = isChatDocumentShareMessage(item)
                ? resolveDocumentShareDisplay(item)
                : null;
              const docRun = docRuns.runs.get(item.id) ?? null;
              return (
                <View>
                  <ChatSlackMessageRow
                    messageId={item.id}
                    senderName={senderName}
                    content={docDisplay ? docCaption(item) : item.content}
                    timestamp={item.created_at}
                    avatar={avatar}
                    isOwn={own}
                    userName={
                      own
                        ? profile?.full_name ||
                          profile?.displayName ||
                          senderName
                        : undefined
                    }
                    userAvatarUrl={own ? ownAvatarUrl : undefined}
                    userAvatarSeed={own ? ownAvatarSeed : undefined}
                    variant={isDesktopSlack ? "desktop" : "mobile"}
                    group={group}
                    selfUserId={selfUid || null}
                    isEdited={Boolean(item.edited_at)}
                    replyPreview={replyPreviews.get(item.id) ?? null}
                    onReply={
                      item.id.startsWith("optimistic-")
                        ? undefined
                        : () => startReply(item)
                    }
                    onPressReplyPreview={
                      replyPreviews.get(item.id)?.messageType === "ops_briefing"
                        ? () => setReportPreviewToken((token) => token + 1)
                        : item.reply_to_id
                          ? () => jumpToMessage(item.reply_to_id!)
                          : undefined
                    }
                    highlighted={jumpHighlightId === item.id}
                    mentionsMe={mentionsMeIds.has(item.id)}
                    deliveryStatus={
                      own
                        ? resolvePlatformOutgoingDeliveryStatus({
                            messageId: item.id,
                            createdAt: item.created_at,
                            failed: Boolean(item._failed),
                            minPeerReadAt: peerReads.minReadAt,
                            peerHasOpened: peerReads.peerHasOpened,
                          })
                        : undefined
                    }
                    readCursors={own ? seenByCursors : undefined}
                    onDelete={
                      own &&
                      canUnsendOutgoing(
                        resolvePlatformOutgoingDeliveryStatus({
                          messageId: item.id,
                          createdAt: item.created_at,
                          failed: Boolean(item._failed),
                          minPeerReadAt: peerReads.minReadAt,
                          peerHasOpened: peerReads.peerHasOpened,
                        }),
                      )
                        ? () => void deleteOwnMessage(item)
                        : undefined
                    }
                    reactions={reactionsFor(item.id)}
                    onReact={
                      item.id.startsWith("optimistic-")
                        ? undefined
                        : (emoji) => void toggleReaction(item.id, emoji)
                    }
                    attachmentKey={
                      docRun
                        ? `${docRun.map((r) => r.id).join(",")}|${openingDocId ?? ""}`
                        : docDisplay
                          ? `${docDisplay.storagePath}|${openingDocId === item.id ? 1 : 0}`
                          : null
                    }
                    attachment={
                      docRun ? (
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          style={styles.docRunScroll}
                          contentContainerStyle={styles.docRunRow}
                        >
                          {docRun.map((row) => {
                            const d = resolveDocumentShareDisplay(row);
                            if (!d) return null;
                            return (
                              <ChatSlackDocumentAttachment
                                key={row.client_message_id || row.id}
                                display={d}
                                isOwn={own}
                                width={DOC_RUN_CARD_W}
                                previewHeight={DOC_RUN_PREVIEW_H}
                                style={styles.docRunCard}
                                opening={openingDocId === row.id}
                                onPress={() => void openSharedDocument(row)}
                              />
                            );
                          })}
                        </ScrollView>
                      ) : docDisplay ? (
                        <ChatSlackDocumentAttachment
                          display={docDisplay}
                          isOwn={own}
                          opening={openingDocId === item.id}
                          onPress={() => void openSharedDocument(item)}
                        />
                      ) : undefined
                    }
                  />
                  {item._failed ? (
                    <Pressable
                      onPress={() => void retryFailed(item)}
                      style={styles.failedRow}
                    >
                      <Text style={styles.failed}>Failed · Tap to retry</Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            }}
            ListEmptyComponent={
              <View
                style={[
                  styles.threadEmpty,
                  isOpsBriefingThread && styles.threadEmptyReport,
                ]}
              >
                {isOpsBriefingThread && opsChannel ? (
                  <View style={{ alignSelf: "stretch", width: "100%" }}>
                    {opsBriefingPreviewQ.isPending ? (
                      <Text style={styles.emptySub}>Loading live numbers…</Text>
                    ) : opsBriefingPreviewQ.isError ? (
                      <Text style={styles.emptySub}>
                        Couldn’t load live numbers. Pull to retry.
                      </Text>
                    ) : (
                      <ChatOpsBriefingImage
                        briefing={
                          opsBriefingPreviewQ.data ??
                          (opsChannel.key === DAILY_SALES_CHANNEL_KEY
                            ? salesReportToBriefing(emptyDailySalesReport())
                            : opsChannel.key === LOADING_CHANNEL_KEY
                              ? loadingWatchToBriefing({
                                  kind: "loading_watch",
                                  report_date: emptyDailySalesReport().report_date,
                                  stale_hours: 24,
                                  count: 0,
                                  trips: [],
                                  note: null,
                                })
                              : sampleOpsBriefing(opsChannel.key))
                        }
                        openImagePreview={openDocPreview}
                        previewToken={reportPreviewToken}
                        onReply={
                          opsBriefingPreviewQ.data ? replyToLiveReport : undefined
                        }
                        onOpenTrip={(tripId) =>
                          router.push(ROUTES.tripDetail(tripId))
                        }
                      />
                    )}
                  </View>
                ) : (
                  <>
                    {isChannelThread ? (
                      <View
                        style={[
                          styles.channelAvatar,
                          { width: 64, height: 64, borderRadius: 18 },
                        ]}
                      >
                        <ChannelIcon
                          size={28}
                          color={Theme.primary}
                          strokeWidth={2.2}
                        />
                      </View>
                    ) : (
                      <ChatPartyAvatar identity={peerIdentity} size={64} />
                    )}
                    <Text style={styles.emptyTitle}>{threadTitle}</Text>
                    <Text style={styles.emptySub}>
                      {isChannelThread
                        ? selectedChannel?.topic?.trim() ||
                          "This is the start of the channel. Share the plan, drop updates, and keep everyone aligned."
                        : "This is the beginning of your conversation. Share updates, docs, or say hello."}
                    </Text>
                  </>
                )}
              </View>
            }
          />
        )}

        <ChatMobileComposer
          value={draft}
          onChangeText={setDraft}
          onSend={(text, meta) => void send(text, meta)}
          onOpenAttach={() => setShowDocShare(true)}
          placeholder={composerHint}
          hideQuickChips
          replyContext={replyTo}
          onCancelReply={() => setReplyTo(null)}
          mentionCandidates={mentionCandidates}
        />
        <DocumentShareSheet
          visible={showDocShare}
          tripId={null}
          vehicleId={null}
          driverId={null}
          orgId={orgId || null}
          userId={selfUid || null}
          conversationId={selectedId}
          onClose={() => setShowDocShare(false)}
          onShare={shareDocument}
          onTagTrip={tagTripInDraft}
        />
        {docPreviewNode}
      </KeyboardAvoidingView>
    );
  }

  if (!showInbox) return null;

  return (
    <View style={[styles.flex, { paddingBottom: bottomPad }]}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.sidebarScroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        {memberStripItems.length > 0 ? (
          <ChatSlackPeopleStrip
            items={memberStripItems}
            selectedId={
              selectedRow?.peer?.userId ??
              (selectedId
                ? rows.find((r) => r.conversation.id === selectedId)?.peer
                    ?.userId ?? null
                : null)
            }
            sectionLabel="Team members"
            onCompose={() => setComposeOpen(true)}
          />
        ) : isLoading ? (
          <TeamMemberStripSkeleton />
        ) : null}

        {composeOpen ? (
          <View style={styles.composePanel}>
            <View style={styles.composePanelHeader}>
              <Text style={styles.composeHint}>Start a direct message</Text>
              <Pressable onPress={() => setComposeOpen(false)} hitSlop={8}>
                <Text style={styles.sectionActionMuted}>Close</Text>
              </Pressable>
            </View>
            {isOpening ? <Text style={styles.emptySub}>Opening…</Text> : null}
            <FlatList
              data={members}
              keyExtractor={(m) => m.userId}
              style={{ maxHeight: 220 }}
              nestedScrollEnabled
              renderItem={({ item }) => (
                <Pressable
                  style={styles.memberRow}
                  onPress={() => void openPeer(item.userId)}
                  accessibilityRole="button"
                  accessibilityLabel={`Message ${item.fullName}`}
                >
                  <ChatPartyAvatar identity={memberIdentity(item)} size={36} />
                  <View style={styles.memberTextCol}>
                    <Text style={styles.dmName} numberOfLines={1}>
                      {item.fullName}
                    </Text>
                    <Text style={styles.dmMeta} numberOfLines={1}>
                      {teamPartyLine(item.fullName, item.role)}
                    </Text>
                  </View>
                </Pressable>
              )}
              ListEmptyComponent={
                <Text style={styles.emptySub}>
                  No eligible teammates in this workspace
                </Text>
              }
            />
          </View>
        ) : null}

        {/* ── Channels (aligned with DM inbox density) ─────────────── */}
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>Channels</Text>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => setBrowseChannelsOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Browse channels"
            >
              <Text style={styles.sectionActionMuted}>Browse</Text>
            </Pressable>
            <Pressable
              onPress={() => setCreateChannelOpen(true)}
              style={styles.addChannelBtn}
              accessibilityRole="button"
              accessibilityLabel="Create channel"
            >
              <Plus size={12} color={Theme.textPrimary} strokeWidth={2.8} />
              <Text style={styles.addChannelText}>New</Text>
            </Pressable>
          </View>
        </View>

        {channelsLoading && joinedChannels.length === 0 ? (
          <ChatListSkeleton count={3} />
        ) : channelsError && joinedChannels.length === 0 ? (
          <View style={styles.sectionError}>
            <Text style={styles.sectionErrorText}>Couldn’t load channels</Text>
            <Pressable onPress={() => void refetchChannels()}>
              <Text style={styles.retry}>Retry</Text>
            </Pressable>
          </View>
        ) : joinedChannels.length === 0 ? (
          <Pressable
            style={styles.channelEmptyInline}
            onPress={() => setCreateChannelOpen(true)}
          >
            <View style={styles.channelIconCircle}>
              <Hash size={16} color={Theme.textSecondary} strokeWidth={2.2} />
            </View>
            <Text style={styles.channelEmptyInlineText}>
              Create a channel to track the plan
            </Text>
          </Pressable>
        ) : (
          joinedChannels.map((ch) => {
            const Icon = ch.visibility === "private" ? Lock : Hash;
            const active = selectedId === ch.id;
            const imagePreview = imagePreviewFor(ch.id);
            const name =
              ch.channelKey || channelDisplayTitle(ch.title, ch.channelKey);
            return (
              <Pressable
                key={ch.id}
                style={[styles.inboxRow, active && styles.inboxRowActive]}
                onPress={() => openChannel(ch)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${formatChannelHandle(ch.channelKey)}`}
              >
                <View
                  style={[
                    styles.channelIconCircle,
                    active && styles.channelIconCircleActive,
                  ]}
                >
                  <Icon
                    size={16}
                    color={active ? Theme.textPrimary : SLACK_MOBILE.textSecondary}
                    strokeWidth={2.4}
                  />
                </View>
                <View style={styles.dmBody}>
                  <Text
                    style={[styles.dmName, active && styles.dmNameActive]}
                    numberOfLines={1}
                  >
                    {isDefaultOpsChannel(ch.channelKey)
                      ? ch.channelKey
                      : name}
                  </Text>
                  {imagePreview ? (
                    <ChatInboxImagePreviewStrip
                      items={[imagePreview]}
                      variant="mobile"
                    />
                  ) : null}
                  {ch.topic ? (
                    <Text style={styles.dmPreview} numberOfLines={1}>
                      {ch.topic}
                    </Text>
                  ) : !imagePreview ? (
                    <Text style={styles.dmRole} numberOfLines={1}>
                      CHANNEL
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}

        {/* ── Direct messages (same row grammar as partner DMs) ───── */}
        <View style={[styles.sectionHead, styles.sectionHeadSpaced]}>
          <Text style={styles.sectionTitle}>Direct messages</Text>
        </View>

        {isLoading && rows.length === 0 ? (
          <ChatListSkeleton count={4} />
        ) : isError && rows.length === 0 ? (
          <View style={styles.sectionError}>
            <Text style={styles.sectionErrorText}>Couldn’t load messages</Text>
            <Pressable onPress={refetch}>
              <Text style={styles.retry}>Retry</Text>
            </Pressable>
          </View>
        ) : rows.length === 0 ? (
          <Pressable
            style={styles.channelEmptyInline}
            onPress={() => setComposeOpen(true)}
          >
            <Users size={16} color={Theme.textSecondary} strokeWidth={2.2} />
            <Text style={styles.channelEmptyInlineText}>
              Message a teammate
            </Text>
          </Pressable>
        ) : (
          rows.map((item) => {
            const peer = item.peer;
            const title = item.title;
            const identity: ResolvedPartyAvatarIdentity = peer
              ? memberIdentity(peer)
              : {
                  displayName: title,
                  entityType: "client",
                  avatarUrl: null,
                  avatarSeed: null,
                };
            const preview = item.conversation.lastMessagePreview?.trim() || "";
            const imagePreview = imagePreviewFor(item.conversation.id);
            const stamp = formatTeamTime(item.conversation.lastMessageAt);
            const active = selectedId === item.conversation.id;
            const roleBadge = teamRoleBadge(peer?.role);
            return (
              <Pressable
                key={item.conversation.id}
                style={[styles.inboxRow, active && styles.inboxRowActive]}
                onPress={() => {
                  setSelectedId(item.conversation.id);
                  setOptimistic([]);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Open chat with ${title}`}
              >
                <ChatPartyAvatar identity={identity} size={SLACK_AVATAR.list} />
                <View style={styles.dmBody}>
                  <View style={styles.dmTop}>
                    <Text
                      style={[styles.dmName, active && styles.dmNameActive]}
                      numberOfLines={1}
                    >
                      {title}
                    </Text>
                    {stamp ? (
                      <Text style={styles.dmTime}>{stamp}</Text>
                    ) : null}
                  </View>
                  <Text style={styles.dmRole} numberOfLines={1}>
                    {roleBadge}
                  </Text>
                  {imagePreview ? (
                    <ChatInboxImagePreviewStrip
                      items={[imagePreview]}
                      variant="mobile"
                    />
                  ) : null}
                  {imagePreview ? null : preview && /^Shared document:\s*/i.test(preview) ? (
                    <ChatSlackDocumentAttachmentCompact
                      display={inboxDocPreview(preview)}
                    />
                  ) : preview ? (
                    <Text style={styles.dmPreview} numberOfLines={1}>
                      {preview}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <CreateTeamChannelModal
        visible={createChannelOpen}
        members={members}
        creating={isCreating}
        onClose={() => setCreateChannelOpen(false)}
        onCreate={async (input) => {
          const conv = await createChannel(input);
          await refetchChannels();
          setCreateChannelOpen(false);
          setSelectedId(conv.id);
          setOptimistic([]);
        }}
      />

      <BrowseTeamChannelsModal
        visible={browseChannelsOpen}
        channels={channels}
        joiningId={joiningId}
        onClose={() => setBrowseChannelsOpen(false)}
        onOpen={(ch) => openChannel(ch)}
        onJoin={async (ch) => {
          setJoiningId(ch.id);
          try {
            const conv = await joinChannel(ch.id);
            openChannel({ ...ch, id: conv.id, isMember: true });
          } finally {
            setJoiningId(null);
          }
        }}
      />
    </View>
  );
}

export function TeamChatScope(props: Props) {
  return (
    <NetworkTabErrorBoundary>
      <TeamChatScopeView {...props} />
    </NetworkTabErrorBoundary>
  );
}

const styles = StyleSheet.create({
  docRunScroll: { alignSelf: "stretch", flexGrow: 0 },
  docRunRow: { flexDirection: "row", gap: 8, paddingRight: 8 },
  docRunCard: { marginTop: 4 },
  flex: { flex: 1, backgroundColor: "#FFFFFF" },
  sidebarScroll: { paddingBottom: 28 },
  memberStripSkeleton: {
    backgroundColor: "#FFFFFF",
    paddingTop: 8,
    paddingBottom: 12,
  },
  memberStripSkeletonLabel: {
    fontSize: SLACK_TYPE.peopleSection,
    fontWeight: "600",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: SLACK_MOBILE.textTertiary,
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  memberStripSkeletonRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 14,
  },
  memberStripSkeletonItem: { width: 64, alignItems: "center", gap: 6 },
  memberStripSkeletonAvatar: {
    width: SLACK_AVATAR.people,
    height: SLACK_AVATAR.people,
    borderRadius: SLACK_AVATAR.people / 2,
    backgroundColor: Theme.borderLight,
  },
  memberStripSkeletonName: {
    width: 40,
    height: 8,
    borderRadius: 4,
    backgroundColor: Theme.borderLight,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  sectionHeadSpaced: {
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: SLACK_MOBILE.listDivider,
    marginTop: 6,
  },
  sectionTitle: {
    fontSize: SLACK_TYPE.peopleSection,
    fontWeight: "600",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: SLACK_MOBILE.textTertiary,
  },
  sectionActionMuted: {
    fontSize: 12,
    fontWeight: "600",
    color: SLACK_MOBILE.textSecondary,
  },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  addChannelBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: Theme.accentGold,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  addChannelText: {
    color: Theme.textPrimary,
    fontWeight: "700",
    fontSize: 11,
  },
  inboxRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 64,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: SLACK_MOBILE.listDivider,
  },
  inboxRowActive: {
    backgroundColor: SLACK_MOBILE.threadPillBg,
  },
  channelIconCircle: {
    width: SLACK_AVATAR.list,
    height: SLACK_AVATAR.list,
    borderRadius: SLACK_AVATAR.list / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: SLACK_MOBILE.listDivider,
  },
  channelIconCircleActive: {
    backgroundColor: Theme.accentGoldMuted,
    borderColor: Theme.accentGoldBorder,
  },
  channelEmptyInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 14,
    marginVertical: 6,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Theme.surface,
  },
  channelEmptyInlineText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textPrimary,
  },
  sectionError: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
  },
  sectionErrorText: {
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textSecondary,
  },
  dmBody: { flex: 1, minWidth: 0, gap: 2 },
  dmTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  dmName: {
    flex: 1,
    minWidth: 0,
    fontSize: SLACK_TYPE.listTitle,
    fontWeight: "600",
    color: SLACK_MOBILE.textPrimary,
    letterSpacing: -0.15,
    lineHeight: 18,
  },
  dmNameActive: { fontWeight: "700" },
  dmTime: {
    fontSize: SLACK_TYPE.listTime,
    color: SLACK_MOBILE.textTertiary,
    fontWeight: "500",
    flexShrink: 0,
    textTransform: "lowercase",
    textAlign: "right",
  },
  /** Match DM/Trips `listRowPartyLine` — muted gray, not gold. */
  dmRole: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 0.35,
    color: SLACK_MOBILE.textTertiary,
    textTransform: "uppercase",
  },
  dmPreview: {
    fontSize: SLACK_TYPE.listPreview,
    color: SLACK_MOBILE.textSecondary,
    lineHeight: 16,
    fontWeight: "400",
  },
  dmMeta: {
    marginTop: 1,
    fontSize: 11,
    color: Theme.textSecondary,
  },
  composePanel: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E8E8E8",
    backgroundColor: "#FAFBFC",
    paddingBottom: 8,
  },
  composePanelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 4,
  },
  composeHint: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.textSecondary,
  },
  memberRow: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  memberTextCol: { flex: 1, minWidth: 0 },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingVertical: 48,
    gap: 8,
  },
  threadEmpty: {
    alignItems: "center",
    paddingTop: 56,
    paddingHorizontal: 28,
    gap: 10,
  },
  threadEmptyReport: {
    alignItems: "stretch",
    paddingTop: 12,
    paddingHorizontal: 10,
    paddingBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: Theme.textPrimary,
    textAlign: "center",
  },
  emptySub: {
    fontSize: 13,
    color: Theme.textSecondary,
    textAlign: "center",
    lineHeight: 18,
  },
  emptyCta: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Theme.primary,
  },
  emptyCtaText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  retry: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: "700",
    color: Theme.primary,
  },
  threadHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E8E8E8",
    backgroundColor: "#FFFFFF",
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F3F4F6",
  },
  threadHeaderText: { flex: 1, minWidth: 0 },
  threadTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: Theme.textPrimary,
  },
  threadSub: {
    marginTop: 1,
    fontSize: 12,
    color: Theme.textSecondary,
  },
  channelAvatar: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Theme.brandBlueSoft ?? Theme.surfaceGray,
    alignItems: "center",
    justifyContent: "center",
  },
  msgsSlack: {
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 16,
    flexGrow: 1,
  },
  msgsSlackEmpty: {
    justifyContent: "center",
  },
  threadSettingsAbs: {
    position: "absolute",
    top: 18,
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F3F4F6",
  },
  deletedRow: {
    paddingHorizontal: 52,
    paddingVertical: 6,
  },
  deletedText: {
    fontSize: 11,
    fontWeight: "400",
    fontStyle: "italic",
    color: Theme.textMutedDemo,
  },
  failedRow: {
    paddingHorizontal: 56,
    marginTop: -4,
    marginBottom: 8,
  },
  failed: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.destructive,
  },
});
