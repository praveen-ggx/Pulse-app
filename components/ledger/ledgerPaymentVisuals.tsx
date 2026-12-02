import {
  Banknote,
  Building2,
  Clock,
  CreditCard,
  FileText,
  QrCode,
  Ticket,
  type LucideIcon,
} from "lucide-react-native";
import { memo } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

import { PaymentModeLogo } from "@/components/ledger/paymentModeLogos";
import { PaymentTypeLogo, PaymentTypeStripGlyph } from "@/components/ledger/paymentTypeLogos";
import {
  ledgerPaymentTypeStripLabel,
  ledgerPaymentTypeVisual,
} from "@/components/ledger/paymentTypeVisuals.util";
import Theme from "@/constants/Theme";

export function isLedgerCashPaymentMode(id: string | null | undefined): boolean {
  return (id ?? "").trim().toUpperCase() === "CASH";
}

export type PaymentModeVisual = {
  id: string;
  label: string;
  shortLabel: string;
  color: string;
  tint: string;
  gradient: readonly [string, string, ...string[]];
  Icon: LucideIcon;
};

export const LEDGER_PAYMENT_MODES: PaymentModeVisual[] = [
  {
    id: "CASH",
    label: "Cash",
    shortLabel: "Cash",
    color: "#16a34a",
    tint: "#dcfce7",
    gradient: ["#4ade80", "#16a34a", "#14532d"],
    Icon: Banknote,
  },
  {
    id: "UPI",
    label: "UPI",
    shortLabel: "UPI",
    color: "#7c3aed",
    tint: "#ede9fe",
    gradient: ["#f97316", "#7c3aed", "#059669"],
    Icon: QrCode,
  },
  {
    id: "BANK",
    label: "Bank Transfer",
    shortLabel: "Bank",
    color: "#2563eb",
    tint: "#dbeafe",
    gradient: ["#60a5fa", "#2563eb", "#1e3a8a"],
    Icon: Building2,
  },
  {
    id: "CHEQUE",
    label: "Cheque",
    shortLabel: "Cheque",
    color: "#db2777",
    tint: "#fce7f3",
    gradient: ["#f9a8d4", "#db2777", "#9d174d"],
    Icon: FileText,
  },
  {
    id: "FUEL_CARD",
    label: "Fuel Card",
    shortLabel: "Fuel card",
    color: "#ea580c",
    tint: "#ffedd5",
    gradient: ["#fdba74", "#ea580c", "#9a3412"],
    Icon: CreditCard,
  },
  {
    id: "FASTAG",
    label: "FASTag",
    shortLabel: "FASTag",
    color: "#4D3636",
    tint: "#e0e7ff",
    gradient: ["#a5b4fc", "#4D3636", "#312e81"],
    Icon: Ticket,
  },
  {
    id: "CREDIT",
    label: "Credit",
    shortLabel: "Credit",
    color: "#64748b",
    tint: "#f1f5f9",
    gradient: ["#cbd5e1", "#64748b", "#334155"],
    Icon: Clock,
  },
];

export function ledgerPaymentModeVisual(modeId: string): PaymentModeVisual {
  return LEDGER_PAYMENT_MODES.find((m) => m.id === modeId) ?? LEDGER_PAYMENT_MODES[0]!;
}

/** Core Collect Payment strip — always one equal row. */
export const LEDGER_CORE_PAYMENT_MODE_IDS = ["CASH", "UPI", "BANK", "CHEQUE"] as const;

/** Logos that already paint the mode name (hide under-label). Line icons never do. */
export function paymentModeHasWordmark(_modeId: string): boolean {
  return false;
}

export function splitLedgerPaymentModes(modes: PaymentModeVisual[] = LEDGER_PAYMENT_MODES): {
  core: PaymentModeVisual[];
  extra: PaymentModeVisual[];
} {
  const coreSet = new Set<string>(LEDGER_CORE_PAYMENT_MODE_IDS);
  const core = LEDGER_CORE_PAYMENT_MODE_IDS.map(
    (id) => modes.find((m) => m.id === id) ?? ledgerPaymentModeVisual(id),
  );
  const extra = modes.filter((m) => !coreSet.has(m.id));
  return { core, extra };
}

export const LedgerPaymentModeTile = memo(function LedgerPaymentModeTile({
  modeId,
  selected,
  size = "md",
}: {
  modeId: string;
  selected?: boolean;
  size?: "sm" | "md";
}) {
  const box = size === "sm" ? 44 : 52;

  return (
    <View style={[styles.tileOuter, selected && styles.tileOuterSelected]}>
      <View style={[styles.tileIconWrap, { width: box, height: box }]}>
        <PaymentModeLogo modeId={modeId} size={Math.round(box * 0.92)} />
      </View>
    </View>
  );
});

export const LedgerPaymentTypeIcon = memo(function LedgerPaymentTypeIcon({
  kind,
  size = 32,
  color,
}: {
  kind: string;
  size?: number;
  color?: string;
}) {
  if (size > 26) {
    return <PaymentTypeLogo kind={kind} size={size} color={color} />;
  }
  return (
    <View style={[stripStyles.iconSlot, { width: size, height: size }]}>
      <PaymentTypeStripGlyph kind={kind} size={size} color={color} />
    </View>
  );
});

