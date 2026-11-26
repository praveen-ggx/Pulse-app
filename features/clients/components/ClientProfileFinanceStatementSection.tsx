/**
 * Client profile — Finance / Statement tab.
 * Compact receivable aging + recent cash ledger.
 * Desktop: “Full statement” expands inline in this panel (no takeover page).
 * Mobile: opens the full-screen statement modal.
 * Aging cards toggle-filter open AR trips + related ledger rows.
 */
import Theme from "@/constants/Theme";
import {
  computePaymentAging,
  computePayableAging,
  filterLedgerByAgingBucket,
  listOpenPayableTrips,
  listOpenReceivableTrips,
  type AgingBucketKey,
} from "@/features/clients/components/analytics/clientAnalyticsUtils";
import { ClientProfileAgingBucketStrip } from "@/features/clients/components/ClientProfileAgingBucketStrip";
import {
  buildTripByIdMap,
  ledgerTripRouteCell,
} from "@/features/clients/components/clientProfileLedgerTrip.util";
import { ClientProfileFinanceStatementModal } from "@/features/clients/components/ClientProfileFinanceStatementModal";
import {
  getTransactionsByOrganizationAndContactId,
  type LedgerRow,
} from "@/features/finance/services/finance.service";
import { getTripOperationalDisplay } from "@/features/operations/display";
import { useCompleteTripsQuery } from "@/lib/queries/useTripsQuery";
import { STALE } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import {
  useRealtimeTransactionsInvalidation,
  useRealtimeTripsInvalidation,
} from "@/lib/queries/useRealtimeInvalidation";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useQuery } from "@tanstack/react-query";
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
  organizationId: string;
  /** Client or supplier contact id. */
  clientId: string;
  clientName: string;
  /** Receivable (client) vs payable (supplier) statement. Default client. */
  partyRole?: "client" | "supplier";
};

function formatInr(n: number): string {
  const abs = Math.abs(Math.round(n));
  const body = `₹${abs.toLocaleString("en-IN")}`;
  return n < 0 ? `-${body}` : body;
}

function txDay(row: LedgerRow): string {
  return (row.transaction_date || row.created_at || "").slice(0, 10);
}

function buildRunningBalanceRows(rows: LedgerRow[]): Array<LedgerRow & { balance: number }> {
  const chronological = [...rows].sort((a, b) => {
    const da = txDay(a);
    const db = txDay(b);
    if (da !== db) return da.localeCompare(db);
    return (a.created_at || "").localeCompare(b.created_at || "");
  });
  let bal = 0;
  const withBal = chronological.map((r) => {
    bal += Number(r.amount_in ?? 0) - Number(r.amount_out ?? 0);
    return { ...r, balance: bal };
  });
  return withBal.reverse();
}

const AGING_LABELS: Record<AgingBucketKey, string> = {
  bucket0_30: "0-30 days",
  bucket31_60: "31-60 days",
  bucket61_90: "61-90 days",
  bucket90Plus: "90+ days",
};

const DESKTOP_AGING_CARDS: Array<{
  key: AgingBucketKey;
  label: string;
  color: string;
}> = [
  { key: "bucket0_30", label: "0-30 days", color: Theme.positive },
  { key: "bucket31_60", label: "31-60 days", color: Theme.warning },
  { key: "bucket61_90", label: "61-90 days", color: Theme.chartSeries4 },
  { key: "bucket90Plus", label: "90+ days", color: Theme.destructive },
];

