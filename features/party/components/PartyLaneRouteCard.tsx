import Theme from "@/constants/Theme";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type Props = {
  origin: string;
  destination: string;
  vehicleLabel?: string | null;
  rateLabel?: string | null;
  last?: boolean;
  onPress?: () => void;
  trailing?: ReactNode;
};

/**
 * Compact From → To lane row for party profile (phone + overview).
 * Same type language as Contact Registry / Commercial Identity.
 */
export function PartyLaneRouteCard({
  origin,
  destination,
  vehicleLabel,
  rateLabel,
  last,
  onPress,
  trailing,
}: Props) {
  const from = origin.trim() || "—";
  const to = destination.trim() || "—";
  const vehicle = (vehicleLabel ?? "").trim();
  const rate = (rateLabel ?? "").trim();

  const inner = (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.rail} pointerEvents="none">
        <View style={styles.dotFrom} />
        <View style={styles.stem} />
        <View style={styles.dotTo} />
      </View>
      <View style={styles.body}>
        <View style={styles.line}>
          <View style={styles.place}>
            <Text style={styles.label}>From</Text>
            <Text style={styles.origin} numberOfLines={2}>
              {from}
            </Text>
          </View>
          {rate ? (
            <Text style={styles.rate} numberOfLines={1}>
              {rate}
            </Text>
          ) : null}
        </View>
        <View style={styles.line}>
          <View style={styles.place}>
            <Text style={styles.label}>To</Text>
            <Text style={styles.dest} numberOfLines={2}>
              {to}
            </Text>
          </View>
          <View style={styles.meta}>
            {vehicle ? (
              <View style={styles.pill}>
                <Text style={styles.pillText} numberOfLines={1}>
                  {vehicle}
                </Text>
              </View>
            ) : null}
            {trailing}
          </View>
        </View>
      </View>
    </View>
  );

  if (!onPress) return inner;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      {inner}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  rowLast: { borderBottomWidth: 0 },
  pressed: { opacity: 0.82 },
  rail: {
    width: 10,
    alignItems: "center",
    paddingTop: 14,
    paddingBottom: 12,
  },
  dotFrom: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Theme.screenBackground,
    borderWidth: 1.5,
    borderColor: Theme.textPrimaryDark,
  },
  stem: {
    flex: 1,
    width: StyleSheet.hairlineWidth,
    minHeight: 18,
    backgroundColor: Theme.borderLight,
    marginVertical: 3,
  },
  dotTo: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Theme.textPrimaryDark,
  },
  body: { flex: 1, minWidth: 0, gap: 8 },
  line: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  place: { flex: 1, minWidth: 0 },
  label: partyPageChrome.label,
  origin: {
    ...partyPageChrome.name,
    marginTop: 1,
  },
  dest: {
    ...partyPageChrome.value,
    marginTop: 1,
  },
  rate: {
    ...partyPageChrome.value,
    fontVariant: ["tabular-nums"],
    paddingTop: 10,
    flexShrink: 0,
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
    paddingTop: 8,
    maxWidth: "48%",
  },
  pill: partyPageChrome.pill,
  pillText: partyPageChrome.pillText,
});
