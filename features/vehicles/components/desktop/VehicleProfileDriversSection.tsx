/**
 * Vehicle profile — Drivers tab.
 * Who operated this truck, trip share, sales contribution, and performance score.
 */
import Theme from "@/constants/Theme";
import { PartyAvatar } from "@/components/PartyAvatar";
import {
  computeDriverStats,
  type MissionRow,
} from "@/features/vehicles/components/analytics/analyticsUtils";
import { formatINRChip } from "@/lib/format";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

type Props = {
  missionRows: MissionRow[];
  loading?: boolean;
  vehicleLabel: string;
};

function tripDriverKey(row: MissionRow): string {
  return row.trip.driver_id ?? row.trip.driver_display_name ?? "__unassigned__";
}

export function VehicleProfileDriversSection({
  missionRows,
  loading = false,
  vehicleLabel,
}: Props) {
  const { width } = useWindowDimensions();
  const isCompact = width < 720;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const drivers = useMemo(() => computeDriverStats(missionRows), [missionRows]);
  const totalSales = useMemo(
    () => Math.max(1, drivers.reduce((s, d) => s + d.revenue, 0)),
    [drivers],
  );

  const filteredRows = useMemo(() => {
    if (!selectedKey) return missionRows;
    return missionRows.filter((r) => tripDriverKey(r) === selectedKey);
  }, [missionRows, selectedKey]);

  const selectedStats = useMemo(() => {
    const sales = filteredRows.reduce((s, r) => s + r.sales, 0);
    const expense = filteredRows.reduce((s, r) => s + r.expense, 0);
    const profit = sales - expense;
    return {
      trips: filteredRows.length,
      sales,
      expense,
      profit,
      margin: sales > 0 ? (profit / sales) * 100 : 0,
    };
  }, [filteredRows]);

  if (loading) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator color={Theme.accentGold} />
        <Text style={styles.loadingText}>Loading driver contribution…</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.headingBlock}>
        <Text style={styles.heading}>Operated by drivers</Text>
        <Text style={styles.hint} numberOfLines={2}>
          {vehicleLabel} · Contribution, trips, and margin by driver
        </Text>
      </View>

      {selectedKey ? (
        <View style={styles.filterBar}>
          <View style={styles.filterBarHead}>
            <Text style={styles.filterBarTitle}>Cross-filter</Text>
            <Pressable
              onPress={() => setSelectedKey(null)}
              style={styles.clearTiny}
              hitSlop={8}
            >
              <Text style={styles.clearTinyText}>Clear</Text>
            </Pressable>
          </View>
          <Text style={styles.filterBarMeta}>
            {selectedStats.trips} trips · {formatINRChip(selectedStats.sales)} sales ·{" "}
            {formatINRChip(selectedStats.profit)} P/L · {selectedStats.margin.toFixed(1)}%
          </Text>
        </View>
      ) : (
        <Text style={styles.filterHint}>
          Tap a driver to cross-filter contribution KPIs for this vehicle
        </Text>
      )}

      <View style={[styles.kpiRow, isCompact && styles.kpiRowCompact]}>
        <View style={[styles.kpiCard, isCompact && styles.kpiCardCompact]}>
          <View style={styles.kpiAccent} />
          <Text style={styles.kpiLabel}>Drivers</Text>
          <Text style={styles.kpiValue}>{drivers.length}</Text>
          <Text style={styles.kpiSub}>operated this truck</Text>
        </View>
        <View style={[styles.kpiCard, isCompact && styles.kpiCardCompact]}>
          <View style={styles.kpiAccent} />
          <Text style={styles.kpiLabel}>Trips</Text>
          <Text style={styles.kpiValue}>{selectedStats.trips}</Text>
          <Text style={styles.kpiSub}>{selectedKey ? "filtered" : "all drivers"}</Text>
        </View>
        <View style={[styles.kpiCard, isCompact && styles.kpiCardCompact]}>
          <View style={styles.kpiAccent} />
          <Text style={styles.kpiLabel}>Sales</Text>
          <Text style={styles.kpiValue}>{formatINRChip(selectedStats.sales)}</Text>
          <Text style={styles.kpiSub}>contribution</Text>
        </View>
        <View style={[styles.kpiCard, isCompact && styles.kpiCardCompact]}>
          <View style={styles.kpiAccent} />
          <Text style={styles.kpiLabel}>P / L</Text>
          <Text
            style={[
              styles.kpiValue,
              {
                color:
                  selectedStats.profit >= 0 ? Theme.positive : Theme.destructive,
              },
            ]}
          >
            {formatINRChip(selectedStats.profit)}
          </Text>
          <Text style={styles.kpiSub}>{selectedStats.margin.toFixed(1)}% margin</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Driver contribution</Text>
        <Text style={styles.cardSub}>
          Ranked by sales on this registration · score blends revenue, margin, trips
        </Text>

        {drivers.length === 0 ? (
          <Text style={styles.empty}>No driver assignments on trips yet.</Text>
        ) : (
          drivers.map((d, index) => {
            const key = d.driverId ?? d.driverName;
            const active = selectedKey === key;
            const share = Math.round((d.revenue / totalSales) * 1000) / 10;
            return (
              <Pressable
                key={key}
                onPress={() => setSelectedKey((prev) => (prev === key ? null : key))}
                style={[styles.driverRow, active && styles.driverRowActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <View style={styles.rankBadge}>
                  <Text style={styles.rankText}>{index + 1}</Text>
                </View>
                <PartyAvatar
                  name={d.driverName}
                  size={isCompact ? 36 : 40}
                  entityType="driver"
                  initialsColorSeed={d.driverId ?? d.driverName}
                />
                <View style={styles.driverCopy}>
                  <View style={styles.driverNameRow}>
                    <Text style={styles.driverName} numberOfLines={1}>
                      {d.driverName}
                    </Text>
                    {d.rankTier ? (
                      <View
                        style={[
                          styles.tierPill,
                          d.rankTier === "gold" && styles.tierGold,
                          d.rankTier === "silver" && styles.tierSilver,
                          d.rankTier === "bronze" && styles.tierBronze,
                        ]}
                      >
                        <Text style={styles.tierText}>{d.rankTier}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.driverMeta}>
                    {d.tripCount} trips · {formatINRChip(d.revenue)} · {share}% · score{" "}
                    {d.performanceScore}
                  </Text>
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          width: `${Math.min(100, share)}%`,
                          backgroundColor: active
                            ? Theme.accentGold
                            : Theme.chartSeries5,
                        },
                      ]}
                    />
                  </View>
                </View>
                <View style={styles.driverRight}>
                  <Text
                    style={[
                      styles.marginValue,
                      {
                        color: d.margin >= 0 ? Theme.positive : Theme.destructive,
                      },
                    ]}
                  >
                    {d.margin >= 0 ? "+" : ""}
                    {d.margin.toFixed(1)}%
                  </Text>
                  {active ? (
                    <FontAwesome name="check" size={11} color={Theme.textPrimaryDark} />
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: "100%", gap: 12 },
  loadingWrap: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 36,
  },
  loadingText: { fontSize: 11, fontWeight: "600", color: Theme.textMuted },
  headingBlock: { gap: 4 },
  heading: {
    fontSize: 8,
    fontWeight: "600",
    fontStyle: "italic",
    color: Theme.textMutedDemo,
    textTransform: "uppercase",
    letterSpacing: 0.9,
  },
  hint: {
    fontSize: 9,
    fontWeight: "400",
    fontStyle: "italic",
    color: Theme.textMutedDemo,
    lineHeight: 12,
  },
  filterHint: { fontSize: 11, fontWeight: "600", color: Theme.textMuted },
  filterBar: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.accentGoldBorder,
    backgroundColor: Theme.accentGoldMuted,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  filterBarHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  filterBarTitle: {
    fontSize: 10,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  filterBarMeta: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
  },
  clearTiny: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Theme.cardWhite,
    borderWidth: 1,
    borderColor: Theme.accentGoldBorder,
  },
  clearTinyText: {
    fontSize: 10,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
  },
  kpiRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kpiRowCompact: { gap: 8 },
  kpiCard: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 72,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 10,
    overflow: "hidden",
    position: "relative",
  },
  kpiCardCompact: { flexBasis: "47%", maxWidth: "48.5%" },
  kpiAccent: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: Theme.accentGold,
  },
  kpiLabel: {
    fontSize: 7,
    fontWeight: "600",
    fontStyle: "italic",
    color: Theme.textMutedDemo,
    textTransform: "uppercase",
    letterSpacing: 0.35,
  },
  kpiValue: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
    letterSpacing: -0.1,
    fontVariant: ["tabular-nums"],
  },
  kpiSub: {
    marginTop: 3,
    fontSize: 9,
    fontWeight: "400",
    fontStyle: "italic",
    color: Theme.textMutedDemo,
  },
  card: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
    padding: 12,
    gap: 8,
  },
  cardTitle: {
    fontSize: 8,
    fontWeight: "600",
    fontStyle: "italic",
    color: Theme.textMutedDemo,
    letterSpacing: 0.9,
    textTransform: "uppercase",
  },
  cardSub: { fontSize: 10, fontWeight: "500", color: Theme.textMuted },
  empty: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textMuted,
    paddingVertical: 12,
  },
  driverRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "transparent",
  },
  driverRowActive: {
    backgroundColor: Theme.accentGoldMuted,
    borderColor: Theme.accentGoldBorder,
  },
  rankBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Theme.screenBackground,
    alignItems: "center",
    justifyContent: "center",
  },
  rankText: {
    fontSize: 10,
    fontWeight: "800",
    color: Theme.textMuted,
  },
  driverCopy: { flex: 1, minWidth: 0, gap: 4 },
  driverNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  driverName: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
  },
  tierPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: Theme.surfaceGray,
  },
  tierGold: { backgroundColor: Theme.accentGoldMuted },
  tierSilver: { backgroundColor: "rgba(148,163,184,0.25)" },
  tierBronze: { backgroundColor: "rgba(249,115,22,0.18)" },
  tierText: {
    fontSize: 8,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
    textTransform: "uppercase",
  },
  driverMeta: { fontSize: 10, fontWeight: "600", color: Theme.textMuted },
  barTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Theme.screenBackground,
    overflow: "hidden",
  },
  barFill: { height: "100%", borderRadius: 2 },
  driverRight: { alignItems: "flex-end", gap: 4, flexShrink: 0 },
  marginValue: {
    fontSize: 12,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
});
