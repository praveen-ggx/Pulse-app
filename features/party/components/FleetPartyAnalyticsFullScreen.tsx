import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Suspense, lazy, useEffect, useMemo } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isPulseDesktop } from "@/components/analytics/pulse/pulseStyles";
import Layout from "@/constants/Layout";
import Theme from "@/constants/Theme";
import { useOrganization } from "@/contexts/OrganizationContext";
import { METRONIC } from "@/features/network/components/desktop/networkDesktopHub.styles";
import type { MissionRow } from "@/features/vehicles/components/analytics/analyticsUtils";
import type { TripRow } from "@/features/trips/services/trips.service";
import { formatINRChip } from "@/lib/format";
import {
  prefetchCompleteTripsList,
  prefetchTransactionsList,
  prefetchTripsList,
  useCompleteTripsQuery,
  useTransactionsQuery,
  useTripsQuery,
} from "@/lib/queries";

const ClientAnalyticsTab = lazy(() =>
  import("@/features/clients/components/analytics/ClientAnalyticsTab").then((m) => ({
    default: m.default,
  })),
);
const SupplierAnalyticsTab = lazy(() =>
  import("@/features/suppliers/components/analytics/SupplierAnalyticsTab").then((m) => ({
    default: m.default,
  })),
);
const DriverAnalyticsTab = lazy(() =>
  import("@/features/drivers/components/analytics/DriverAnalyticsTab").then((m) => ({
    default: m.default,
  })),
);
const VehicleAnalyticsTab = lazy(() =>
  import("@/features/vehicles/components/analytics/VehicleAnalyticsTab").then((m) => ({
    default: m.default,
  })),
);

export type FleetPartyKind = "customers" | "suppliers" | "drivers" | "vehicles";

const COPY: Record<FleetPartyKind, { eyebrow: string; title: string }> = {
  customers: { eyebrow: "CUSTOMER INTELLIGENCE", title: "All customers" },
  suppliers: { eyebrow: "SUPPLIER INTELLIGENCE", title: "All suppliers" },
  drivers: { eyebrow: "DRIVER INTELLIGENCE", title: "All drivers" },
  vehicles: { eyebrow: "VEHICLE INTELLIGENCE", title: "All vehicles" },
};

function warmAnalyticsChunk(kind: FleetPartyKind) {
  switch (kind) {
    case "customers":
      return import("@/features/clients/components/analytics/ClientAnalyticsTab");
    case "suppliers":
      return import("@/features/suppliers/components/analytics/SupplierAnalyticsTab");
    case "drivers":
      return import("@/features/drivers/components/analytics/DriverAnalyticsTab");
    case "vehicles":
      return import("@/features/vehicles/components/analytics/VehicleAnalyticsTab");
  }
}

/** Press-time warm: catalog + history + ledger + analytics chunk. */
export function prefetchPartyAnalytics(
  queryClient: ReturnType<typeof useQueryClient>,
  orgId: string,
  kind: FleetPartyKind,
) {
  void prefetchTripsList(queryClient, orgId);
  void prefetchCompleteTripsList(queryClient, orgId);
  void prefetchTransactionsList(queryClient, orgId);
  void warmAnalyticsChunk(kind);
}

function provisionalCards(kind: FleetPartyKind, trips: TripRow[]) {
  const sales = trips.reduce((s, t) => s + Math.max(0, Number(t.client_price) || 0), 0);
  const cost = trips.reduce((s, t) => s + Math.max(0, Number(t.supplier_rate) || 0), 0);
  const profit = sales - cost;
  const parties = new Set<string>();
  for (const t of trips) {
    if (kind === "customers" && t.client_id) parties.add(t.client_id);
    else if (kind === "suppliers" && t.supplier_id) parties.add(t.supplier_id);
    else if (kind === "drivers" && t.driver_id) parties.add(t.driver_id);
    else if (kind === "vehicles" && (t.vehicle_id || t.vehicle_display_number)) {
      parties.add(String(t.vehicle_id || t.vehicle_display_number));
    }
  }
  const partyLabel =
    kind === "customers"
      ? "Customers"
      : kind === "suppliers"
        ? "Suppliers"
        : kind === "drivers"
          ? "Drivers"
          : "Vehicles";
  const primaryLabel =
    kind === "suppliers" ? "Spend" : kind === "vehicles" ? "Sales" : "Sales";
  const primaryValue = kind === "suppliers" ? cost : sales;

  return [
    {
      key: "parties",
      label: partyLabel,
      value: String(parties.size),
      sub: `${trips.length} trips`,
      tone: null as string | null,
    },
    {
      key: "primary",
      label: primaryLabel,
      value: formatINRChip(primaryValue),
      sub: "from recent catalog",
      tone: null,
    },
    {
      key: "pnl",
      label: "Margin",
      value: formatINRChip(profit),
      sub:
        sales > 0
          ? `${((profit / sales) * 100).toFixed(1)}% of sales`
          : "awaiting sales",
      tone: profit >= 0 ? Theme.positive : Theme.destructive,
    },
    {
      key: "cost",
      label: kind === "suppliers" ? "Sales" : "Cost",
      value: formatINRChip(kind === "suppliers" ? sales : cost),
      sub: "provisional",
      tone: null,
    },
  ] as const;
}

