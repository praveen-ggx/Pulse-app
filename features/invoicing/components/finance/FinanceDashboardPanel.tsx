/**
 * Finance overview from one server aggregate (invoice_finance_dashboard): headline
 * receivables, aging by bucket, money in by month, credit notes and refunds, and
 * bank reconciliation status. Nothing is summed on the client from raw rows.
 * Single-series bar lists in one brand hue; every value is also in the table.
 */
import Theme from "@/constants/Theme";
import {
  ActionButton,
  Chip,
  DataTable,
  QueryState,
  Row,
  useFinanceCompact,
  ui,
} from "@/features/invoicing/components/finance/FinanceUi";
import {
  fetchFinanceDashboard,
  financeBooksKeys,
  type FinanceDashboardMonth,
} from "@/features/invoicing/services/financeBooks.service";
import { exportFinanceCsv } from "@/features/invoicing/utils/financeDocumentOutput.util";
import { formatInr, toCsv } from "@/features/invoicing/utils/financeDocuments.util";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

function istToday(): string {
  const now = new Date();
  return new Date(now.getTime() + (330 + now.getTimezoneOffset()) * 60000).toISOString().slice(0, 10);
}

function monthsBack(today: string, months: number): string {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 - (months - 1), 1));
  return d.toISOString().slice(0, 10);
}

function monthLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
}

function pctShare(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return "";
  return ` (${((part / whole) * 100).toFixed(0)}%)`;
}

