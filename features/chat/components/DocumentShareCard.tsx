import React, { useMemo, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import type { TripMessageRow } from "../types/chat.types";
import {
  resolveChatDocumentStorageUrl,
  tryChatDocumentBlobObjectUrl,
} from "../utils/resolveChatDocumentUrl.util";
import { resolveDocumentShareDisplay } from "../utils/documentShareDisplay.util";
import { ChatSlackDocumentAttachment } from "./shared/ChatSlackDocumentAttachment";
import { useDocumentPreview } from "./DocumentPreviewModal";

interface DocumentShareCardProps {
  message: TripMessageRow;
  isOwn: boolean;
  /**
   * Rendered inside a Slack-style row (avatar + name/time header already shown):
   * left-aligned card only, no own/peer alignment or duplicate timestamp.
   */
  inline?: boolean;
}

export function DocumentShareCard({ message, isOwn, inline = false }: DocumentShareCardProps) {
  const display = useMemo(() => resolveDocumentShareDisplay(message), [message]);
  const [linkUri, setLinkUri] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const { open: openPreview, node: previewNode } = useDocumentPreview();

  if (!display) return null;

  let displayTime = message.created_at;
  try {
    displayTime = new Date(message.created_at).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    // keep raw
  }

  const handleOpen = async () => {
    setOpening(true);
    try {
      let url =
        linkUri ?? (await resolveChatDocumentStorageUrl(display.storagePath));
      if (!url) {
        const blob = await tryChatDocumentBlobObjectUrl(display.storagePath);
        url = blob?.url ?? null;
      }
      if (url) {
        if (!linkUri) setLinkUri(url);
        await openPreview(url, display.mimeType, display.documentName);
      } else {
        Alert.alert(
          "Preview unavailable",
          "We could not open this file. Ask your admin to apply the latest database migrations for trip-document storage access, or open the file from the trip detail screen.",
          [{ text: "OK" }],
        );
      }
    } finally {
      setOpening(false);
    }
  };

  if (inline) {
    return (
      <>
        <ChatSlackDocumentAttachment
          display={display}
          isOwn={isOwn}
          onPress={handleOpen}
          opening={opening}
        />
        {previewNode}
      </>
    );
  }

  return (
    <View style={[s.wrap, isOwn ? s.wrapOwn : s.wrapOther]}>
      <ChatSlackDocumentAttachment
        display={display}
        isOwn={isOwn}
        onPress={handleOpen}
        opening={opening}
      />
      <Text style={[s.time, isOwn && s.timeOwn]}>
        {displayTime}
        {!isOwn && message.sender_name
          ? ` · ${message.sender_name}`
          : ""}
      </Text>
      {previewNode}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    width: "100%",
    paddingHorizontal: 12,
    paddingVertical: 4,
    gap: 4,
  },
  wrapOwn: {
    alignItems: "flex-end",
  },
  wrapOther: {
    alignItems: "flex-start",
  },
  time: {
    fontSize: 10,
    color: "#8B8B8B",
    fontWeight: "500",
    paddingHorizontal: 2,
  },
  timeOwn: {
    textAlign: "right",
  },
});