/**
 * Progressive bootstrap for party intelligence:
 * 1) Shell + provisional KPI cards paint immediately from newest trip catalog.
 * 2) Analytics chunk + complete history + ledger warm in parallel.
 * 3) Full dashboard replaces the provisional strip when ready.
 * Never blank the body while Suspense loads the chunk.
 */
export function FleetPartyAnalyticsFullScreen({ kind }: { kind: FleetPartyKind }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const desktop = isPulseDesktop(width);
  const { currentOrganization } = useOrganization();
  const orgId = currentOrganization?.id ?? null;
  const queryClient = useQueryClient();
  const copy = COPY[kind];

  const bootstrapTripsQ = useTripsQuery(orgId, { urgent: true });
  const completeTripsQ = useCompleteTripsQuery(orgId, { urgent: true });
  const txQ = useTransactionsQuery(orgId);

  useEffect(() => {
    if (!orgId) return;
    void prefetchTripsList(queryClient, orgId);
    void prefetchCompleteTripsList(queryClient, orgId);
    void prefetchTransactionsList(queryClient, orgId);
    void warmAnalyticsChunk(kind);
  }, [orgId, kind, queryClient]);

  // Prefer complete history when ready; otherwise paint from newest catalog.
  const trips = completeTripsQ.data ?? bootstrapTripsQ.data ?? [];
  const transactions = txQ.data ?? [];
  const hasTripBootstrap = (bootstrapTripsQ.data?.length ?? 0) > 0 || trips.length > 0;
  const historyPending =
    !completeTripsQ.data &&
    (completeTripsQ.isPending || completeTripsQ.isFetching);
  const ledgerPending = txQ.isPending && !txQ.data;
  const provisional = !completeTripsQ.data && hasTripBootstrap;

  // Only block on the urgent newest catalog — never wait for complete history.
  const awaitingFirstPaint =
    trips.length === 0 &&
    (bootstrapTripsQ.isPending || !bootstrapTripsQ.isFetched);

  const missionRows: MissionRow[] = useMemo(
    () =>
      trips.map((trip) => {
        const sales = Number(trip.client_price ?? 0);
        const expense = Number(trip.supplier_rate ?? 0);
        return {
          trip,
          sales,
          expense,
          profit: sales - expense,
          margin: sales > 0 ? ((sales - expense) / sales) * 100 : 0,
          expenseLines: [],
        };
      }),
    [trips],
  );

  const cards = useMemo(() => provisionalCards(kind, trips), [kind, trips]);

  const statusHint = (() => {
    if (awaitingFirstPaint) return "Loading recent trips…";
    if (historyPending && hasTripBootstrap) return "Upgrading to full history…";
    if (ledgerPending && hasTripBootstrap) return "Loading collections…";
    if (provisional) return "Showing recent catalog · refining…";
    return null;
  })();

  return (
    <View
      style={[
        styles.wrap,
        desktop && styles.wrapDesktop,
        { paddingTop: insets.top },
      ]}
    >
      <View style={styles.header}>
        <Pressable
          style={styles.headerIconBtn}
          onPress={() => router.back()}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <FontAwesome name="chevron-left" size={18} color={Theme.textPrimaryDark} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerEyebrow}>{copy.eyebrow}</Text>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {copy.title}
          </Text>
        </View>
        <View style={[styles.headerIconBtn, styles.headerIconBtnActive]}>
          <FontAwesome name="line-chart" size={16} color={Theme.textPrimaryDark} />
        </View>
      </View>

      {statusHint ? (
        <View style={styles.bootstrapBanner} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={Theme.textPrimaryDark} />
          <Text style={styles.bootstrapBannerText}>{statusHint}</Text>
        </View>
      ) : null}

      <ScrollView
        style={[styles.scroll, desktop && styles.scrollDesktop]}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + (desktop ? 24 : Layout.screenPaddingHorizontal) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {awaitingFirstPaint ? (
          <AnalyticsBootstrapSkeleton
            desktop={desktop}
            label="Loading recent trips…"
            cards={cards}
          />
        ) : (
          <Suspense
            fallback={
              <AnalyticsBootstrapSkeleton
                desktop={desktop}
                label="Opening charts…"
                cards={cards}
              />
            }
          >
            {kind === "customers" ? (
              <ClientAnalyticsTab
                client={null}
                trips={trips}
                transactions={transactions}
                orgId={orgId}
                embedded
              />
            ) : null}
            {kind === "suppliers" ? (
              <SupplierAnalyticsTab
                supplier={null}
                trips={trips}
                transactions={transactions}
                orgId={orgId}
                embedded
              />
            ) : null}
            {kind === "drivers" ? (
              <DriverAnalyticsTab
                driver={null}
                trips={trips}
                driverTransactions={transactions}
                driverRequests={[]}
                driverOffer={null}
                driverRatings={[]}
                orgId={orgId}
              />
            ) : null}
            {kind === "vehicles" ? (
              <VehicleAnalyticsTab
                vehicle={null}
                missionRows={missionRows}
                vehicleTrips={trips}
                vehicleTransactions={transactions}
                orgId={orgId}
              />
            ) : null}
          </Suspense>
        )}
      </ScrollView>
    </View>
  );
}