export function ledgerPaymentModeLabel(modeId: string): string {
  return ledgerPaymentModeVisual(modeId).label;
}

export type LedgerProtocolStripVariant = "desktop" | "compact";

export const LEDGER_PROTOCOL_STRIP = {
  iconSlot: 30,
  logo: { desktop: 22, compact: 16 },
  tileHeight: { desktop: 60, compact: 58 },
} as const;

type LedgerProtocolStripTileBaseProps = {
  label: string;
  selected?: boolean;
  onPress: () => void;
  width?: number;
  variant?: LedgerProtocolStripVariant;
};

function stripTileSize(variant: LedgerProtocolStripVariant) {
  return {
    iconSlot: variant === "compact" ? 20 : LEDGER_PROTOCOL_STRIP.iconSlot,
    logo: LEDGER_PROTOCOL_STRIP.logo[variant],
    minHeight: LEDGER_PROTOCOL_STRIP.tileHeight[variant],
  };
}

/** SYNC MODE chip — brand logo + mode-tinted selection. */
export const LedgerProtocolStripModeTile = memo(function LedgerProtocolStripModeTile({
  modeId,
  label,
  selected,
  onPress,
  width,
  variant = "desktop",
}: LedgerProtocolStripTileBaseProps & { modeId: string }) {
  const mode = ledgerPaymentModeVisual(modeId);
  const dims = stripTileSize(variant);
  const ink = selected ? mode.color : Theme.textPrimaryDark;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [
        stripStyles.tile,
        { minHeight: dims.minHeight },
        width != null && { width },
        variant === "compact" && stripStyles.tileCompact,
        selected && {
          borderColor: mode.color,
          backgroundColor: mode.tint,
          borderWidth: 1.5,
        },
        pressed && stripStyles.tilePressed,
      ]}
    >
      <View style={[stripStyles.iconSlot, { width: dims.iconSlot, height: dims.iconSlot }]}>
        <PaymentModeLogo modeId={modeId} size={dims.logo} color={ink} />
      </View>
      <Text
        style={[
          stripStyles.label,
          variant === "compact" && stripStyles.labelCompact,
          { color: ink },
          selected && stripStyles.labelSelected,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
});

/** PAYMENT TYPE chip — semantic icon + per-type tint (matches SYNC MODE layout). */
export const LedgerProtocolStripTypeTile = memo(function LedgerProtocolStripTypeTile({
  kind,
  label,
  selected,
  onPress,
  width,
  variant = "desktop",
}: LedgerProtocolStripTileBaseProps & { kind: string }) {
  const visual = ledgerPaymentTypeVisual(kind);
  const dims = stripTileSize(variant);
  const ink = selected ? visual.color : Theme.textPrimaryDark;
  const chipLabel = ledgerPaymentTypeStripLabel(kind || label);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [
        stripStyles.tile,
        { minHeight: dims.minHeight },
        variant === "compact" && stripStyles.tileCompact,
        width != null && { width: Math.max(width, 88) },
        selected && {
          borderColor: visual.color,
          backgroundColor: visual.tint,
          borderWidth: 1.5,
        },
        pressed && stripStyles.tilePressed,
      ]}
    >
      <View style={[stripStyles.iconSlot, { width: dims.iconSlot, height: dims.iconSlot }]}>
        <PaymentTypeStripGlyph kind={kind} size={dims.logo} color={ink} />
      </View>
      <Text
        style={[
          stripStyles.label,
          variant === "compact" && stripStyles.labelCompact,
          { color: ink },
          selected && stripStyles.labelSelected,
        ]}
        numberOfLines={1}
      >
        {chipLabel}
      </Text>
    </Pressable>
  );
});

const stripStyles = StyleSheet.create({
  tile: {
    flexShrink: 0,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingTop: 10,
    paddingBottom: 9,
    paddingHorizontal: 4,
    ...Platform.select({
      // RN types lack outlineStyle "none" (web-only focus ring reset).
      web: { outlineStyle: "none", outlineWidth: 0 } as unknown as ViewStyle,
      default: {},
    }),
  },
  tileCompact: {
    flex: 1,
    alignSelf: "stretch",
    width: "100%",
    minWidth: 0,
    borderRadius: 10,
    gap: 4,
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 2,
  },
  tilePressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  iconSlot: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  label: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: "800",
    textAlign: "center",
    color: Theme.textPrimaryDark,
    textTransform: "uppercase",
    letterSpacing: 0.35,
    paddingHorizontal: 1,
  },
  labelCompact: {
    fontSize: 9,
    lineHeight: 11,
    letterSpacing: 0.2,
    paddingBottom: 1,
  },
  labelSelected: {
    fontWeight: "900",
  },
});

const styles = StyleSheet.create({
  tileOuter: {
    borderRadius: 12,
  },
  tileOuterSelected: {
    transform: [{ scale: 1.04 }],
  },
  tileIconWrap: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
});
