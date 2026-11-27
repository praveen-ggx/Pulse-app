/**
 * Native PDF renderer — pdf.js inside a WebView (iOS + Android).
 * Web uses `ChatPdfView.web.tsx` (iframe) with the same props.
 */
import {
  buildChatPdfViewerHtml,
  parseChatPdfViewerEvent,
  type ChatPdfViewerMode,
} from "@/features/chat/utils/chatPdfViewerHtml.util";
import { useEffect, useMemo, useRef } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { WebView } from "react-native-webview";

export type ChatPdfViewProps = {
  url: string;
  mode: ChatPdfViewerMode;
  /** Full mode only — 1 = fit width. */
  zoom?: number;
  /** Full mode only — scroll to this page when it changes. */
  gotoPage?: number | null;
  onLoaded?: (pages: number) => void;
  onRendered?: () => void;
  onPageChange?: (page: number) => void;
  onError?: (message: string) => void;
  style?: StyleProp<ViewStyle>;
};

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
  const ref = useRef<WebView | null>(null);
  const firstZoom = useRef(true);

  useEffect(() => {
    if (mode !== "full") return;
    if (firstZoom.current) {
      firstZoom.current = false;
      if (zoom === 1) return;
    }
    ref.current?.injectJavaScript(
      `window.__pulsePdfCommand&&window.__pulsePdfCommand(${JSON.stringify({ channel, cmd: "zoom", value: zoom })});true;`,
    );
  }, [zoom, mode, channel]);

  useEffect(() => {
    if (mode !== "full" || !gotoPage) return;
    ref.current?.injectJavaScript(
      `window.__pulsePdfCommand&&window.__pulsePdfCommand(${JSON.stringify({ channel, cmd: "goto", page: gotoPage })});true;`,
    );
  }, [gotoPage, mode, channel]);

  return (
    <View style={[styles.fill, style]} pointerEvents={mode === "thumb" ? "none" : "auto"}>
      <WebView
        ref={ref}
        originWhitelist={["*"]}
        source={{ html, baseUrl: "https://localhost/" }}
        javaScriptEnabled
        scrollEnabled={mode === "full"}
        scalesPageToFit={mode === "full"}
        setBuiltInZoomControls={mode === "full"}
        setDisplayZoomControls={false}
        showsVerticalScrollIndicator={mode === "full"}
        style={styles.web}
        onMessage={(e) => {
          const ev = parseChatPdfViewerEvent(e.nativeEvent.data, channel);
          if (!ev) return;
          if (ev.type === "loaded") onLoaded?.(ev.pages);
          else if (ev.type === "rendered") onRendered?.();
          else if (ev.type === "page") onPageChange?.(ev.page);
          else if (ev.type === "error") onError?.(ev.message);
        }}
        onError={(e) => onError?.(e.nativeEvent.description || "Could not load PDF")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, overflow: "hidden" },
  web: { flex: 1, backgroundColor: "transparent" },
});