export function ClientProfileFinanceStatementSection({
  organizationId,
  clientId,
  clientName,
  partyRole = "client",
}: Props) {
  const isSupplier = partyRole === "supplier";
  const { width } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(0);
  const isCompact = (containerWidth > 0 ? containerWidth : width) < 560;
  /** Mobile full-screen modal only. Desktop expands the same panel layout. */
  const [mobileFullOpen, setMobileFullOpen] = useState(false);
  const [desktopExpanded, setDesktopExpanded] = useState(false);
  const [agingBucket, setAgingBucket] = useState<AgingBucketKey | null>(null);

  const openFullStatement = () => {
    if (isCompact) setMobileFullOpen(true);
    else setDesktopExpanded(true);
  };
  const showFullList = isCompact ? false : desktopExpanded;

  // Same realtime as Finance Hub / Compliance Settlement — ledger + trip flags
  // (amount_paid, verify, POD) refresh this statement without a manual reload.
  useRealtimeTripsInvalidation(organizationId || null);
  useRealtimeTransactionsInvalidation(organizationId || null);

  const txQ = useQuery({
    queryKey: queryKeys.transactions.byContact(organizationId, clientId),
    queryFn: async () => {
      const { transactions, error } = await getTransactionsByOrganizationAndContactId(
        organizationId,
        clientId,
      );
      if (error) throw error;
      return transactions;
    },
    staleTime: STALE.realtime,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const tripsQ = useCompleteTripsQuery(organizationId);

  const partyTrips = useMemo(
    () =>
      (tripsQ.data ?? []).filter((t) =>
        isSupplier ? t.supplier_id === clientId : t.client_id === clientId,
      ),
    [tripsQ.data, clientId, isSupplier],
  );
  const clientTrips = partyTrips;

  const txs = txQ.data ?? [];
  const tripById = useMemo(
    () => buildTripByIdMap(tripsQ.data ?? []),
    [tripsQ.data],
  );
  const aging = useMemo(
    () =>
      isSupplier
        ? computePayableAging(partyTrips, txs)
        : computePaymentAging(partyTrips, txs),
    [partyTrips, txs, isSupplier],
  );

  const openReceivables = useMemo(
    () =>
      isSupplier
        ? listOpenPayableTrips(partyTrips, txs, { bucket: agingBucket })
        : listOpenReceivableTrips(partyTrips, txs, { bucket: agingBucket }),
    [partyTrips, txs, agingBucket, isSupplier],
  );

  const agingTripCounts = useMemo(() => {
    const all = isSupplier
      ? listOpenPayableTrips(partyTrips, txs)
      : listOpenReceivableTrips(partyTrips, txs);
    const counts: Partial<Record<AgingBucketKey, number>> = {};
    for (const row of all) {
      counts[row.bucket] = (counts[row.bucket] ?? 0) + 1;
    }
    return counts;
  }, [partyTrips, txs, isSupplier]);

  const scopedTxs = useMemo(() => {
    if (!agingBucket) return txs;
    return filterLedgerByAgingBucket(txs, openReceivables);
  }, [agingBucket, txs, openReceivables]);

  const agingTitle = isSupplier ? "Payable aging" : "Receivable aging";
  const statementHint = isSupplier
    ? "Spend & cash ledger at partner level"
    : "Sales & cash ledger at client level";
  const openBalanceLabel = agingBucket
    ? isSupplier
      ? "Bucket AP"
      : "Bucket AR"
    : isSupplier
      ? "Open AP"
      : "Open AR";
  const openTripsTitle = isSupplier ? "Open payables" : "Open receivables";
  const openTripsEmpty = isSupplier
    ? "No open payables in this bucket."
    : "No open receivables in this bucket.";

  const ledgerRows = useMemo(
    () => buildRunningBalanceRows(scopedTxs),
    [scopedTxs],
  );
  const previewRows = useMemo(
    () => (showFullList ? ledgerRows : ledgerRows.slice(0, 5)),
    [ledgerRows, showFullList],
  );
  const openTripRows = useMemo(
    () => (showFullList ? openReceivables : openReceivables.slice(0, 6)),
    [openReceivables, showFullList],
  );

  const totalIn = useMemo(
    () => scopedTxs.reduce((s, r) => s + Number(r.amount_in ?? 0), 0),
    [scopedTxs],
  );
  const totalOut = useMemo(
    () => scopedTxs.reduce((s, r) => s + Number(r.amount_out ?? 0), 0),
    [scopedTxs],
  );

  const openArDisplay = agingBucket
    ? aging[agingBucket]
    : aging.outstanding;

  const loading = txQ.isLoading || tripsQ.isLoading;
  const agingBucketLabel = agingBucket ? AGING_LABELS[agingBucket] : null;
  const totalOutstanding = aging.outstanding;
  const overdueHeavy = aging.bucket61_90 + aging.bucket90Plus;
  const overdueShare =
    totalOutstanding > 0
      ? Math.round((overdueHeavy / totalOutstanding) * 100)
      : 0;
  const healthLabel =
    totalOutstanding <= 0
      ? "Clear"
      : overdueShare >= 40
        ? "At risk"
        : overdueShare >= 15
          ? "Watch"
          : "Healthy";
  const healthColor =
    healthLabel === "Clear" || healthLabel === "Healthy"
      ? Theme.positive
      : healthLabel === "Watch"
        ? Theme.accentGold
        : Theme.destructive;
  const allOpenCount = Object.values(agingTripCounts).reduce(
    (s, n) => s + (n ?? 0),
    0,
  );
  const netCash = totalIn - totalOut;

  return (
    <View
      style={styles.root}
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
    >
      <View style={styles.headingRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.heading, isCompact && styles.headingSm]}>
            Finance · Statement
          </Text>
          <Text style={[styles.hint, isCompact && styles.hintSm]} numberOfLines={1}>
            {clientName.trim() || (isSupplier ? "Partner" : "Client")} · {statementHint}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            if (isCompact) openFullStatement();
            else if (desktopExpanded) setDesktopExpanded(false);
            else openFullStatement();
          }}
          hitSlop={8}
          style={styles.openBtn}
          accessibilityRole="button"
          accessibilityLabel={
            desktopExpanded && !isCompact
              ? "Collapse statement"
              : "Open full statement"
          }
        >
          <Text style={[styles.openBtnText, isCompact && styles.openBtnTextSm]}>
            {desktopExpanded && !isCompact ? "Show less" : "Full statement"}
          </Text>
          <FontAwesome
            name={desktopExpanded && !isCompact ? "chevron-up" : "chevron-right"}
            size={9}
            color={Theme.buttonPrimaryText}
          />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={Theme.brandBlueInk} />
          <Text style={styles.loadingText}>Loading statement…</Text>
        </View>
      ) : (
        <>
          <View style={styles.heroCard}>
            <View style={styles.heroBlob} />
            <View style={styles.heroTop}>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text style={styles.heroEyebrow}>
                  {isSupplier ? "Open payables" : "Open receivables"}
                </Text>
                <Text style={styles.heroValue} numberOfLines={1}>
                  {formatInr(totalOutstanding)}
                </Text>
                <Text style={styles.heroMeta} numberOfLines={2}>
                  {allOpenCount} open trip{allOpenCount === 1 ? "" : "s"}
                  {overdueHeavy > 0
                    ? ` · ${formatInr(overdueHeavy)} past 60d (${overdueShare}%)`
                    : " · nothing past 60 days"}
                </Text>
              </View>
              <View
                style={[
                  styles.healthPill,
                  {
                    borderColor: `${healthColor}55`,
                    backgroundColor: `${healthColor}12`,
                  },
                ]}
              >
                <View style={[styles.healthDot, { backgroundColor: healthColor }]} />
                <Text style={[styles.healthText, { color: healthColor }]}>
                  {healthLabel}
                </Text>
              </View>
            </View>
            {totalOutstanding > 0 ? (
              <View style={styles.heroTrack}>
                {DESKTOP_AGING_CARDS.map((card) => {
                  const share =
                    totalOutstanding > 0
                      ? Math.max(
                          aging[card.key] > 0 ? 4 : 0,
                          Math.round((aging[card.key] / totalOutstanding) * 100),
                        )
                      : 0;
                  if (share <= 0) return null;
                  return (
                    <Pressable
                      key={card.key}
                      onPress={() =>
                        setAgingBucket((prev) =>
                          prev === card.key ? null : card.key,
                        )
                      }
                      style={[
                        styles.heroSeg,
                        {
                          flex: share,
                          backgroundColor: card.color,
                          opacity: agingBucket && agingBucket !== card.key ? 0.35 : 1,
                        },
                      ]}
                      accessibilityLabel={`${card.label} ${formatInr(aging[card.key])}`}
                    />
                  );
                })}
              </View>
            ) : null}
          </View>

          {agingBucket ? (
            <View style={styles.filterBar}>
              <View style={styles.filterBarHead}>
                <Text style={styles.filterBarTitle}>Cross-filter</Text>
                <Pressable
                  onPress={() => setAgingBucket(null)}
                  style={styles.clearPill}
                  hitSlop={6}
                >
                  <Text style={styles.clearPillText}>Clear</Text>
                  <FontAwesome name="times" size={9} color={Theme.textPrimaryDark} />
                </Pressable>
              </View>
              <Text style={styles.filterBarMeta}>
                {agingBucketLabel} · {openReceivables.length} trip
                {openReceivables.length === 1 ? "" : "s"} · {formatInr(openArDisplay)}{" "}
                {isSupplier ? "AP" : "AR"} · {scopedTxs.length} ledger rows
              </Text>
            </View>
          ) : (
            <Text style={styles.filterHint}>
              Tap an aging bucket to cross-filter open trips and related ledger
            </Text>
          )}

          {isCompact ? (
            <ClientProfileAgingBucketStrip
              aging={aging}
              selected={agingBucket}
              onChange={setAgingBucket}
              tripCounts={agingTripCounts}
              compact
              title={agingTitle}
            />
          ) : (
            <View style={styles.agingBlock}>
              <Text style={styles.subHead}>{agingTitle}</Text>
              <View style={styles.agingRow}>
                {DESKTOP_AGING_CARDS.map((card) => {
                  const active = agingBucket === card.key;
                  const amount = aging[card.key];
                  const trips = agingTripCounts[card.key] ?? 0;
                  const share =
                    totalOutstanding > 0
                      ? Math.round((amount / totalOutstanding) * 100)
                      : 0;
                  return (
                    <Pressable
                      key={card.key}
                      onPress={() =>
                        setAgingBucket((prev) =>
                          prev === card.key ? null : card.key,
                        )
                      }
                      style={[
                        styles.agingCard,
                        active && {
                          backgroundColor: `${card.color}14`,
                          borderColor: card.color,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={styles.agingCardTop}>
                        <Text style={styles.agingLabel}>{card.label}</Text>
                        {active ? (
                          <FontAwesome name="check-circle" size={12} color={card.color} />
                        ) : null}
                      </View>
                      <Text
                        style={[styles.agingValue, { color: card.color }]}
                        numberOfLines={1}
                      >
                        {formatInr(amount)}
                      </Text>
                      <Text style={styles.agingMeta}>
                        {trips} trip{trips === 1 ? "" : "s"}
                        {share > 0 ? ` · ${share}%` : ""}
                      </Text>
                      <View style={styles.shareTrack}>
                        <View
                          style={[
                            styles.shareFill,
                            {
                              width: `${Math.min(100, share)}%`,
                              backgroundColor: card.color,
                              opacity: amount > 0 ? 0.9 : 0.2,
                            },
                          ]}
                        />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          <View style={[styles.metricRow, isCompact && styles.metricRowCompact]}>
            {(
              [
                {
                  key: "in",
                  label: "Cash in",
                  value: formatInr(totalIn),
                  tone: Theme.positive,
                },
                {
                  key: "out",
                  label: "Cash out",
                  value: formatInr(totalOut),
                  tone: Theme.chartSeries4,
                },
                {
                  key: "net",
                  label: "Net cash",
                  value: formatInr(netCash),
                  tone: netCash >= 0 ? Theme.positive : Theme.destructive,
                },
                {
                  key: "open",
                  label: openBalanceLabel,
                  value: formatInr(openArDisplay),
                  tone: Theme.brandBlueInk,
                },
              ] as const
            ).map((kpi) => (
              <View
                key={kpi.key}
                style={[styles.metricChip, isCompact && styles.metricChipCompact]}
              >
                <Text style={[styles.metricLabel, isCompact && styles.metricLabelSm]}>
                  {kpi.label}
                </Text>
                <Text
                  style={[
                    styles.metricValue,
                    isCompact && styles.metricValueSm,
                    { color: kpi.tone },
                  ]}
                >
                  {kpi.value}
                </Text>
              </View>
            ))}
          </View>

          <View style={[styles.gridRow, isCompact && styles.gridStack]}>
            <View style={[styles.ledgerCard, isCompact ? styles.gridFull : styles.gridHalf]}>
              <View style={styles.ledgerHead}>
                <View style={styles.ledgerTitleRow}>
                  <View style={styles.ledgerIcon}>
                    <FontAwesome name="truck" size={11} color={Theme.brandBlueInk} />
                  </View>
                  <Text style={[styles.subHeadInline, isCompact && styles.subHeadSm]}>
                    {agingBucket
                      ? `${openTripsTitle} · ${agingBucketLabel}`
                      : openTripsTitle}
                  </Text>
                </View>
                <View style={styles.countPill}>
                  <Text style={[styles.ledgerMeta, isCompact && styles.ledgerMetaSm]}>
                    {openReceivables.length} trip
                    {openReceivables.length === 1 ? "" : "s"}
                  </Text>
                </View>
              </View>
              {openReceivables.length === 0 ? (
                <Text style={styles.empty}>{openTripsEmpty}</Text>
              ) : isCompact ? (
                openTripRows.map((row) => {
                  const trip = row.trip;
                  const tripLabel = getTripOperationalDisplay({
                    trip_operational_code: trip.trip_operational_code ?? null,
                    trip_code: trip.trip_code ?? null,
                    display_trip_id: trip.display_trip_id ?? null,
                    trip_number: trip.trip_number ?? null,
                  });
                  const pickup = (trip.pickup_area ?? "").trim();
                  const drop = (trip.drop_location ?? trip.drop_area ?? "").trim();
                  const route =
                    pickup && drop ? `${pickup} → ${drop}` : pickup || drop || "";
                  const date =
                    (trip.pickup_date || trip.created_at || "").slice(0, 10) || "—";
                  return (
                    <Pressable
                      key={trip.id}
                      onPress={openFullStatement}
                      style={styles.mobileRow}
                    >
                      <View style={styles.mobileRowTop}>
                        <Text style={styles.mobileTripId} numberOfLines={1}>
                          {tripLabel}
                        </Text>
                        <Text style={styles.mobileAmt}>
                          {formatInr(row.outstanding)}
                        </Text>
                      </View>
                      <Text style={styles.mobileMeta} numberOfLines={1}>
                        {date} · {row.daysOld}d
                        {route ? ` · ${route}` : ""}
                      </Text>
                    </Pressable>
                  );
                })
              ) : (
                <>
                  <View style={styles.tableHead}>
                    <Text style={[styles.th, styles.colDate]}>Date</Text>
                    <Text style={[styles.th, styles.colDesc]}>Trip / Route</Text>
                    <Text style={[styles.th, styles.colDays]}>Days</Text>
                    <Text style={[styles.th, styles.colBal]}>Outstanding</Text>
                  </View>
                  {openTripRows.map((row) => {
                    const trip = row.trip;
                    const tripLabel = getTripOperationalDisplay({
                      trip_operational_code: trip.trip_operational_code ?? null,
                      trip_code: trip.trip_code ?? null,
                      display_trip_id: trip.display_trip_id ?? null,
                      trip_number: trip.trip_number ?? null,
                    });
                    const pickup = (trip.pickup_area ?? "").trim();
                    const drop = (trip.drop_location ?? trip.drop_area ?? "").trim();
                    const route =
                      pickup && drop ? `${pickup} → ${drop}` : pickup || drop || "";
                    const date =
                      (trip.pickup_date || trip.created_at || "").slice(0, 10) || "—";
                    const bucketColor =
                      DESKTOP_AGING_CARDS.find((c) => c.key === row.bucket)?.color ??
                      Theme.textMuted;
                    return (
                      <Pressable
                        key={trip.id}
                        onPress={openFullStatement}
                        style={styles.tr}
                      >
                        <Text style={[styles.td, styles.colDate]} numberOfLines={1}>
                          {date}
                        </Text>
                        <View style={styles.colDesc}>
                          <Text style={styles.tripId} numberOfLines={1}>
                            {tripLabel}
                          </Text>
                          {route ? (
                            <Text style={styles.tripRoute} numberOfLines={1}>
                              {route}
                            </Text>
                          ) : null}
                        </View>
                        <View style={styles.colDaysWrap}>
                          <View
                            style={[
                              styles.daysPill,
                              { backgroundColor: `${bucketColor}18` },
                            ]}
                          >
                            <Text style={[styles.daysPillText, { color: bucketColor }]}>
                              {row.daysOld}d
                            </Text>
                          </View>
                        </View>
                        <Text
                          style={[styles.td, styles.colBal, styles.tdBal]}
                          numberOfLines={1}
                        >
                          {formatInr(row.outstanding)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </>
              )}
              {!showFullList && openReceivables.length > 6 ? (
                <Pressable onPress={openFullStatement} style={styles.moreRow}>
                  <Text style={styles.moreText}>
                    View all {openReceivables.length} open trips
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View style={[styles.ledgerCard, isCompact ? styles.gridFull : styles.gridHalf]}>
              <View style={styles.ledgerHead}>
                <View style={styles.ledgerTitleRow}>
                  <View style={styles.ledgerIcon}>
                    <FontAwesome name="book" size={11} color={Theme.brandBlueInk} />
                  </View>
                  <Text style={[styles.subHeadInline, isCompact && styles.subHeadSm]}>
                    {agingBucket ? "Related ledger" : "Cash ledger"}
                  </Text>
                </View>
                <View style={styles.countPill}>
                  <Text style={[styles.ledgerMeta, isCompact && styles.ledgerMetaSm]}>
                    {scopedTxs.length} entries
                  </Text>
                </View>
              </View>
              {previewRows.length === 0 ? (
                <Text style={styles.empty}>
                  {agingBucket
                    ? "No ledger entries linked to this aging bucket."
                    : isSupplier
                      ? "No ledger entries for this partner yet."
                      : "No ledger entries for this client yet."}
                </Text>
              ) : isCompact ? (
                previewRows.map((row) => {
                  const tripCell = ledgerTripRouteCell(row, tripById);
                  return (
                    <Pressable
                      key={row.id}
                      onPress={openFullStatement}
                      style={styles.mobileRow}
                    >
                      <View style={styles.mobileRowTop}>
                        <Text style={styles.mobileDate}>{txDay(row) || "—"}</Text>
                        <Text style={styles.mobileAmt}>{formatInr(row.balance)}</Text>
                      </View>
                      <Text style={styles.mobileDesc} numberOfLines={1}>
                        {row.description?.trim() || "—"}
                      </Text>
                      <Text style={styles.mobileMeta} numberOfLines={1}>
                        {tripCell
                          ? `${tripCell.tripIdLabel}${tripCell.routeLabel ? ` · ${tripCell.routeLabel}` : ""}`
                          : "No trip"}
                        {" · "}
                        In {Number(row.amount_in) > 0 ? formatInr(Number(row.amount_in)) : "—"}
                        {" · "}
                        Out {Number(row.amount_out) > 0 ? formatInr(Number(row.amount_out)) : "—"}
                      </Text>
                    </Pressable>
                  );
                })
              ) : (
                <View style={styles.tableFull}>
                  <View style={styles.tableHead}>
                    <Text style={[styles.th, styles.colDate]}>Date</Text>
                    <Text style={[styles.th, styles.colDesc]}>Description</Text>
                    <Text style={[styles.th, styles.colAmt]}>In</Text>
                    <Text style={[styles.th, styles.colAmt]}>Out</Text>
                    <Text style={[styles.th, styles.colBal]}>Balance</Text>
                  </View>
                  {previewRows.map((row) => (
                    <View key={row.id} style={styles.tr}>
                      <Text style={[styles.td, styles.colDate]} numberOfLines={1}>
                        {txDay(row) || "—"}
                      </Text>
                      <View style={styles.colDesc}>
                        <Text style={styles.tripId} numberOfLines={1}>
                          {row.description?.trim() || "—"}
                        </Text>
                        {(() => {
                          const tripCell = ledgerTripRouteCell(row, tripById);
                          if (!tripCell) return null;
                          return (
                            <Text style={styles.tripRoute} numberOfLines={1}>
                              {tripCell.tripIdLabel}
                              {tripCell.routeLabel ? ` · ${tripCell.routeLabel}` : ""}
                            </Text>
                          );
                        })()}
                      </View>
                      <Text style={[styles.td, styles.colAmt]} numberOfLines={1}>
                        {Number(row.amount_in) > 0
                          ? formatInr(Number(row.amount_in))
                          : "—"}
                      </Text>
                      <Text style={[styles.td, styles.colAmt]} numberOfLines={1}>
                        {Number(row.amount_out) > 0
                          ? formatInr(Number(row.amount_out))
                          : "—"}
                      </Text>
                      <Text
                        style={[styles.td, styles.colBal, styles.tdBal]}
                        numberOfLines={1}
                      >
                        {formatInr(row.balance)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
              {!showFullList && scopedTxs.length > previewRows.length ? (
                <Pressable onPress={openFullStatement} style={styles.moreRow}>
                  <Text style={styles.moreText}>
                    View all {scopedTxs.length} transactions
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </>
      )}

      {isCompact ? (
        <ClientProfileFinanceStatementModal
          visible={mobileFullOpen}
          onClose={() => setMobileFullOpen(false)}
          clientName={clientName}
          organizationId={organizationId}
          clientId={clientId}
          transactions={txs}
          aging={aging}
          tripById={tripById}
          clientTrips={clientTrips}
          initialAgingBucket={agingBucket}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: "100%", gap: 14 },
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  heading: {
    fontSize: 11,
    fontWeight: "800",
    color: Theme.brandBlueInk,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  headingSm: { fontSize: 10, letterSpacing: 0.5 },
  hint: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textMuted,
  },
  hintSm: { fontSize: 11 },
  openBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    minHeight: 36,
    borderRadius: Theme.buttonPrimaryRadius,
    backgroundColor: Theme.brandBlue,
    borderWidth: Theme.buttonPrimaryBorderWidth,
    borderColor: Theme.buttonPrimaryBorder,
  },
  openBtnText: {
    fontSize: 10,
    fontWeight: "800",
    color: Theme.buttonPrimaryText,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  openBtnTextSm: { fontSize: 10 },
  loadingWrap: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 28,
  },
  loadingText: { fontSize: 11, fontWeight: "600", color: Theme.textMuted },
  heroCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 12,
    overflow: "hidden",
  },
  heroBlob: {
    position: "absolute",
    top: -36,
    right: -28,
    width: 120,
    height: 120,
    borderBottomLeftRadius: 120,
    backgroundColor: Theme.brandBlueWash,
    opacity: 0.85,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    color: Theme.textRouteCard,
  },
  heroValue: {
    fontSize: 28,
    fontWeight: "900",
    color: Theme.brandBlueInk,
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.6,
  },
  heroMeta: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textSecondary,
  },
  healthPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  healthDot: { width: 7, height: 7, borderRadius: 4 },
  healthText: { fontSize: 11, fontWeight: "800" },
  heroTrack: {
    flexDirection: "row",
    height: 10,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: Theme.brandBlueMist,
    gap: 2,
  },
  heroSeg: { height: "100%", borderRadius: 999, minWidth: 6 },
  filterHint: { fontSize: 11, fontWeight: "600", color: Theme.textMuted },
  filterBar: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
    backgroundColor: Theme.brandBlueSoft,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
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
    color: Theme.brandBlueInk,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  filterBarMeta: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.brandBlueInk,
  },
  clearPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Theme.cardWhite,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
    minHeight: 28,
  },
  clearPillText: {
    fontSize: 10,
    fontWeight: "800",
    color: Theme.brandBlueInk,
  },
  agingBlock: { gap: 8 },
  subHead: {
    fontSize: 12,
    fontWeight: "800",
    color: Theme.brandBlueInk,
  },
  subHeadSm: { fontSize: 11 },
  subHeadInline: {
    fontSize: 13,
    fontWeight: "800",
    color: Theme.brandBlueInk,
    flex: 1,
    minWidth: 0,
  },
  agingRow: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
  },
  agingCard: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 120,
    backgroundColor: Theme.cardWhite,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 4,
  },
  agingCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  agingValue: {
    fontSize: 18,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  agingLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: Theme.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  agingMeta: {
    fontSize: 10,
    fontWeight: "600",
    color: Theme.textMuted,
  },
  shareTrack: {
    marginTop: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Theme.brandBlueMist,
    overflow: "hidden",
  },
  shareFill: { height: "100%", borderRadius: 2 },
  metricRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metricRowCompact: { gap: 8 },
  metricChip: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 72,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  metricChipCompact: {
    flexBasis: "47%",
    minWidth: 0,
    maxWidth: "48.5%",
  },
  metricLabel: {
    fontSize: 9,
    fontWeight: "800",
    color: Theme.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  metricLabelSm: { fontSize: 8 },
  metricValue: {
    marginTop: 4,
    fontSize: 15,
    fontWeight: "800",
    color: Theme.brandBlueInk,
    fontVariant: ["tabular-nums"],
  },
  metricValueSm: { fontSize: 13 },
  gridRow: { flexDirection: "row", gap: 12, alignItems: "stretch" },
  gridStack: { flexDirection: "column" },
  gridHalf: { flex: 1, minWidth: 0 },
  gridFull: { width: "100%" },
  ledgerCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
    backgroundColor: Theme.cardWhite,
    overflow: "hidden",
  },
  ledgerHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 8,
    backgroundColor: Theme.brandBlueMist,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.brandBlue,
  },
  ledgerTitleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  ledgerIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: Theme.brandBlueSoft,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: Theme.cardWhite,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
  },
  ledgerMeta: { fontSize: 10, fontWeight: "700", color: Theme.brandBlueInk },
  ledgerMetaSm: { fontSize: 9 },
  mobileRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.brandBlue,
    gap: 3,
  },
  mobileRowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  mobileTripId: {
    flex: 1,
    minWidth: 0,
    fontSize: 11,
    fontWeight: "700",
    color: Theme.brandBlueInk,
  },
  mobileDate: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.brandBlueInk,
  },
  mobileAmt: {
    fontSize: 12,
    fontWeight: "800",
    color: Theme.brandBlueInk,
    fontVariant: ["tabular-nums"],
  },
  mobileDesc: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.brandBlueInk,
  },
  mobileMeta: {
    fontSize: 10,
    fontWeight: "500",
    color: Theme.textMuted,
    lineHeight: 13,
  },
  tableFull: { width: "100%", alignSelf: "stretch" },
  tableHead: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.brandBlue,
    backgroundColor: Theme.brandBlueMist,
  },
  th: {
    fontSize: 9,
    fontWeight: "800",
    color: Theme.textRouteCard,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  tr: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.brandBlue,
    minHeight: 44,
  },
  td: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.brandBlueInk,
  },
  tdBal: { fontWeight: "800", fontVariant: ["tabular-nums"] },
  colDate: { width: 92, flexGrow: 0, flexShrink: 0 },
  colDesc: { flex: 1.4, minWidth: 0 },
  colDays: { width: 48, flexGrow: 0, flexShrink: 0, textAlign: "right" },
  colDaysWrap: {
    width: 56,
    flexGrow: 0,
    flexShrink: 0,
    alignItems: "flex-end",
  },
  daysPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  daysPillText: { fontSize: 10, fontWeight: "800" },
  colAmt: {
    width: 88,
    flexGrow: 0,
    flexShrink: 0,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  colBal: {
    width: 104,
    flexGrow: 0,
    flexShrink: 0,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  tripId: {
    fontSize: 12,
    fontWeight: "700",
    color: Theme.brandBlueInk,
  },
  tripRoute: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: "500",
    color: Theme.textMuted,
    lineHeight: 13,
  },
  empty: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textMuted,
    padding: 16,
  },
  moreRow: {
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: Theme.brandBlueSoft,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.brandBlue,
  },
  moreText: {
    fontSize: 11,
    fontWeight: "800",
    color: Theme.brandBlueInk,
  },
});
