/**
 * Web PDF renderer — pdf.js inside an <iframe srcDoc>. Stays in-app: no new
 * browser tab, every page scrolls inside the viewer.
 */
import {
  buildChatPdfViewerHtml,
  parseChatPdfViewerEvent,
} from "@/features/chat/utils/chatPdfViewerHtml.util";
import React, { useEffect, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import type { ChatPdfViewProps } from "./ChatPdfView";

export type { ChatPdfViewProps } from "./ChatPdfView";

let channelSeq = 0;

export function ChatPdfView({
  url,
  mode,
  zoom = 1,
  gotoPage = null,
  onLoaded,
  onRendered,
  onPageChange,
  onError,
  style,
}: ChatPdfViewProps) {
  const channel = useMemo(() => `pdf-${Date.now().toString(36)}-${(channelSeq += 1)}`, []);
  const html = useMemo(
    () => buildChatPdfViewerHtml({ url, mode, channel }),
    [url, mode, channel],
  );
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const handlers = useRef({ onLoaded, onRendered, onPageChange, onError });
  handlers.current = { onLoaded, onRendered, onPageChange, onError };

  useEffect(() => {
    const listener = (e: MessageEvent) => {
      if (frameRef.current && e.source !== frameRef.current.contentWindow) return;
      const ev = parseChatPdfViewerEvent(e.data, channel);
      if (!ev) return;
      const h = handlers.current;
      if (ev.type === "loaded") h.onLoaded?.(ev.pages);
      else if (ev.type === "rendered") h.onRendered?.();
      else if (ev.type === "page") h.onPageChange?.(ev.page);
      else if (ev.type === "error") h.onError?.(ev.message);
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [channel]);

  const firstZoom = useRef(true);
  useEffect(() => {
    if (mode !== "full") return;
    if (firstZoom.current) {
      firstZoom.current = false;
      if (zoom === 1) return;
    }
    frameRef.current?.contentWindow?.postMessage({ channel, cmd: "zoom", value: zoom }, "*");
  }, [zoom, mode, channel]);

  useEffect(() => {
    if (mode !== "full" || !gotoPage) return;
    frameRef.current?.contentWindow?.postMessage({ channel, cmd: "goto", page: gotoPage }, "*");
  }, [gotoPage, mode, channel]);

  return (
    <View style={[styles.fill, style]} pointerEvents={mode === "thumb" ? "none" : "auto"}>
      {React.createElement("iframe", {
        ref: frameRef,
        srcDoc: html,
        title: mode === "thumb" ? "PDF first page" : "PDF document",
        loading: "lazy",
        style: {
          border: 0,
          width: "100%",
          height: "100%",
          display: "block",
          pointerEvents: mode === "thumb" ? "none" : "auto",
          background: "transparent",
        },
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, overflow: "hidden" },
});
