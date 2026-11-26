/**
 * Wallet Self / Receivables — offline accounting tips from Add trip.
 * Settlement ledger rows stay off this surface; tips never inflate Trips counts.
 */
import {
  driverBodySecondary,
  driverUIBold,
  driverUISemiBold,
} from '@/constants/DriverTypography';
import Theme from '@/constants/Theme';
import { phonePeMetaDate } from '@/features/driver/utils/driverGpayTransactions.util';
import {
  isSelfAccountingTrip,
  parseDcoPartyTagFromNotes,
} from '@/features/drivers/utils/dcoTripPartyTag.util';
import { tripReceivableBilled } from '@/features/drivers/utils/driverPartyReceivables.util';
import type { TripRow } from '@/features/trips/services/trips.service';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

function formatSectionLabel(dateStr: string): string {
  const d = new Date(dateStr);
  if (!Number.isFinite(d.getTime())) return 'Undated';
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (
    d.getDate() === today.getDate() &&
    d.getMonth() === today.getMonth() &&
    d.getFullYear() === today.getFullYear()
  ) {
    return 'Today';
  }
  if (
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function tripWhen(trip: TripRow): string {
  return (
    String(trip.completed_at ?? '').trim() ||
    String(trip.pickup_date ?? '').trim() ||
    String(trip.created_at ?? '').trim() ||
    ''
  );
}

function cleanPlace(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s*·\s*/g, ', ')
    .trim();
}

function partyLabel(trip: TripRow): string {
  const noted = parseDcoPartyTagFromNotes(trip.notes)?.name?.trim();
  if (noted) return noted;
  const client = String(trip.client_name ?? '').trim();
  return client || 'Untagged';
}

type Props = {
  trips: TripRow[];
  receivedByTripId?: Record<string, number>;
  tripNumberById?: Record<string, string>;
  colors: {
    text: string;
    textMuted: string;
    surface: string;
    border: string;
    emerald: string;
    emeraldMuted: string;
    borderSubtle?: string;
  };
  isDark: boolean;
  /** Opens the payment-only offline trip sheet (party · yield · route). */
  onAddTrip?: () => void;
  onEditTrip?: (trip: TripRow) => void;
  onDeleteTrip?: (trip: TripRow) => void | Promise<void>;
  onOpenTrip?: (tripId: string) => void;
};

export function DriverSelfLedgerPanel({
  trips,
  receivedByTripId = {},
  tripNumberById,
  colors,
  isDark,
  onAddTrip,
  onEditTrip,
  onDeleteTrip,
  onOpenTrip,
}: Props) {
  const selfTrips = useMemo(() => {
    return trips
      .filter((trip) => isSelfAccountingTrip(trip))
      .sort((a, b) => {
        const ta = new Date(tripWhen(a)).getTime();
        const tb = new Date(tripWhen(b)).getTime();
        return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
      });
  }, [trips]);

  const sections = useMemo(() => {
    const map = new Map<string, TripRow[]>();
    for (const trip of selfTrips) {
      const key = formatSectionLabel(tripWhen(trip) || new Date().toISOString());
      const list = map.get(key);
      if (list) list.push(trip);
      else map.set(key, [trip]);
    }
    return [...map.entries()].map(([label, rows]) => ({ label, rows }));
  }, [selfTrips]);

  const totals = useMemo(() => {
    let billed = 0;
    let received = 0;
    for (const trip of selfTrips) {
      billed += tripReceivableBilled(trip);
      received += Math.max(0, Math.round(Number(receivedByTripId[trip.id] ?? 0) || 0));
    }
    billed = Math.round(billed);
    received = Math.round(received);
    return { billed, received, due: Math.max(0, billed - received) };
  }, [receivedByTripId, selfTrips]);

  const hairline = isDark ? colors.borderSubtle ?? colors.border : Theme.borderLight;

  const header = (
    <View style={styles.titleRow}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.title, { color: colors.text }]}>Self trips</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          Offline accounting tips from Add trip — not in operational Trips count.
        </Text>
      </View>
      {onAddTrip ? (
        <TouchableOpacity
          onPress={onAddTrip}
          activeOpacity={0.88}
          accessibilityRole="button"
          accessibilityLabel="Add offline trip"
          style={[
            styles.addTripBtn,
            { backgroundColor: colors.emeraldMuted, borderColor: colors.emerald },
          ]}
        >
          <FontAwesome name="plus" size={11} color={colors.emerald} />
          <Text style={[styles.addTripBtnText, { color: colors.emerald }]}>Add trip</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  if (selfTrips.length === 0) {
    return (
      <View style={styles.wrap}>
        {header}
        <View
          style={[
            styles.emptyCard,
            {
              backgroundColor: colors.surface,
              borderColor: hairline,
            },
          ]}
        >
          <FontAwesome name="truck" size={22} color={colors.textMuted} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>No Self trips yet</Text>
          <Text style={[styles.emptyBody, { color: colors.textMuted }]}>
            Log a payment-only tip to open receivables against a party on your book.
          </Text>
          {onAddTrip ? (
            <TouchableOpacity
              onPress={onAddTrip}
              activeOpacity={0.9}
              accessibilityRole="button"
              accessibilityLabel="Log offline trip"
              style={[styles.emptyCta, { backgroundColor: colors.emerald }]}
            >
              <Text style={styles.emptyCtaText}>Log offline trip</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {header}

      <View
        style={[
          styles.summaryRow,
          {
            backgroundColor: colors.surface,
            borderColor: hairline,
          },
        ]}
      >
        <View style={styles.summaryCell}>
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Billed</Text>
          <Text style={[styles.summaryValue, { color: colors.text }]}>
            ₹{totals.billed.toLocaleString('en-IN')}
          </Text>
        </View>
        <View style={[styles.summaryDivider, { backgroundColor: hairline }]} />
        <View style={styles.summaryCell}>
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Received</Text>
          <Text style={[styles.summaryValue, { color: colors.emerald }]}>
            ₹{totals.received.toLocaleString('en-IN')}
          </Text>
        </View>
        <View style={[styles.summaryDivider, { backgroundColor: hairline }]} />
        <View style={styles.summaryCell}>
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Due</Text>
          <Text
            style={[
              styles.summaryValue,
              { color: totals.due > 0 ? Theme.negative : colors.emerald },
            ]}
          >
            ₹{totals.due.toLocaleString('en-IN')}
          </Text>
        </View>
      </View>

      {sections.map(({ label, rows }) => (
        <View key={label} style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>{label}</Text>
          <View
            style={[
              styles.group,
              {
                backgroundColor: colors.surface,
                borderColor: hairline,
              },
            ]}
          >
            {rows.map((trip, idx) => {
              const billed = tripReceivableBilled(trip);
              const received = Math.max(
                0,
                Math.round(Number(receivedByTripId[trip.id] ?? 0) || 0),
              );
              const due = Math.max(0, billed - received);
              const party = partyLabel(trip);
              const tripDisplay =
                tripNumberById?.[trip.id] ||
                String(trip.trip_number ?? '').trim() ||
                trip.id.slice(0, 8).toUpperCase();
              const from = cleanPlace(trip.pickup_area) || '—';
              const to = cleanPlace(trip.drop_location) || '—';
              const isLast = idx === rows.length - 1;
              const amountLabel =
                due > 0
                  ? `Due ₹${due.toLocaleString('en-IN')}`
                  : `+ ₹${received.toLocaleString('en-IN')}`;
              const amountColor =
                due > 0 ? Theme.negative : colors.emerald;

              const canManage = Boolean(onEditTrip || onDeleteTrip);

              return (
                <View
                  key={trip.id}
                  style={[
                    styles.row,
                    !isLast && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: hairline,
                    },
                  ]}
                >
                  <TouchableOpacity
                    activeOpacity={0.82}
                    accessibilityRole="button"
                    accessibilityLabel={`Self tip ${tripDisplay}, ${party}, ${amountLabel}`}
                    onPress={() =>
                      onEditTrip ? onEditTrip(trip) : onOpenTrip?.(trip.id)
                    }
                    disabled={!onEditTrip && !onOpenTrip}
                    style={styles.rowMain}
                  >
                    <View
                      style={[
                        styles.iconSq,
                        { backgroundColor: colors.emeraldMuted },
                      ]}
                    >
                      <FontAwesome name="truck" size={13} color={colors.emerald} />
                    </View>
                    <View style={styles.mid}>
                      <Text style={[styles.primary, { color: colors.text }]} numberOfLines={1}>
                        {party}
                      </Text>
                      <Text
                        style={[styles.secondary, { color: colors.textMuted }]}
                        numberOfLines={2}
                      >
                        {tripDisplay} · {from} → {to}
                      </Text>
                      <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
                        {phonePeMetaDate(tripWhen(trip))}
                        {` · Billed ₹${billed.toLocaleString('en-IN')}`}
                        {received > 0 ? ` · Recd ₹${received.toLocaleString('en-IN')}` : ''}
                      </Text>
                    </View>
                    <Text
                      style={[styles.amount, { color: amountColor }]}
                      numberOfLines={2}
                    >
                      {amountLabel}
                    </Text>
                  </TouchableOpacity>
                  {canManage ? (
                    <View style={styles.actions}>
                      {onEditTrip ? (
                        <TouchableOpacity
                          onPress={() => onEditTrip(trip)}
                          activeOpacity={0.85}
                          accessibilityRole="button"
                          accessibilityLabel={`Edit Self tip ${tripDisplay}`}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          style={[
                            styles.actionBtn,
                            {
                              backgroundColor: colors.emeraldMuted,
                              borderColor: colors.emerald,
                            },
                          ]}
                        >
                          <FontAwesome name="pencil" size={12} color={colors.emerald} />
                        </TouchableOpacity>
                      ) : null}
                      {onDeleteTrip ? (
                        <TouchableOpacity
                          onPress={() => void onDeleteTrip(trip)}
                          activeOpacity={0.85}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete Self tip ${tripDisplay}`}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          style={[
                            styles.actionBtn,
                            {
                              backgroundColor: Theme.negativeMuted,
                              borderColor: Theme.negative,
                            },
                          ]}
                        >
                          <FontAwesome name="trash-o" size={12} color={Theme.negative} />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  title: {
    ...driverUIBold,
    fontSize: 12,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  sub: {
    ...driverBodySecondary,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  addTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 32,
  },
  addTripBtnText: {
    ...driverUISemiBold,
    fontSize: 11,
    letterSpacing: 0.2,
  },
  emptyCta: {
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCtaText: {
    ...driverUIBold,
    fontSize: 13,
    color: Theme.buttonDarkText,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    marginTop: 2,
  },
  summaryCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
  },
  summaryDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
  },
  summaryLabel: {
    ...driverUISemiBold,
    fontSize: 9,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  summaryValue: {
    ...driverUIBold,
    fontSize: 13,
    letterSpacing: -0.2,
  },
  section: { gap: 6 },
  sectionLabel: {
    ...driverUISemiBold,
    fontSize: 10,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    paddingHorizontal: 2,
  },
  group: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 8,
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  iconSq: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mid: { flex: 1, minWidth: 0, gap: 2 },
  primary: {
    ...driverUIBold,
    fontSize: 12,
  },
  secondary: {
    ...driverBodySecondary,
    fontSize: 11,
    lineHeight: 14,
  },
  meta: {
    ...driverBodySecondary,
    fontSize: 10,
    marginTop: 1,
  },
  amount: {
    ...driverUIBold,
    fontSize: 11,
    letterSpacing: -0.2,
    maxWidth: 110,
    textAlign: 'right',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    paddingLeft: 42,
  },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyCard: {
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 28,
    paddingHorizontal: 18,
  },
  emptyTitle: {
    ...driverUIBold,
    fontSize: 13,
  },
  emptyBody: {
    ...driverBodySecondary,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 15,
  },
});
