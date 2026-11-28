import Feather from "@expo/vector-icons/Feather";
import LottieView from "lottie-react-native";
import type { LottieSource } from "@/lib/lottieSource";
import { memo, useMemo, type ComponentProps } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { PartyAvatar, type PartyEntityType } from "@/components/PartyAvatar";
import { FinanceTxnTypography } from "@/constants/FinanceTxnTypography";
import Theme from "@/constants/Theme";
import { LEDGER_RECEIPT } from "@/components/ledger/ledgerEntryReceiptPalette";
import { formatINR } from "@/lib/format";
import { LEDGER_RECON_LOTTIE } from "@/lib/ledgerReconLottieAssets";

type FeatherName = ComponentProps<typeof Feather>["name"];

function compactActionMeta(label: string): { icon: FeatherName; short: string } {
  const key = label.trim().toLowerCase();
  if (key === "close" || key === "done" || key === "dismiss") {
    return { icon: "x", short: "Close" };
  }
  if (key.includes("trip")) return { icon: "map", short: "Trip" };
  if (key.includes("share")) return { icon: "share-2", short: "Share" };
  if (key.includes("pdf") || key.includes("receipt")) {
    return { icon: "file-text", short: "PDF" };
  }
  if (key.includes("expense") || key.includes("log")) {
    return { icon: "plus", short: "Log" };
  }
  if (key.includes("capture") || key.includes("collect")) {
    return { icon: "camera", short: "Capture" };
  }
  if (key.includes("request") || key.includes("follow")) {
    return { icon: "bell", short: key.includes("follow") ? "Follow" : "Request" };
  }
  return { icon: "circle", short: label.trim().slice(0, 8) || "Go" };
}

