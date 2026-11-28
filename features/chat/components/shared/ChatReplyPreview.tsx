import Theme from "@/constants/Theme";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import { stripChatInlineMarkdown } from "@/features/chat/utils/chatInlineMarkdown.util";
import { FileText, X } from "lucide-react-native";
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";

export type ReplyPreviewData = {
  messageId: string;
  senderName: string;
  content: string;
  messageType?: string | null;
  fileName?: string | null;
  fileMeta?: string | null;
};

function summarizeReplyContent(data: ReplyPreviewData): string {
  const t = data.messageType ?? "text";
  if (t === "story") {
    const raw = (data.content ?? "").trim();
    return raw ? `Story · ${raw.length > 80 ? raw.slice(0, 80) + "…" : raw}` : "Story";
  }
  if (t === "image") return "Image";
  if (t === "ops_briefing") {
    return (data.fileName ?? data.content ?? "Report file").trim() || "Report file";
  }
  if (t === "document_share" || t === "document_upload") return "Document";
  if (t === "status_change") return "Status update";
  if (t === "ledger_event" || t === "ledger" || t === "payment") return "Payment";
  if (t === "feedback_request" || t === "feedback") return "Feedback";
  if (t === "tracking") return "Location";
  const raw = stripChatInlineMarkdown((data.content ?? "").trim());
  if (!raw) return t.replace(/_/g, " ");
  return raw.length > 90 ? raw.slice(0, 90) + "…" : raw;
}

/** Strip shown inside the thread above the replied-to message body. */
export function ChatReplyThreadStrip({
  reply,
  onPress,
}: {
  reply: ReplyPreviewData;
  /** Jump to the original message. */
  onPress?: () => void;
}) {
  const snippet = summarizeReplyContent(reply);
  const who = (reply.senderName ?? "").trim();
  const isReport = (reply.messageType ?? "") === "ops_briefing";
  const body = isReport ? (
    <>
      <View style={strip.rail} />
      <View style={strip.fileIcon}>
        <FileText size={14} color={Theme.brandBlueInk} strokeWidth={2.2} />
      </View>
      <View style={strip.body}>
        <Text style={strip.fileName} numberOfLines={1}>
          {(reply.fileName ?? snippet).trim() || "Report file"}
        </Text>
        <Text style={strip.fileMeta} numberOfLines={1}>
          {[who, reply.fileMeta].filter(Boolean).join("  ·  ") || "Tap to preview"}
        </Text>
      </View>
      <Text style={strip.previewMark}>Preview</Text>
    </>
  ) : (
    <>
      <View style={strip.rail} />
      <View style={strip.body}>
        <Text style={strip.line} numberOfLines={1}>
          <Text style={strip.kicker}>Reply</Text>
          {who ? <Text style={strip.sender}>{`  ${who}`}</Text> : null}
          {snippet ? <Text style={strip.content}>{`  ·  ${snippet}`}</Text> : null}
        </Text>
      </View>
    </>
  );
  if (!onPress) return <View style={strip.wrap}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [strip.wrap, pressed && strip.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Jump to message from ${reply.senderName}`}
    >
      {body}
    </Pressable>
  );
}

/** Banner shown above the composer when composing a reply. */
export function ChatReplyComposerBanner({
  reply,
  onCancel,
  variant = "mobile",
}: {
  reply: ReplyPreviewData;
  onCancel: () => void;
  variant?: "mobile" | "desktop";
}) {
  const who = (reply.senderName ?? "").trim();
  const snippet = summarizeReplyContent(reply);
  return (
    <View style={[banner.wrap, variant === "desktop" && banner.wrapDesktop]}>
      <View style={banner.card}>
        <View style={banner.rail} />
        <View style={banner.body}>
          <Text style={banner.line} numberOfLines={1}>
            <Text style={banner.kicker}>Replying</Text>
            {who ? <Text style={banner.sender}>{`  ${who}`}</Text> : null}
            {snippet ? <Text style={banner.content}>{`  ·  ${snippet}`}</Text> : null}
          </Text>
        </View>
        <TouchableOpacity
          onPress={onCancel}
          hitSlop={10}
          style={banner.cancelBtn}
          accessibilityRole="button"
          accessibilityLabel="Cancel reply"
        >
          <X size={12} color={Theme.textMutedDemo} strokeWidth={2} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const strip = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
    paddingVertical: 5,
    paddingRight: 10,
    paddingLeft: 0,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.brandBlueMist,
    overflow: "hidden",
    alignSelf: "flex-start",
    maxWidth: 420,
    minHeight: 24,
  },
  pressed: { opacity: 0.72 },
  rail: {
    width: 3,
    alignSelf: "stretch",
    backgroundColor: Theme.brandBlueInk,
  },
  body: {
    flexShrink: 1,
    minWidth: 0,
    justifyContent: "center",
  },
  fileIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.brandBlue,
  },
  fileName: {
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
  },
  fileMeta: {
    fontSize: 10,
    fontWeight: "500",
    color: Theme.textSecondary,
  },
  previewMark: {
    fontSize: 10,
    fontWeight: "700",
    color: Theme.brandBlueInk,
    paddingRight: 8,
  },
  line: {
    flexShrink: 1,
  },
  kicker: {
    ...partyPageChrome.label,
    color: Theme.textMutedDemo,
  },
  sender: {
    ...partyPageChrome.name,
  },
  content: {
    ...partyPageChrome.hint,
    fontStyle: "italic",
  },
});

const banner = StyleSheet.create({
  wrap: {
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 2,
    backgroundColor: Theme.screenBackground,
  },
  wrapDesktop: {
    paddingHorizontal: 12,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 36,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.brandBlueMist,
    overflow: "hidden",
  },
  rail: {
    width: 3,
    alignSelf: "stretch",
    backgroundColor: Theme.brandBlueInk,
  },
  body: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
    paddingVertical: 6,
    paddingRight: 4,
  },
  line: {
    flexShrink: 1,
  },
  kicker: {
    ...partyPageChrome.label,
  },
  sender: {
    ...partyPageChrome.name,
  },
  content: {
    ...partyPageChrome.hint,
  },
  cancelBtn: {
    width: 28,
    alignItems: "center",
    justifyContent: "center",
    paddingRight: 8,
  },
});
