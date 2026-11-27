import Theme from "@/constants/Theme";
import { ChatPartyAvatar } from "@/features/chat/components/ChatPartyAvatar";
import {
  CHAT_TEXT_PRIMARY,
  CHAT_TEXT_SECONDARY,
} from "@/features/chat/chatTheme";
import {
  formatReceiptTime,
  receiptHeadline,
  type ChatSeenViewer,
} from "@/features/chat/utils/platformDeliveryStatus.util";
import { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

export type SeenByAnchor = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const CARD_W = 340;
const WAITING_PREVIEW = 5;

function PersonRow({
  person,
  waiting,
}: {
  person: ChatSeenViewer;
  waiting?: boolean;
}) {
  return (
    <View style={styles.person}>
      <ChatPartyAvatar
        identity={{
          displayName: person.name,
          entityType: "client",
          avatarUrl: person.avatarUrl,
          avatarSeed: person.avatarSeed,
        }}
        size={28}
      />
      <Text style={styles.name} numberOfLines={1}>
        {person.name}
      </Text>
      <Text style={[styles.meta, waiting && styles.unread]} numberOfLines={1}>
        {waiting ? "Unread" : formatReceiptTime(person.seenAt)}
      </Text>
    </View>
  );
}

export function ChatSeenByPopover({
  visible,
  onClose,
  seen,
  waiting,
  anchor,
}: {
  visible: boolean;
  onClose: () => void;
  seen: ChatSeenViewer[];
  waiting: ChatSeenViewer[];
  anchor?: SeenByAnchor | null;
}) {
  const { width: winW, height: winH } = useWindowDimensions();
  const [showAllWaiting, setShowAllWaiting] = useState(false);
  useEffect(() => {
    if (!visible) setShowAllWaiting(false);
  }, [visible]);
  const headline = receiptHeadline(seen, waiting);
  const waitingShown = useMemo(() => {
    if (showAllWaiting || waiting.length <= WAITING_PREVIEW) return waiting;
    return waiting.slice(0, WAITING_PREVIEW);
  }, [waiting, showAllWaiting]);
  const hiddenWaiting = Math.max(0, waiting.length - waitingShown.length);

  if (!visible) return null;

  const placed = Boolean(anchor);
  const top = anchor
    ? Math.min(anchor.y + anchor.height + 8, Math.max(12, winH - 280))
    : undefined;
  const left = anchor
    ? Math.min(
        Math.max(12, anchor.x + anchor.width - CARD_W),
        Math.max(12, winW - CARD_W - 12),
      )
    : undefined;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        style={[styles.backdrop, placed && styles.backdropQuiet]}
        onPress={onClose}
      >
        <Pressable
          style={[
            styles.card,
            placed && styles.cardAnchored,
            placed ? { top, left, position: "absolute" as const } : null,
          ]}
          onPress={() => undefined}
        >
          <Text style={styles.headline} numberOfLines={2}>
            {headline}
          </Text>
          <Text style={styles.sub}>
            Updates live when someone opens this thread.
          </Text>

          {seen.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.kicker}>Seen</Text>
              <ScrollView style={styles.list} nestedScrollEnabled>
                {seen.map((person) => (
                  <PersonRow key={person.userId} person={person} />
                ))}
              </ScrollView>
            </View>
          ) : null}

          {waiting.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.kicker}>Unread</Text>
              {waitingShown.map((person) => (
                <PersonRow key={person.userId} person={person} waiting />
              ))}
              {hiddenWaiting > 0 ? (
                <Pressable
                  onPress={() => setShowAllWaiting(true)}
                  style={styles.moreBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.moreText}>
                    Show {hiddenWaiting} more unread
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.22)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  backdropQuiet: {
    backgroundColor: "rgba(15,23,42,0.08)",
    alignItems: "stretch",
    justifyContent: "flex-start",
    padding: 0,
  },
  card: {
    width: "100%",
    maxWidth: CARD_W,
    backgroundColor: Theme.screenBackground,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
    ...Platform.select({
      web: {
        boxShadow: "0 18px 40px rgba(15,23,42,0.18)",
      },
      default: {
        elevation: 8,
        shadowColor: "#0f172a",
        shadowOpacity: 0.18,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 10 },
      },
    }),
  },
  cardAnchored: {
    width: CARD_W,
    maxWidth: CARD_W,
  },
  headline: {
    fontSize: 15,
    fontWeight: "700",
    color: CHAT_TEXT_PRIMARY,
    letterSpacing: -0.2,
  },
  sub: {
    fontSize: 12,
    fontWeight: "500",
    color: CHAT_TEXT_SECONDARY,
    marginTop: -4,
  },
  section: {
    gap: 2,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.borderLight,
  },
  kicker: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: CHAT_TEXT_SECONDARY,
    marginBottom: 4,
    marginTop: 4,
  },
  list: {
    maxHeight: 220,
  },
  person: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 40,
  },
  name: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: "600",
    color: CHAT_TEXT_PRIMARY,
  },
  meta: {
    flexShrink: 0,
    fontSize: 12,
    fontWeight: "600",
    color: CHAT_TEXT_SECONDARY,
  },
  unread: {
    color: Theme.textPrimaryDark,
    opacity: 0.55,
  },
  moreBtn: {
    minHeight: 32,
    justifyContent: "center",
  },
  moreText: {
    fontSize: 13,
    fontWeight: "700",
    color: Theme.primary,
  },
});
