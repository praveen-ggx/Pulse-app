/**
 * DCO Self — party-level receivables, same shape as Finance → Clients:
 * Marketplace (Exchange) + each shipper as a client receivable.
 */
import { EntityAvatar } from "@/components/EntityAvatar";
import {
  driverBodySecondary,
  driverUIBold,
  driverUISemiBold,
} from "@/constants/DriverTypography";
import { FinanceTxnTypography } from "@/constants/FinanceTxnTypography";
import Theme from "@/constants/Theme";
import {
  EMPTY_DRIVER_PARTY_AVATAR,
  resolveDriverPartyAvatarMap,
  type DriverPartyAvatarFields,
} from "@/features/drivers/utils/driverPartyAvatar.util";
import {
  type DriverPartyReceivable,
  summarizeDriverPartyReceivables,
} from "@/features/drivers/utils/driverPartyReceivables.util";
import type { TripRow } from "@/features/trips/services/trips.service";
import { ROUTES } from "@/lib/routes";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

type Colors = {
  text: string;
  textMuted: string;
  surface: string;
  border: string;
  emerald: string;
  borderSubtle?: string;
};

type Props = {
  rows: DriverPartyReceivable[];
  trips: TripRow[];
  receivedByTripId: Record<string, number>;
  isFleetDispatched: (trip: TripRow) => boolean;
  colors: Colors;
  isDark: boolean;
  /** Wallet callers may pass this; trip rollups match the 8081 Self view. */
  audience?: "dco" | "offline" | "indie";
  /** The parent already shows the outstanding and collection figures. */
  hideSummary?: boolean;
};

