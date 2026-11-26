/**
 * Full-screen in-app PDF viewer — every page scrolls inside the app (no new tab).
 * Header: file name, live "Page x of n", zoom, download / open externally.
 */
import Theme from "@/constants/Theme";
import { ChatPdfView } from "@/features/chat/components/shared/ChatPdfView";
import { WEB_APP_VIEWPORT_STYLE } from "@/lib/webViewportHeight";
import * as WebBrowser from "expo-web-browser";
import {
  Download,
  ExternalLink,
  FileText,
  Minus,
  Plus,
  X,
} from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const ZOOM_STEPS = [0.75, 1, 1.25, 1.5, 2, 2.5];

function withDownloadParam(url: string, fileName: string | null | undefined): string {
  // Supabase signed URLs honour `download=` → Content-Disposition: attachment.
  if (!/^https?:/i.test(url) || /[?&]download=/.test(url)) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}download=${encodeURIComponent(fileName || "document.pdf")}`;
}

export function ChatPdfViewerModal({
  url,
  fileName,
  onClose,
}: {
  url: string;
  fileName?: string | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [pages, setPages] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [zoomIdx, setZoomIdx] = useState(1);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const zoom = ZOOM_STEPS[zoomIdx] ?? 1;

  const download = () => {
    const target = withDownloadParam(url, fileName);
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const a = document.createElement("a");
      a.href = target;
      a.rel = "noopener";
      a.download = fileName || "document.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    void WebBrowser.openBrowserAsync(url);
  };

  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View
        style={[
          s.root,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
          Platform.OS === "web" ? (WEB_APP_VIEWPORT_STYLE as object) : null,
        ]}
      >
        <View style={s.header}>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            style={s.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Close document"
          >
            <X size={20} color={Theme.textOnDark} strokeWidth={2.2} />
          </Pressable>
          <View style={s.fileIcon}>
            <FileText size={16} color={Theme.textOnDark} strokeWidth={2.2} />
          </View>
          <View style={s.titleCol}>
            <Text style={s.title} numberOfLines={1}>
              {fileName || "Document"}
            </Text>
            <Text style={s.subtitle} numberOfLines={1}>
              {error
                ? "Preview unavailable"
                : pages
                  ? `PDF · Page ${Math.min(page, pages)} of ${pages}`
                  : "PDF · Loading…"}
            </Text>
          </View>
          <View style={s.actions}>
            <Pressable
              onPress={() => setZoomIdx((i) => Math.max(0, i - 1))}
              disabled={zoomIdx === 0 || !ready}
              style={[s.iconBtn, (zoomIdx === 0 || !ready) && s.disabled]}
              accessibilityRole="button"
              accessibilityLabel="Zoom out"
            >
              <Minus size={18} color={Theme.textOnDark} strokeWidth={2.2} />
            </Pressable>
            <Text style={s.zoomLabel}>{Math.round(zoom * 100)}%</Text>
            <Pressable
              onPress={() => setZoomIdx((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
              disabled={zoomIdx === ZOOM_STEPS.length - 1 || !ready}
              style={[s.iconBtn, (zoomIdx === ZOOM_STEPS.length - 1 || !ready) && s.disabled]}
              accessibilityRole="button"
              accessibilityLabel="Zoom in"
            >
              <Plus size={18} color={Theme.textOnDark} strokeWidth={2.2} />
            </Pressable>
            <Pressable
              onPress={download}
              style={s.iconBtn}
              accessibilityRole="button"
              accessibilityLabel={Platform.OS === "web" ? "Download PDF" : "Open externally"}
            >
              {Platform.OS === "web" ? (
                <Download size={18} color={Theme.textOnDark} strokeWidth={2.2} />
              ) : (
                <ExternalLink size={18} color={Theme.textOnDark} strokeWidth={2.2} />
              )}
            </Pressable>
          </View>
        </View>

        <View style={s.body}>
          <ChatPdfView
            url={url}
            mode="full"
            zoom={zoom}
            onLoaded={(n) => setPages(n)}
            onRendered={() => setReady(true)}
            onPageChange={setPage}
            onError={(m) => setError(m)}
          />
          {!ready && !error ? (
            <View style={s.loading} pointerEvents="none">
              <ActivityIndicator color={Theme.textOnDark} size="large" />
              <Text style={s.loadingText}>Opening {fileName || "PDF"}…</Text>
            </View>
          ) : null}
          {error ? (
            <View style={s.loading}>
              <Text style={s.loadingText}>We couldn’t render this PDF here.</Text>
              <Pressable onPress={download} style={s.fallbackBtn} accessibilityRole="button">
                <Text style={s.fallbackText}>
                  {Platform.OS === "web" ? "Download instead" : "Open externally"}
                </Text>
              </Pressable>
            </View>
          ) : null}
          {pages && pages > 1 && ready ? (
            <View style={s.pagePill} pointerEvents="none">
              <Text style={s.pagePillText}>
                {Math.min(page, pages)} / {pages}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Theme.darkBackground },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderOnDark,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  disabled: { opacity: 0.4 },
  fileIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.destructive,
  },
  titleCol: { flex: 1, minWidth: 0 },
  title: { fontSize: 14, fontWeight: "700", color: Theme.textOnDark },
  subtitle: { fontSize: 12, color: Theme.textOnDarkMuted, marginTop: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: 6 },
  zoomLabel: {
    minWidth: 40,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textOnDarkMuted,
  },
  body: { flex: 1, position: "relative" },
  loading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  loadingText: { fontSize: 13, fontWeight: "600", color: Theme.textOnDarkMuted },
  fallbackBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: Theme.accentGold,
  },
  fallbackText: { fontSize: 13, fontWeight: "800", color: Theme.textPrimaryDark },
  pagePill: {
    position: "absolute",
    bottom: 18,
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(15, 23, 42, 0.78)",
  },
  pagePillText: { fontSize: 12, fontWeight: "800", color: Theme.textOnDark },
});
