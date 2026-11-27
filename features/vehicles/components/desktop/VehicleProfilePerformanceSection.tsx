/**
 * Vehicle profile — Performance tab.
 * Sales / expense / profit, monthly trend, expense mix, lane contribution with cross-filters.
 */
import Theme from "@/constants/Theme";
import { NetworkDesktopSalesDonut } from "@/features/network/components/desktop/NetworkDesktopSalesDonut";
import type { SalesSlice } from "@/features/network/utils/connectionSalesAnalytics.util";
import {
  computeExpenseCategories,
  computeKpiSummary,
  type MissionRow,
} from "@/features/vehicles/components/analytics/analyticsUtils";
import { formatINRChip } from "@/lib/format";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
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

type PerfFilters = {
  monthKey: string | null;
  lane: string | null;
  driverKey: string | null;
};

const EMPTY: PerfFilters = { monthKey: null, lane: null, driverKey: null };

function tripMonthKey(row: MissionRow): string | null {
  const raw = row.trip.pickup_date ?? row.trip.created_at;
  if (!raw) return null;
  return String(raw).slice(0, 7);
}

function tripLane(row: MissionRow): string {
  const pickup = (row.trip.pickup_area ?? "").trim();
  const drop = (row.trip.drop_location ?? "").trim();
  return pickup && drop ? `${pickup} → ${drop}` : pickup || drop || "Unspecified lane";
}

function tripDriverKey(row: MissionRow): string {
  return row.trip.driver_id ?? row.trip.driver_display_name ?? "__unassigned__";
}


function monthLabel(key: string): string {
  const [y, m] = key.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mi = Math.max(0, Math.min(11, Number(m) - 1));
  return `${months[mi]} '${String(y).slice(2)}`;
}

