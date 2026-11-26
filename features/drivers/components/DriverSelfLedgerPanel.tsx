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
import { hasMemoBill } from '@/features/drivers/utils/driverMemoBill.util';
import {
  normalizePartyNameKey,
  tripReceivableBilled,
} from '@/features/drivers/utils/driverPartyReceivables.util';
import type { TripRow } from '@/features/trips/services/trips.service';
import { LinearGradient } from 'expo-linear-gradient';
import {
  FileText,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Truck,
} from 'lucide-react-native';
import { useMemo } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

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

function shortPlace(raw: string | null | undefined): string {
  const cleaned = cleanPlace(raw);
  if (!cleaned) return '—';
  const first = cleaned.split(',')[0]?.trim();
  return first || cleaned;
}

function partyLabel(trip: TripRow): string {
  const noted = parseDcoPartyTagFromNotes(trip.notes)?.name?.trim();
  if (noted) return noted;
  const client = String(trip.client_name ?? '').trim();
  return client || 'Untagged';
}

function partyInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

type PartyGroup = {
  key: string;
  name: string;
  rows: TripRow[];
  billed: number;
  received: number;
  due: number;
};

type DaySection = {
  label: string;
  parties: PartyGroup[];
};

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
  /** Create / view / edit transport memo for a Self tip. */
  onMemoTrip?: (trip: TripRow) => void;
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
  onMemoTrip,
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

  const sections = useMemo((): DaySection[] => {
    const byDay = new Map<string, TripRow[]>();
    for (const trip of selfTrips) {
      const key = formatSectionLabel(tripWhen(trip) || new Date().toISOString());
      const list = byDay.get(key);
      if (list) list.push(trip);
      else byDay.set(key, [trip]);
    }

    return [...byDay.entries()].map(([label, dayRows]) => {
      const byParty = new Map<string, PartyGroup>();
      for (const trip of dayRows) {
        const name = partyLabel(trip);
        const key = normalizePartyNameKey(name) || trip.id;
        const billed = tripReceivableBilled(trip);
        const received = Math.max(
          0,
          Math.round(Number(receivedByTripId[trip.id] ?? 0) || 0),
        );
        const due = Math.max(0, billed - received);
        const prev = byParty.get(key);
        if (prev) {
          prev.rows.push(trip);
          prev.billed += billed;
          prev.received += received;
          prev.due += due;
          if (name.length > prev.name.length) prev.name = name;
        } else {
          byParty.set(key, {
            key,
            name,
            rows: [trip],
            billed,
            received,
            due,
          });
        }
      }
      const parties = [...byParty.values()].sort(
        (a, b) => b.due - a.due || b.billed - a.billed || a.name.localeCompare(b.name),
      );
      return { label, parties };
    });
  }, [receivedByTripId, selfTrips]);

  const totals = useMemo(() => {
    let billed = 0;
    let received = 0;
    for (const trip of selfTrips) {
      billed += tripReceivableBilled(trip);
      received += Math.max(0, Math.round(Number(receivedByTripId[trip.id] ?? 0) || 0));
    }
    billed = Math.round(billed);
    received = Math.round(received);
    return {
      billed,
      received,
      due: Math.max(0, billed - received),
      count: selfTrips.length,
      parties: new Set(selfTrips.map((t) => normalizePartyNameKey(partyLabel(t)))).size,
    };
  }, [receivedByTripId, selfTrips]);

  const hairline = isDark ? colors.borderSubtle ?? colors.border : Theme.borderLight;
  const canManage = Boolean(onEditTrip || onDeleteTrip || onMemoTrip);
  const collectedPct =
    totals.billed > 0 ? Math.round((totals.received / totals.billed) * 100) : 0;

  const header = (
    <View style={styles.titleRow}>
      <View style={styles.titleCopy}>
        <View style={styles.titleBadgeRow}>
          <View
            style={[
              styles.titleBadge,
              {
                backgroundColor: colors.emeraldMuted,
                borderColor: Theme.driverEmeraldBorderSoft,
              },
            ]}
          >
            <Sparkles size={10} color={colors.emerald} strokeWidth={2.6} />
            <Text style={[styles.titleBadgeText, { color: colors.emerald }]}>Self book</Text>
          </View>
        </View>
        <Text style={[styles.title, { color: colors.text }]}>Self trips</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          Payment-only tips from Add trip — never counted in Trips.
        </Text>
      </View>
      {onAddTrip ? (
        <TouchableOpacity
          onPress={onAddTrip}
          activeOpacity={0.88}
          accessibilityRole="button"
          accessibilityLabel="Add offline trip"
          style={[styles.addTripBtn, { backgroundColor: colors.emerald }]}
        >
          <Plus size={14} color={Theme.buttonDarkText} strokeWidth={2.6} />
          <Text style={styles.addTripBtnText}>Add</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  if (selfTrips.length === 0) {
    return (
      <View style={styles.wrap}>
        {header}
        <LinearGradient
          colors={
            isDark
              ? [Theme.driverEmeraldDark, '#064e3b']
              : [Theme.accentBrownWash, '#FFFFFF']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.emptyCard,
            {
              borderColor: isDark ? colors.border : Theme.accentBrownBorder,
            },
          ]}
        >
          <View
            style={[
              styles.emptyIcon,
              { backgroundColor: colors.emeraldMuted },
            ]}
          >
            <Truck size={22} color={colors.emerald} strokeWidth={2.2} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Log your first Self tip
          </Text>
          <Text style={[styles.emptyBody, { color: colors.textMuted }]}>
            Tag a party, set yield, and open a receivable — without touching
            operational Trips.
          </Text>
          {onAddTrip ? (
            <TouchableOpacity
              onPress={onAddTrip}
              activeOpacity={0.9}
              accessibilityRole="button"
              accessibilityLabel="Log offline trip"
              style={[styles.emptyCta, { backgroundColor: colors.emerald }]}
            >
              <Plus size={14} color={Theme.buttonDarkText} strokeWidth={2.6} />
              <Text style={styles.emptyCtaText}>Log offline trip</Text>
            </TouchableOpacity>
          ) : null}
        </LinearGradient>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {header}

      <LinearGradient
        colors={
          isDark
            ? [Theme.driverEmeraldDark, '#064e3b']
            : [Theme.driverEmeraldDark, Theme.driverEmerald]
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <View style={styles.heroGlow} />
        <View style={styles.heroTop}>
          <View>
            <Text style={styles.heroEyebrow}>Outstanding</Text>
            <Text style={styles.heroDue}>{inr(totals.due)}</Text>
          </View>
          <View style={styles.heroPills}>
            <View style={styles.heroPill}>
              <Text style={styles.heroPillText}>
                {totals.count} tip{totals.count === 1 ? '' : 's'}
              </Text>
            </View>
            <View style={styles.heroPill}>
              <Text style={styles.heroPillText}>
                {totals.parties} part{totals.parties === 1 ? 'y' : 'ies'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.heroTrack}>
          <View
            style={[
              styles.heroTrackFill,
              { width: `${Math.max(4, Math.min(100, collectedPct))}%` },
            ]}
          />
        </View>
        <Text style={styles.heroTrackLabel}>
          {collectedPct}% collected · Billed {inr(totals.billed)}
        </Text>

        <View style={styles.heroStats}>
          <View style={styles.heroStat}>
            <Text style={styles.heroStatLabel}>Billed</Text>
            <Text style={styles.heroStatValue}>{inr(totals.billed)}</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStat}>
            <Text style={styles.heroStatLabel}>Received</Text>
            <Text style={[styles.heroStatValue, styles.heroStatReceived]}>
              {inr(totals.received)}
            </Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStat}>
            <Text style={styles.heroStatLabel}>Due</Text>
            <Text style={[styles.heroStatValue, styles.heroStatDue]}>
              {inr(totals.due)}
            </Text>
          </View>
        </View>
      </LinearGradient>

      {sections.map(({ label, parties }) => (
        <View key={label} style={styles.section}>
          <View style={styles.sectionHead}>
            <View style={[styles.sectionDot, { backgroundColor: colors.emerald }]} />
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              {label}
            </Text>
            <View style={[styles.sectionRule, { backgroundColor: hairline }]} />
          </View>

          {parties.map((party) => (
            <View
              key={`${label}:${party.key}`}
              style={[
                styles.group,
                {
                  backgroundColor: colors.surface,
                  borderColor: hairline,
                },
              ]}
            >
              <View
                style={[
                  styles.partyHeader,
                  {
                    backgroundColor: isDark
                      ? colors.emeraldMuted
                      : Theme.accentBrownWash,
                    borderBottomColor: hairline,
                  },
                ]}
              >
                <View
                  style={[
                    styles.partyAvatar,
                    { backgroundColor: colors.emerald },
                  ]}
                >
                  <Text style={styles.partyAvatarText}>
                    {partyInitials(party.name)}
                  </Text>
                </View>
                <View style={styles.partyHeaderMid}>
                  <Text
                    style={[styles.partyHeaderName, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {party.name}
                  </Text>
                  <Text
                    style={[styles.partyHeaderMeta, { color: colors.textMuted }]}
                    numberOfLines={1}
                  >
                    {party.rows.length === 1
                      ? '1 tip'
                      : `${party.rows.length} tips`}
                    {` · ${inr(party.billed)} billed`}
                  </Text>
                </View>
                <View style={styles.partyDueWrap}>
                  <Text style={styles.partyDueLabel}>
                    {party.due > 0 ? 'Due' : 'Settled'}
                  </Text>
                  <Text
                    style={[
                      styles.partyHeaderDue,
                      {
                        color:
                          party.due > 0 ? Theme.negative : colors.emerald,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {party.due > 0 ? inr(party.due) : '₹0'}
                  </Text>
                </View>
              </View>

              {party.rows.map((trip, idx) => {
                const billed = tripReceivableBilled(trip);
                const received = Math.max(
                  0,
                  Math.round(Number(receivedByTripId[trip.id] ?? 0) || 0),
                );
                const due = Math.max(0, billed - received);
                const tripDisplay =
                  tripNumberById?.[trip.id] ||
                  String(trip.trip_number ?? '').trim() ||
                  trip.id.slice(0, 8).toUpperCase();
                const from = shortPlace(trip.pickup_area);
                const to = shortPlace(trip.drop_location);
                const isLast = idx === party.rows.length - 1;
                const amountLabel =
                  due > 0 ? inr(due) : `+${inr(received)}`;
                const amountColor =
                  due > 0 ? Theme.negative : colors.emerald;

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
                      accessibilityLabel={`Self tip ${tripDisplay}, ${party.name}, ${amountLabel}`}
                      onPress={() => {
                        // Memo first — row taps near Due must not open Add party / tip wizard.
                        if (onMemoTrip) {
                          onMemoTrip(trip);
                          return;
                        }
                        if (onOpenTrip) {
                          onOpenTrip(trip.id);
                          return;
                        }
                        onEditTrip?.(trip);
                      }}
                      disabled={!onMemoTrip && !onEditTrip && !onOpenTrip}
                      style={styles.rowMain}
                    >
                      <View style={styles.routeRail}>
                        <View
                          style={[
                            styles.routeDot,
                            { backgroundColor: colors.emerald },
                          ]}
                        >
                          <MapPin
                            size={9}
                            color={Theme.buttonDarkText}
                            strokeWidth={2.6}
                          />
                        </View>
                        <View
                          style={[
                            styles.routeConnector,
                            { backgroundColor: Theme.driverEmeraldBorderSoft },
                          ]}
                        />
                        <View
                          style={[
                            styles.routeDot,
                            { backgroundColor: Theme.accentBrown },
                          ]}
                        >
                          <Navigation
                            size={9}
                            color={Theme.buttonDarkText}
                            strokeWidth={2.6}
                          />
                        </View>
                      </View>

                      <View style={styles.mid}>
                        <View style={styles.tripIdRow}>
                          <View
                            style={[
                              styles.tripChip,
                              {
                                backgroundColor: colors.emeraldMuted,
                                borderColor: Theme.driverEmeraldBorderSoft,
                              },
                            ]}
                          >
                            <Text
                              style={[styles.tripChipText, { color: colors.emerald }]}
                            >
                              {tripDisplay}
                            </Text>
                          </View>
                          <Text
                            style={[styles.meta, { color: colors.textMuted }]}
                            numberOfLines={1}
                          >
                            {phonePeMetaDate(tripWhen(trip))}
                          </Text>
                        </View>
                        <Text
                          style={[styles.routeLine, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {from}
                          <Text style={{ color: colors.textMuted }}> → </Text>
                          {to}
                        </Text>
                        <Text
                          style={[styles.meta, { color: colors.textMuted }]}
                          numberOfLines={1}
                        >
                          Billed {inr(billed)}
                          {received > 0 ? ` · Recd ${inr(received)}` : ''}
                        </Text>
                      </View>

                      <View style={styles.amountCol}>
                        <Text
                          style={[
                            styles.amountLabel,
                            {
                              color:
                                due > 0 ? Theme.negative : colors.emerald,
                            },
                          ]}
                        >
                          {due > 0 ? 'Due' : 'In'}
                        </Text>
                        <Text
                          style={[styles.amount, { color: amountColor }]}
                          numberOfLines={1}
                        >
                          {amountLabel}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    {canManage ? (
                      <View style={styles.actions} pointerEvents="box-none">
                        {onMemoTrip ? (
                          <TouchableOpacity
                            onPress={() => onMemoTrip(trip)}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={
                              hasMemoBill(trip.notes)
                                ? `View memo for ${tripDisplay}`
                                : `Create memo for ${tripDisplay}`
                            }
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            style={[
                              styles.actionBtn,
                              {
                                backgroundColor: hasMemoBill(trip.notes)
                                  ? colors.emeraldMuted
                                  : isDark
                                    ? 'rgba(255,255,255,0.08)'
                                    : Theme.screenBackground,
                                borderColor: hasMemoBill(trip.notes)
                                  ? Theme.driverEmeraldBorderSoft
                                  : colors.border,
                                zIndex: 2,
                              },
                            ]}
                          >
                            <FileText
                              size={14}
                              color={
                                hasMemoBill(trip.notes)
                                  ? colors.emerald
                                  : colors.textMuted
                              }
                              strokeWidth={2.4}
                            />
                          </TouchableOpacity>
                        ) : null}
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
                                borderColor: Theme.driverEmeraldBorderSoft,
                                zIndex: 2,
                              },
                            ]}
                          >
                            <Pencil
                              size={14}
                              color={colors.emerald}
                              strokeWidth={2.4}
                            />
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
                                borderColor: 'rgba(232,33,39,0.35)',
                                zIndex: 2,
                              },
                            ]}
                          >
                            <Trash2
                              size={14}
                              color={Theme.negative}
                              strokeWidth={2.4}
                            />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  titleCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    marginBottom: 2,
  },
  titleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  titleBadgeText: {
    ...driverUIBold,
    fontSize: 10,
    letterSpacing: 0.3,
  },
  title: {
    ...driverUIBold,
    fontSize: 18,
    letterSpacing: -0.4,
  },
  sub: {
    ...driverBodySecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  addTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    minHeight: 36,
  },
  addTripBtnText: {
    ...driverUIBold,
    fontSize: 12,
    color: Theme.buttonDarkText,
  },
  hero: {
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    overflow: 'hidden',
    gap: 10,
    ...Platform.select({
      ios: {
        shadowColor: Theme.driverEmeraldDark,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.22,
        shadowRadius: 18,
      },
      android: { elevation: 6 },
      default: {},
    }),
  },
  heroGlow: {
    position: 'absolute',
    top: -36,
    right: -20,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroEyebrow: {
    ...driverUISemiBold,
    fontSize: 10,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.72)',
  },
  heroDue: {
    ...driverUIBold,
    fontSize: 28,
    letterSpacing: -0.8,
    color: Theme.buttonDarkText,
    marginTop: 2,
  },
  heroPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'flex-end',
    maxWidth: 150,
  },
  heroPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  heroPillText: {
    ...driverUISemiBold,
    fontSize: 10,
    color: Theme.buttonDarkText,
  },
  heroTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  heroTrackFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: Theme.accentGold,
  },
  heroTrackLabel: {
    ...driverBodySecondary,
    fontSize: 11,
    color: 'rgba(255,255,255,0.78)',
    marginTop: -4,
  },
  heroStats: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingVertical: 10,
  },
  heroStat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  heroStatDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  heroStatLabel: {
    ...driverUISemiBold,
    fontSize: 9,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.7)',
  },
  heroStatValue: {
    ...driverUIBold,
    fontSize: 13,
    letterSpacing: -0.2,
    color: Theme.buttonDarkText,
  },
  heroStatReceived: {
    color: '#A7F3D0',
  },
  heroStatDue: {
    color: '#FECACA',
  },
  section: { gap: 8 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
  },
  sectionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sectionLabel: {
    ...driverUIBold,
    fontSize: 11,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  sectionRule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  group: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
      },
      android: { elevation: 1 },
      default: {},
    }),
  },
  partyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  partyAvatar: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partyAvatarText: {
    ...driverUIBold,
    fontSize: 12,
    color: Theme.buttonDarkText,
    letterSpacing: 0.3,
  },
  partyHeaderMid: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  partyHeaderName: {
    ...driverUIBold,
    fontSize: 14,
    letterSpacing: -0.2,
  },
  partyHeaderMeta: {
    ...driverBodySecondary,
    fontSize: 11,
    lineHeight: 14,
  },
  partyDueWrap: {
    alignItems: 'flex-end',
    gap: 1,
  },
  partyDueLabel: {
    ...driverUISemiBold,
    fontSize: 9,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: Theme.textMuted,
  },
  partyHeaderDue: {
    ...driverUIBold,
    fontSize: 13,
    letterSpacing: -0.2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 72,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  routeRail: {
    width: 22,
    alignItems: 'center',
    gap: 2,
  },
  routeDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeConnector: {
    width: 2,
    height: 10,
    borderRadius: 1,
  },
  mid: { flex: 1, minWidth: 0, gap: 3 },
  tripIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tripChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tripChipText: {
    ...driverUIBold,
    fontSize: 10,
    letterSpacing: 0.2,
  },
  routeLine: {
    ...driverUIBold,
    fontSize: 13,
    letterSpacing: -0.2,
  },
  meta: {
    ...driverBodySecondary,
    fontSize: 10,
  },
  amountCol: {
    alignItems: 'flex-end',
    gap: 1,
    minWidth: 72,
  },
  amountLabel: {
    ...driverUISemiBold,
    fontSize: 9,
    letterSpacing: 0.35,
    textTransform: 'uppercase',
  },
  amount: {
    ...driverUIBold,
    fontSize: 13,
    letterSpacing: -0.2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
    zIndex: 2,
  },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    ...driverUIBold,
    fontSize: 15,
    letterSpacing: -0.2,
  },
  emptyBody: {
    ...driverBodySecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  emptyCta: {
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emptyCtaText: {
    ...driverUIBold,
    fontSize: 13,
    color: Theme.buttonDarkText,
  },
});
