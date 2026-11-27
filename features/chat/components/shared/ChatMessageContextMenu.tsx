/**
 * Long-press / right-click context menu for a chat message.
 * Shows quick emoji reactions + action buttons (Reply, Copy).
 */
import Theme from "@/constants/Theme";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import { Copy, CornerUpLeft, Pencil, Plus, Trash2 } from "lucide-react-native";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Platform,
} from "react-native";
import { ChatAnimatedEmoji } from "@/features/chat/components/shared/ChatAnimatedEmoji";
import { CHAT_QUICK_REACTION_EMOJIS } from "@/features/chat/utils/chatEmojiAnim.util";

export type MessageContextMenuProps = {
  visible: boolean;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  /** Whether to show the full emoji picker trigger (future). */
  showMoreReactions?: boolean;
  /** Show Edit/Delete only for the sender's own messages. */
  isOwn?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
};

export function ChatMessageContextMenu({
  visible,
  onClose,
  onReact,
  onReply,
  onCopy,
  showMoreReactions = true,
  isOwn = false,
  onEdit,
  onDelete,
}: MessageContextMenuProps) {
  if (!visible) return null;

  return (
    <Modal
      transparent
      visible={visible}
      animationType={Platform.OS === "web" ? "none" : "fade"}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.menu} onPress={() => {}}>
          {/* Quick reactions row */}
          <View style={styles.reactionsRow}>
            {CHAT_QUICK_REACTION_EMOJIS.map((emoji) => (
              <TouchableOpacity
                key={emoji}
                style={styles.reactionBtn}
                onPress={() => {
                  onReact(emoji);
                  onClose();
                }}
                activeOpacity={0.72}
                accessibilityRole="button"
                accessibilityLabel={`React with ${emoji}`}
              >
                <ChatAnimatedEmoji emoji={emoji} size="xl" />
              </TouchableOpacity>
            ))}
            {showMoreReactions ? (
              <TouchableOpacity
                style={[styles.reactionBtn, styles.moreBtnWrap]}
                onPress={onClose}
                activeOpacity={0.72}
                accessibilityRole="button"
                accessibilityLabel="More reactions"
              >
                <Plus size={13} color={Theme.textMutedDemo} strokeWidth={2} />
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.divider} />

          {/* Action buttons */}
          <TouchableOpacity
            style={[styles.action, styles.actionReply]}
            onPress={() => {
              onReply();
              onClose();
            }}
            activeOpacity={0.82}
          >
            <CornerUpLeft size={14} color={Theme.brandBlueInk} strokeWidth={2} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.actionKicker}>Reply</Text>
              <Text style={styles.actionHint} numberOfLines={1}>
                Quote this message in the composer
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.action, !isOwn && styles.actionLast]}
            onPress={() => {
              onCopy();
              onClose();
            }}
            activeOpacity={0.82}
          >
            <Copy size={14} color={Theme.textPrimaryDark} strokeWidth={1.8} />
            <Text style={styles.actionText}>Copy text</Text>
          </TouchableOpacity>

          {isOwn && onEdit ? (
            <TouchableOpacity
              style={styles.action}
              onPress={() => {
                onEdit();
                onClose();
              }}
              activeOpacity={0.82}
            >
              <Pencil size={14} color={Theme.textPrimaryDark} strokeWidth={1.8} />
              <Text style={styles.actionText}>Edit message</Text>
            </TouchableOpacity>
          ) : null}

          {isOwn && onDelete ? (
            <TouchableOpacity
              style={[styles.action, styles.actionLast]}
              onPress={() => {
                onDelete();
                onClose();
              }}
              activeOpacity={0.82}
            >
              <Trash2 size={14} color={Theme.negative} strokeWidth={1.8} />
              <Text style={[styles.actionText, styles.actionTextDanger]}>
                Delete unseen
              </Text>
            </TouchableOpacity>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.32)",
    justifyContent: "center",
    alignItems: "center",
  },
  menu: {
    width: 248,
    backgroundColor: Theme.screenBackground,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    overflow: "hidden",
  },
  reactionsRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 2,
    backgroundColor: Theme.brandBlueMist,
  },
  reactionBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    paddingHorizontal: 2,
    borderRadius: 10,
    minHeight: 40,
  },
  moreBtnWrap: {
    backgroundColor: Theme.screenBackground,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.borderLight,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  actionReply: {
    backgroundColor: Theme.brandBlueMist,
  },
  actionLast: {
    borderBottomWidth: 0,
  },
  actionKicker: {
    ...partyPageChrome.label,
    color: Theme.brandBlueInk,
  },
  actionHint: {
    ...partyPageChrome.hint,
    marginTop: 1,
  },
  actionText: {
    ...partyPageChrome.name,
    fontStyle: "normal",
  },
  actionTextDanger: {
    color: Theme.negative,
  },
});

// ── Desktop hover action toolbar ──────────────────────────────────────────────

export type HoverActionItem = {
  icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  label: string;
  onPress: () => void;
};

export function ChatMessageHoverActions({
  onReact,
  onReply,
  onCopy,
  onEdit,
  onDelete,
  onHoverIn,
  onHoverOut,
}: {
  onReact?: (emoji: string) => void;
  onReply?: () => void;
  onCopy: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onHoverIn?: () => void;
  onHoverOut?: () => void;
}) {
  // onHoverIn/onHoverOut are RN Web View responders not present in RN View types.
  const hoverProps = { onHoverIn, onHoverOut } as object;
  return (
    <View style={hover.wrap} {...hoverProps}>
      {/* Quick reaction buttons */}
      {onReact ? (
        <>
          {CHAT_QUICK_REACTION_EMOJIS.map((emoji) => (
            <TouchableOpacity
              key={emoji}
              style={hover.btn}
              onPress={(event) => {
                event.stopPropagation?.();
                onReact(emoji);
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`React ${emoji}`}
            >
              <ChatAnimatedEmoji emoji={emoji} size="sm" />
            </TouchableOpacity>
          ))}
          <View style={hover.sep} />
        </>
      ) : null}
      <TouchableOpacity
        style={[hover.btn, !onReply && hover.btnDisabled]}
        onPress={() => onReply?.()}
        activeOpacity={0.75}
        disabled={!onReply}
        accessibilityRole="button"
        accessibilityLabel="Reply"
      >
        <CornerUpLeft size={12} color={Theme.textMutedDemo} strokeWidth={1.8} />
      </TouchableOpacity>
      <TouchableOpacity
        style={hover.btn}
        onPress={onCopy}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Copy"
      >
        <Copy size={12} color={Theme.textMutedDemo} strokeWidth={1.8} />
      </TouchableOpacity>
      {onEdit ? (
        <>
          <View style={hover.sep} />
          <TouchableOpacity
            style={hover.btn}
            onPress={onEdit}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Edit"
          >
            <Pencil size={12} color={Theme.textMutedDemo} strokeWidth={1.8} />
          </TouchableOpacity>
        </>
      ) : null}
      {onDelete ? (
        <TouchableOpacity
          style={hover.btn}
          onPress={onDelete}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Delete"
        >
          <Trash2 size={12} color={Theme.negative} strokeWidth={1.8} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const hover = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: -18,
    right: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 1,
    backgroundColor: Theme.screenBackground,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    paddingHorizontal: 3,
    paddingVertical: 3,
    zIndex: 10,
  },
  btn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  sep: {
    width: StyleSheet.hairlineWidth,
    height: 14,
    backgroundColor: Theme.borderLight,
    marginHorizontal: 2,
  },
});