function AnalyticsBootstrapSkeleton({
  desktop,
  label,
  cards,
}: {
  desktop: boolean;
  label?: string;
  cards?: ReadonlyArray<{
    key: string;
    label: string;
    value: string;
    sub: string;
    tone: string | null;
  }>;
}) {
  const showLiveCards = Boolean(cards && cards.length > 0 && cards.some((c) => c.value !== "0" && c.value !== "₹0"));
  return (
    <View style={[styles.skeletonRoot, desktop && styles.skeletonRootDesktop]}>
      {label ? (
        <View style={styles.skeletonHintRow}>
          <ActivityIndicator size="small" color={Theme.accentGold} />
          <Text style={styles.skeletonHint}>{label}</Text>
        </View>
      ) : null}
      {showLiveCards ? (
        <View style={styles.provisionalRow}>
          {cards!.map((kpi) => (
            <View key={kpi.key} style={styles.provisionalCard}>
              <View style={styles.provisionalAccent} />
              <Text style={styles.provisionalLabel}>{kpi.label}</Text>
              <Text
                style={[
                  styles.provisionalValue,
                  kpi.tone ? { color: kpi.tone } : null,
                ]}
                numberOfLines={1}
              >
                {kpi.value}
              </Text>
              <Text style={styles.provisionalSub} numberOfLines={1}>
                {kpi.sub}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.skeletonKpiRow}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.skeletonKpi}>
              <View style={styles.provisionalAccent} />
            </View>
          ))}
        </View>
      )}
      <View style={styles.skeletonChartRow}>
        <View style={[styles.skeletonChart, styles.skeletonChartWide]} />
        <View style={styles.skeletonChart} />
        <View style={styles.skeletonChart} />
      </View>
      <View style={styles.skeletonTable} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: Theme.screenBackground,
  },
  wrapDesktop: {
    backgroundColor: METRONIC.bodyBg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Layout.screenPaddingHorizontal,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.surfaceBorder,
    backgroundColor: Theme.cardWhite,
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 8,
  },
  headerEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    color: Theme.textMuted,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
    letterSpacing: -0.3,
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Theme.surfaceGray,
    alignItems: "center",
    justifyContent: "center",
  },
  headerIconBtnActive: {
    backgroundColor: Theme.accentGoldMuted,
    borderWidth: 1,
    borderColor: Theme.accentGoldBorder,
  },
  bootstrapBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: Layout.screenPaddingHorizontal,
    paddingVertical: 8,
    backgroundColor: Theme.accentGoldMuted,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.accentGoldBorder,
  },
  bootstrapBannerText: {
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
  },
  scroll: { flex: 1 },
  scrollDesktop: {
    backgroundColor: METRONIC.bodyBg,
  },
  scrollContent: {
    paddingHorizontal: 0,
    paddingTop: 0,
    flexGrow: 1,
  },
  provisionalWrap: {
    paddingHorizontal: Layout.screenPaddingHorizontal,
    paddingTop: 12,
    gap: 8,
  },
  provisionalWrapDesktop: {
    paddingHorizontal: 20,
  },
  provisionalTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: Theme.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  provisionalHint: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textSecondary,
    marginTop: -2,
  },
  provisionalRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  provisionalCard: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 140,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 12,
    overflow: "hidden",
    position: "relative",
  },
  provisionalAccent: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: Theme.accentGold,
  },
  provisionalLabel: {
    fontSize: 9,
    fontWeight: "800",
    color: Theme.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  provisionalValue: {
    marginTop: 4,
    fontSize: 18,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
    fontVariant: ["tabular-nums"],
  },
  provisionalSub: {
    marginTop: 3,
    fontSize: 10,
    fontWeight: "600",
    color: Theme.textMuted,
  },
  skeletonRoot: {
    padding: Layout.screenPaddingHorizontal,
    gap: 12,
  },
  skeletonRootDesktop: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  skeletonHintRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  skeletonHint: {
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textMuted,
  },
  skeletonKpiRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  skeletonKpi: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 140,
    height: 88,
    borderRadius: 16,
    backgroundColor: Theme.cardWhite,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
    overflow: "hidden",
  },
  skeletonChartRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  skeletonChart: {
    flexGrow: 1,
    flexBasis: "28%",
    minWidth: 160,
    height: 220,
    borderRadius: 16,
    backgroundColor: Theme.cardWhite,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
  },
  skeletonChartWide: {
    flexBasis: "38%",
    minWidth: 220,
  },
  skeletonTable: {
    height: 280,
    borderRadius: 16,
    backgroundColor: Theme.cardWhite,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
  },
});