function buildMonthOptions(rows: MissionRow[], past = 5): string[] {
  const set = new Set<string>();
  for (const r of rows) {
    const k = tripMonthKey(r);
    if (k) set.add(k);
  }
  const now = new Date();
  for (let i = past; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return Array.from(set).sort();
}

function chipLabel(label: string, max = 28): string {
  const t = label.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, Math.max(1, max - 1))}…`;
}

export function VehicleProfilePerformanceSection({
  missionRows,
  loading = false,
  vehicleLabel,
}: Props) {
  const { width } = useWindowDimensions();
  const isCompact = width < 720;
  const thisMonthKey = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }, []);
  const [filters, setFilters] = useState<PerfFilters>(() => ({
    ...EMPTY,
    monthKey: thisMonthKey,
  }));

  const monthOptions = useMemo(() => buildMonthOptions(missionRows), [missionRows]);
  const selectedMonthKey = filters.monthKey ?? thisMonthKey;

  const filtered = useMemo(() => {
    return missionRows.filter((r) => {
      if (selectedMonthKey && tripMonthKey(r) !== selectedMonthKey) return false;
      if (filters.lane && tripLane(r) !== filters.lane) return false;
      if (filters.driverKey && tripDriverKey(r) !== filters.driverKey) return false;
      return true;
    });
  }, [missionRows, filters.lane, filters.driverKey, selectedMonthKey]);

  const monthScoped = useMemo(() => {
    return missionRows.filter((r) => tripMonthKey(r) === selectedMonthKey);
  }, [missionRows, selectedMonthKey]);

  const kpis = useMemo(() => computeKpiSummary(filtered, null), [filtered]);
  const trend = useMemo(() => {
    const keys = monthOptions.slice(-6);
    return keys.map((key) => {
      const slice = missionRows.filter((r) => tripMonthKey(r) === key);
      const revenue = slice.reduce((s, r) => s + r.sales, 0);
      const expense = slice.reduce((s, r) => s + r.expense, 0);
      return {
        monthKey: key,
        label: monthLabel(key).split(" ")[0] ?? key,
        revenue,
        expense,
      };
    });
  }, [missionRows, monthOptions]);
  const expenses = useMemo(() => computeExpenseCategories(filtered), [filtered]);

  const lanes = useMemo(() => {
    const map = new Map<string, { label: string; trips: number; sales: number; profit: number }>();
    for (const r of monthScoped) {
      if (filters.driverKey && tripDriverKey(r) !== filters.driverKey) continue;
      const label = tripLane(r);
      const cur = map.get(label) ?? { label, trips: 0, sales: 0, profit: 0 };
      cur.trips += 1;
      cur.sales += r.sales;
      cur.profit += r.profit;
      map.set(label, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.sales - a.sales).slice(0, 8);
  }, [monthScoped, filters.driverKey]);

  const laneSlices: SalesSlice[] = useMemo(() => {
    const colors = ["#0EA5E9", "#15803D", "#7239EA", "#FFC700", "#F1416C", "#F97316"];
    return lanes.map((l, i) => ({
      label: chipLabel(l.label, 28),
      value: Math.abs(l.sales),
      color: colors[i % colors.length],
      valueLabel: formatINRChip(l.sales),
    }));
  }, [lanes]);

  const expenseSlices: SalesSlice[] = useMemo(
    () =>
      expenses
        .filter((e) => e.amount > 0)
        .map((e) => ({
          label: e.label,
          value: e.amount,
          color: e.color,
          valueLabel: formatINRChip(e.amount),
        })),
    [expenses],
  );

  const maxTrend = Math.max(1, ...trend.map((p) => Math.max(p.revenue, p.expense)));
  const maxLane = Math.max(1, ...lanes.map((l) => l.sales));
  const filtersOn = filters.lane != null || filters.driverKey != null;

  const activePills = useMemo(() => {
    const pills: Array<{ key: keyof PerfFilters; kind: string; value: string }> = [];
    if (filters.lane) pills.push({ key: "lane", kind: "Lane", value: filters.lane });
    if (filters.driverKey) {
      const name =
        monthScoped.find((r) => tripDriverKey(r) === filters.driverKey)?.trip
          .driver_display_name ?? "Driver";
      pills.push({ key: "driverKey", kind: "Driver", value: name });
    }
    return pills;
  }, [filters, monthScoped]);

  if (loading) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator color={Theme.accentGold} />
        <Text style={styles.loadingText}>Loading vehicle performance…</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.headingBlock}>
        <Text style={styles.heading}>Vehicle Performance</Text>
        <Text style={styles.hint} numberOfLines={1}>
          {vehicleLabel} · Sales · Cost · Profit & contribution
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {monthOptions.map((key) => {
          const active = key === selectedMonthKey;
          return (
            <Pressable
              key={key}
              onPress={() => setFilters((f) => ({ ...f, monthKey: key }))}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {monthLabel(key)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {filtersOn ? (
        <View style={styles.filterBar}>
          <View style={styles.filterBarHead}>
            <Text style={styles.filterBarTitle}>Cross-filters</Text>
            <Pressable
              onPress={() => setFilters((f) => ({ ...f, lane: null, driverKey: null }))}
              style={styles.clearTiny}
              hitSlop={8}
            >
              <Text style={styles.clearTinyText}>Clear all</Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.activeFilterRow}
          >
            {activePills.map((pill) => (
              <Pressable
                key={pill.key}
                onPress={() => setFilters((f) => ({ ...f, [pill.key]: null }))}
                style={styles.activeFilterPill}
              >
                <Text style={styles.activeFilterKind}>{pill.kind}</Text>
                <Text style={styles.activeFilterValue} numberOfLines={1}>
                  {chipLabel(pill.value, isCompact ? 14 : 22)}
                </Text>
                <FontAwesome name="times" size={9} color={Theme.textPrimaryDark} />
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.filterBarMeta}>
            {filtered.length} trips · {formatINRChip(kpis.totalRevenue)} sales ·{" "}
            {formatINRChip(kpis.totalProfit)} P/L
          </Text>
        </View>
      ) : (
        <Text style={styles.filterHint}>
          Tap a lane or expense slice to cross-filter KPIs and contribution
        </Text>
      )}

      <View style={[styles.kpiRow, isCompact && styles.kpiRowCompact]}>
        {(
          [
            {
              key: "sales",
              label: "Sales",
              value: formatINRChip(kpis.totalRevenue),
              sub: `${filtered.length} trips`,
              tone: null as string | null,
            },
            {
              key: "cost",
              label: "Cost",
              value: formatINRChip(kpis.totalExpense),
              sub: `${kpis.utilizationPct}% util · 30d`,
              tone: null,
            },
            {
              key: "pnl",
              label: "Profit / Loss",
              value: formatINRChip(kpis.totalProfit),
              sub: `${kpis.netMargin.toFixed(1)}% margin`,
              tone: kpis.totalProfit >= 0 ? Theme.positive : Theme.destructive,
            },
            {
              key: "km",
              label: "Distance",
              value: `${Math.round(kpis.totalKm).toLocaleString("en-IN")} km`,
              sub: `${kpis.activeDays} active days`,
              tone: null,
            },
          ] as const
        ).map((kpi) => (
          <View key={kpi.key} style={[styles.kpiCard, isCompact && styles.kpiCardCompact]}>
            <View style={styles.kpiAccent} />
            <Text style={styles.kpiLabel}>{kpi.label}</Text>
            <Text style={[styles.kpiValue, kpi.tone ? { color: kpi.tone } : null]}>
              {kpi.value}
            </Text>
            <Text style={styles.kpiSub}>{kpi.sub}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Sale & cost trends</Text>
        <Text style={styles.cardSub}>Monthly billed revenue vs operating cost</Text>
        <View style={styles.trendRow}>
          {trend.map((pt) => {
            const revH = Math.max(4, Math.round((pt.revenue / maxTrend) * (isCompact ? 40 : 56)));
            const expH = Math.max(3, Math.round((pt.expense / maxTrend) * (isCompact ? 40 : 56)));
            const selected = pt.monthKey === selectedMonthKey;
            return (
              <Pressable
                key={pt.monthKey}
                style={styles.trendCol}
                onPress={() => setFilters((f) => ({ ...f, monthKey: pt.monthKey }))}
              >
                <View style={[styles.trendBarTrack, isCompact && styles.trendBarTrackSm]}>
                  <View
                    style={[
                      styles.trendBarFill,
                      {
                        height: revH,
                        backgroundColor: selected ? Theme.accentGold : Theme.chartSeries5,
                        opacity: 0.95,
                      },
                    ]}
                  />
                  <View
                    style={[
                      styles.trendBarFillOverlay,
                      {
                        height: expH,
                        backgroundColor: Theme.textMuted,
                        opacity: 0.35,
                      },
                    ]}
                  />
                </View>
                <Text
                  style={[styles.trendLabel, selected && styles.trendLabelActive]}
                  numberOfLines={1}
                >
                  {pt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.gridRow, isCompact && styles.gridRowStack]}>
        <View style={[styles.card, isCompact ? styles.gridCardFull : styles.gridCard]}>
          <Text style={styles.cardTitle}>Lane contribution</Text>
          <Text style={styles.cardSub}>Top lanes by sales · tap to filter</Text>
          <NetworkDesktopSalesDonut
            slices={laneSlices}
            compact={isCompact}
            activeLabel={filters.lane ? chipLabel(filters.lane, 28) : null}
            onSelectLabel={(label) => {
              if (!label) {
                setFilters((f) => ({ ...f, lane: null }));
                return;
              }
              const match = lanes.find((l) => chipLabel(l.label, 28) === label);
              if (match) {
                setFilters((f) => ({
                  ...f,
                  lane: f.lane === match.label ? null : match.label,
                }));
              }
            }}
            emptyMessage="No lane volume yet."
          />
          {lanes.slice(0, isCompact ? 4 : 5).map((lane) => (
            <Pressable
              key={lane.label}
              onPress={() =>
                setFilters((f) => ({
                  ...f,
                  lane: f.lane === lane.label ? null : lane.label,
                }))
              }
              style={[
                styles.laneRow,
                filters.lane === lane.label && styles.laneRowActive,
              ]}
            >
              <View style={styles.laneCopy}>
                <Text style={styles.laneLabel} numberOfLines={1}>
                  {chipLabel(lane.label, isCompact ? 32 : 48)}
                </Text>
                <Text style={styles.laneMeta}>
                  {lane.trips} trips · {formatINRChip(lane.sales)} · P/L{" "}
                  {formatINRChip(lane.profit)}
                </Text>
              </View>
              <View style={styles.laneBarTrack}>
                <View
                  style={[
                    styles.laneBarFill,
                    {
                      width: `${Math.round((lane.sales / maxLane) * 100)}%`,
                      backgroundColor:
                        filters.lane === lane.label
                          ? Theme.accentGold
                          : Theme.chartSeries5,
                    },
                  ]}
                />
              </View>
            </Pressable>
          ))}
        </View>

        <View style={[styles.card, isCompact ? styles.gridCardFull : styles.gridCard]}>
          <Text style={styles.cardTitle}>Cost mix</Text>
          <Text style={styles.cardSub}>Fuel · toll · supplier · other</Text>
          <NetworkDesktopSalesDonut
            slices={expenseSlices}
            compact={isCompact}
            emptyMessage="No operating costs in this window."
          />
          {expenses
            .filter((e) => e.amount > 0)
            .map((e) => (
              <View key={e.label} style={styles.laneRow}>
                <View style={[styles.opDot, { backgroundColor: e.color }]} />
                <View style={styles.laneCopy}>
                  <Text style={styles.laneLabel}>{e.label}</Text>
                  <Text style={styles.laneMeta}>
                    {formatINRChip(e.amount)} · {e.pct}%
                  </Text>
                </View>
              </View>
            ))}
        </View>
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
  chipRow: { gap: 8, alignItems: "center", paddingBottom: 2 },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    minHeight: 21,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    minHeight: 32,
    justifyContent: "center",
  },
  chipActive: {
    backgroundColor: Theme.accentGold,
    borderColor: Theme.accentGoldBorder,
  },
  chipText: { fontSize: 11, fontWeight: "700", color: Theme.textRouteCard },
  chipTextActive: { color: Theme.textPrimaryDark, fontWeight: "800" },
  filterHint: { fontSize: 11, fontWeight: "600", color: Theme.textMuted },
  filterBar: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.accentGoldBorder,
    backgroundColor: Theme.accentGoldMuted,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  filterBarHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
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
  activeFilterRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  activeFilterPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    maxWidth: 180,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Theme.accentGoldBorder,
    backgroundColor: Theme.cardWhite,
    minHeight: 28,
  },
  activeFilterKind: {
    fontSize: 8,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
    textTransform: "uppercase",
  },
  activeFilterValue: {
    fontSize: 10,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    maxWidth: 110,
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
  kpiCardCompact: {
    flexBasis: "47%",
    maxWidth: "48.5%",
  },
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
    width: "100%",
  },
  cardTitle: {
    fontSize: 8,
    fontWeight: "600",
    fontStyle: "italic",
    color: Theme.textMutedDemo,
    letterSpacing: 0.9,
    textTransform: "uppercase",
  },
  cardSub: {
    fontSize: 9,
    fontWeight: "400",
    fontStyle: "italic",
    color: Theme.textMutedDemo,
  },
  trendRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 4,
    minHeight: 64,
    paddingTop: 4,
  },
  trendCol: { flex: 1, alignItems: "center", gap: 4, minWidth: 0 },
  trendBarTrack: {
    width: "100%",
    height: 56,
    justifyContent: "flex-end",
    backgroundColor: Theme.screenBackground,
    borderRadius: 6,
    overflow: "hidden",
    position: "relative",
  },
  trendBarTrackSm: { height: 40 },
  trendBarFill: {
    width: "100%",
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  trendBarFillOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  trendLabel: {
    fontSize: 8,
    fontWeight: "600",
    color: Theme.textMuted,
    textAlign: "center",
  },
  trendLabelActive: { color: Theme.textPrimaryDark, fontWeight: "800" },
  gridRow: { flexDirection: "row", gap: 12, alignItems: "stretch" },
  gridRowStack: { flexDirection: "column" },
  gridCard: { flex: 1, minWidth: 0 },
  gridCardFull: { width: "100%" },
  laneRow: {
    gap: 4,
    marginTop: 4,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  laneRowActive: { backgroundColor: Theme.accentGoldMuted },
  laneCopy: { gap: 2, minWidth: 0 },
  laneLabel: { fontSize: 12, fontWeight: "700", color: Theme.textPrimaryDark },
  laneMeta: { fontSize: 10, fontWeight: "600", color: Theme.textMuted },
  laneBarTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Theme.screenBackground,
    overflow: "hidden",
  },
  laneBarFill: { height: "100%", borderRadius: 2 },
  opDot: { width: 8, height: 8, borderRadius: 4, marginTop: 4 },
});
