import { ChatAnimatedEmoji } from "@/features/chat/components/shared/ChatAnimatedEmoji";
import { CHAT_QUICK_REACTION_EMOJIS } from "@/features/chat/utils/chatEmojiAnim.util";
import Theme from "@/constants/Theme";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import { CornerUpLeft, SmilePlus } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

export type ChatReactions = Record<string, string[]>;

type ReactionEntry = {
  emoji: string;
  count: number;
  hasOwn: boolean;
};

const RAIL_H = 24;
const EMOJI_PX = 13;

function parseReactions(
  reactions: ChatReactions | null | undefined,
  selfUserId: string | null | undefined,
): ReactionEntry[] {
  if (!reactions) return [];
  return Object.entries(reactions)
    .filter(([, users]) => Array.isArray(users) && users.length > 0)
    .map(([emoji, users]) => ({
      emoji,
      count: users.length,
      hasOwn: selfUserId ? users.includes(selfUserId) : false,
    }));
}

export function ChatReactionsRow({
  reactions,
  selfUserId,
  onToggle,
  avatarOffset = 36,
  variant = "mobile",
  align = "left",
  inline = false,
  showAdd = true,
  labeled = true,
  onReply,
}: {
  reactions: ChatReactions | null | undefined;
  selfUserId: string | null | undefined;
  onToggle: (emoji: string) => void;
  avatarOffset?: number;
  variant?: "mobile" | "desktop";
  align?: "left" | "right";
  /** Rendered inside the message body column — aligns with the text, no offset. */
  inline?: boolean;
  /** Trailing "add reaction" chip with a quick picker. */
  showAdd?: boolean;
  /** Show captions on idle chips (lead messages). */
  labeled?: boolean;
  /** Optional reply action on the same rail as reactions. */
  onReply?: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const entries = parseReactions(reactions, selfUserId);
  if (entries.length === 0 && !showAdd && !onReply) return null;

  const compact = variant === "desktop";

  return (
    <View
      style={[
        styles.row,
        align === "right"
          ? styles.rowRight
          : inline
            ? null
            : { marginLeft: avatarOffset },
      ]}
    >
      {entries.map((entry) => (
        <TouchableOpacity
          key={entry.emoji}
          style={[
            styles.chip,
            compact && styles.chipCompact,
            entry.hasOwn ? styles.chipOwn : styles.chipDefault,
          ]}
          onPress={() => onToggle(entry.emoji)}
          activeOpacity={0.78}
          accessibilityRole="button"
          accessibilityLabel={`${entry.emoji} ${entry.count} reaction${entry.count > 1 ? "s" : ""}`}
        >
          <View style={styles.emojiSlot}>
            <ChatAnimatedEmoji
              emoji={entry.emoji}
              size="xs"
              loop={false}
              style={styles.emojiGlyph}
            />
          </View>
          <Text
            style={[
              styles.count,
              compact && styles.countCompact,
              entry.hasOwn && styles.countOwn,
            ]}
          >
            {entry.count}
          </Text>
        </TouchableOpacity>
      ))}
      {showAdd && picking ? (
        <View style={styles.picker}>
          {CHAT_QUICK_REACTION_EMOJIS.map((emoji) => (
            <TouchableOpacity
              key={emoji}
              style={styles.pickerBtn}
              onPress={() => {
                setPicking(false);
                onToggle(emoji);
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`React ${emoji}`}
            >
              <ChatAnimatedEmoji
                emoji={emoji}
                size="xs"
                loop={false}
                style={styles.emojiGlyph}
              />
            </TouchableOpacity>
          ))}
        </View>
      ) : showAdd ? (
        <TouchableOpacity
          style={[styles.add, compact && styles.addCompact]}
          onPress={() => setPicking(true)}
          activeOpacity={0.78}
          accessibilityRole="button"
          accessibilityLabel="Add reaction"
        >
          <SmilePlus
            size={12}
            color={Theme.textMutedDemo}
            strokeWidth={2.2}
          />
          {labeled && entries.length === 0 ? (
            <Text style={styles.chipLabel}>React</Text>
          ) : null}
        </TouchableOpacity>
      ) : null}
      {onReply ? (
        <TouchableOpacity
          style={[styles.add, compact && styles.addCompact]}
          onPress={onReply}
          activeOpacity={0.78}
          accessibilityRole="button"
          accessibilityLabel="Reply"
        >
          <CornerUpLeft
            size={11}
            color={Theme.textMutedDemo}
            strokeWidth={2.2}
          />
          {labeled ? <Text style={styles.chipLabel}>Reply</Text> : null}
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
    marginBottom: 0,
  },
  rowRight: {
    alignSelf: "flex-end",
    justifyContent: "flex-end",
    maxWidth: "82%",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: RAIL_H,
    paddingLeft: 7,
    paddingRight: 8,
    gap: 5,
    borderRadius: RAIL_H / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
    overflow: "hidden",
  },
  chipCompact: {
    height: 22,
    paddingLeft: 6,
    paddingRight: 7,
    gap: 4,
    borderRadius: 11,
  },
  add: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: RAIL_H,
    minWidth: RAIL_H,
    paddingHorizontal: 8,
    gap: 5,
    borderRadius: RAIL_H / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  addCompact: {
    height: 22,
    minWidth: 22,
    paddingHorizontal: 7,
    borderRadius: 11,
  },
  chipLabel: {
    ...partyPageChrome.ghostBtnText,
  },
  picker: {
    flexDirection: "row",
    alignItems: "center",
    height: RAIL_H,
    paddingHorizontal: 4,
    gap: 0,
    borderRadius: RAIL_H / 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
    overflow: "hidden",
  },
  pickerBtn: {
    width: 22,
    height: RAIL_H,
    alignItems: "center",
    justifyContent: "center",
  },
  chipDefault: {
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  chipOwn: {
    borderColor: Theme.brandBlueRing,
    backgroundColor: Theme.brandBlueSoft,
  },
  emojiSlot: {
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  emojiGlyph: {
    fontSize: EMOJI_PX,
    lineHeight: 16,
  },
  count: {
    fontSize: 10,
    fontWeight: "700",
    color: Theme.textMutedDemo,
    lineHeight: 16,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
    minWidth: 8,
    textAlign: "center",
  },
  countCompact: {
    fontSize: 9,
    lineHeight: 14,
    minWidth: 7,
  },
  countOwn: {
    color: Theme.brandBlueInk,
  },
});