export function DriverSelfReceivablesPanel({
  rows,
  trips,
  receivedByTripId,
  isFleetDispatched,
  colors,
  isDark,
  audience: _audience = "dco",
  hideSummary = false,
}: Props) {
  void _audience;
  const router = useRouter();
  const pathname = usePathname();
  const summary = useMemo(() => summarizeDriverPartyReceivables(rows), [rows]);
  const hairline = isDark ? colors.borderSubtle ?? colors.border : Theme.borderLight;
  const [avatarByPartyId, setAvatarByPartyId] = useState<
    Record<string, DriverPartyAvatarFields>
  >({});

  useEffect(() => {
    let cancelled = false;
    if (rows.length === 0) {
      setAvatarByPartyId({});
      return;
    }
    void resolveDriverPartyAvatarMap(rows, trips, receivedByTripId, isFleetDispatched).then(
      (map) => {
        if (!cancelled) setAvatarByPartyId(map);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [rows, trips, receivedByTripId, isFleetDispatched]);

  return (
    <View style={styles.wrap}>
      {hideSummary ? null : (
        <>
      <Text style={[styles.title, { color: colors.text }]}>Receivables</Text>
      <Text style={[styles.sub, { color: colors.textMuted }]}>
        Marketplace Exchange and shipper (client) dues — same party view as Finance.
      </Text>

      <View style={styles.summaryRow}>
        <View
          style={[
            styles.summaryCard,
            { backgroundColor: colors.surface, borderColor: hairline },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            Total outstanding
          </Text>
          <Text
            style={[
              styles.summaryOutstanding,
              { color: summary.due > 0 ? Theme.negative : colors.emerald },
            ]}
          >
            {inr(summary.due)}
          </Text>
        </View>
        <View
          style={[
            styles.collectionCard,
            { backgroundColor: colors.surface, borderColor: hairline },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            Collection
          </Text>
          <Text style={[styles.collectionValue, { color: colors.emerald }]}>
            {summary.collectionPercent}%
          </Text>
          <Text style={[styles.collectionHint, { color: colors.textMuted }]}>
            {inr(summary.received)} of {inr(summary.billed)}
          </Text>
        </View>
      </View>
        </>
      )}

      {rows.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: colors.surface, borderColor: hairline },
          ]}
        >
          <FontAwesome name="inbox" size={20} color={colors.textMuted} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            No receivables yet
          </Text>
          <Text style={[styles.emptyBody, { color: colors.textMuted }]}>
            Marketplace awards and trips tagged to a Self party appear here with
            billed, received, and due.
          </Text>
        </View>
      ) : (
        <View
          style={[
            styles.table,
            { backgroundColor: colors.surface, borderColor: hairline },
          ]}
        >
          <View style={[styles.headerRow, { borderBottomColor: hairline }]}>
            <View style={styles.partyCol}>
              <Text style={[styles.headerCell, { color: colors.textMuted }]}>Party</Text>
            </View>
            <View style={styles.tripsCol}>
              <Text style={[styles.headerCell, styles.headerCenter, { color: colors.textMuted }]}>
                Trips
              </Text>
            </View>
            <View style={styles.amtCol}>
              <Text style={[styles.headerCell, styles.headerRight, { color: colors.textMuted }]}>
                Earnings
              </Text>
            </View>
          </View>
          {rows.map((row, idx) => {
            const unpaid = row.due > 0;
            const isLast = idx === rows.length - 1;
            const avatar = avatarByPartyId[row.id] ?? EMPTY_DRIVER_PARTY_AVATAR;
            return (
              <TouchableOpacity
                key={row.id}
                style={[
                  styles.row,
                  !isLast && {
                    borderBottomColor: hairline,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                  },
                ]}
                onPress={() => {
                  // Replace if already inside a receivable so back never lands
                  // on a stale/empty party screen under the new one.
                  const href = ROUTES.driverPartyReceivable(row.id, {
                    name: row.name,
                  });
                  if (String(pathname ?? "").includes("/receivable/")) {
                    router.replace(href as never);
                  } else {
                    router.push(href as never);
                  }
                }}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel={`${row.name}, ${row.trips} trips${row.selfTrips > 0 ? `, +${row.selfTrips} self` : ""}, ${inr(row.due)} outstanding`}
              >
                <View style={styles.partyCol}>
                  <EntityAvatar
                    name={row.name}
                    initialsColorSeed={row.id}
                    avatarUrl={avatar.avatarUrl}
                    avatarSeed={avatar.avatarSeed}
                    organizationImageUrl={avatar.organizationImageUrl}
                    organizationAvatarSeed={avatar.organizationAvatarSeed}
                    entityType={row.kind === "marketplace" ? "supplier" : "client"}
                    isIntegrated={
                      row.kind === "marketplace" ? true : avatar.isIntegrated
                    }
                    size={36}
                    showIntegrationBadge={false}
                  />
                  <View style={styles.partyMid}>
                    <Text
                      style={[styles.partyName, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {row.name}
                    </Text>
                    <Text
                      style={[styles.partySub, { color: colors.textMuted }]}
                      numberOfLines={1}
                    >
                      {row.subtitle}
                      {" · "}
                      Sales {inr(row.billed)}
                    </Text>
                  </View>
                </View>
                <View style={styles.tripsCol}>
                  <View style={styles.tripsPill}>
                    <Text style={[styles.tripsPillText, { color: colors.text }]}>
                      {row.trips}
                    </Text>
                  </View>
                  {row.selfTrips > 0 ? (
                    <Text style={styles.selfTripsHint} numberOfLines={1}>
                      +{row.selfTrips} self
                    </Text>
                  ) : null}
                </View>
                <View style={styles.amtCol}>
                  <Text
                    style={[
                      styles.dueValue,
                      { color: unpaid ? Theme.negative : colors.emerald },
                    ]}
                    numberOfLines={1}
                  >
                    {inr(row.due)}
                  </Text>
                  <Text
                    style={[styles.receivedLine, { color: colors.textMuted }]}
                    numberOfLines={1}
                  >
                    Received {inr(row.received)}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

    </View>
  );
}

export { MARKETPLACE_PARTY_ID } from "@/features/drivers/utils/driverPartyReceivables.util";

const styles = StyleSheet.create({
  // Restored: 249ace5ea removed these while the JSX still uses them.
  partyMid: { flex: 1, minWidth: 0, gap: 2 },
  partyName: {
    ...driverUIBold,
    fontSize: 13,
  },
  dueValue: {
    ...driverUIBold,
    fontSize: 13,
    letterSpacing: -0.2,
  },
  wrap: { gap: 10, marginBottom: 22 },
  title: {
    ...driverUIBold,
    fontSize: 12,
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  sub: {
    ...driverBodySecondary,
    fontSize: 11,
    lineHeight: 15,
    marginTop: -4,
  },
  summaryRow: {
    flexDirection: "row",
    gap: 10,
  },
  summaryCard: {
    flex: 1.2,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 72,
    justifyContent: "center",
  },
  collectionCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 72,
    justifyContent: "center",
  },
  summaryLabel: {
    ...driverUISemiBold,
    fontSize: 9,
    letterSpacing: 0.5,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  summaryOutstanding: {
    ...driverUIBold,
    fontSize: 20,
    letterSpacing: -0.4,
  },
  collectionValue: {
    ...driverUIBold,
    fontSize: 20,
    letterSpacing: -0.4,
  },
  collectionHint: {
    ...driverBodySecondary,
    fontSize: 10,
    marginTop: 2,
  },
  table: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  headerCell: {
    ...driverUISemiBold,
    fontSize: 9,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  headerCenter: { textAlign: "center", width: "100%" },
  headerRight: { textAlign: "right", width: "100%" },
  row: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 64,
  },
  partyCol: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    ...FinanceTxnTypography.partyTitle,
  },
  partySub: {
    ...FinanceTxnTypography.dateLine,
    marginTop: 2,
    ...driverBodySecondary,
    fontSize: 10,
    lineHeight: 13,
  },
  tripsCol: {
    width: 56,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    height: 22,
  },
  tripsPill: {
    minWidth: 32,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.surfaceGray,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  tripsPillText: {
    ...driverUIBold,
    fontSize: 11,
  },
  selfTripsHint: {
    ...driverUISemiBold,
    fontSize: 9,
    lineHeight: 11,
    letterSpacing: 0.15,
    color: Theme.driverEmerald,
  },
  amtCol: {
    width: 96,
    alignItems: "flex-end",
    justifyContent: "center",
    fontSize: 13,
    fontWeight: "600",
    fontStyle: "italic",
    letterSpacing: -0.2,
  },
  receivedLine: {
    ...driverBodySecondary,
    fontSize: 10,
  },
  emptyCard: {
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    ...driverUIBold,
    fontSize: 13,
  },
  emptyBody: {
    ...driverBodySecondary,
    fontSize: 11,
    textAlign: "center",
    lineHeight: 15,
  },
});
