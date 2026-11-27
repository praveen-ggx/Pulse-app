import Theme from "@/constants/Theme";
import { DailySalesReportCard } from "@/features/chat/components/shared/DailySalesReportCard";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import {
  CHAT_MEDIA_CARD_PREVIEW_H,
  chatMediaCardWidth,
} from "@/features/chat/utils/chatMediaCardSize.util";
import { formatSalesInr } from "@/features/chat/utils/dailySalesReport.util";
import type { OpsBriefing, OpsKpiTone } from "@/features/chat/utils/opsBriefing.util";
import { WEB_APP_VIEWPORT_STYLE } from "@/lib/webViewportHeight";
import { ZoomIn, X } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = {
  briefing: OpsBriefing;
  /** Opens the generated PNG in the shared image lightbox (web). */
  openImagePreview?: (
    url: string,
    mime?: string | null,
    name?: string | null,
  ) => void | Promise<void>;
  onOpenTrip?: (tripId: string) => void;
};

function toneColor(tone?: OpsKpiTone): string {
  if (tone === "up" || tone === "ok") return Theme.positive;
  if (tone === "down" || tone === "alert") return Theme.negative;
  if (tone === "mid") return Theme.warning;
  return Theme.textPrimaryDark;
}

function BriefingSheet({
  briefing,
  wide,
  onOpenTrip,
}: {
  briefing: OpsBriefing;
  wide?: boolean;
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
      <View style={sheet.kpiRow}>
        {briefing.kpis.map((kpi) => (
          <View key={kpi.label} style={sheet.kpi}>
            <Text style={sheet.kpiLabel}>{kpi.label}</Text>
            <Text style={[sheet.kpiValue, { color: toneColor(kpi.tone) }]}>
              {kpi.value}
            </Text>
          </View>
        ))}
      </View>
      {briefing.sales ? (
        <View style={sheet.salesWrap}>
          <DailySalesReportCard report={briefing.sales} embed />
        </View>
      ) : null}
      {briefing.watch.length > 0 ? (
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

export function ChatOpsBriefingImage({ briefing, openImagePreview, onOpenTrip }: Props) {
  const { width: screenW } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cardW = chatMediaCardWidth(screenW);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const captureRef = useRef<View>(null);

  const openFull = useCallback(async () => {
    if (Platform.OS === "web" && openImagePreview && captureRef.current) {
      setBusy(true);
      try {
        const node = captureRef.current as unknown as HTMLElement;
        const { default: html2canvas } = await import("html2canvas");
        const canvas = await html2canvas(node, {
          scale: 2,
          backgroundColor: Theme.screenBackground,
          useCORS: true,
        });
        const url = canvas.toDataURL("image/png");
        await openImagePreview(url, "image/png", briefing.fileName);
        return;
      } catch {
        // Fall through to in-app lightbox.
      } finally {
        setBusy(false);
      }
    }
    setOpen(true);
  }, [briefing.fileName, openImagePreview]);

  return (
    <>
      <View
        ref={captureRef}
        collapsable={false}
        style={styles.captureOffscreen}
        pointerEvents="none"
      >
        <BriefingSheet briefing={briefing} wide onOpenTrip={onOpenTrip} />
      </View>
      <Pressable
        onPress={() => void openFull()}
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
          <View
            style={[
              thumb.hero,
              briefing.kind === "loading_watch" && !briefing.allClear && sheet.heroAlert,
              briefing.allClear && sheet.heroOk,
            ]}
          >
            <Text style={sheet.kicker}>{briefing.kicker}</Text>
            <Text style={thumb.title} numberOfLines={1}>
              {briefing.title}
            </Text>
          </View>
          <View style={sheet.kpiRow}>
            {briefing.kpis.slice(0, 3).map((kpi) => (
              <View key={kpi.label} style={sheet.kpi}>
                <Text style={sheet.kpiLabel}>{kpi.label}</Text>
                <Text style={[sheet.kpiValue, { color: toneColor(kpi.tone) }]} numberOfLines={1}>
                  {kpi.value}
                </Text>
              </View>
            ))}
          </View>
          {briefing.watch.slice(0, 4).map((row) => (
            <View key={row.id} style={thumb.line}>
              <Text style={thumb.lineTitle} numberOfLines={1}>
                {row.title}
                {row.gaps?.length ? " · gaps" : ""}
              </Text>
              <Text
                style={[
                  thumb.lineBadge,
                  row.tone === "mid" && { color: Theme.warning },
                ]}
              >
                {row.badge}
              </Text>
            </View>
          ))}
          {briefing.watch.length > 4 ? (
            <Text style={thumb.hint} numberOfLines={1}>
              +{briefing.watch.length - 4} more · tap to open
            </Text>
          ) : null}
          {(briefing.sales?.clients ?? []).slice(0, 4).map((row) => (
            <View key={row.client_name} style={thumb.line}>
              <Text style={thumb.lineTitle} numberOfLines={1}>
                {row.client_name}
              </Text>
              <Text style={thumb.lineMoney} numberOfLines={1}>
                ₹{formatSalesInr(row.revenue)}
              </Text>
            </View>
          ))}
          {briefing.sales && briefing.sales.grand.trips === 0 ? (
            <Text style={thumb.hint} numberOfLines={2}>
              No billed trips this month yet · live MTD
            </Text>
          ) : null}
          {briefing.sales && briefing.sales.clients.length > 0 ? (
            <Text style={thumb.hint} numberOfLines={1}>
              {(briefing.sales.regions ?? [])
                .map((r) => `${r.name} ${r.total.trips}`)
                .join(" · ") || "Client table"}{" "}
              · tap to open
            </Text>
          ) : null}
        </View>
        <View style={styles.zoomBadge}>
          <ZoomIn size={12} color="#fff" strokeWidth={2.5} />
        </View>
        {busy ? (
          <View style={styles.busy}>
            <Text style={styles.busyText}>Opening…</Text>
          </View>
        ) : null}
      </Pressable>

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
          <Pressable
            style={[styles.modalClose, { top: Math.max(insets.top, 12) + 8 }]}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close preview"
          >
            <X size={18} color="#fff" strokeWidth={2.4} />
          </Pressable>
          <ScrollView
            contentContainerStyle={[
              styles.modalScroll,
              { paddingTop: insets.top + 56, paddingBottom: insets.bottom + 24 },
            ]}
            maximumZoomScale={3}
            minimumZoomScale={1}
          >
            <View style={{ width: Math.min(720, screenW - 24) }}>
              <BriefingSheet briefing={briefing} wide onOpenTrip={onOpenTrip} />
            </View>
          </ScrollView>
          <Text
            style={[
              styles.modalCaption,
              { bottom: insets.bottom + 10, maxWidth: screenW - 32 },
            ]}
            numberOfLines={1}
          >
            {briefing.fileName}
          </Text>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  captureOffscreen: {
    position: "absolute",
    left: -4000,
    top: 0,
    width: 720,
    opacity: 0.01,
  },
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
    height: Math.max(CHAT_MEDIA_CARD_PREVIEW_H, 248),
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
  busy: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15,23,42,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  busyText: {
    ...partyPageChrome.ghostBtnText,
    color: "#fff",
  },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
  },
  modalClose: {
    position: "absolute",
    right: 16,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  modalScroll: {
    alignItems: "center",
    paddingHorizontal: 12,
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
    maxWidth: 720,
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

const thumb = StyleSheet.create({
  hero: {
    backgroundColor: Theme.analyticsHeroBg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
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
  hint: {
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
});
