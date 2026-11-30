/**
 * Wallet Self / Receivables — offline accounting tips from Add trip.
 * Settlement ledger rows stay off this surface; tips never inflate Trips counts.
 */
import {
  driverBodySecondary,
  driverUIBold,
  driverUISemiBold,
} from '@/constants/DriverTypography';
import { FinanceTxnTypography } from '@/constants/FinanceTxnTypography';
import { Theme } from '@/constants/Theme';
import { DriverTripTypeChip } from '@/features/drivers/components/DriverTripTypeChip';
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
import { selfManagedTripPnlFromTrip } from '@/features/drivers/utils/selfManagedTripReceipt.util';
import type { TripRow } from '@/features/trips/services/trips.service';
import { ROUTES } from '@/lib/routes';
import { pushDriverTripExpense } from '@/features/trips/operations/shared/driverExpenseCategoryNav.util';
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, useRouter } from 'expo-router';
import {
  Banknote,
  FileText,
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

function collectionStatus(
  due: number,
  received: number,
): 'due' | 'partial' | 'settled' {
  if (due <= 0) return 'settled';
  if (received > 0) return 'partial';
  return 'due';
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
  /** Fuel / toll / other spend keyed by trip id — drives trip P&L. */
  spentByTripId?: Record<string, number>;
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
  /**
   * indie = driver-owned AR (Self-Managed). dco = existing DCO Self book copy.
   */
  variant?: "indie" | "dco";
  /** Opens the payment-only trip sheet (party · yield · route). */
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
  spentByTripId = {},
  tripNumberById,
  colors,
  isDark,
  variant = "dco",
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

  const router = useRouter();
  const hairline = isDark ? colors.borderSubtle ?? colors.border : Theme.borderLight;
  const tripNoun = variant === "indie" ? "Direct" : "Self tip";
  const collectedPct =
    totals.billed > 0 ? Math.round((totals.received / totals.billed) * 100) : 0;

  const header = (
    <View style={styles.titleRow}>
      <View style={styles.titleCopy}>
        <View
          style={[
            styles.titleBadge,
            {
              backgroundColor: colors.emeraldMuted,
              borderColor: Theme.driverEmeraldBorderSoft,
            },
          ]}
        >
          <Sparkles size={9} color={colors.emerald} strokeWidth={2.6} />
          <Text style={[styles.titleBadgeText, { color: colors.emerald }]}>
            {variant === "indie" ? "Direct" : "Self book"}
          </Text>
        </View>
        <Text style={[styles.sub, { color: colors.textMuted }]} numberOfLines={2}>
          {variant === "indie"
            ? "Your receivables — not fleet pay or a shipper assignment."
            : "Payment-only tips from Add trip — never counted in Trips."}
        </Text>
      </View>
      {onAddTrip ? (
        <TouchableOpacity
          onPress={onAddTrip}
          activeOpacity={0.88}
          accessibilityRole="button"
          accessibilityLabel={variant === "indie" ? "Add Direct trip" : "Add trip"}
          style={[styles.addTripBtn, { backgroundColor: colors.emerald }]}
        >
          <Plus size={13} color={Theme.buttonDarkText} strokeWidth={2.6} />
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
            {variant === "indie" ? "Log your first Direct trip" : "Log your first Self tip"}
          </Text>
          <Text style={[styles.emptyBody, { color: colors.textMuted }]}>
            {variant === "indie"
              ? "Record the customer, route, and amount. This tracks your receivable — it does not create fleet pay or commission."
              : "Tag a party, set yield, and open a receivable — without touching operational Trips."}
          </Text>
          {onAddTrip ? (
            <TouchableOpacity
              onPress={onAddTrip}
              activeOpacity={0.9}
              accessibilityRole="button"
              accessibilityLabel={variant === "indie" ? "Add Direct trip" : "Log trip"}
              style={[styles.emptyCta, { backgroundColor: colors.emerald }]}
            >
              <Plus size={14} color={Theme.buttonDarkText} strokeWidth={2.6} />
              <Text style={styles.emptyCtaText}>
                {variant === "indie" ? "Add Direct trip" : "Log trip"}
              </Text>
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

          {parties.map((party) => {
            const partyStatus = collectionStatus(party.due, party.received);
            const partyCollectedPct =
              party.billed > 0
                ? Math.round((party.received / party.billed) * 100)
                : 0;
            const partyTone =
              partyStatus === 'settled'
                ? colors.emerald
                : partyStatus === 'partial'
                  ? Theme.driverGold
                  : Theme.negative;
            return (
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
              <View style={styles.partyHeader}>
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
                    {party.rows.length} trip{party.rows.length === 1 ? '' : 's'}
                    {` · ${inr(party.billed)}`}
                    {party.received > 0 ? ` · ${inr(party.received)} in` : ''}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusChip,
                    {
                      backgroundColor:
                        partyStatus === 'settled'
                          ? colors.emeraldMuted
                          : partyStatus === 'partial'
                            ? 'rgba(245,158,11,0.14)'
                            : Theme.negativeMuted,
                    },
                  ]}
                >
                  <Text style={[styles.statusChipLabel, { color: partyTone }]}>
                    {partyStatus === 'settled'
                      ? 'Settled'
                      : partyStatus === 'partial'
                        ? 'Partial'
                        : 'Due'}
                  </Text>
                  <Text style={[styles.statusChipAmount, { color: partyTone }]}>
                    {partyStatus === 'settled' ? inr(party.billed) : inr(party.due)}
                  </Text>
                </View>
              </View>
              {party.billed > 0 ? (
                <View
                  style={[
                    styles.partyTrack,
                    {
                      backgroundColor: isDark
                        ? 'rgba(255,255,255,0.08)'
                        : Theme.surfaceBorder,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.partyTrackFill,
                      {
                        width: `${Math.max(2, Math.min(100, partyCollectedPct))}%`,
                        backgroundColor:
                          partyStatus === 'settled'
                            ? colors.emerald
                            : partyStatus === 'partial'
                              ? Theme.driverGold
                              : Theme.driverEmeraldBorderSoft,
                      },
                    ]}
                  />
                </View>
              ) : null}

              {party.rows.map((trip, idx) => {
                const billed = tripReceivableBilled(trip);
                const received = Math.max(
                  0,
                  Math.round(Number(receivedByTripId[trip.id] ?? 0) || 0),
                );
                const expenses = Math.max(
                  0,
                  Math.round(Number(spentByTripId[trip.id] ?? 0) || 0),
                );
                const pnl = selfManagedTripPnlFromTrip(trip, received, expenses);
                const due = pnl.due;
                const tripDisplay =
                  tripNumberById?.[trip.id] ||
                  String(trip.trip_number ?? '').trim() ||
                  trip.id.slice(0, 8).toUpperCase();
                const from = shortPlace(trip.pickup_area);
                const to = shortPlace(trip.drop_location);
                const isLast = idx === party.rows.length - 1;
                const tripStatus = collectionStatus(due, received);
                const showTripDue = party.rows.length > 1;
                const memoOn = hasMemoBill(trip.notes);
                const marginColor =
                  pnl.margin < 0 ? Theme.negative : colors.emerald;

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
                      accessibilityLabel={`${tripNoun} ${tripDisplay}, ${party.name}`}
                      onPress={() => {
                        if (onOpenTrip) {
                          onOpenTrip(trip.id);
                          return;
                        }
                        if (onMemoTrip) {
                          onMemoTrip(trip);
                          return;
                        }
                        onEditTrip?.(trip);
                      }}
                      disabled={!onOpenTrip && !onMemoTrip && !onEditTrip}
                      style={styles.rowMain}
                    >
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
                          <DriverTripTypeChip type="self" />
                          {showTripDue ? (
                            <Text
                              style={[
                                styles.rowDue,
                                {
                                  color:
                                    tripStatus === 'settled'
                                      ? colors.emerald
                                      : Theme.negative,
                                },
                              ]}
                              numberOfLines={1}
                            >
                              {tripStatus === 'settled' ? 'Settled' : inr(due)}
                            </Text>
                          ) : null}
                        </View>
                        <Text
                          style={[styles.routeLine, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {from}
                          <Text style={[styles.routeArrow, { color: colors.textMuted }]}>
                            {'  →  '}
                          </Text>
                          {to}
                        </Text>
                        <Text
                          style={[styles.meta, { color: colors.textMuted }]}
                          numberOfLines={1}
                        >
                          {phonePeMetaDate(tripWhen(trip))}
                          {received > 0 ? ` · ${inr(received)} in` : ''}
                          {showTripDue && billed > 0 ? ` · ${inr(billed)} billed` : ''}
                        </Text>
                        <View
                          style={[
                            styles.pnlStrip,
                            {
                              backgroundColor: isDark
                                ? 'rgba(255,255,255,0.06)'
                                : Theme.surface,
                              borderColor: hairline,
                            },
                          ]}
                          accessibilityLabel={`P and L: sales ${inr(pnl.sales)}, spend ${inr(pnl.expenses)}, margin ${inr(pnl.margin)}`}
                        >
                          <View style={styles.pnlCell}>
                            <Text style={[styles.pnlLabel, { color: colors.textMuted }]}>
                              Sales
                            </Text>
                            <Text style={[styles.pnlValue, { color: colors.text }]} numberOfLines={1}>
                              {inr(pnl.sales)}
                            </Text>
                          </View>
                          <View style={[styles.pnlRule, { backgroundColor: hairline }]} />
                          <View style={styles.pnlCell}>
                            <Text style={[styles.pnlLabel, { color: colors.textMuted }]}>
                              Spend
                            </Text>
                            <Text style={[styles.pnlValue, { color: colors.text }]} numberOfLines={1}>
                              {inr(pnl.expenses)}
                            </Text>
                          </View>
                          <View style={[styles.pnlRule, { backgroundColor: hairline }]} />
                          <View style={styles.pnlCell}>
                            <Text style={[styles.pnlLabel, { color: colors.textMuted }]}>
                              P&L
                            </Text>
                            <Text
                              style={[styles.pnlValue, { color: marginColor }]}
                              numberOfLines={1}
                            >
                              {inr(pnl.margin)}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </TouchableOpacity>

                    <View
                      style={[
                        styles.toolbar,
                        {
                          backgroundColor: isDark
                            ? 'rgba(255,255,255,0.06)'
                            : Theme.surface,
                          borderColor: hairline,
                        },
                      ]}
                      pointerEvents="box-none"
                    >
                      <View style={styles.toolbarSlotStart}>
                        <TouchableOpacity
                          onPress={() =>
                            router.push(
                              ROUTES.driverCapturePayment({
                                tripId: trip.id,
                                due,
                                lane: 'shipper',
                                partyName: party.name,
                              }) as Href,
                            )
                          }
                          activeOpacity={0.88}
                          accessibilityRole="button"
                          accessibilityLabel={`Collect payment for ${tripDisplay}`}
                          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                          style={styles.chipPrimary}
                        >
                          <Banknote size={13} color={Theme.buttonDarkText} strokeWidth={2.4} />
                          <Text style={styles.chipPrimaryText}>Collect</Text>
                        </TouchableOpacity>
                      </View>
                      {onMemoTrip || onEditTrip || onDeleteTrip ? (
                        <View style={styles.chipGhost}>
                          {onMemoTrip ? (
                            <TouchableOpacity
                              onPress={() => onMemoTrip(trip)}
                              activeOpacity={0.85}
                              accessibilityRole="button"
                              accessibilityLabel={
                                memoOn
                                  ? `View memo for ${tripDisplay}`
                                  : `Create memo for ${tripDisplay}`
                              }
                              style={styles.clusterBtn}
                            >
                              <FileText
                                size={14}
                                color={
                                  memoOn ? Theme.actionBtnInk : Theme.textMuted
                                }
                                strokeWidth={2.2}
                              />
                            </TouchableOpacity>
                          ) : null}
                          {onEditTrip ? (
                            <TouchableOpacity
                              onPress={() => onEditTrip(trip)}
                              activeOpacity={0.85}
                              accessibilityRole="button"
                              accessibilityLabel={`Edit ${tripNoun} ${tripDisplay}`}
                              style={styles.clusterBtn}
                            >
                              <Pencil size={14} color={Theme.actionBtnInk} strokeWidth={2.2} />
                            </TouchableOpacity>
                          ) : null}
                          {onDeleteTrip ? (
                            <TouchableOpacity
                              onPress={() => void onDeleteTrip(trip)}
                              activeOpacity={0.85}
                              accessibilityRole="button"
                              accessibilityLabel={`Delete ${tripNoun} ${tripDisplay}`}
                              style={styles.clusterBtn}
                            >
                              <Trash2 size={14} color={Theme.negative} strokeWidth={2.2} />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      ) : null}
                      <View style={styles.toolbarSlotEnd}>
                        <TouchableOpacity
                          onPress={(event) => {
                            event.stopPropagation?.();
                            pushDriverTripExpense(router, trip.id);
                          }}
                          activeOpacity={0.88}
                          accessibilityRole="button"
                          accessibilityLabel={`Add expense for ${tripDisplay}`}
                          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                          style={styles.chipAdd}
                        >
                          <Plus size={13} color={Theme.buttonPrimaryText} strokeWidth={2.5} />
                          <Text style={styles.chipAddText}>Expense</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  titleCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  titleBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  titleBadgeText: {
    ...driverUIBold,
    fontSize: 10,
    letterSpacing: 0.25,
  },
  sub: {
    ...driverBodySecondary,
    fontSize: 11,
    lineHeight: 15,
  },
  addTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    minHeight: 36,
  },
  addTripBtnText: {
    ...driverUIBold,
    fontSize: 12,
    color: Theme.buttonDarkText,
  },
  hero: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    overflow: 'hidden',
    gap: 8,
    ...Platform.select({
      ios: {
        shadowColor: Theme.driverEmeraldDark,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.18,
        shadowRadius: 14,
      },
      android: { elevation: 4 },
      default: {},
    }),
  },
  heroGlow: {
    position: 'absolute',
    top: -40,
    right: -24,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroEyebrow: {
    ...driverUISemiBold,
    fontSize: 9,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.72)',
  },
  heroDue: {
    fontSize: 22,
    fontWeight: '600',
    fontStyle: 'italic',
    letterSpacing: -0.4,
    color: Theme.buttonDarkText,
    marginTop: 1,
  },
  heroPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    justifyContent: 'flex-end',
    maxWidth: 150,
  },
  heroPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  heroPillText: {
    ...driverUISemiBold,
    fontSize: 10,
    color: Theme.buttonDarkText,
  },
  heroTrack: {
    height: 4,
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
    fontSize: 10,
    color: 'rgba(255,255,255,0.78)',
    marginTop: -2,
  },
  heroStats: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingVertical: 8,
  },
  heroStat: {
    flex: 1,
    alignItems: 'center',
    gap: 1,
    paddingHorizontal: 4,
  },
  heroStatDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  heroStatLabel: {
    ...driverUISemiBold,
    fontSize: 8,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.7)',
  },
  heroStatValue: {
    ...driverUIBold,
    fontSize: 12,
    letterSpacing: -0.2,
    color: Theme.buttonDarkText,
  },
  heroStatReceived: {
    color: '#A7F3D0',
  },
  heroStatDue: {
    color: '#FECACA',
  },
  section: { gap: 6 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 2,
  },
  sectionDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  sectionLabel: {
    ...FinanceTxnTypography.fieldLabel,
  },
  sectionRule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  group: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  partyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: 9,
    paddingBottom: 8,
  },
  partyAvatar: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partyAvatarText: {
    ...driverUIBold,
    fontSize: 10,
    color: Theme.buttonDarkText,
    letterSpacing: 0.2,
  },
  partyHeaderMid: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  partyHeaderName: {
    ...FinanceTxnTypography.partyTitle,
  },
  partyHeaderMeta: {
    ...FinanceTxnTypography.dateLine,
    marginTop: 2,
  },
  statusChip: {
    alignItems: 'flex-end',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 0,
  },
  statusChipLabel: {
    ...driverUISemiBold,
    fontSize: 8,
    letterSpacing: 0.45,
    textTransform: 'uppercase',
  },
  statusChipAmount: {
    fontSize: 13,
    fontWeight: '600',
    fontStyle: 'italic',
    letterSpacing: -0.2,
  },
  partyTrack: {
    height: 3,
    marginHorizontal: 10,
    marginBottom: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  partyTrackFill: {
    height: '100%',
    borderRadius: 999,
  },
  row: {
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 10,
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    minWidth: 0,
  },
  mid: { flex: 1, minWidth: 0, gap: 6 },
  tripIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  tripChip: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
  },
  tripChipText: {
    ...driverUIBold,
    fontSize: 10,
    letterSpacing: 0.2,
  },
  routeLine: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.25,
    lineHeight: 18,
  },
  routeArrow: {
    fontSize: 13,
    fontWeight: '500',
  },
  meta: {
    ...FinanceTxnTypography.dateLine,
  },
  pnlStrip: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  pnlCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  pnlRule: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    marginVertical: 6,
  },
  pnlLabel: {
    ...FinanceTxnTypography.fieldLabel,
  },
  pnlValue: {
    fontSize: 12,
    fontWeight: '600',
    fontStyle: 'italic',
    letterSpacing: -0.2,
  },
  rowDue: {
    marginLeft: 'auto',
    fontSize: 13,
    fontWeight: '600',
    fontStyle: 'italic',
    letterSpacing: -0.2,
    flexShrink: 0,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: 6,
    padding: 4,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    zIndex: 2,
  },
  toolbarSlotStart: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-start',
  },
  toolbarSlotEnd: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  chipPrimary: {
    flexGrow: 0,
    flexShrink: 0,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: Theme.actionBtnInk,
    backgroundColor: Theme.actionBtnInk,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  chipPrimaryText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.15,
    color: Theme.buttonDarkText,
  },
  chipAdd: {
    flexGrow: 0,
    flexShrink: 0,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: Theme.actionBtnGhostBorder,
    backgroundColor: Theme.buttonPrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  chipAddText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.15,
    color: Theme.buttonPrimaryText,
  },
  chipGhost: {
    flexGrow: 0,
    flexShrink: 0,
    height: 34,
    paddingHorizontal: 2,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: Theme.actionBtnGhostBorder,
    backgroundColor: Theme.cardWhite,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clusterBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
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