/** One labelled horizontal bar per row, scaled to the largest value. */
function BarList({
  rows,
  label,
  dense,
}: {
  rows: { key: string; label: string; value: number }[];
  label: string;
  dense?: boolean;
}) {
  const max = Math.max(0, ...rows.map((row) => row.value));
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return (
    <View accessibilityLabel={label} style={dense ? styles.barListDense : styles.barList}>
      {rows.map((row) => (
        <View
          key={row.key}
          style={[styles.barRow, dense && styles.barRowDense]}
          accessible
          accessibilityLabel={`${row.label}: ${formatInr(row.value)}`}
        >
          <Text style={[ui.td, styles.barLabel]} numberOfLines={1}>
            {row.label}
          </Text>
          <View style={styles.track}>
            {row.value > 0 && max > 0 ? (
              <View style={[styles.bar, { width: `${Math.max(1, (row.value / max) * 100)}%` }]} />
            ) : null}
          </View>
          <Text style={[ui.td, ui.num, styles.barValue]} numberOfLines={1}>
            {formatInr(row.value)}
            {pctShare(row.value, total)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function OverviewKpi({
  eyebrow,
  badge,
  value,
  danger,
}: {
  eyebrow: string;
  badge: string;
  value: string;
  danger?: boolean;
}) {
  return (
    <View style={[styles.kpi, danger && styles.kpiDanger]}>
      <View style={styles.kpiHead}>
        <Text style={styles.kpiEyebrow} numberOfLines={1}>
          {eyebrow}
        </Text>
        <View style={[styles.kpiPill, danger && styles.kpiPillDanger]}>
          <Text style={[styles.kpiPillText, danger && styles.kpiPillTextDanger]} numberOfLines={1}>
            {danger ? `• ${badge}` : badge}
          </Text>
        </View>
      </View>
      <Text style={[styles.kpiValue, danger && styles.kpiValueDanger]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

export function FinanceDashboardPanel({ orgId }: { orgId: string }) {
  const compact = useFinanceCompact();
  const [months, setMonths] = useState<6 | 12>(6);
  const [exporting, setExporting] = useState(false);
  const today = istToday();
  const from = monthsBack(today, months);
  const dashboard = useQuery({
    queryKey: financeBooksKeys.dashboard(orgId, from, today),
    queryFn: () => fetchFinanceDashboard(orgId, from, today),
    staleTime: 60_000,
  });
  const d = dashboard.data?.data ?? null;
  const failed = Boolean(dashboard.data?.error);
  const value = (n: number | undefined) => (failed || n === undefined ? "Unavailable" : formatInr(n));
  const overdue =
    d == null
      ? undefined
      : d.receivables.days1To30 + d.receivables.days31To60 + d.receivables.days61To90 + d.receivables.daysOver90;

  const monthColumns = [
    { key: "m", label: "Month", width: 90, render: (row: FinanceDashboardMonth) => monthLabel(row.month) },
    { key: "inv", label: "Invoiced", align: "right" as const, render: (row: FinanceDashboardMonth) => formatInr(row.invoiced) },
    { key: "bank", label: "Collected (bank)", align: "right" as const, render: (row: FinanceDashboardMonth) => formatInr(row.collectedBank) },
    { key: "tds", label: "TDS", width: 100, align: "right" as const, render: (row: FinanceDashboardMonth) => formatInr(row.collectedTds) },
    { key: "cn", label: "Credit notes", width: 120, align: "right" as const, render: (row: FinanceDashboardMonth) => formatInr(row.creditNotes) },
    { key: "rf", label: "Refunds", width: 110, align: "right" as const, render: (row: FinanceDashboardMonth) => formatInr(row.refunds) },
  ];

  const exportOverview = async () => {
    if (!d) return;
    setExporting(true);
    try {
      const csv = toCsv(
        ["Month", "Invoiced", "Collected (bank)", "TDS", "Credit notes", "Refunds"],
        d.months.map((row) => [
          monthLabel(row.month),
          row.invoiced,
          row.collectedBank,
          row.collectedTds,
          row.creditNotes,
          row.refunds,
        ]),
      );
      await exportFinanceCsv(csv, `finance-overview-${months}m.csv`);
    } catch (error) {
      Alert.alert("Export", error instanceof Error ? error.message : "Could not export overview.");
    }
    setExporting(false);
  };

  return (
    <View style={styles.block}>
      <View style={styles.overviewHead}>
        <View style={styles.overviewCopy}>
          <Text style={styles.overviewTitle} accessibilityRole="header">
            Overview
          </Text>
          <Text style={styles.overviewHint}>
            {d
              ? `Receivables as of ${d.asOf}. Money in by month for the period below.`
              : "Receivables today and money in by month."}
          </Text>
          <Row>
            <Chip label="Last 6 months" active={months === 6} onPress={() => setMonths(6)} />
            <Chip label="Last 12 months" active={months === 12} onPress={() => setMonths(12)} />
          </Row>
        </View>
        <ActionButton
          label="Export CSV"
          kind="secondary"
          busy={exporting}
          disabled={!d || failed}
          onPress={() => void exportOverview()}
        />
      </View>

      <QueryState
        loading={dashboard.isLoading}
        error={dashboard.data?.error}
        unavailable={dashboard.data?.unavailable}
        empty={false}
        emptyText=""
        onRetry={() => void dashboard.refetch()}
      />

      <View style={styles.kpiGrid}>
        <OverviewKpi eyebrow="Outstanding" badge="Outstanding" value={value(d?.receivables.outstanding)} />
        <OverviewKpi
          eyebrow="Overdue"
          badge="Overdue"
          value={value(overdue)}
          danger={Boolean(d && d.receivables.daysOver90 > 0)}
        />
        <OverviewKpi
          eyebrow="Credits"
          badge="Customer credit held"
          value={value(d ? d.unappliedReceipts + d.receivables.creditNoteCredit : undefined)}
        />
        <OverviewKpi
          eyebrow="Unmatched"
          badge="Unmatched bank credits"
          value={failed || !d ? "Unavailable" : `${d.bank.unmatchedCredits} · ${formatInr(d.bank.unmatchedAmount)}`}
        />
      </View>

      {d ? (
        <>
          <View style={[styles.analyticsRow, compact && styles.analyticsStack]}>
            <View style={[styles.panel, styles.panelGrow]}>
              <View style={styles.panelHead}>
                <Text style={styles.panelTitle}>Outstanding by age past due</Text>
                <Text style={styles.panelMeta} numberOfLines={2}>
                  {`${d.receivables.openInvoices} open invoices across ${d.receivables.customersOwing} customers.`}
                </Text>
              </View>
              <BarList
                label="Outstanding by age past due"
                rows={[
                  { key: "c", label: "Not yet due", value: d.receivables.current },
                  { key: "1", label: "1–30 days", value: d.receivables.days1To30 },
                  { key: "2", label: "31–60 days", value: d.receivables.days31To60 },
                  { key: "3", label: "61–90 days", value: d.receivables.days61To90 },
                  { key: "4", label: "Over 90 days", value: d.receivables.daysOver90 },
                ]}
              />
              {d.bank.matchedToReversed > 0 ? (
                <Text style={styles.panelFoot}>
                  {`${d.bank.matchedToReversed} bank lines are matched to reversed receipts — review them in Reconciliation.`}
                </Text>
              ) : null}
            </View>

            <View style={[styles.panel, styles.panelGrow]}>
              <Text style={styles.panelTitle}>Collected in bank by month</Text>
              <BarList
                dense
                label="Collected in bank by month"
                rows={d.months.map((row) => ({
                  key: row.month,
                  label: monthLabel(row.month),
                  value: row.collectedBank,
                }))}
              />
            </View>
          </View>

          <View style={styles.panel}>
            <Text style={styles.panelTitle}>By month</Text>
            <DataTable columns={monthColumns} rows={d.months} rowKey={(row) => row.month} />
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { width: "100%", gap: 16 },
  overviewHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    width: "100%",
  },
  overviewCopy: { flex: 1, minWidth: 220, gap: 8 },
  overviewTitle: { fontSize: 15, fontWeight: "600", color: Theme.textPrimaryDark },
  overviewHint: { fontSize: 12, fontWeight: "400", color: Theme.textMuted, lineHeight: 17 },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    width: "100%",
  },
  kpi: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 160,
    minWidth: 0,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    backgroundColor: Theme.cardWhite,
    gap: 8,
  },
  kpiDanger: {
    borderColor: Theme.scoreCriticalBg,
    backgroundColor: Theme.cardWhite,
  },
  kpiHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minWidth: 0,
  },
  kpiEyebrow: { flex: 1, minWidth: 0, fontSize: 11, fontWeight: "600", color: Theme.textSecondary },
  kpiPill: {
    flexShrink: 1,
    maxWidth: "58%",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: Theme.surfaceGray,
  },
  kpiPillDanger: { backgroundColor: Theme.scoreCriticalBg },
  kpiPillText: { fontSize: 10, fontWeight: "500", color: Theme.textSecondary },
  kpiPillTextDanger: { color: Theme.complianceStageDocsFg },
  kpiValue: {
    fontSize: 18,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    fontVariant: ["tabular-nums"],
  },
  kpiValueDanger: { color: Theme.complianceStageDocsFg },
  analyticsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "stretch",
    gap: 12,
    width: "100%",
  },
  analyticsStack: { flexDirection: "column" },
  panel: {
    width: "100%",
    minWidth: 0,
    padding: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    backgroundColor: Theme.cardWhite,
    gap: 10,
  },
  panelGrow: { flexGrow: 1, flexShrink: 1, flexBasis: 280 },
  panelHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  panelTitle: { fontSize: 13, fontWeight: "600", color: Theme.textPrimaryDark, flexShrink: 1, minWidth: 0 },
  panelMeta: { flex: 1, minWidth: 140, fontSize: 11, fontWeight: "400", color: Theme.textMuted, textAlign: "right" },
  panelFoot: { fontSize: 11, fontWeight: "400", color: Theme.textMuted, lineHeight: 16 },
  barList: { gap: 10 },
  barListDense: { gap: 6 },
  barRow: { flexDirection: "row", alignItems: "center", minHeight: 28, gap: 8, minWidth: 0 },
  barRowDense: { minHeight: 24, paddingVertical: 2 },
  barLabel: { width: 104, fontSize: 11, fontWeight: "500", color: Theme.textSecondary },
  track: {
    flex: 1,
    minWidth: 0,
    height: 10,
    borderRadius: 999,
    backgroundColor: Theme.surfaceGray,
    overflow: "hidden",
  },
  bar: { height: 10, borderRadius: 999, backgroundColor: Theme.primary },
  barValue: { width: 132, fontSize: 11, fontWeight: "600", color: Theme.textPrimaryDark },
});
