import { LoadingIndicator } from "@/components/LoadingIndicator";
import Theme from "@/constants/Theme";
import {
  CHAT_ACCENT,
  CHAT_SURFACE,
  CHAT_TEXT_PRIMARY,
  CHAT_TEXT_SECONDARY,
} from "@/features/chat/chatTheme";
import { ChatImage } from "@/features/chat/components/ChatImage";
import { ChatPdfView } from "@/features/chat/components/shared/ChatPdfView";
import {
  CHAT_MEDIA_CARD_PREVIEW_H,
  chatMediaCardWidth,
} from "@/features/chat/utils/chatMediaCardSize.util";
import * as chatDocumentUrl from "@/features/chat/utils/resolveChatDocumentUrl.util";
import { useEffect, useState } from "react";
import {
  documentExtensionAccent,
  type DocumentShareDisplay,
} from "@/features/chat/utils/documentShareDisplay.util";
import { ExternalLink, FileSpreadsheet, FileText, Image as ImageIcon } from "lucide-react-native";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";

function FileTypeIcon({
  extension,
  isImage,
  size,
  color,
}: {
  extension: string;
  isImage: boolean;
  size: number;
  color: string;
}) {
  const e = extension.toLowerCase();
  if (isImage || ["png", "jpg", "jpeg", "gif", "webp", "heic"].includes(e)) {
    return <ImageIcon size={size} color={color} strokeWidth={2.2} />;
  }
  if (["xls", "xlsx", "csv"].includes(e)) {
    return <FileSpreadsheet size={size} color={color} strokeWidth={2.2} />;
  }
  return <FileText size={size} color={color} strokeWidth={2.2} />;
}

export function ChatSlackDocumentAttachmentCompact({
  display,
  style,
}: {
  display: Pick<DocumentShareDisplay, "documentName" | "extension" | "isImage">;
  style?: StyleProp<ViewStyle>;
}) {
  const accent = documentExtensionAccent(display.extension);
  return (
    <View style={[compactStyles.row, style]}>
      <View style={[compactStyles.iconTile, { backgroundColor: `${accent}18` }]}>
        <FileTypeIcon
          extension={display.extension}
          isImage={display.isImage}
          size={12}
          color={accent}
        />
      </View>
      <Text style={compactStyles.name} numberOfLines={1}>
        {display.documentName}
      </Text>
    </View>
  );
}

function isPdfDisplay(display: Pick<DocumentShareDisplay, "extension" | "mimeType">): boolean {
  return display.extension.toLowerCase() === "pdf" || /pdf/i.test(display.mimeType ?? "");
}

function isJsonDisplay(display: Pick<DocumentShareDisplay, "extension" | "mimeType" | "documentName">): boolean {
  const ext = display.extension.toLowerCase();
  if (ext === "json") return true;
  if (/json/i.test(display.mimeType ?? "")) return true;
  return /\.json$/i.test(display.documentName);
}

function prettyJson(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return raw;
  }
}

/** First lines of a JSON file, so the card shows the output instead of a blank tile. */
function JsonSnippet({ storagePath }: { storagePath: string }) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setText(null);
    setFailed(false);
    void (async () => {
      const held = await chatDocumentUrl.tryChatDocumentBlobObjectUrl(storagePath);
      if (!held) {
        if (live) setFailed(true);
        return;
      }
      try {
        const raw = await fetch(held.url).then((res) => res.text());
        if (live) setText(prettyJson(raw));
      } catch {
        if (live) setFailed(true);
      } finally {
        held.revoke();
      }
    })();
    return () => {
      live = false;
    };
  }, [storagePath]);

  if (failed) return <FileTile extension="json" />;
  if (!text) {
    return (
      <View style={[cardStyles.fill, cardStyles.fileTile]}>
        <LoadingIndicator size="small" color={CHAT_ACCENT} />
      </View>
    );
  }
  return (
    <ScrollView
      style={cardStyles.fill}
      contentContainerStyle={cardStyles.jsonPad}
      nestedScrollEnabled
      showsVerticalScrollIndicator
    >
      <Text style={cardStyles.jsonText}>{text}</Text>
    </ScrollView>
  );
}