function CompactToolbarAction({
  label,
  onPress,
  primary = false,
  evenThird = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  /** Three actions → equal thirds on one row (avoids wrap overlap). */
  evenThird?: boolean;
}) {
  const meta = compactActionMeta(label);
  return (
    <Pressable
      hitSlop={6}
      style={({ pressed }) => [
        styles.toolbarBtn,
        evenThird ? styles.toolbarBtnThird : styles.toolbarBtnHalf,
        primary && styles.toolbarBtnPrimary,
        pressed && (primary ? styles.primaryBtnPressed : styles.pressed),
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Feather
        name={meta.icon}
        size={13}
        color={primary ? LEDGER_RECEIPT.primaryBtnText : LEDGER_RECEIPT.subtle}
      />
      <Text
        style={primary ? styles.toolbarBtnTextPrimary : styles.toolbarBtnText}
        numberOfLines={1}
      >
        {meta.short}
      </Text>
    </Pressable>
  );
}

export type LedgerEntryReceiptHeroAnimation = "success" | "in" | "out" | false;

function ReceiptLottieGlyph({
  source,
  size = 52,
  loop = false,
  speed = 1,
}: {
  source: LottieSource;
  size?: number;
  loop?: boolean;
  speed?: number;
}) {
  const scale = 1.18;
  const renderSize = Math.round(size * scale);
  const offset = (size - renderSize) / 2;
  return (
    <View style={[styles.lottieSlot, { width: size, height: size }]}>
      <LottieView
        source={source}
        autoPlay
        loop={loop}
        speed={speed}
        resizeMode="contain"
        style={{
          width: renderSize,
          height: renderSize,
          position: "absolute",
          left: offset,
          top: offset,
        }}
      />
    </View>
  );
}

export interface LedgerEntryReceiptDetailRow {
  label: string;
  value: string;
  multiline?: boolean;
}

export interface LedgerEntryReceiptPartyAvatar {
  name: string;
  entityType?: PartyEntityType;
  avatarUrl?: string | null;
  avatarSeed?: string | null;
  organizationImageUrl?: string | null;
  organizationAvatarSeed?: string | null;
  isIntegrated?: boolean;
  initialsColorSeed?: string | null;
}

export interface LedgerEntryReceiptFinanceSnapshot {
  sales: number;
  received: number;
  expenses: number;
  margin: number;
}

export interface LedgerEntryReceiptCardProps {
  statusLabel: string;
  /** Extra pills next to the status tag (e.g. trip type). */
  tags?: string[];
  title: string;
  amount: number;
  isIn: boolean;
  details: LedgerEntryReceiptDetailRow[];
  primaryAction?: { label: string; onPress: () => void };
  secondaryAction?: { label: string; onPress: () => void };
  /** Extra Close / dismiss control (compact receipt row). */
  dismissAction?: { label: string; onPress: () => void };
  /** View trip — compact receipts sit it on the first action row. */
  tripAction?: { label: string; onPress: () => void };
  /** Share + PDF (or Close + Done) as compact buttons on one row. */
  compactActions?: boolean;
  /** Party avatar shown between the hero glyph and the status pill. */
  partyAvatar?: LedgerEntryReceiptPartyAvatar;
  /** Sales / received / expenses / margin tiles (trip collection preview). */
  financeSnapshot?: LedgerEntryReceiptFinanceSnapshot;
  style?: StyleProp<ViewStyle>;
  /** Wider max width on desktop web. */
  desktop?: boolean;
  /** Hero checkmark / payment glyph; `false` hides animation. */
  heroAnimation?: LedgerEntryReceiptHeroAnimation;
}

export const LedgerEntryReceiptDetailTable = memo(function LedgerEntryReceiptDetailTable({
  rows,
}: {
  rows: LedgerEntryReceiptDetailRow[];
}) {
  if (rows.length === 0) return null;

  return (
    <View style={styles.detailCard}>
      {rows.map((row, idx) => (
        <View
          key={row.label}
          style={[styles.detailRow, idx < rows.length - 1 && styles.detailRowBorder]}
        >
          <Text style={styles.detailLabel}>{row.label}</Text>
          <Text
            style={[styles.detailValue, row.multiline && styles.detailValueMultiline]}
            numberOfLines={row.multiline ? 4 : 2}
          >
            {row.value}
          </Text>
        </View>
      ))}
    </View>
  );
});

function ReceiptTagPills({
  statusLabel,
  tags,
  compact,
}: {
  statusLabel: string;
  tags?: string[];
  compact?: boolean;
}) {
  const seen = new Set<string>();
  const pills: string[] = [];
  for (const raw of [statusLabel, ...(tags ?? [])]) {
    const tag = raw.trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    pills.push(tag);
  }
  if (pills.length === 0) return null;
  const pillStyle = compact ? styles.statusPillSmall : styles.statusPill;
  const textStyle = compact ? styles.statusPillSmallText : styles.statusPillText;
  return (
    <View style={compact ? styles.heroTopRow : styles.statusPillRow}>
      {pills.map((tag, idx) => {
        const key = tag.toLowerCase();
        const due = key === "due" || key === "pending";
        const ok = key === "settled" || key === "collected";
        const kind = idx > 0 || key.includes("self") || key.includes("managed");
        return (
          <View
            key={tag}
            style={[
              pillStyle,
              kind ? styles.typePill : null,
              due && styles.statusPillDue,
              ok && styles.statusPillOk,
            ]}
          >
            <Text
              style={[
                textStyle,
                kind ? styles.typePillText : null,
                due && styles.statusPillDueText,
                ok && styles.statusPillOkText,
              ]}
            >
              {tag}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function FinanceTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "neutral" | "positive" | "warn" | "negative";
}) {
  const valueColor =
    tone === "positive"
      ? LEDGER_RECEIPT.amountIn
      : tone === "negative"
        ? LEDGER_RECEIPT.amountOut
        : tone === "warn"
          ? "#B45309"
          : LEDGER_RECEIPT.value;

  return (
    <View style={styles.financeTile}>
      <Text style={styles.financeLabel}>{label}</Text>
      <Text
        style={[styles.financeValue, { color: valueColor }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {formatINR(value)}
      </Text>
    </View>
  );
}

export const LedgerEntryReceiptCard = memo(function LedgerEntryReceiptCard(
  props: LedgerEntryReceiptCardProps,
) {
  const amountColor = props.isIn ? LEDGER_RECEIPT.amountIn : LEDGER_RECEIPT.amountOut;
  const heroAnimation = props.heroAnimation ?? "success";
  const heroLottie = useMemo(() => {
    if (!heroAnimation) return null;
    if (heroAnimation === "success") return LEDGER_RECON_LOTTIE.success;
    if (heroAnimation === "in") return LEDGER_RECON_LOTTIE.cashIn;
    return LEDGER_RECON_LOTTIE.cashOut;
  }, [heroAnimation]);

  return (
    <View
      style={[
        styles.card,
        props.desktop && styles.cardDesktop,
        props.style,
      ]}
    >
      <View style={styles.cardContent}>
      <View style={[styles.hero, props.partyAvatar && styles.heroWithParty]}>
        {props.partyAvatar ? (
          <>
            <ReceiptTagPills
              statusLabel={props.statusLabel}
              tags={props.tags}
              compact
            />
            <View style={styles.heroRow}>
              <View style={styles.heroPartyRow}>
                <PartyAvatar
                  name={props.partyAvatar.name}
                  initialsColorSeed={props.partyAvatar.initialsColorSeed}
                  entityType={props.partyAvatar.entityType ?? "client"}
                  avatarUrl={props.partyAvatar.avatarUrl}
                  avatarSeed={props.partyAvatar.avatarSeed}
                  organizationImageUrl={props.partyAvatar.organizationImageUrl}
                  organizationAvatarSeed={props.partyAvatar.organizationAvatarSeed}
                  isIntegrated={props.partyAvatar.isIntegrated}
                  size={32}
                  shape="rounded"
                />
                <Text style={styles.partyNameInline} numberOfLines={2}>
                  {props.partyAvatar.name}
                </Text>
              </View>
              <View style={styles.heroPayCol}>
                <Text style={styles.headlineInline} numberOfLines={2}>
                  {props.title}
                </Text>
                <Text
                  style={[styles.amountInline, { color: amountColor }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  {props.isIn ? "+" : "−"}
                  {formatINR(props.amount)}
                </Text>
              </View>
            </View>
          </>
        ) : (
          <>
            <View style={styles.heroTextBlock}>
              <ReceiptTagPills statusLabel={props.statusLabel} tags={props.tags} />
              <Text style={styles.headline}>{props.title}</Text>
              <Text style={[styles.amount, { color: amountColor }]}>
                {props.isIn ? "+" : "−"}
                {formatINR(props.amount)}
              </Text>
            </View>
          </>
        )}
      </View>

      {props.financeSnapshot ? (
        <View style={styles.financeGrid}>
          <FinanceTile
            label="Sales"
            value={props.financeSnapshot.sales}
            tone="neutral"
          />
          <FinanceTile
            label="Received"
            value={props.financeSnapshot.received}
            tone="positive"
          />
          <FinanceTile
            label="Expenses"
            value={props.financeSnapshot.expenses}
            tone="warn"
          />
          <FinanceTile
            label="Margin"
            value={props.financeSnapshot.margin}
            tone={props.financeSnapshot.margin >= 0 ? "positive" : "negative"}
          />
        </View>
      ) : null}

      <LedgerEntryReceiptDetailTable rows={props.details} />

      {props.dismissAction ||
      props.tripAction ||
      props.secondaryAction ||
      props.primaryAction ? (
        <View style={styles.actions} pointerEvents="box-none">
          {props.compactActions ? (
            <View style={styles.actionsToolbar} pointerEvents="auto">
              {(() => {
                const items: {
                  key: string;
                  label: string;
                  onPress: () => void;
                  primary?: boolean;
                }[] = [];
                if (props.dismissAction) {
                  items.push({
                    key: "dismiss",
                    label: props.dismissAction.label,
                    onPress: props.dismissAction.onPress,
                  });
                }
                if (props.tripAction) {
                  items.push({
                    key: "trip",
                    label: props.tripAction.label,
                    onPress: props.tripAction.onPress,
                  });
                }
                if (props.secondaryAction) {
                  items.push({
                    key: "secondary",
                    label: props.secondaryAction.label,
                    onPress: props.secondaryAction.onPress,
                  });
                }
                if (props.primaryAction) {
                  items.push({
                    key: "primary",
                    label: props.primaryAction.label,
                    onPress: props.primaryAction.onPress,
                    primary: true,
                  });
                }
                const even = items.length === 3;
                return items.map((item) => (
                  <CompactToolbarAction
                    key={item.key}
                    label={item.label}
                    onPress={item.onPress}
                    primary={item.primary}
                    evenThird={even}
                  />
                ));
              })()}
            </View>
          ) : (
            <View style={styles.actionsRowInner}>
              {props.dismissAction ? (
                <Pressable
                  hitSlop={8}
                  style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}
                  onPress={props.dismissAction.onPress}
                  accessibilityRole="button"
                  accessibilityLabel={props.dismissAction.label}
                >
                  <Text style={styles.ghostBtnText} numberOfLines={1}>
                    {props.dismissAction.label}
                  </Text>
                </Pressable>
              ) : null}
              {props.tripAction ? (
                <Pressable
                  hitSlop={8}
                  style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}
                  onPress={props.tripAction.onPress}
                  accessibilityRole="button"
                  accessibilityLabel={props.tripAction.label}
                >
                  <Text style={styles.ghostBtnText} numberOfLines={1}>
                    {props.tripAction.label}
                  </Text>
                </Pressable>
              ) : null}
              {props.secondaryAction ? (
                <Pressable
                  hitSlop={8}
                  style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}
                  onPress={props.secondaryAction.onPress}
                  accessibilityRole="button"
                  accessibilityLabel={props.secondaryAction.label}
                >
                  <Text style={styles.ghostBtnText} numberOfLines={1}>
                    {props.secondaryAction.label}
                  </Text>
                </Pressable>
              ) : null}
              {props.primaryAction ? (
                <Pressable
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    pressed && styles.primaryBtnPressed,
                  ]}
                  onPress={props.primaryAction.onPress}
                  accessibilityRole="button"
                  accessibilityLabel={props.primaryAction.label}
                >
                  <Text style={styles.primaryBtnText} numberOfLines={1}>
                    {props.primaryAction.label}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>
      ) : null}
      </View>
      {heroLottie ? (
        <View style={styles.cardWatermark} pointerEvents="none">
          <ReceiptLottieGlyph
            source={heroLottie}
            size={172}
            loop={heroAnimation !== "success"}
            speed={heroAnimation === "success" ? 1 : 0.85}
          />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: LEDGER_RECEIPT.cardBg,
    borderRadius: 16,
    paddingHorizontal: 0,
    paddingTop: 16,
    paddingBottom: 0,
    borderWidth: 1,
    borderColor: LEDGER_RECEIPT.border,
    maxWidth: 360,
    width: "100%",
    alignSelf: "center",
    shadowColor: LEDGER_RECEIPT.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
    overflow: "hidden",
    position: "relative",
  },
  cardContent: {
    position: "relative",
    zIndex: 2,
    width: "100%",
    gap: 0,
  },
  cardWatermark: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 0,
    opacity: 0.22,
  },
  cardDesktop: {
    maxWidth: 380,
    paddingHorizontal: 0,
    paddingTop: 18,
    paddingBottom: 0,
    borderRadius: 18,
  },
  hero: {
    alignItems: "center",
    width: "100%",
    gap: 4,
    paddingBottom: 14,
    paddingHorizontal: 16,
  },
  heroWithParty: {
    alignItems: "stretch",
    gap: 8,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    width: "100%",
  },
  statusPillRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  heroRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    gap: 10,
  },
  heroPartyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
    minWidth: 0,
    maxWidth: "52%",
  },
  heroPayCol: {
    flexShrink: 0,
    flexGrow: 0,
    minWidth: 0,
    maxWidth: "48%",
    gap: 2,
    alignItems: "flex-end",
    alignSelf: "stretch",
    justifyContent: "center",
  },
  statusPillSmall: {
    alignSelf: "flex-start",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: LEDGER_RECEIPT.statusBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LEDGER_RECEIPT.statusBorder,
  },
  statusPillSmallText: {
    fontSize: 7,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: LEDGER_RECEIPT.statusText,
  },
  partyNameInline: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: "700",
    color: LEDGER_RECEIPT.title,
    textAlign: "left",
    lineHeight: 17,
  },
  headlineInline: {
    fontSize: 11,
    fontWeight: "600",
    color: LEDGER_RECEIPT.title,
    textAlign: "right",
    alignSelf: "stretch",
    letterSpacing: -0.1,
    lineHeight: 15,
  },
  amountInline: {
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.35,
    fontVariant: ["tabular-nums"],
    textAlign: "right",
    alignSelf: "stretch",
    lineHeight: 24,
  },
  heroTextBlock: {
    alignItems: "center",
    width: "100%",
    gap: 4,
    marginTop: 2,
  },
  titleAmountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  titleAmountCol: {
    alignItems: "center",
  },
  lottieSlot: {
    overflow: "visible",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 0,
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: LEDGER_RECEIPT.statusBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LEDGER_RECEIPT.statusBorder,
  },
  statusPillText: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: LEDGER_RECEIPT.statusText,
  },
  statusPillDue: {
    backgroundColor: Theme.negativeMuted,
    borderColor: "rgba(220,38,38,0.28)",
  },
  statusPillDueText: {
    color: Theme.teslaRed,
  },
  statusPillOk: {
    backgroundColor: Theme.driverEmeraldMuted,
    borderColor: Theme.driverEmeraldBorderSoft,
  },
  statusPillOkText: {
    color: Theme.driverEmeraldDark,
  },
  typePill: {
    backgroundColor: LEDGER_RECEIPT.typeTagBg,
    borderColor: LEDGER_RECEIPT.typeTagBorder,
  },
  typePillText: {
    color: LEDGER_RECEIPT.typeTagText,
  },
  headline: {
    fontSize: 13,
    fontWeight: "600",
    color: LEDGER_RECEIPT.title,
    textAlign: "center",
    letterSpacing: -0.15,
    lineHeight: 18,
  },
  amount: {
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.4,
    fontVariant: ["tabular-nums"],
    textAlign: "center",
    lineHeight: 30,
    marginTop: 2,
  },
  financeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginHorizontal: 12,
    marginBottom: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LEDGER_RECEIPT.border,
    backgroundColor: LEDGER_RECEIPT.detailBg,
    overflow: "hidden",
  },
  financeTile: {
    width: "50%",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: LEDGER_RECEIPT.border,
  },
  financeLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.55,
    textTransform: "uppercase",
    color: LEDGER_RECEIPT.label,
  },
  financeValue: {
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.25,
    fontVariant: ["tabular-nums"],
  },
  detailCard: {
    backgroundColor: LEDGER_RECEIPT.detailBg,
    borderRadius: 0,
    borderWidth: 0,
    overflow: "hidden",
    width: "100%",
    alignSelf: "stretch",
    minWidth: 0,
    paddingVertical: 4,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 11,
    width: "100%",
    minWidth: 0,
  },
  detailRowBorder: {
    borderBottomWidth: 0,
  },
  detailLabel: {
    width: 104,
    fontSize: 9,
    fontWeight: "700",
    color: LEDGER_RECEIPT.label,
    letterSpacing: 0.35,
    textTransform: "uppercase",
    paddingTop: 1,
    flexShrink: 0,
  },
  detailValue: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: "600",
    color: LEDGER_RECEIPT.value,
    textAlign: "right",
    lineHeight: 16,
  },
  detailValueMultiline: {
    textAlign: "right",
    lineHeight: 17,
  },
  actions: {
    gap: 0,
    paddingTop: 0,
    width: "100%",
    alignSelf: "stretch",
    zIndex: 3,
    elevation: 4,
    position: "relative",
  },
  actionsToolbar: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "stretch",
    gap: 0,
    width: "100%",
    alignSelf: "stretch",
    backgroundColor: LEDGER_RECEIPT.detailBg,
    borderRadius: 0,
    overflow: "hidden",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148,163,184,0.28)",
    zIndex: 3,
  },
  toolbarBtn: {
    minHeight: 52,
    borderRadius: 0,
    borderWidth: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    borderColor: "rgba(148,163,184,0.22)",
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 10,
    zIndex: 4,
  },
  toolbarBtnHalf: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
  },
  toolbarBtnThird: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
  },
  toolbarBtnPrimary: {
    backgroundColor: LEDGER_RECEIPT.primaryBtn,
    borderColor: LEDGER_RECEIPT.primaryBtn,
  },
  toolbarBtnText: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.15,
    color: LEDGER_RECEIPT.subtle,
    textAlign: "center",
  },
  toolbarBtnTextPrimary: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.25,
    color: LEDGER_RECEIPT.primaryBtnText,
    textAlign: "center",
    textTransform: "uppercase",
  },
  actionsRowInner: {
    width: "100%",
  },
  ghostBtn: {
    alignItems: "center",
    paddingVertical: 6,
  },
  ghostBtnText: {
    fontSize: 13,
    fontWeight: "500",
    color: LEDGER_RECEIPT.subtle,
  },
  primaryBtn: {
    backgroundColor: LEDGER_RECEIPT.primaryBtn,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    width: "100%",
    alignSelf: "stretch",
  },
  primaryBtnPressed: {
    opacity: 0.92,
  },
  primaryBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: LEDGER_RECEIPT.primaryBtnText,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  pressed: {
    opacity: 0.88,
  },
});
