/**
 * Story → network DM reply preview (WhatsApp-style quote strip).
 * Stored in network_messages.metadata.reply_to_story.
 */
import type { ReplyPreviewData } from "@/features/chat/components/shared/ChatReplyPreview";

export type StoryReplyToStoryMeta = {
  post_id: string;
  story_type?: string | null;
  title?: string | null;
  route?: string | null;
  owner_name?: string | null;
};

/** Quoted DM message (WhatsApp-style reply). */
export type NetworkReplyToMessageMeta = {
  message_id: string;
  sender_name?: string | null;
  content?: string | null;
  message_type?: string | null;
};

export type NetworkMessageMetadata = {
  reply_to_story?: StoryReplyToStoryMeta | null;
  reply_to?: NetworkReplyToMessageMeta | null;
  [key: string]: unknown;
};

export function buildStoryReplyMetadata(input: {
  postId: string;
  storyType?: string | null;
  title?: string | null;
  origin?: string | null;
  destination?: string | null;
  ownerName?: string | null;
}): NetworkMessageMetadata {
  const origin = (input.origin ?? "").trim();
  const destination = (input.destination ?? "").trim();
  const route =
    origin && destination
      ? `${origin} → ${destination}`
      : origin || destination || null;
  return {
    reply_to_story: {
      post_id: input.postId,
      story_type: input.storyType ?? null,
      title: (input.title ?? "").trim() || null,
      route,
      owner_name: (input.ownerName ?? "").trim() || null,
    },
  };
}

function storyReplySummary(story: StoryReplyToStoryMeta): string {
  const title = (story.title ?? "").trim();
  const route = (story.route ?? "").trim();
  if (title && route) return `${title} · ${route}`;
  if (title) return title;
  if (route) return route;
  const type = (story.story_type ?? "").trim();
  if (type === "LOAD") return "Load broadcast";
  if (type === "VEHICLE_AVAILABILITY") return "Vehicle story";
  return "Story";
}

/** Metadata for replying to a specific DM message. */
export function buildMessageReplyMetadata(reply: {
  messageId: string;
  senderName: string;
  content: string;
  messageType?: string | null;
}): NetworkMessageMetadata {
  return {
    reply_to: {
      message_id: reply.messageId,
      sender_name: reply.senderName,
      content: reply.content.slice(0, 280),
      message_type: reply.messageType ?? "text",
    },
  };
}

/** Map persisted metadata → ChatReplyThreadStrip props. */
export function networkMetadataToReplyPreview(
  metadata: unknown,
): ReplyPreviewData | null {
  if (!metadata || typeof metadata !== "object") return null;
  const replyTo = (metadata as NetworkMessageMetadata).reply_to;
  if (replyTo && typeof replyTo === "object" && replyTo.message_id) {
    return {
      messageId: replyTo.message_id,
      senderName: (replyTo.sender_name ?? "").trim() || "Message",
      content: (replyTo.content ?? "").trim(),
      messageType: replyTo.message_type ?? "text",
    };
  }
  const story = (metadata as NetworkMessageMetadata).reply_to_story;
  if (!story || typeof story !== "object" || !story.post_id) return null;
  return {
    messageId: story.post_id,
    senderName: (story.owner_name ?? "").trim() || "Story",
    content: storyReplySummary(story),
    messageType: "story",
  };
}
