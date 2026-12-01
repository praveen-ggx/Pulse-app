/**
 * Desktop chat composer — same Pulse shell as mobile (avatar, format, attach, send).
 */
import { ChatMobileComposer } from "@/features/chat/components/ChatMobileComposer";
import type { ReplyPreviewData } from "@/features/chat/components/shared/ChatReplyPreview";
import type { ChatComposerSendMeta } from "@/features/chat/hooks/useChatMentionComposer";
import type { ChatMentionCandidate } from "@/features/chat/utils/chatMentions.util";

export function ChatSlackDesktopComposer({
  value,
  onChangeText,
  onSend,
  onOpenAttach,
  quickMessages = [],
  placeholder = "Message",
  replyContext,
  onCancelReply,
  onUserTyping,
  mentionCandidates,
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSend: (text?: string, meta?: ChatComposerSendMeta) => void;
  onOpenAttach?: () => void;
  quickMessages?: string[];
  placeholder?: string;
  replyContext?: ReplyPreviewData | null;
  onCancelReply?: () => void;
  onUserTyping?: () => void;
  mentionCandidates?: ChatMentionCandidate[];
}) {
  return (
    <ChatMobileComposer
      value={value}
      onChangeText={onChangeText}
      onSend={onSend}
      onOpenAttach={onOpenAttach}
      quickMessages={quickMessages}
      hideQuickChips
      placeholder={placeholder}
      replyContext={replyContext}
      onCancelReply={onCancelReply}
      onUserTyping={onUserTyping}
      mentionCandidates={mentionCandidates}
    />
  );
}
