import Theme from "@/constants/Theme";
import { DailySalesReportCard } from "@/features/chat/components/shared/DailySalesReportCard";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import {
  CHAT_MEDIA_CARD_PREVIEW_H,
  chatMediaCardWidth,
} from "@/features/chat/utils/chatMediaCardSize.util";
import {
  renderOpsBriefingPng,
  type OpsBriefingImageFile,
} from "@/features/chat/utils/opsBriefingImage.util";
import { formatSalesInr } from "@/features/chat/utils/dailySalesReport.util";
import type { OpsBriefing, OpsKpiTone } from "@/features/chat/utils/opsBriefing.util";
import { WEB_APP_VIEWPORT_STYLE } from "@/lib/webViewportHeight";
import { Download, FileText, ZoomIn, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = {
  briefing: OpsBriefing;
  /** Kept for call sites. Preview opens the live sheet, not a screenshot. */
  openImagePreview?: (
    url: string,
    mime?: string | null,
    name?: string | null,
  ) => void | Promise<void>;
  onOpenTrip?: (tripId: string) => void;
  /** Compact file row once the channel has replies. */
  variant?: "card" | "file";
  onReply?: () => void;
  /** Bump to open the full report from a reply chip. */
  previewToken?: number;
};

function toneColor(tone?: OpsKpiTone): string {
  if (tone === "up" || tone === "ok") return Theme.positive;
  if (tone === "down" || tone === "alert") return Theme.negative;
  if (tone === "mid") return Theme.warning;
  return Theme.textPrimaryDark;
}

function OpsSystemStamp({ briefing }: { briefing: OpsBriefing }) {
  return (
    <View style={sys.wrap}>
      <View style={sys.rule} />
      <View style={sys.pill}>
        <Text style={sys.kicker}>System update</Text>
        <Text style={sys.title}>{briefing.systemLine}</Text>
        <Text style={sys.when}>{briefing.dateLabel}</Text>
      </View>
      <View style={sys.rule} />
    </View>
  );
}

function YardTable({
  rows,
  wide,
  onOpenTrip,
}: {
  rows: OpsBriefing["watch"];
  wide?: boolean;
  onOpenTrip?: (tripId: string) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={!wide} contentContainerStyle={yard.scroll}>
      <View style={[yard.table, wide && yard.tableWide]}>
        <View style={yard.head}>
          <Text style={[yard.h, yard.cTrip]}>Trip</Text>
          <Text style={[yard.h, yard.cRoute]}>Route</Text>
          <Text style={[yard.h, yard.cWait]}>Wait</Text>
          <Text style={[yard.h, yard.cRemark]}>Remark</Text>
        </View>
        {rows.map((row) => {
          const detail = [row.vehicle, row.driver].filter(Boolean).join(" · ");
          const body = (
            <>
              <Text style={[yard.trip, yard.cTrip]} numberOfLines={1}>
                {row.title}
              </Text>
              <View style={yard.cRoute}>
                <Text style={yard.route}>{row.subtitle}</Text>
                {detail ? (
                  <Text style={yard.detail} numberOfLines={1}>
                    {detail}
                  </Text>
                ) : null}
              </View>
              <Text
                style={[
                  yard.wait,
                  yard.cWait,
                  row.tone === "mid" && { color: Theme.warning },
                ]}
                numberOfLines={1}
              >
                {row.badge}
              </Text>
              <View style={yard.cRemark}>
                <Text style={row.remark ? yard.remark : yard.remarkMuted}>
                  {row.remark ?? "No remark on file"}
                </Text>
                {(row.gaps ?? []).length > 0 ? (
                  <Text style={yard.gaps} numberOfLines={1}>
                    Missing {row.gaps.join(", ")}
                  </Text>
                ) : null}
              </View>
            </>
          );
          if (onOpenTrip && row.id) {
            return (
              <Pressable
                key={row.id}
                onPress={() => onOpenTrip(row.id)}
                style={yard.row}
                accessibilityRole="button"
                accessibilityLabel={`Open trip ${row.title}`}
              >
                {body}
              </Pressable>
            );
          }
          return (
            <View key={row.id} style={yard.row}>
              {body}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

function BriefingSheet({
  briefing,
  wide,
  compact,
  onOpenTrip,
}: {
  briefing: OpsBriefing;
  wide?: boolean;
  compact?: boolean;
  onOpenTrip?: (tripId: string) => void;
}) {
  return (
    <View style={[sheet.page, wide && sheet.pageWide]}>
      <View
        style={[
          sheet.hero,
          briefing.kind === "loading_watch" && !briefing.allClear && sheet.heroAlert,
          briefing.allClear && sheet.heroOk,
        ]}
      >
        <Text style={sheet.kicker}>{briefing.kicker}</Text>
        <Text style={sheet.title}>{briefing.title}</Text>
        <Text style={sheet.date}>{briefing.dateLabel}</Text>
      </View>
      <View style={[sheet.kpiRow, compact && sheet.kpiRowCompact]}>
        {briefing.kpis.map((kpi) => (
          <View key={kpi.label} style={[sheet.kpi, compact && sheet.kpiCompact]}>
            <Text style={sheet.kpiLabel} numberOfLines={2}>
              {kpi.label}
            </Text>
            <Text style={[sheet.kpiValue, { color: toneColor(kpi.tone) }]}>
              {kpi.value}
            </Text>
          </View>
        ))}
      </View>
      {briefing.sales ? (
        <View style={sheet.salesWrap}>
          <DailySalesReportCard report={briefing.sales} embed compact={compact} />
        </View>
      ) : null}
      {briefing.kind === "loading_watch" && briefing.watch.length > 0 ? (
        compact ? (
          <View style={sheet.watch}>
            {briefing.watch.map((row) => {
              const detail = [row.vehicle, row.driver].filter(Boolean).join(" · ");
              const body = (
                <>
                  <View style={sheet.watchTop}>
                    <Text style={sheet.watchTitle} numberOfLines={1}>
                      {row.title}
                    </Text>
                    <Text
                      style={[
                        sheet.watchBadge,
                        row.tone === "mid" && { color: Theme.warning },
                      ]}
                    >
                      {row.badge}
                    </Text>
                  </View>
                  {row.subtitle ? (
                    <Text style={sheet.watchSub}>{row.subtitle}</Text>
                  ) : null}
                  {detail ? <Text style={sheet.watchGaps}>{detail}</Text> : null}
                  {row.remark ? (
                    <Text style={sheet.watchRemark}>{row.remark}</Text>
                  ) : (
                    <Text style={sheet.watchRemarkMuted}>No remark on file</Text>
                  )}
                </>
              );
              const stripe =
                row.tone === "alert" ? sheet.watchStripeAlert : sheet.watchStripeMid;
              if (onOpenTrip && row.id) {
                return (
                  <Pressable
                    key={row.id}
                    onPress={() => onOpenTrip(row.id)}
                    style={[sheet.watchRow, stripe]}
                    accessibilityRole="button"
                    accessibilityLabel={`Open trip ${row.title}`}
                  >
                    {body}
                  </Pressable>
                );
              }
              return (
                <View key={row.id} style={[sheet.watchRow, stripe]}>
                  {body}
                </View>
              );
            })}
          </View>
        ) : (
          <YardTable rows={briefing.watch} onOpenTrip={onOpenTrip} wide={wide} />
        )
      ) : null}
      {briefing.kind !== "loading_watch" && briefing.watch.length > 0 ? (
        <View style={sheet.watch}>
          {briefing.watch.map((row) => {
            const body = (
              <>
                <View style={sheet.watchTop}>
                  <Text style={sheet.watchTitle} numberOfLines={1}>
                    {row.title}
                  </Text>
                  <Text
                    style={[
                      sheet.watchBadge,
                      row.tone === "mid" && { color: Theme.warning },
                    ]}
                  >
                    {row.badge}
                  </Text>
                </View>
                {row.subtitle ? (
                  <Text style={sheet.watchSub} numberOfLines={2}>
                    {row.subtitle}
                  </Text>
                ) : null}
                {row.remark ? (
                  <Text style={sheet.watchRemark} numberOfLines={3}>
                    {row.remark}
                  </Text>
                ) : (
                  <Text style={sheet.watchRemarkMuted}>Remark not on file</Text>
                )}
                {(row.gaps ?? []).length > 0 ? (
                  <Text style={sheet.watchGaps} numberOfLines={1}>
                    Not on file: {row.gaps.join(" · ")}
                  </Text>
                ) : null}
              </>
            );
            const stripe =
              row.tone === "alert" ? sheet.watchStripeAlert : sheet.watchStripeMid;
            if (onOpenTrip && row.id) {
              return (
                <Pressable
                  key={row.id}
                  onPress={() => onOpenTrip(row.id)}
                  style={[sheet.watchRow, stripe]}
                  accessibilityRole="button"
                  accessibilityLabel={`Open trip ${row.title}`}
                >
                  {body}
                </Pressable>
              );
            }
            return (
              <View key={row.id} style={[sheet.watchRow, stripe]}>
                {body}
              </View>
            );
          })}
        </View>
      ) : null}
      {briefing.allClear ? (
        <Text style={sheet.clearCopy}>
          Live yard: no trip in loading or at pickup has sat 24 hours.
        </Text>
      ) : null}
      {briefing.note ? <Text style={sheet.note}>{briefing.note}</Text> : null}
      {briefing.sample ? <Text style={sheet.sampleStamp}>SAMPLE</Text> : null}
    </View>
  );
}

export function ChatOpsBriefingImage({
  briefing,
  onOpenTrip,
  variant = "card",
  onReply,
  previewToken = 0,
}: Props) {
  const { width: screenW } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cardW = chatMediaCardWidth(screenW);
  const [open, setOpen] = useState(false);
  const [imageFile, setImageFile] = useState<OpsBriefingImageFile | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  useEffect(() => {
    if (previewToken > 0) setOpen(true);
  }, [previewToken]);
  useEffect(() => {
    let live = true;
    setImageFile(null);
    setImageError(null);
    void renderOpsBriefingPng(briefing)
      .then((file) => {
        if (live) setImageFile(file);
      })
      .catch((error: unknown) => {
        if (live) {
          setImageError(
            error instanceof Error ? error.message : "Couldn’t build the report image.",
          );
        }
      });
    return () => {
      live = false;
    };
  }, [briefing]);

  const compact = screenW < 980;
  const sheetWidth = compact ? screenW - 20 : Math.max(960, Math.min(1120, screenW - 32));

  const saveImage = () => {
    if (!imageFile || typeof document === "undefined") return;
    const anchor = document.createElement("a");
    anchor.href = imageFile.dataUrl;
    anchor.download = imageFile.fileName;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const revenueKpi = briefing.kpis.find(
    (kpi) => kpi.label === "Sales" || kpi.label === "Revenue",
  );

  const previewModal = (
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
      >
        <View
          style={[
            styles.modalBg,
            Platform.OS === "web" ? (WEB_APP_VIEWPORT_STYLE as object) : null,
          ]}
        >
          <View style={[styles.modalTools, { top: Math.max(insets.top, 12) + 8 }]}>
            <Pressable
              onPress={saveImage}
              disabled={!imageFile}
              style={[styles.modalSave, !imageFile && styles.modalSaveOff]}
              accessibilityRole="button"
              accessibilityLabel="Save report image"
            >
              <Download size={14} color="#fff" strokeWidth={2.4} />
              <Text style={styles.modalSaveText}>
                {imageFile ? "Save" : "Preparing…"}
              </Text>
            </Pressable>
            <Pressable
              style={styles.modalClose}
              onPress={() => setOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Close preview"
            >
              <X size={18} color="#fff" strokeWidth={2.4} />
            </Pressable>
          </View>
          <ScrollView
            style={styles.modalScrollView}
            contentContainerStyle={[
              styles.modalScroll,
              { paddingTop: insets.top + 64, paddingBottom: insets.bottom + 36 },
            ]}
            nestedScrollEnabled
            showsVerticalScrollIndicator
          >
            {compact ? (
              <View style={{ width: sheetWidth, alignSelf: "center" }}>
                {imageError ? (
                  <Text style={styles.modalError}>{imageError}</Text>
                ) : null}
                <BriefingSheet briefing={briefing} compact onOpenTrip={onOpenTrip} />
              </View>
            ) : (
            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator
              contentContainerStyle={styles.modalHScroll}
            >
              <View style={{ width: sheetWidth }}>
                {imageError ? (
                  <Text style={styles.modalError}>{imageError}</Text>
                ) : null}
                <BriefingSheet briefing={briefing} wide onOpenTrip={onOpenTrip} />
              </View>
            </ScrollView>
            )}
          </ScrollView>
          <Text
            style={[
              styles.modalCaption,
              { bottom: insets.bottom + 10, maxWidth: screenW - 32 },
            ]}
            numberOfLines={1}
          >
            {briefing.systemLine} · {briefing.dateLabel}
          </Text>
        </View>
      </Modal>
  );

  if (variant === "file") {
    const clients = (briefing.sales?.clients ?? []).slice(0, 4);
    const yardRows = briefing.watch.slice(0, 4);
    const moreClients = Math.max(0, (briefing.sales?.clients.length ?? 0) - clients.length);
    const moreYard = Math.max(0, briefing.watch.length - yardRows.length);
    return (
      <>
        <View style={styles.fileCard}>
          <View style={styles.fileRow}>
            <Pressable
              onPress={() => setOpen(true)}
              style={styles.fileMain}
              accessibilityRole="button"
              accessibilityLabel={`Preview ${briefing.fileName}`}
            >
              <View style={styles.fileIcon}>
                <FileText size={16} color={Theme.brandBlueInk} strokeWidth={2.2} />
              </View>
              <View style={styles.fileCopy}>
                <Text style={styles.fileName} numberOfLines={1}>
                  {briefing.fileName}
                </Text>
                <Text style={styles.fileMeta} numberOfLines={1}>
                  {[briefing.title, revenueKpi?.value].filter(Boolean).join("  ·  ")}
                </Text>
              </View>
              <View style={styles.filePreviewPill}>
                <Text style={styles.filePreviewText}>Preview</Text>
              </View>
            </Pressable>
            {onReply ? (
              <Pressable
                onPress={onReply}
                hitSlop={8}
                style={styles.fileReply}
                accessibilityRole="button"
                accessibilityLabel="Reply to this report"
              >
                <Text style={styles.fileReplyText}>Reply</Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => setOpen(true)}
            style={styles.fileSheet}
            accessibilityRole="button"
            accessibilityLabel={`Open ${briefing.title}`}
          >
            <View style={styles.fileSummary}>
              <View style={styles.fileKpiRow}>
                {briefing.kpis.slice(0, 3).map((kpi) => (
                  <View key={kpi.label} style={styles.fileKpi}>
                    <Text style={styles.fileKpiLabel} numberOfLines={1}>
                      {kpi.label}
                    </Text>
                    <Text
                      style={[styles.fileKpiValue, { color: toneColor(kpi.tone) }]}
                      numberOfLines={1}
                    >
                      {kpi.value}
                    </Text>
                  </View>
                ))}
              </View>
              {clients.length > 0 ? (
                <View style={styles.fileLine}>
                  <Text style={styles.fileHeadName}>Client</Text>
                  <Text style={styles.fileHeadTrips}>Trips</Text>
                  <Text style={styles.fileHeadMoney}>Sales</Text>
                </View>
              ) : null}
              {clients.map((row) => (
                <View key={row.client_name} style={styles.fileLine}>
                  <Text style={styles.fileLineName} numberOfLines={1}>
                    {row.client_name}
                  </Text>
                  <Text style={styles.fileLineTrips}>{row.trips}</Text>
                  <Text style={styles.fileLineMoney} numberOfLines={1}>
                    ₹{formatSalesInr(row.revenue)}
                  </Text>
                </View>
              ))}
              {yardRows.map((row) => (
                <View key={row.id} style={styles.fileLine}>
                  <Text style={styles.fileLineName} numberOfLines={1}>
                    {row.title}
                  </Text>
                  <Text
                    style={[
                      styles.fileLineWait,
                      row.tone === "mid" && { color: Theme.warning },
                    ]}
                    numberOfLines={1}
                  >
                    {row.badge}
                  </Text>
                </View>
              ))}
              <Text style={styles.fileMore} numberOfLines={1}>
                {moreClients > 0
                  ? `+${moreClients} more clients · open the full report`
                  : moreYard > 0
                    ? `+${moreYard} more trips · open the full report`
                    : "Open the full report"}
              </Text>
            </View>
          </Pressable>
        </View>
        {previewModal}
      </>
    );
  }

  return (
    <>
      <OpsSystemStamp briefing={briefing} />
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.thumbWrap, { width: cardW }]}
        accessibilityRole="button"
        accessibilityLabel={`Open ${briefing.title} image preview`}
      >
        <View
          style={[
            styles.thumbFrame,
            briefing.sales ? styles.thumbFrameSales : null,
          ]}
        >
          {imageFile ? (
            <Image
              source={{ uri: imageFile.dataUrl }}
              style={styles.thumbImage}
              resizeMode="contain"
              accessibilityLabel={briefing.title}
            />
          ) : (
            <View style={styles.thumbLoading}>
              <Text style={thumb.hint}>
                {imageError ? "Preview unavailable" : "Preparing preview…"}
              </Text>
            </View>
          )}
        </View>
        <View style={styles.zoomBadge}>
          <ZoomIn size={12} color="#fff" strokeWidth={2.5} />
        </View>
      </Pressable>

      {previewModal}
    </>
  );
}

const styles = StyleSheet.create({
  thumbWrap: {
    borderRadius: 14,
    overflow: "hidden",
    position: "relative",
    backgroundColor: Theme.screenBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  thumbFrame: {
    height: CHAT_MEDIA_CARD_PREVIEW_H,
    overflow: "hidden",
  },
  thumbFrameSales: {
    height: Math.max(CHAT_MEDIA_CARD_PREVIEW_H, 292),
  },
  thumbImage: {
    width: "100%",
    height: "100%",
    backgroundColor: Theme.cardWhite,
  },
  thumbLoading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  modalStage: {
    alignItems: "center",
    justifyContent: "center",
  },
  fileCard: {
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 4,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    overflow: "hidden",
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: 8,
    paddingRight: 4,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  fileSheet: {
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 10,
  },
  fileSummary: {
    width: "100%",
    maxWidth: 440,
    gap: 4,
  },
  fileKpiRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 6,
  },
  fileKpi: {
    minWidth: 88,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: Theme.screenBackground,
    gap: 1,
  },
  fileKpiLabel: {
    ...partyPageChrome.label,
  },
  fileKpiValue: {
    fontSize: 13,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    fontVariant: ["tabular-nums"],
  },
  fileLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 22,
  },
  fileHeadName: {
    flex: 1,
    minWidth: 0,
    ...partyPageChrome.label,
  },
  fileHeadTrips: {
    width: 40,
    textAlign: "right",
    ...partyPageChrome.label,
  },
  fileHeadMoney: {
    width: 108,
    textAlign: "right",
    ...partyPageChrome.label,
  },
  fileLineName: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
  },
  fileLineTrips: {
    width: 40,
    textAlign: "right",
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  fileLineMoney: {
    width: 108,
    textAlign: "right",
    fontSize: 13,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    fontVariant: ["tabular-nums"],
  },
  fileLineWait: {
    fontSize: 12,
    fontWeight: "800",
    color: Theme.negative,
  },
  fileMore: {
    marginTop: 4,
    ...partyPageChrome.hint,
    color: Theme.brandBlueInk,
  },
  fileMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 2,
  },
  fileIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.brandBlue,
  },
  fileCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  fileName: {
    fontSize: 13,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
  },
  fileMeta: {
    fontSize: 11,
    fontWeight: "500",
    color: Theme.textSecondary,
  },
  filePreviewPill: {
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.brandBlue,
  },
  filePreviewText: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.brandBlueInk,
  },
  fileReply: {
    minHeight: 28,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  fileReplyText: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.textSecondary,
  },
  zoomBadge: {
    position: "absolute",
    bottom: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
  },
  modalTools: {
    position: "absolute",
    right: 16,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  modalSave: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.18)",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  modalSaveOff: {
    opacity: 0.55,
  },
  modalSaveText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
  modalClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  modalError: {
    color: "#fff",
    fontSize: 12,
    marginBottom: 8,
  },
  modalScrollView: {
    flex: 1,
    width: "100%",
  },
  modalScroll: {
    alignItems: "flex-start",
    flexGrow: 1,
  },
  modalHScroll: {
    paddingHorizontal: 16,
    flexGrow: 1,
  },
  modalCaption: {
    position: "absolute",
    alignSelf: "center",
    left: 16,
    ...partyPageChrome.hint,
    color: "rgba(255,255,255,0.7)",
  },
});

const sheet = StyleSheet.create({
  page: {
    backgroundColor: Theme.screenBackground,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  pageWide: {
    width: "100%",
    maxWidth: 1120,
  },
  hero: {
    backgroundColor: Theme.analyticsHeroBg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 2,
  },
  heroAlert: {
    backgroundColor: Theme.negative,
  },
  heroOk: {
    backgroundColor: Theme.positive,
  },
  kicker: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: Theme.textOnPrimary,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: Theme.textOnPrimary,
    letterSpacing: -0.2,
  },
  date: {
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textOnPrimary,
  },
  kpiRow: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  kpi: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 2,
    minWidth: 0,
  },
  kpiRowCompact: {
    flexWrap: "wrap",
  },
  kpiCompact: {
    flexGrow: 1,
    flexBasis: "46%",
    maxWidth: "50%",
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: Theme.textPrimaryDark,
  },
  kpiValue: {
    fontSize: 16,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    fontVariant: ["tabular-nums"],
  },
  salesWrap: {
    padding: 4,
  },
  watch: {
    padding: 8,
    gap: 6,
  },
  watchRow: {
    ...partyPageChrome.card,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
    borderLeftWidth: 3,
    borderLeftColor: Theme.warning,
  },
  watchStripeAlert: {
    borderLeftColor: Theme.negative,
  },
  watchStripeMid: {
    borderLeftColor: Theme.warning,
  },
  watchGaps: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.warning,
  },
  watchTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  watchTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
  },
  watchBadge: {
    fontSize: 13,
    fontWeight: "700",
    color: Theme.negative,
  },
  watchSub: {
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
  },
  watchRemark: {
    fontSize: 13,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
  },
  watchRemarkMuted: {
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    opacity: 0.7,
  },
  clearCopy: {
    fontSize: 13,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  note: {
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  sampleStamp: {
    position: "absolute",
    top: 10,
    right: 10,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    color: Theme.textOnPrimary,
  },
});

const yard = StyleSheet.create({
  scroll: { flexGrow: 1 },
  table: { minWidth: 920, width: "100%", paddingBottom: 8 },
  tableWide: { minWidth: 920, width: "100%" },
  head: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  h: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: Theme.textMuted,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  cTrip: { width: 188, flexShrink: 0 },
  cRoute: { flex: 1.2, minWidth: 240, flexShrink: 0 },
  cWait: { width: 96, flexShrink: 0, textAlign: "right" },
  cRemark: { flex: 1.3, minWidth: 240, flexShrink: 0 },
  trip: { fontSize: 12, fontWeight: "700", color: Theme.textPrimaryDark },
  route: { fontSize: 12, fontWeight: "600", color: Theme.textPrimaryDark },
  detail: { marginTop: 2, fontSize: 11, color: Theme.textMuted },
  wait: { fontSize: 12, fontWeight: "800", color: Theme.negative, textAlign: "right" },
  remark: { fontSize: 12, fontWeight: "500", color: Theme.textPrimaryDark },
  remarkMuted: { fontSize: 12, fontStyle: "italic", color: Theme.textMuted },
  gaps: { marginTop: 3, fontSize: 10, fontWeight: "600", color: Theme.warning },
});

const sys = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.borderLight,
  },
  pill: {
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
    maxWidth: "78%",
  },
  kicker: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: Theme.analyticsHeroBg,
  },
  title: {
    fontSize: 13,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    textAlign: "center",
  },
  when: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
    textAlign: "center",
  },
});

const thumb = StyleSheet.create({
  hero: {
    backgroundColor: Theme.analyticsHeroBg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  heroDate: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textOnPrimary,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: Theme.textOnPrimary,
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.borderLight,
  },
  lineTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
  },
  lineBadge: {
    fontSize: 12,
    fontWeight: "700",
    color: Theme.negative,
  },
  lineMoney: {
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    fontVariant: ["tabular-nums"],
  },
  revenueBar: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.borderLight,
  },
  revenueValue: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    fontVariant: ["tabular-nums"],
    textAlign: "right",
  },
  hint: {
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
});