/** First page of a PDF, rendered in-card (pdf.js). Falls back to a file tile. */
function PdfFirstPage({
  storagePath,
  onPages,
}: {
  storagePath: string;
  onPages: (n: number) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [rendered, setRendered] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    setRendered(false);
    setFailed(false);
    void chatDocumentUrl.resolveChatDocumentStorageUrl(storagePath).then((u) => {
      if (cancelled) return;
      if (u) setUrl(u);
      else setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [storagePath]);

  if (failed) return <FileTile extension="pdf" />;
  return (
    <View style={cardStyles.fill}>
      {url ? (
        <ChatPdfView
          url={url}
          mode="thumb"
          onLoaded={onPages}
          onRendered={() => setRendered(true)}
          onError={() => setFailed(true)}
        />
      ) : null}
      {!rendered ? (
        <View style={cardStyles.pdfSkeleton} pointerEvents="none">
          <View style={cardStyles.pdfSheet}>
            <View style={[cardStyles.pdfLine, { width: "62%" }]} />
            <View style={[cardStyles.pdfLine, { width: "86%" }]} />
            <View style={[cardStyles.pdfLine, { width: "74%" }]} />
            <View style={[cardStyles.pdfLine, { width: "48%" }]} />
          </View>
          <LoadingIndicator size="small" color={CHAT_ACCENT} />
        </View>
      ) : null}
    </View>
  );
}

function FileTile({ extension }: { extension: string }) {
  const accent = documentExtensionAccent(extension.toUpperCase());
  return (
    <View style={[cardStyles.fill, cardStyles.fileTile]}>
      <FileTypeIcon extension={extension} isImage={false} size={30} color={accent} />
      <Text style={[cardStyles.fileTileExt, { color: accent }]}>
        {(extension || "file").toUpperCase()}
      </Text>
    </View>
  );
}

const PREVIEW_H = CHAT_MEDIA_CARD_PREVIEW_H;

/**
 * Slack-style document preview card, stacked top → bottom:
 * header (type tile · name · type/pages) on top, large preview underneath
 * (photo, PDF first page, or file tile). Tap opens the in-app viewer.
 */
export function ChatSlackDocumentAttachment({
  display,
  isOwn: _isOwn,
  onPress,
  opening = false,
  width,
  previewHeight = PREVIEW_H,
  style,
}: {
  display: DocumentShareDisplay;
  /** Kept for API compatibility — cards look the same for own / peer rows. */
  isOwn: boolean;
  onPress: () => void;
  opening?: boolean;
  /** Fixed card width — used for the side-by-side multi-file row. */
  width?: number;
  previewHeight?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { width: viewportW } = useWindowDimensions();
  const cardW = width ?? chatMediaCardWidth(viewportW);
  const accent = documentExtensionAccent(display.extension);
  const imageExt = ["png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "bmp"].includes(
    display.extension.toLowerCase(),
  );
  const showImage = Boolean(display.storagePath) && (display.isImage || imageExt);
  const pdf = !showImage && isPdfDisplay(display);
  const json = !showImage && !pdf && isJsonDisplay(display);
  const [pages, setPages] = useState<number | null>(null);

  const meta = [
    (display.extension || (display.isImage ? "image" : "file")).toUpperCase(),
    display.documentType && display.documentType !== "Document" ? display.documentType : null,
    pdf && pages ? `${pages} page${pages === 1 ? "" : "s"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Pressable
      onPress={onPress}
      disabled={opening}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        cardStyles.card,
        width != null ? { width } : { width: "100%", maxWidth: cardW },
        hovered && cardStyles.cardHovered,
        pressed && cardStyles.cardPressed,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Open ${display.documentName}`}
    >
      <View style={cardStyles.header}>
        <View style={[cardStyles.headerIcon, { backgroundColor: accent }]}>
          <FileTypeIcon
            extension={display.extension}
            isImage={display.isImage}
            size={16}
            color="#FFFFFF"
          />
        </View>
        <View style={cardStyles.headerText}>
          <Text style={cardStyles.fileName} numberOfLines={1}>
            {display.documentName}
          </Text>
          {meta ? (
            <Text style={cardStyles.fileMeta} numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
        </View>
        <View style={cardStyles.headerAction} pointerEvents="none">
          {opening ? (
            <LoadingIndicator size="small" color={CHAT_ACCENT} />
          ) : (
            <ExternalLink size={15} color={CHAT_TEXT_SECONDARY} strokeWidth={2} />
          )}
        </View>
      </View>
      <View style={cardStyles.previewFrame}>
        <View style={[cardStyles.preview, { height: previewHeight }]}>
          {showImage ? (
            <ChatImage
              storagePath={display.storagePath}
              thumbnail
              contentFit="cover"
              displayWidth={cardW}
              displayHeight={previewHeight}
              style={cardStyles.previewImage}
            />
          ) : pdf && display.storagePath ? (
            <PdfFirstPage storagePath={display.storagePath} onPages={setPages} />
          ) : json && display.storagePath ? (
            <JsonSnippet storagePath={display.storagePath} />
          ) : (
            <FileTile extension={display.extension} />
          )}
        </View>
      </View>
    </Pressable>
  );
}

const cardStyles = StyleSheet.create({
  card: {
    alignSelf: "flex-start",
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: CHAT_SURFACE,
    borderWidth: 1,
    borderColor: Theme.borderMedium,
    marginTop: 4,
    ...Platform.select({ web: { cursor: "pointer" as const } }),
  },
  cardHovered: { borderColor: Theme.borderFocus },
  cardPressed: { opacity: 0.9 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 10,
    paddingRight: 6,
    paddingTop: 10,
    paddingBottom: 8,
  },
  headerIcon: {
    width: 32,
    height: 32,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  headerText: { flex: 1, minWidth: 0, gap: 1 },
  headerAction: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  fileName: { fontSize: 13.5, fontWeight: "700", color: CHAT_TEXT_PRIMARY },
  fileMeta: { fontSize: 11.5, fontWeight: "500", color: CHAT_TEXT_SECONDARY },
  previewFrame: { paddingHorizontal: 10, paddingBottom: 10 },
  preview: {
    height: PREVIEW_H,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderMedium,
    backgroundColor: Theme.surfaceGray,
    position: "relative",
    overflow: "hidden",
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  fill: { ...StyleSheet.absoluteFillObject },
  center: { alignItems: "center", justifyContent: "center" },
  pdfSkeleton: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: Theme.surfaceGray,
  },
  pdfSheet: {
    width: 96,
    height: 112,
    borderRadius: 6,
    backgroundColor: Theme.cardWhite,
    padding: 12,
    gap: 8,
  },
  pdfLine: { height: 6, borderRadius: 3, backgroundColor: Theme.borderLight },
  jsonPad: { padding: 8 },
  jsonText: {
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    fontSize: 10,
    lineHeight: 14,
    color: CHAT_TEXT_PRIMARY,
  },
  fileTile: { alignItems: "center", justifyContent: "center", gap: 6 },
  fileTileExt: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6 },
});

const compactStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 2,
    minWidth: 0,
  },
  iconTile: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  name: {
    flex: 1,
    minWidth: 0,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "500",
    color: "#616061",
  },
});
