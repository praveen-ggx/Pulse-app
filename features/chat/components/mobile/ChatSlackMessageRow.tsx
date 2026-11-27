/**
 * Slack-style message row — shared across mobile and desktop thread views.
 *
 * Features added:
 *   • Emoji reactions row (ChatReactionsRow)
 *   • Reply-to quoted preview strip (ChatReplyThreadStrip)
 *   • Long-press context menu on mobile (ChatMessageContextMenu)
 *   • Desktop hover action toolbar (ChatMessageHoverActions)
 *   • Animated entry for new (Realtime) messages
 */
import Theme from "@/constants/Theme";
import { ChatPartyAvatar } from "@/features/chat/components/ChatPartyAvatar";
import { ChatMessageContextMenu, ChatMessageHoverActions } from "@/features/chat/components/shared/ChatMessageContextMenu";
import { ChatReactionsRow, type ChatReactions } from "@/features/chat/components/shared/ChatReactionsRow";
import {
  ChatJumboEmojiMessage,
  isJumboEmojiMessage,
} from "@/features/chat/components/shared/ChatJumboEmojiMessage";
import { ChatReplyThreadStrip, type ReplyPreviewData } from "@/features/chat/components/shared/ChatReplyPreview";
import { MessageTick } from "@/features/chat/components/MessageTick";
import { ChatSeenByPopover, type SeenByAnchor } from "@/features/chat/components/shared/ChatSeenByPopover";
import type { ChatParticipantCursor } from "@/features/chat/services/chatPlatform.service";
import { viewersForOutgoingMessage } from "@/features/chat/utils/platformDeliveryStatus.util";
import type { MessageDeliveryStatus } from "@/features/chat/types/chat.types";
import type { SlackMessageGroupMeta } from "@/features/chat/utils/slackMessageGroup.util";
import type { ResolvedPartyAvatarIdentity } from "@/lib/entityIdentity";
import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Alert,
  Animated,
  Clipboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import {
  slackDesktopStyles as deskSt,
  SLACK_DESKTOP_AVATAR,
} from "../desktop/chatSlackDesktop.styles";
import { renderChatInlineMarkdown } from "@/features/chat/utils/chatInlineMarkdown.util";
import { ChatTripTagCard } from "@/features/chat/components/shared/ChatTripTagCard";
import { parseChatTripTagLine } from "@/features/chat/utils/chatTripTag.util";
import {
  SLACK_AVATAR,
  slackMobileStyles as st,
} from "./chatSlackMobile.styles";

export type ChatSlackMessageRowProps = {
  messageId?: string;
  senderName: string;
  content: string;
  timestamp: string;
  avatar: ResolvedPartyAvatarIdentity;
  isOwn?: boolean;
  userAvatarUrl?: string | null;
  userAvatarSeed?: string | null;
  userOrgLogoUrl?: string | null;
  userName?: string;
  onAvatarPress?: () => void;
  variant?: "mobile" | "desktop";
  group?: SlackMessageGroupMeta;
  /** Emoji reactions map { "👍": ["uid1"] } */
  reactions?: ChatReactions | null;
  selfUserId?: string | null;
  onReact?: (emoji: string) => void;
  /** Quoted message this message replies to */
  replyPreview?: ReplyPreviewData | null;
  /** Called when user taps Reply in the context menu */
  onReply?: () => void;
  /** Whether this message just arrived via Realtime (triggers slide-in animation) */
  isNew?: boolean;
  /** Whether the message was edited after sending. */
  isEdited?: boolean;
  /** Called when user confirms an edit with new content. */
  onEdit?: (newContent: string) => void;
  /** Called when user confirms delete. */
  onDelete?: () => void;
  /** Tap on the quoted reply strip — jump to the original message. */
  onPressReplyPreview?: () => void;
  /** Brief flash after jumping to this message from a reply quote. */
  highlighted?: boolean;
  /** The viewer is @mentioned in this message — Slack-style gold tint. */
  mentionsMe?: boolean;
  /** Attachment rendered under the text (document / PDF / photo card). */
  attachment?: ReactNode;
  /** Stable identity for `attachment` (memo comparator). */
  attachmentKey?: string | null;
  /** WhatsApp-style ✓ / ✓✓ for your own messages. */
  deliveryStatus?: MessageDeliveryStatus;
  /** Peer last-read cursors — tap the tick to see who has seen this. */
  readCursors?: ChatParticipantCursor[];
};

