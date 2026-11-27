import Theme from "@/constants/Theme";
import {
  formatSalesInr,
  formatSalesPeriodLabel,
  formatSalesPct,
  marginTone,
  type DailySalesClientRow,
  type DailySalesReportPayload,
  type DailySalesTotals,
} from "@/features/chat/utils/dailySalesReport.util";
import { Platform, StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";

function Col({
  width,
  align = "left",
  children,
  textStyle,
}: {
  width: number;
  align?: "left" | "right";
  children: string | number;
  textStyle: StyleProp<TextStyle>;
}) {
  return (
    <View style={[styles.col, { width }, align === "right" && styles.colRight]}>
      <Text numberOfLines={1} style={textStyle}>
        {children}
      </Text>
    </View>
  );
}

function TotalsRow({
  label,
  totals,
  emphasis,
}: {
  label: string;
  totals: DailySalesTotals;
  emphasis?: "region" | "grand";
}) {
  const tone = marginTone(totals.margin_pct);
  return (
    <View
      style={[
        styles.dataRow,
        emphasis === "region" && styles.regionTotalRow,
        emphasis === "grand" && styles.grandRow,
      ]}
    >
      <Col width={COL_NAME} textStyle={[styles.cellName, emphasis && styles.cellStrong]}>
        {label}
      </Col>
      <Col width={COL_TRIPS} align="right" textStyle={[styles.cellNum, emphasis && styles.cellStrong]}>
        {totals.trips}
      </Col>
      <Col width={COL_MONEY} align="right" textStyle={[styles.cellNum, emphasis && styles.cellStrong]}>
        {`₹${formatSalesInr(totals.revenue)}`}
      </Col>
      <Col width={COL_MONEY} align="right" textStyle={[styles.cellNum, emphasis && styles.cellStrong]}>
        {`₹${formatSalesInr(totals.cost)}`}
      </Col>
      <Col width={COL_MONEY} align="right" textStyle={[styles.cellNum, emphasis && styles.cellStrong]}>
        {`₹${formatSalesInr(totals.doc)}`}
      </Col>
      <Col width={COL_MONEY} align="right" textStyle={[styles.cellNum, emphasis && styles.cellStrong]}>
        {`₹${formatSalesInr(totals.margin)}`}
      </Col>
      <Col
        width={COL_PCT}
        align="right"
        textStyle={[
          styles.cellPct,
          tone === "up" && styles.pctUp,
          tone === "mid" && styles.pctMid,
          tone === "down" && styles.pctDown,
        ]}
      >
        {formatSalesPct(totals.margin_pct)}
      </Col>
    </View>
  );
}

function ClientRow({ row }: { row: DailySalesClientRow }) {
  const tone = marginTone(row.margin_pct);
  return (
    <View style={styles.dataRow}>
      <Col width={COL_NAME} textStyle={styles.cellName}>{row.client_name}</Col>
      <Col width={COL_TRIPS} align="right" textStyle={styles.cellNum}>{row.trips}</Col>
      <Col width={COL_MONEY} align="right" textStyle={styles.cellNum}>{`₹${formatSalesInr(row.revenue)}`}</Col>
      <Col width={COL_MONEY} align="right" textStyle={styles.cellNum}>{`₹${formatSalesInr(row.cost)}`}</Col>
      <Col width={COL_MONEY} align="right" textStyle={styles.cellNum}>{`₹${formatSalesInr(row.doc)}`}</Col>
      <Col width={COL_MONEY} align="right" textStyle={styles.cellNum}>{`₹${formatSalesInr(row.margin)}`}</Col>
      <Col
        width={COL_PCT}
        align="right"
        textStyle={[
          styles.cellPct,
          tone === "up" && styles.pctUp,
          tone === "mid" && styles.pctMid,
          tone === "down" && styles.pctDown,
        ]}
      >
        {formatSalesPct(row.margin_pct)}
      </Col>
    </View>
  );
}

function HeaderRow() {
  return (
    <View style={styles.headRow}>
      <Col width={COL_NAME} textStyle={styles.headCell}>Client</Col>
      <Col width={COL_TRIPS} align="right" textStyle={styles.headCell}>Trips</Col>
      <Col width={COL_MONEY} align="right" textStyle={styles.headCell}>Sales</Col>
      <Col width={COL_MONEY} align="right" textStyle={styles.headCell}>Cost</Col>
      <Col width={COL_MONEY} align="right" textStyle={styles.headCell}>Doc</Col>
      <Col width={COL_MONEY} align="right" textStyle={styles.headCell}>Margin</Col>
      <Col width={COL_PCT} align="right" textStyle={styles.headCell}>%</Col>
    </View>
  );
}

function formatReportDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso;
  const d = new Date(`${iso}T06:00:00+05:30`);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

function MobileMoney({
  row,
  name,
}: {
  row: DailySalesClientRow | DailySalesTotals;
  name?: string;
}) {
  const tone = marginTone(row.margin_pct);
  const title = name ?? ("client_name" in row ? row.client_name : "Total");
  return (
    <View style={styles.mobileCard}>
      <View style={styles.mobileTop}>
        <Text style={styles.mobileName} numberOfLines={1}>
          {title}
        </Text>
        <Text
          style={[
            styles.mobilePct,
            tone === "up" && styles.pctUp,
            tone === "mid" && styles.pctMid,
            tone === "down" && styles.pctDown,
          ]}
        >
          {formatSalesPct(row.margin_pct)}
        </Text>
      </View>
      <Text style={styles.mobileLine}>
        {row.trips} trips · ₹{formatSalesInr(row.revenue)}
      </Text>
      <Text style={styles.mobileMeta}>
        Cost ₹{formatSalesInr(row.cost)} · Doc ₹{formatSalesInr(row.doc)} · Margin ₹
        {formatSalesInr(row.margin)}
      </Text>
    </View>
  );
}

function SalesTable({
  report,
  grand,
  empty,
}: {
  report: DailySalesReportPayload;
  grand: DailySalesTotals;
  empty: boolean;
}) {
  return (
    <View
      style={[
        styles.tablePad,
        Platform.OS === "web" ? ({ overflowX: "auto" } as object) : null,
      ]}
    >
      <View style={styles.table}>
        {empty ? (
          <Text style={styles.emptyCopy}>
            No billed trips this month yet. As soon as a trip is booked or
            picked up, it lands here with client, hub region, and money.
          </Text>
        ) : (
          <>
            <Text style={styles.section}>
              Client sales {formatSalesPeriodLabel(report.month_start, report.through || report.report_date)}
            </Text>
            <HeaderRow />
            {(report.clients ?? []).map((row) => (
              <ClientRow key={row.client_name} row={row} />
            ))}
            <TotalsRow label="Total" totals={grand} emphasis="grand" />
            {(report.regions ?? []).length > 0 ? (
              <>
                <Text style={[styles.section, { marginTop: 14 }]}>By region</Text>
                <HeaderRow />
                {(report.regions ?? []).map((region) => (
                  <View key={region.name}>
                    <View style={styles.regionBar}>
                      <Text style={styles.regionName}>{region.name}</Text>
                    </View>
                    {(region.rows ?? []).map((row) => (
                      <ClientRow
                        key={`${region.name}-${row.client_name}`}
                        row={row}
                      />
                    ))}
                    <TotalsRow
                      label={`${region.name} total`}
                      totals={region.total}
                      emphasis="region"
                    />
                  </View>
                ))}
              </>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

export function DailySalesReportCard({
  report,
  embed,
  compact,
}: {
  report: DailySalesReportPayload;
  /** Hide the duplicate navy hero when nested inside an ops briefing sheet. */
  embed?: boolean;
  /** Stack each client so the report fits a phone without clipping columns. */
  compact?: boolean;
}) {
  const grand = report.grand ?? {
    trips: 0,
    revenue: 0,
    cost: 0,
    doc: 0,
    margin: 0,
    margin_pct: 0,
  };
  const today = report.today ?? grand;
  const empty = grand.trips === 0;

  return (
    <View style={[styles.card, embed && styles.cardEmbed]}>
      {embed ? null : (
        <View style={styles.hero}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.heroKicker}>Live sales</Text>
            <Text style={styles.heroTitle} numberOfLines={1}>
              {report.leader
                ? `${report.leader.name} leads`
                : `${report.month_label} MTD`}
            </Text>
          </View>
          <Text style={styles.heroDate} numberOfLines={1}>
            {formatReportDate(report.report_date)}
          </Text>
        </View>
      )}
      {embed ? null : (
        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Today</Text>
            <Text style={styles.kpiValue}>{today.trips}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>MTD</Text>
            <Text style={styles.kpiValue}>{grand.trips}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Revenue</Text>
            <Text style={styles.kpiValue}>₹{formatSalesInr(grand.revenue)}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Margin%</Text>
            <Text
              style={[
                styles.kpiValue,
                marginTone(grand.margin_pct) === "up" && styles.pctUp,
                marginTone(grand.margin_pct) === "down" && styles.pctDown,
                marginTone(grand.margin_pct) === "mid" && styles.pctMid,
              ]}
            >
              {formatSalesPct(grand.margin_pct)}
            </Text>
          </View>
        </View>
      )}
      {(report.regions ?? []).length > 0 ? (
        <View style={styles.regionChips}>
          {(report.regions ?? []).map((region) => (
            <View key={region.name} style={styles.regionChip}>
              <Text style={styles.regionChipName}>{region.name}</Text>
              <Text style={styles.regionChipVal}>
                {region.total.trips} · ₹{formatSalesInr(region.total.revenue)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {compact && empty ? (
        <Text style={styles.emptyCopy}>
          No billed trips this month yet. As soon as a trip is booked or
          picked up, it lands here with client, hub region, and money.
        </Text>
      ) : null}
      {compact && !empty ? (
        <View style={styles.mobileStack}>
          <Text style={styles.section}>
            Client sales {formatSalesPeriodLabel(report.month_start, report.through || report.report_date)}
          </Text>
          {(report.clients ?? []).map((row) => (
            <MobileMoney key={row.client_name} row={row} />
          ))}
          <MobileMoney name="Total" row={grand} />
          {(report.regions ?? []).map((region) => (
            <View key={region.name} style={styles.mobileRegion}>
              <Text style={styles.section}>{region.name}</Text>
              {(region.rows ?? []).map((row) => (
                <MobileMoney key={`${region.name}-${row.client_name}`} row={row} />
              ))}
              <MobileMoney name={`${region.name} total`} row={region.total} />
            </View>
          ))}
        </View>
      ) : null}
      {compact ? null : (
        <SalesTable report={report} grand={grand} empty={empty} />
      )}
      {report.note ? <Text style={styles.note}>{report.note}</Text> : null}
    </View>
  );
}

const COL_NAME = 156;
const COL_TRIPS = 56;
const COL_MONEY = 118;
const COL_PCT = 72;
const TABLE_W = COL_NAME + COL_TRIPS + COL_MONEY * 4 + COL_PCT;

const styles = StyleSheet.create({
  card: {
    marginTop: 4,
    marginBottom: 6,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    overflow: "hidden",
    backgroundColor: Theme.screenBackground,
    maxWidth: 860,
  },
  cardEmbed: {
    marginTop: 0,
    marginBottom: 0,
    borderWidth: 0,
    borderRadius: 0,
  },
  hero: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: Theme.analyticsHeroBg,
  },
  heroKicker: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: Theme.textOnPrimary,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: Theme.textOnPrimary,
    letterSpacing: -0.2,
    marginTop: 2,
  },
  heroDate: {
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textOnPrimary,
    marginBottom: 2,
  },
  kpiRow: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  kpi: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 10,
    gap: 3,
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
  regionChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingHorizontal: 10,
    paddingTop: 10,
  },
  regionChip: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Theme.brandBlueSoft,
    minWidth: 88,
  },
  regionChipName: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
    color: Theme.textPrimaryDark,
  },
  regionChipVal: {
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    fontVariant: ["tabular-nums"],
  },
  emptyCopy: {
    fontSize: 13,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    paddingVertical: 12,
    maxWidth: 420,
  },
  tablePad: {
    paddingVertical: 10,
    paddingHorizontal: 10,
    width: "100%",
    minWidth: 0,
  },
  table: {
    width: TABLE_W,
    minWidth: TABLE_W,
  },
  section: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: Theme.textPrimaryDark,
    marginBottom: 8,
    marginTop: 4,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Theme.analyticsHeroBg,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  headCell: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.textOnPrimary,
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  regionBar: {
    backgroundColor: Theme.brandBlueSoft,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginTop: 2,
  },
  regionName: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: Theme.textPrimaryDark,
  },
  dataRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  regionTotalRow: {
    backgroundColor: Theme.brandBlueSoft,
  },
  grandRow: {
    backgroundColor: Theme.warningMuted,
  },
  col: {
    flexGrow: 0,
    flexShrink: 0,
    overflow: "hidden",
    justifyContent: "center",
  },
  colRight: {
    alignItems: "flex-end",
  },
  cellName: {
    width: COL_NAME,
    flexShrink: 0,
    paddingRight: 10,
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
  },
  cellNum: {
    flexShrink: 0,
    textAlign: "right",
    fontSize: 13,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    color: Theme.textPrimaryDark,
  },
  cellTrips: {
    width: COL_TRIPS,
  },
  cellMoney: {
    width: COL_MONEY,
    paddingLeft: 8,
  },
  cellPct: {
    width: COL_PCT,
    flexShrink: 0,
    paddingLeft: 8,
    textAlign: "right",
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  cellStrong: {
    fontWeight: "700",
  },
  pctUp: { color: Theme.positive },
  pctMid: { color: Theme.warning },
  pctDown: { color: Theme.negative },
  mobileStack: {
    paddingHorizontal: 8,
    paddingBottom: 10,
    gap: 8,
  },
  mobileRegion: {
    gap: 8,
    marginTop: 6,
  },
  mobileCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3,
  },
  mobileTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  mobileName: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
  },
  mobilePct: {
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  mobileLine: {
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
  },
  mobileMeta: {
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textMutedDemo,
  },
  note: {
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 4,
  },
});