function ChatSlackMessageRowInner({
  senderName,
  content,
  timestamp,
  avatar,
  isOwn,
  userAvatarUrl,
  userAvatarSeed,
  userOrgLogoUrl,
  userName,
  onAvatarPress,
  variant = "mobile",
  group,
  reactions,
  selfUserId,
  onReact,
  replyPreview,
  onReply,
  isNew,
  isEdited,
  onEdit,
  onDelete,
  onPressReplyPreview,
  highlighted,
  mentionsMe,
  attachment,
  deliveryStatus,
  readCursors,
}: ChatSlackMessageRowProps) {
  const hasText = content.trim().length > 0;
  const tripTag = parseChatTripTagLine(content);
  const styles = variant === "desktop" ? deskSt : st;
  const avatarSize = variant === "desktop" ? SLACK_DESKTOP_AVATAR.message : SLACK_AVATAR.thread;
  const showHeader = group?.showHeader ?? true;
  const showAvatar = group?.showAvatar ?? true;
  const isContinuation = group?.isContinuation ?? false;

  // ── Entry animation for Realtime messages ──────────────────────────────
  const wasNewRef = useRef(isNew === true);
  const wasNew = wasNewRef.current;
  const enterOpacity = useRef(new Animated.Value(wasNew ? 0 : 1)).current;
  const enterY = useRef(new Animated.Value(wasNew ? 6 : 0)).current;

  useEffect(() => {
    if (!wasNew) return;
    Animated.parallel([
      Animated.timing(enterOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(enterY, {
        toValue: 0,
        duration: 240,
        useNativeDriver: true,
      }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Desktop: hover actions visibility ─────────────────────────────────
  const [hovered, setHovered] = useState(false);
  const isDesktop = variant === "desktop";
  const hoverHideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHoverHideTimeout = () => {
    if (hoverHideTimeoutRef.current) {
      clearTimeout(hoverHideTimeoutRef.current);
      hoverHideTimeoutRef.current = null;
    }
  };

  const showHoverActions = () => {
    clearHoverHideTimeout();
    setHovered(true);
  };

  const hideHoverActions = () => {
    clearHoverHideTimeout();
    hoverHideTimeoutRef.current = setTimeout(() => {
      setHovered(false);
      hoverHideTimeoutRef.current = null;
    }, 120);
  };

  useEffect(() => {
    return () => clearHoverHideTimeout();
  }, []);

  // ── Mobile: long-press context menu ───────────────────────────────────
  const [menuVisible, setMenuVisible] = useState(false);
  const [seenOpen, setSeenOpen] = useState(false);
  const [seenAnchor, setSeenAnchor] = useState<SeenByAnchor | null>(null);

  // ── Inline edit mode ──────────────────────────────────────────────────
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(content);

  const handleStartEdit = () => {
    setEditDraft(content);
    setEditing(true);
  };

  const handleSaveEdit = () => {
    const trimmed = editDraft.trim();
    if (trimmed && trimmed !== content) {
      onEdit?.(trimmed);
    }
    setEditing(false);
  };

  const handleCancelEdit = () => {
    setEditing(false);
    setEditDraft(content);
  };

  const handleDeleteConfirm = () => {
    Alert.alert(
      "Delete message",
      "Removes it for everyone — only while it is still unseen.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => onDelete?.() },
      ],
    );
  };

  const handleLongPress = () => {
    if (!isDesktop) setMenuVisible(true);
  };

  const openSeenBy =
    isOwn && deliveryStatus && deliveryStatus !== "sending" && deliveryStatus !== "failed"
      ? (anchor?: SeenByAnchor) => {
          setSeenAnchor(anchor ?? null);
          setSeenOpen(true);
        }
      : undefined;
  const seenViewers = seenOpen
    ? viewersForOutgoingMessage({
        createdAt: timestamp,
        selfUserId: selfUserId ?? null,
        cursors: readCursors ?? [],
      })
    : { seen: [], waiting: [] };

  const handleCopy = () => {
    if (Platform.OS === "web" && typeof navigator !== "undefined") {
      void navigator.clipboard?.writeText?.(content).catch(() => {
        if (Clipboard?.setString) Clipboard.setString(content);
      });
      return;
    }
    if (Clipboard?.setString) Clipboard.setString(content);
  };

  // ── Timestamp formatting ───────────────────────────────────────────────
  let displayTime = timestamp;
  try {
    displayTime = new Date(timestamp).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    // keep raw
  }

  // ── Avatar column ──────────────────────────────────────────────────────
  const avatarNode = (
    <View style={styles.threadMsgAvatarCircle}>
      <ChatPartyAvatar
        identity={avatar}
        size={avatarSize}
        isOwnUser={isOwn}
        userName={userName}
        userAvatarUrl={userAvatarUrl}
        userAvatarSeed={userAvatarSeed}
        userOrgLogoUrl={userOrgLogoUrl}
      />
    </View>
  );

  const avatarColumn = showAvatar ? (
    onAvatarPress ? (
      <Pressable onPress={onAvatarPress} hitSlop={6}>
        {avatarNode}
      </Pressable>
    ) : (
      avatarNode
    )
  ) : (
    <View style={[styles.threadMsgAvatarSpacer, { width: avatarSize }]} />
  );

  return (
    <>
      <Animated.View
        style={[
          {
            opacity: enterOpacity,
            transform: [{ translateY: enterY }],
          },
        ]}
      >
        {/* Main message row */}
        <View
          style={[
            styles.threadMsgRow,
            isContinuation ? styles.threadMsgRowContinuation : styles.threadMsgRowLead,
            group?.partyBreak && styles.threadMsgRowPartyBreak,
            hovered && (isDesktop ? rowHoverStyle : undefined),
            mentionsMe && rowMentionStyle,
            highlighted && rowJumpStyle,
            { position: "relative" as const },
          ]}
          {...(isDesktop
            ? ({
                onHoverIn: showHoverActions,
                onHoverOut: hideHoverActions,
              } as object)
            : {})}
        >
          {avatarColumn}
          <View style={styles.threadMsgBody}>
          <Pressable onLongPress={handleLongPress} delayLongPress={380}>
            {showHeader ? (
              <View style={styles.threadMsgHeader}>
                <Text style={styles.threadMsgName} numberOfLines={1}>
                  {senderName}
                </Text>
                <Text style={styles.threadMsgTime} numberOfLines={1}>
                  {displayTime}
                </Text>
                {isOwn && deliveryStatus ? (
                  <MessageTick
                    status={deliveryStatus}
                    compact
                    onPress={openSeenBy}
                  />
                ) : null}
              </View>
            ) : null}
            {replyPreview ? (
              <ChatReplyThreadStrip
                reply={replyPreview}
                onPress={onPressReplyPreview}
              />
            ) : null}
            {editing ? (
              <View style={inlineEditWrap}>
                <TextInput
                  value={editDraft}
                  onChangeText={setEditDraft}
                  autoFocus
                  multiline
                  style={inlineEditInput}
                />
                <View style={inlineEditActions}>
                  <TouchableOpacity onPress={handleCancelEdit} style={inlineEditCancel}>
                    <Text style={inlineEditCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={handleSaveEdit} style={inlineEditSave}>
                    <Text style={inlineEditSaveText}>Save</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : !hasText ? null : isJumboEmojiMessage(content) ? (
              <ChatJumboEmojiMessage content={content} compact={showHeader} />
            ) : tripTag ? (
              <View>
                <ChatTripTagCard tag={tripTag} />
                {tripTag.rest ? (
                  <Text
                    style={[
                      styles.threadMsgText,
                      isContinuation && styles.threadMsgTextContinuation,
                      { marginTop: 6 },
                    ]}
                  >
                    {renderChatInlineMarkdown(tripTag.rest)}
                  </Text>
                ) : null}
                {isEdited ? (
                  <Text style={editedLabel}>(edited)</Text>
                ) : null}
              </View>
            ) : (
              <View>
                <Text
                  style={[
                    styles.threadMsgText,
                    isContinuation && styles.threadMsgTextContinuation,
                    !showHeader && styles.threadMsgTextStacked,
                  ]}
                >
                  {renderChatInlineMarkdown(content)}
                </Text>
                {isEdited ? (
                  <Text style={editedLabel}>(edited)</Text>
                ) : null}
              </View>
            )}
            {attachment ?? null}
            {!showHeader && isOwn && deliveryStatus ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  gap: 4,
                  marginTop: 2,
                }}
              >
                <Text style={styles.threadMsgTime} numberOfLines={1}>
                  {displayTime}
                </Text>
                <MessageTick
                  status={deliveryStatus}
                  compact
                  onPress={openSeenBy}
                />
              </View>
            ) : null}
          </Pressable>
            {onReact || onReply ? (
              <ChatReactionsRow
                reactions={reactions}
                selfUserId={selfUserId}
                onToggle={onReact ?? (() => undefined)}
                variant={variant}
                inline
                showAdd={Boolean(onReact)}
                labeled={showHeader}
                onReply={onReply}
              />
            ) : null}
          </View>

          {/* Desktop hover toolbar — floats top-right of the row, above the row */}
          {isDesktop && hovered ? (
            <ChatMessageHoverActions
              onReact={onReact}
              onReply={onReply}
              onCopy={handleCopy}
              onEdit={isOwn && onEdit ? handleStartEdit : undefined}
              onDelete={isOwn && onDelete ? handleDeleteConfirm : undefined}
              onHoverIn={showHoverActions}
              onHoverOut={hideHoverActions}
            />
          ) : null}
        </View>

      </Animated.View>

      {/* Mobile long-press context menu */}
      {!isDesktop ? (
        <ChatMessageContextMenu
          visible={menuVisible}
          onClose={() => setMenuVisible(false)}
          onReact={(emoji) => onReact?.(emoji)}
          onReply={() => onReply?.()}
          onCopy={handleCopy}
          isOwn={isOwn}
          onEdit={onEdit ? handleStartEdit : undefined}
          onDelete={onDelete ? handleDeleteConfirm : undefined}
        />
      ) : null}
      <ChatSeenByPopover
        visible={seenOpen}
        onClose={() => setSeenOpen(false)}
        seen={seenViewers.seen}
        waiting={seenViewers.waiting}
        anchor={seenAnchor}
      />
    </>
  );
}

/**
 * Memoized with custom comparator so unchanged messages don't re-render
 * when a new message arrives and `group` objects are rebuilt.
 * Callbacks are excluded from comparison — they close over stable setters.
 */
export const ChatSlackMessageRow = memo(
  ChatSlackMessageRowInner,
  (prev, next) => {
    if (prev.messageId !== next.messageId) return false;
    if (prev.content !== next.content) return false;
    if (prev.isNew !== next.isNew) return false;
    if (prev.isEdited !== next.isEdited) return false;
    if (prev.reactions !== next.reactions) return false;
    if (prev.senderName !== next.senderName) return false;
    if (prev.timestamp !== next.timestamp) return false;
    if (prev.isOwn !== next.isOwn) return false;
    if (prev.variant !== next.variant) return false;
    if (prev.selfUserId !== next.selfUserId) return false;
    if (prev.avatar !== next.avatar) return false;
    if (prev.userAvatarUrl !== next.userAvatarUrl) return false;
    if (prev.userAvatarSeed !== next.userAvatarSeed) return false;
    if (prev.userOrgLogoUrl !== next.userOrgLogoUrl) return false;
    if (prev.userName !== next.userName) return false;
    if (prev.replyPreview !== next.replyPreview) return false;
    if (prev.highlighted !== next.highlighted) return false;
    if (prev.mentionsMe !== next.mentionsMe) return false;
    if (prev.deliveryStatus !== next.deliveryStatus) return false;
    if (prev.readCursors !== next.readCursors) return false;
    if ((prev.attachmentKey ?? null) !== (next.attachmentKey ?? null)) return false;
    if (Boolean(prev.attachment) !== Boolean(next.attachment)) return false;
    if (Boolean(prev.onReact) !== Boolean(next.onReact)) return false;
    if (Boolean(prev.onReply) !== Boolean(next.onReply)) return false;
    if (Boolean(prev.onPressReplyPreview) !== Boolean(next.onPressReplyPreview)) return false;
    // group: structural comparison of layout-affecting fields only.
    const pg = prev.group, ng = next.group;
    if ((pg == null) !== (ng == null)) return false;
    if (pg && ng) {
      if (pg.showHeader !== ng.showHeader) return false;
      if (pg.showAvatar !== ng.showAvatar) return false;
      if (pg.isContinuation !== ng.isContinuation) return false;
      if (pg.partyBreak !== ng.partyBreak) return false;
    }
    return true;
  },
);

const rowMentionStyle = {
  backgroundColor: Theme.accentGoldMuted,
  borderLeftWidth: 3,
  borderLeftColor: Theme.accentGold,
  borderRadius: 6,
} as const;

const rowJumpStyle = {
  backgroundColor: Theme.brandBlueWashSubtle,
  borderRadius: 6,
} as const;

const rowHoverStyle = {
  backgroundColor: "rgba(0,0,0,0.025)",
  borderRadius: 6,
} as const;

const editSt = StyleSheet.create({
  wrap: {
    flex: 1,
    gap: 6,
  } as ViewStyle,
  input: {
    borderWidth: 1.5,
    borderColor: "#5b5ef4",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 14,
    color: "#1D1C1D",
    lineHeight: 20,
    minHeight: 40,
  } as TextStyle,
  actions: {
    flexDirection: "row",
    gap: 8,
    justifyContent: "flex-end",
  } as ViewStyle,
  cancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: "#f1f5f9",
  } as ViewStyle,
  cancelText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748b",
  } as TextStyle,
  saveBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: "#5b5ef4",
  } as ViewStyle,
  saveText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#fff",
  } as TextStyle,
  editedLabel: {
    fontSize: 10,
    color: "#94a3b8",
    marginTop: 2,
  } as TextStyle,
});

const inlineEditWrap = editSt.wrap;
const inlineEditInput = editSt.input;
const inlineEditActions = editSt.actions;
const inlineEditCancel = editSt.cancelBtn;
const inlineEditCancelText = editSt.cancelText;
const inlineEditSave = editSt.saveBtn;
const inlineEditSaveText = editSt.saveText;
const editedLabel = editSt.editedLabel;
