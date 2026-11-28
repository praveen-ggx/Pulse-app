import { DriverHeader } from '@/components/driver/DriverHeader';
import {
  HubMobileUnderlineTab,
  hubMobileChromeStyles as hubChrome,
} from '@/components/hub';
import { driverTabBarBottomPad } from '@/components/driver/driverTabBarInsets';
import { PartySpeedDialFab, type PartySpeedDialAction } from '@/components/PartySpeedDialFab';
import { SearchBar } from '@/components/SearchBar';
import { DriverWalletEarningsPanel } from '@/features/drivers/components/DriverWalletEarningsPanel';
import { DriverSelfLedgerPanel } from '@/features/drivers/components/DriverSelfLedgerPanel';
import { DriverSelfReceivablesPanel } from '@/features/drivers/components/DriverSelfReceivablesPanel';
import { DriverLogOfflineTripSheet } from '@/features/drivers/components/DriverLogOfflineTripSheet';
import { DriverMemoBillSheet } from '@/features/drivers/components/DriverMemoBillSheet';
import { DriverPreDcoFleetHistoryView } from '@/features/drivers/components/DriverPreDcoFleetHistoryView';
import { isSelfAccountingTrip } from '@/features/drivers/utils/dcoTripPartyTag.util';
import {
  applyMemoBillToNotes,
  normalizeTripDateYmd,
  tripDateYmdToIso,
  type DriverMemoBillExtras,
} from '@/features/drivers/utils/driverMemoBill.util';
import {
  buildDriverPartyReceivables,
  preferPartyDisplayName,
  summarizeDriverPartyReceivables,
  tripReceivablePartyName,
} from '@/features/drivers/utils/driverPartyReceivables.util';
import { selfManagedTripPnlFromTrip } from '@/features/drivers/utils/selfManagedTripReceipt.util';
import {
  driverWalletTripRevenue,
  receivedAmountForTrip,
} from '@/features/drivers/utils/driverWalletEarnings.util';
import {
  publishSelectableShippers,
  selectableShippersFromReceivables,
} from '@/features/drivers/utils/driverSelectableParties.util';
import { listDriverTripExpensesByTripIds } from '@/features/drivers/services/driverTripExpenses.service';
import {
  listSelfAccountingTripsForUser,
  mergeTripsWithSelfAccountingTips,
  saveDriverSelfMemoBill,
} from '@/features/drivers/services/driverOfflinePaymentTrip.service';
import type { TripRow } from '@/features/trips/services/trips.service';
import { useCoalescedLoader, type CoalescedRunScope } from '@/features/drivers/hooks/useCoalescedLoader';
import {
  listDriverBookCollections,
  receivedByTripFromDriverBooks,
  type DriverBookCollection,
} from '@/features/drivers/services/driverCapturePayment.service';
import {
  buildDriverWalletTransactions,
  filterDriverWalletTransactions,
  groupDriverWalletTransactions,
  walletTxnPartyFallback,
  type DriverWalletTxn,
} from '@/features/drivers/utils/driverWalletTransactions.util';
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { ThemedConfirmModal } from '@/components/ThemedConfirmModal';
import {
    driverBodyPrimary,
    driverBodySecondary,
    driverUISemiBold,
} from '@/constants/DriverTypography';
import { FinanceTxnTypography } from '@/constants/FinanceTxnTypography';
import Layout from '@/constants/Layout';
import Theme from '@/constants/Theme';
import Typography from '@/constants/Typography';
import { useAuth } from '@/contexts/AuthContext';
import { useOptionalDriverInviteModal } from '@/contexts/DriverInviteModalContext';
import { useDriverAvatar } from '@/contexts/DriverAvatarContext';
import { useDriverTheme, useDriverThemeColors } from '@/contexts/DriverThemeContext';
import { useDriverAvatarUri } from '@/lib/avatarUpload';
import { driverWalletBookTabLabel } from '@/features/drivers/domain/driverOperatingMode';
import { driverTripCardKindLabel } from '@/features/drivers/domain/driverTripDimensions';
import { useDriverOperatingModeQuery } from '@/lib/queries/useDriverOperatingModeQuery';
import { showAppAlert } from '@/lib/appAlert';
import { confirmDialog } from '@/lib/confirmDialog';
import {
  buildFleetDisconnectConfirmMessage,
  fleetDisconnectConfirmTitle,
} from '@/features/drivers/utils/fleetDisconnectWarning.util';
import {
    buildBulkTripClaimWhatsappMessage,
    buildSettlementShareMessage,
    buildTripClaimWhatsappMessage,
} from '@/features/driver/utils/driverCommunication.util';
import {
    phonePeMetaDate
} from '@/features/driver/utils/driverGpayTransactions.util';
import {
  buildDriverTripNumberMap,
  getDriverTripDisplayNumber,
} from '@/features/driver/utils/driverTripSequence.util';
import {
  resolveDriverTripPayoutTerms,
  tripEarningsForDriver,
} from '@/features/drivers/utils/driverUtils.util';
import {
  buildDriverLedgerReceiptDetails,
  buildDriverTripSettlementView,
  buildMarkPaidConfirmMessage,
  deriveDriverPaymentMode,
  extractDriverPaymentUtr,
} from "@/features/driver/tripSettlement/driverTripSettlement.util";
import { DriverLedgerReceiptPreviewModal, type DriverLedgerReceiptPreview } from "@/features/drivers/components/DriverLedgerReceiptPreviewModal";
import { resolveDriverOrgAvatarUri } from '@/features/drivers/utils/resolveDriverOrgAvatar.util';
import { fetchOrgBrandingByIds, type OrgBrandingRow } from '@/lib/orgBrandingFetch';
import { buildDriverInviteSalaryLines } from '@/features/drivers/utils/driverInviteOffer.util';
import { usePreventScreenCapture } from '@/lib/usePreventScreenCapture';
import { useLayoutInsets } from '@/lib/layoutInsets';
import { ROUTES } from '@/lib/routes';
import { pushDriverTripExpense } from '@/features/trips/operations/shared/driverExpenseCategoryNav.util';
import * as driversService from '@/features/drivers/services/drivers.service';
import * as salaryRequestsService from '@/features/drivers/services/salaryRequests.service';
import * as tripsService from '@/features/trips/services/trips.service';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import * as Print from 'expo-print';
import { injectPulseWatermarkIntoHtml } from '@/lib/reportWatermark.util';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import * as Sharing from 'expo-sharing';
import { Banknote, History, Sparkles, Wallet } from 'lucide-react-native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Linking,
    Modal,
    Platform,
    ScrollView,
    Share,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, {
    Easing,
    useAnimatedStyle,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { resolveAgreedPayTerms } from '@/features/drivers/utils/driverPayTerms.util';

const isAndroid = Platform.OS === 'android';

function isCompleted(status: string) {
  const s = (status || '').toLowerCase();
  return s === 'completed' || s === 'delivered' || s === 'done';
}

function isCancelledTripStatus(status: string) {
  const s = (status || '').toLowerCase();
  return s === 'cancelled' || s === 'canceled' || s === 'rejected' || s === 'deleted';
}

/** Trip earnings for driver: 0 for aggregate (offline payment), else driver_commission / commission% of client_price / 10% supplier_rate. */
/**
 * `driverOrgIds` scopes earnings to the driver's OWN employer(s). On an awarded
 * indent the driver sits on both the middleman's row and their employer's row;
 * only the employer pays them. Without this the wallet counted the broker's row
 * too — see tripEarningsDetailForDriver.
 */
function tripEarnings(
  t: tripsService.TripRow,
  payoutTerms?: { commissionPercent?: number | null; commissionPerKm?: number | null } | null,
  driverOrgIds?: Iterable<string> | null,
): number {
  return tripEarningsForDriver(t, payoutTerms ?? undefined, driverOrgIds);
}

/** Active fleet row, including reconnect when accept cleared invite but left_at was stale server-side. */
function isActiveFleetMembership(
  d: driversService.DriverRow,
  acceptedInvites: driversService.DriverInviteRow[],
): boolean {
  // tracking_only rows are phone-assignment stubs, NOT real fleet membership.
  if (d.tracking_only === true) return false;
  if (!d.left_at) return true;
  const orgId = String(d.organization_id ?? '');
  const inv = acceptedInvites.find((i) => String(i.from_organization_id ?? '') === orgId);
  if (!inv?.responded_at) return false;
  return new Date(inv.responded_at).getTime() >= new Date(d.left_at).getTime();
}

/** UPI-style date section label: Today, Yesterday, or "5 Mar" */
function formatTransactionDateSection(dateStr: string): string {
  const d = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const dDate = d.getDate();
  const dMonth = d.getMonth();
  const dYear = d.getFullYear();
  if (dDate === today.getDate() && dMonth === today.getMonth() && dYear === today.getFullYear())
    return 'Today';
  if (dDate === yesterday.getDate() && dMonth === yesterday.getMonth() && dYear === yesterday.getFullYear())
    return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** Wallet card + credits — deeper emerald palette (aligned with Theme.driver*) */
const EMERALD_950 = '#022c22';
const EMERALD_500 = '#047857'; /* credits hero / accents */
const EMERALD_400 = '#059669'; /* watermark, secondary accent */
const EMERALD_200_90 = 'rgba(167,243,208,0.88)'; /* card label on dark emerald */
const GRAY_700 = '#374151';      /* gray-700: credits subtitle (dark grey) */

function formatEmploymentDuration(from: string, to?: string | null): string {
  const start = new Date(from);
  const end = to ? new Date(to) : new Date();
  const totalMonths =
    (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  if (totalMonths < 1) return 'Less than a month';
  if (totalMonths < 12) return `${totalMonths} month${totalMonths !== 1 ? 's' : ''}`;
  const years = Math.floor(totalMonths / 12);
  const rem = totalMonths % 12;
  return rem > 0 ? `${years}y ${rem}m` : `${years} year${years !== 1 ? 's' : ''}`;
}

function formatEmploymentPeriod(from: string, to?: string | null): string {
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  return `${fmt(new Date(from))} – ${to ? fmt(new Date(to)) : 'Present'}`;
}

export default function DriverWalletScreen() {
  usePreventScreenCapture();
  const insets = useSafeAreaInsets();
  const { theme } = useDriverTheme();
  const colors = useDriverThemeColors();
  const isDark = theme === 'dark';
  const router = useRouter();

  // Note: We intentionally do not deep-link to the Trip tab from Wallet.
  // The Wallet screen should remain self-contained and not steal focus/navigation.
  const { profile } = useAuth();
  const layout = useLayoutInsets();
  const fleetConnectionRevision =
    useOptionalDriverInviteModal()?.fleetConnectionRevision ?? 0;
  useDriverAvatar();
  const { avatarUri } = useDriverAvatarUri();
  const driverName =
    profile?.full_name?.trim() ||
    profile?.displayName?.trim() ||
    'Pilot';
  const {
    isDco,
    canManageIndieBook,
    canManageDcoSelfBook,
    canManageOwnerVehicles,
    canTagOfflineParty,
    operatingMode,
    invalidate: invalidateOperatingMode,
  } = useDriverOperatingModeQuery(profile?.uid ?? null);
  const walletBookLabel = driverWalletBookTabLabel(operatingMode);
  const [_driver, setDriver] = useState<driversService.DriverRow | null>(null);
  const [linkedDrivers, setLinkedDrivers] = useState<driversService.DriverRow[]>([]);
  const [invites, setInvites] = useState<driversService.DriverInviteRow[]>([]);
  const [trips, setTrips] = useState<tripsService.TripRow[]>([]);
  const [fetchedOrgBrandingById, setFetchedOrgBrandingById] = useState<
    Record<string, OrgBrandingRow>
  >({});
  const [ledgerEntries, setLedgerEntries] = useState<driversService.DriverLedgerRow[]>([]);
  const [bookReceivedByTripId, setBookReceivedByTripId] = useState<Record<string, number>>({});
  const [bookCollections, setBookCollections] = useState<DriverBookCollection[]>([]);
  const [tripExpenses, setTripExpenses] = useState<
    Awaited<ReturnType<typeof listDriverTripExpensesByTripIds>>["entries"]
  >([]);
  const [salaryRequests, setSalaryRequests] = useState<salaryRequestsService.SalaryRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [_refreshing, setRefreshing] = useState(false);
  const isRefreshingRef = useRef(false);
  const initialLoadDoneRef = useRef(false);
  const walletAliveRef = useRef(true);
  /** Active employer only — salary / payment requests never target shippers. */
  const employerSalaryTargetRef = useRef<{ orgId: string; driverId: string } | null>(null);
  useLayoutEffect(() => {
    walletAliveRef.current = true;
    return () => {
      walletAliveRef.current = false;
    };
  }, []);
  const [transactionFilter, _setTransactionFilter] = useState<'all' | 'pending' | 'received'>('all');
  const [ledgerReceiptPreview, setLedgerReceiptPreview] = useState<DriverLedgerReceiptPreview | null>(null);
  const [markPaidLoadingTripId, setMarkPaidLoadingTripId] = useState<string | null>(null);
  const [requestPaymentLoadingTripId, setRequestPaymentLoadingTripId] = useState<string | null>(null);
  const [earningsPdfSharingTripId, setEarningsPdfSharingTripId] = useState<string | null>(null);
  const [claimAllLoading, setClaimAllLoading] = useState(false);
  const [formerFleetHistoryOpen, setFormerFleetHistoryOpen] = useState(false);
  const [logOfflineTripOpen, setLogOfflineTripOpen] = useState(false);
  const [editSelfTrip, setEditSelfTrip] = useState<TripRow | null>(null);
  const [memoTrip, setMemoTrip] = useState<TripRow | null>(null);
  const [memoVehicleTypeFallback, setMemoVehicleTypeFallback] = useState<
    string | null
  >(null);
  const [memoVehiclePresets, setMemoVehiclePresets] = useState<string[]>([]);

  /** Top-level: Earnings | Fleet | Transactions. */
  const [mainTab, setMainTab] = useState<'earnings' | 'fleet' | 'cash'>('earnings');
  /** Under Earnings: Sales first, then Balance (Direct book). */
  const [earningsSubTab, setEarningsSubTab] = useState<'balance' | 'sales'>('sales');
  const walletParams = useLocalSearchParams<{ tab?: string }>();
  useEffect(() => {
    const tab = typeof walletParams.tab === 'string' ? walletParams.tab : walletParams.tab?.[0];
    if (tab === 'fleet') {
      setMainTab('fleet');
    } else if (tab === 'self' || tab === 'balance') {
      setMainTab('earnings');
      setEarningsSubTab('balance');
    } else if (tab === 'earnings' || tab === 'sales') {
      setMainTab('earnings');
      setEarningsSubTab('sales');
    } else if (tab === 'cash') {
      setMainTab('cash');
    } else if (tab === 'trips') {
      router.replace('/(driver)/trip-history' as Parameters<typeof router.replace>[0]);
    }
  }, [walletParams.tab, router]);

  const [walletInviteActionId, setWalletInviteActionId] = useState<string | null>(null);
  const [journeySearch, setJourneySearch] = useState('');
  const [journeyFilter, setJourneyFilter] = useState<'all' | 'pending' | 'fleet_trips' | 'open_trips' | 'fleet_marked' | 'fleet_attributed' | 'settled'>('all');
  const [leaveFleetLoading, setLeaveFleetLoading] = useState(false);
  const [_markFleetTripLoadingId, setMarkFleetTripLoadingId] = useState<string | null>(null);
  const [tripsSubTab] = useState<'fleet' | 'open' | 'attributed'>('fleet');
  const [_copiedTripId, setCopiedTripId] = useState<string | null>(null);
  const [markPaidConfirmState, setMarkPaidConfirmState] = useState<{
    trip: tripsService.TripRow;
    amount: number;
    expectedAmount: number;
    writeOffAmount: number;
    hasPaymentShortfall: boolean;
    sourceLedger?: driversService.DriverLedgerRow | null;
  } | null>(null);
  const [settledSuccessState, setSettledSuccessState] = useState<{
    tripDisplay: string;
    amount: number;
    writeOffAmount?: number;
  } | null>(null);

  const openWhatsAppReminder = useCallback(async (message: string) => {
    const encoded = encodeURIComponent(message);
    const waWeb = `https://wa.me/?text=${encoded}`;
    const waNative = `whatsapp://send?text=${encoded}`;
    try {
      if (Platform.OS !== 'web') {
        const can = await Linking.canOpenURL(waNative);
        await Linking.openURL(can ? waNative : waWeb);
      } else {
        await Linking.openURL(waWeb);
      }
    } catch {
      // ignore
    }
  }, []);

  const _handleCopyTripId = useCallback((tripId: string) => {
    Clipboard.setStringAsync(tripId)
      .then(() => {
        if (!walletAliveRef.current) return;
        setCopiedTripId(tripId);
        setTimeout(() => {
          if (walletAliveRef.current) setCopiedTripId(null);
        }, 2000);
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async (scope?: CoalescedRunScope) => {
    const live = () => walletAliveRef.current && (scope?.isCurrent() ?? true);
    const commit = (apply: () => void) => {
      if (!live()) return false;
      apply();
      return true;
    };
    if (!live()) return;
    if (!profile?.uid) {
      commit(() => setLoading(false));
      return;
    }
    if (!isRefreshingRef.current && !initialLoadDoneRef.current) {
      if (!commit(() => setLoading(true))) return;
    }
    try {
      const driversRes = await driversService.getLinkedDriversForCurrentUser(profile.uid);
      const drivers = driversRes.drivers ?? [];
      if (!commit(() => setLinkedDrivers(drivers))) return;

      if (drivers.length === 0) {
        const selfOnly = await listSelfAccountingTripsForUser(profile.uid);
        const [receivedByTrip, collections] = await Promise.all([
          receivedByTripFromDriverBooks(),
          listDriverBookCollections(),
        ]);
        if (!commit(() => {
          setTrips(selfOnly.trips ?? []);
          setSalaryRequests([]);
          setTripExpenses([]);
          setBookReceivedByTripId(receivedByTrip);
          setBookCollections(collections);
          setLoading(false);
          initialLoadDoneRef.current = true;
          isRefreshingRef.current = false;
          setRefreshing(false);
        })) return;
        return;
      }

      if (!commit(() => setDriver(drivers.find((d) => !d.left_at) ?? drivers[0]))) return;
      const driverIds = drivers.map((d) => d.id);

      // Fire all remaining fetches in parallel — no waterfall
      const [invRes, tRes, selfTipsRes, ledgerRes, salaryReqRes] = await Promise.all([
        driversService.getDriverInvitesReceived(),
        tripsService.getDriverUiTripsByDriverIds(driverIds),
        listSelfAccountingTripsForUser(profile.uid),
        driversService.getDriverLedgerByDriverIds(driverIds),
        salaryRequestsService.getSalaryRequestsByDriverIds(driverIds),
      ]);
      const mergedTrips = mergeTripsWithSelfAccountingTips(
        tRes.trips ?? [],
        selfTipsRes.trips ?? [],
      );
      if (!commit(() => {
        setInvites(invRes.invites ?? []);
        setTrips(mergedTrips);
        setLedgerEntries(ledgerRes.entries ?? []);
      })) return;
      const [receivedByTrip, collections] = await Promise.all([
        receivedByTripFromDriverBooks(),
        listDriverBookCollections(),
      ]);
      if (!commit(() => {
        setBookReceivedByTripId(receivedByTrip);
        setBookCollections(collections);
        setSalaryRequests(salaryReqRes.requests ?? []);
      })) return;
      const expenseRes = await listDriverTripExpensesByTripIds(
        mergedTrips.map((trip) => trip.id),
      );
      if (!commit(() => setTripExpenses(expenseRes.entries ?? []))) return;
      commit(() => {
        setLoading(false);
        initialLoadDoneRef.current = true;
        isRefreshingRef.current = false;
        setRefreshing(false);
      });
    } catch (err) {
      if (!live()) return;
      console.error('[Wallet] load() error:', err);
      commit(() => {
        setLoading(false);
        initialLoadDoneRef.current = true;
        isRefreshingRef.current = false;
        setRefreshing(false);
      });
      // Reject so the coalesced loader does not treat this attempt as fresh.
      throw err;
    }
  }, [profile?.uid]);

  const refreshWallet = useCoalescedLoader(load, { minIntervalMs: 15_000 });
  const requestWalletRefresh = useCallback((opts?: { force?: boolean; supersede?: boolean }) => {
    void refreshWallet(opts).catch(() => undefined);
  }, [refreshWallet]);

  useEffect(() => {
    requestWalletRefresh();
  }, [requestWalletRefresh]);

  useFocusEffect(
    useCallback(() => {
      requestWalletRefresh();
    }, [requestWalletRefresh]),
  );

  useEffect(() => {
    if (fleetConnectionRevision === 0) return;
    requestWalletRefresh({ supersede: true });
  }, [fleetConnectionRevision, requestWalletRefresh]);

  const walletUserId = profile?.uid ?? null;
  const walletUserRef = useRef(walletUserId);
  useEffect(() => {
    if (walletUserRef.current === walletUserId) return;
    walletUserRef.current = walletUserId;
    requestWalletRefresh({ supersede: true });
  }, [walletUserId, requestWalletRefresh]);

  const completedTrips = useMemo(() => {
    const list = trips.filter((t) => isCompleted(t.status));
    return [...list].sort((a, b) => {
      const da = new Date(a.completed_at ?? a.updated_at ?? a.created_at).getTime();
      const db = new Date(b.completed_at ?? b.updated_at ?? b.created_at).getTime();
      return db - da;
    });
  }, [trips]);
  const driverTripNumberById = useMemo(
    () => buildDriverTripNumberMap(trips),
    [trips],
  );

  /** O(n): one pass over ledgerEntries → settlement totals per trip_id + non-trip entries. */
  const { receivedByTripId, nonTripLedgerEntries } = useMemo(() => {
    const byTrip: Record<string, number> = {};
    const nonTrip: driversService.DriverLedgerRow[] = [];
    for (let i = 0; i < ledgerEntries.length; i++) {
      const e = ledgerEntries[i];
      const amt = Number(e.amount) || 0;
      const tid = e.trip_id?.trim() || null;
      if (tid) {
        // Only verified trip settlements count as "received" in the driver app.
        if (e.type === 'settlement') {
          byTrip[tid] = (byTrip[tid] ?? 0) + amt;
        }
      } else {
        nonTrip.push(e);
      }
    }
    for (const [tripId, amount] of Object.entries(bookReceivedByTripId)) {
      byTrip[tripId] = (byTrip[tripId] ?? 0) + amount;
    }
    return { receivedByTripId: byTrip, nonTripLedgerEntries: nonTrip };
  }, [bookReceivedByTripId, ledgerEntries]);

  const isFleetDispatchedTrip = useCallback(
    (trip: tripsService.TripRow) => {
      const tripOrgId = String(trip.organization_id ?? '').trim();
      if (!tripOrgId) return false;
      return linkedDrivers.some((row) => {
        if (String(row.organization_id ?? '').trim() !== tripOrgId) return false;
        if (row.tracking_only === true) return false;
        return driversService.isActiveFleetRelationshipDriver(row);
      });
    },
    [linkedDrivers],
  );

  const partyNameByTripId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const row of bookCollections) {
      const tripId = String(row.tripId ?? "").trim();
      const name = String(row.partyName ?? "").trim();
      if (!tripId || !name || name === "Party") continue;
      map[tripId] = preferPartyDisplayName(map[tripId], name);
    }
    return map;
  }, [bookCollections]);

  const selfPartyReceivables = useMemo(
    () =>
      buildDriverPartyReceivables(
        trips,
        receivedByTripId,
        isFleetDispatchedTrip,
        partyNameByTripId,
      ),
    [trips, receivedByTripId, isFleetDispatchedTrip, partyNameByTripId],
  );
  const indieReceivableSummary = useMemo(
    () => summarizeDriverPartyReceivables(selfPartyReceivables),
    [selfPartyReceivables],
  );
  useEffect(() => {
    publishSelectableShippers(selectableShippersFromReceivables(selfPartyReceivables));
  }, [selfPartyReceivables]);
  const offlineTripBook = canManageDcoSelfBook
    ? ('dco_self' as const)
    : canManageIndieBook
      ? ('driver_indie' as const)
      : null;
  const offlineTripDriver = useMemo(() => {
    // Prefer a real fleet/personal drivers row. Never pass tracking_only stubs —
    // offline tip create resolves workspace org without them.
    const roster = linkedDrivers.filter((d) => d.tracking_only !== true);
    const pool = roster.length > 0 ? roster : [];
    return pool.find((d) => !d.left_at) ?? pool[0] ?? null;
  }, [linkedDrivers]);
  const addClientPartyActions = useMemo((): PartySpeedDialAction[] => {
    if (!canTagOfflineParty) return [];
    const actions: PartySpeedDialAction[] = [
      {
        id: 'customers',
        label: 'Add client',
        icon: 'building',
        accessibilityLabel: 'Add client',
        onPress: () => router.push(ROUTES.driverAddClient() as never),
      },
    ];
    if (offlineTripBook) {
      actions.unshift({
        id: 'trips',
        label: canManageIndieBook && !canManageDcoSelfBook ? 'Self-Managed' : 'Add trip',
        icon: 'truck',
        accessibilityLabel:
          canManageIndieBook && !canManageDcoSelfBook
            ? 'Add Self-Managed trip'
            : 'Add trip',
        onPress: () => {
          setEditSelfTrip(null);
          setLogOfflineTripOpen(true);
        },
      });
    }
    return actions;
  }, [canTagOfflineParty, offlineTripBook, router]);

  const sortedLedgerEntries = useMemo(() => {
    return [...ledgerEntries].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [ledgerEntries]);

  // Pre-built O(1) map of payout terms keyed by "driverId:orgId".
  const payoutTermsMap = useMemo(() => {
    const map = new Map<
      string,
      { commissionPercent: number | null; commissionPerKm: number | null; payableAmount: number | null }
    >();
    for (const d of linkedDrivers) {
      const inv = invites.find(
        (i) =>
          (i.status || '').toLowerCase() === 'accepted' &&
          String(i.from_organization_id ?? '') === String(d.organization_id ?? ''),
      );
      map.set(
        `${String(d.id ?? '')}:${String(d.organization_id ?? '')}`,
        resolveAgreedPayTerms(d, inv ?? null),
      );
    }
    return map;
  }, [linkedDrivers, invites]);

  const payoutTermsForTrip = useCallback(
    (t: tripsService.TripRow) =>
      payoutTermsMap.get(`${String(t.driver_id ?? '')}:${String(t.organization_id ?? '')}`) ?? null,
    [payoutTermsMap],
  );

  /**
   * Orgs this driver actually works for. Earnings are scoped to these so a
   * middleman's copy of an awarded trip never contributes a payout — the driver is
   * paid by their employer only.
   */
  const driverOrgIds = useMemo(
    () =>
      linkedDrivers
        .map((d) => String(d.organization_id ?? '').trim())
        .filter((id) => id !== ''),
    [linkedDrivers],
  );

  /** True only when real agreed payout terms exist — never inferred from an aggregate/estimated guess. */
  const hasAgreedPayoutTermsForTrip = useCallback(
    (t: tripsService.TripRow) =>
      resolveDriverTripPayoutTerms(t, payoutTermsForTrip(t)).hasAgreedPayoutTerms,
    [payoutTermsForTrip],
  );

  /** Same as tripEarnings(), but ₹0 for any trip with no agreed payout terms. */
  const gatedTripEarnings = useCallback(
    (t: tripsService.TripRow) =>
      hasAgreedPayoutTermsForTrip(t) ? tripEarnings(t, payoutTermsForTrip(t), driverOrgIds) : 0,
    [hasAgreedPayoutTermsForTrip, payoutTermsForTrip, driverOrgIds],
  );

  /**
   * Driver yield for a trip. Fleet uses agreed payout. Self-managed uses tagged
   * billed. Never shipper client_price.
   */
  const earningsRevenueForTrip = useCallback(
    (t: tripsService.TripRow) =>
      driverWalletTripRevenue(
        t,
        {
          isFleetDispatched: isFleetDispatchedTrip(t),
          hasAgreedPayoutTerms: hasAgreedPayoutTermsForTrip(t),
          payoutTerms: payoutTermsForTrip(t),
          driverOrgIds,
        },
        receivedAmountForTrip(receivedByTripId, t.id),
      ),
    [
      driverOrgIds,
      hasAgreedPayoutTermsForTrip,
      isFleetDispatchedTrip,
      payoutTermsForTrip,
      receivedByTripId,
    ],
  );

  const earningsListTrips = useMemo(() => {
    const list = trips.filter((t) => !isCancelledTripStatus(t.status));
    return [...list].sort((a, b) => {
      const da = new Date(
        a.completed_at ?? a.pickup_date ?? a.updated_at ?? a.created_at,
      ).getTime();
      const db = new Date(
        b.completed_at ?? b.pickup_date ?? b.updated_at ?? b.created_at,
      ).getTime();
      return db - da;
    });
  }, [trips]);

  const receivedLedgerEntries = useMemo(() => {
    // Settlement credits only (used for "received"/"settled" UI).
    return sortedLedgerEntries.filter((entry) => entry.type === 'settlement' && (Number(entry.amount) || 0) > 0);
  }, [sortedLedgerEntries]);

  const hasFleetPaidPendingToken = useCallback((raw?: string | null) => {
    const s = (raw ?? '').trim();
    if (!s) return false;
    // Token appended by fleet-side ledger-sync for "pending verification" entries.
    return /Sync\s*:\s*FLEET_PAID_PENDING/i.test(s);
  }, []);

  const isLegacyFleetPendingEvidence = useCallback((raw?: string | null) => {
    const s = (raw ?? '').trim();
    if (!s) return false;
    // Backward-compatibility for existing DB rows created before the explicit sync token rollout.
    // These rows typically still carry payment metadata or trip-commission wording.
    return /(\bUTR\b|\bMode\s*:|\bTrip\s*Commission\b|\bTrip\s*Payment\b|\bSettlement\b)/i.test(s);
  }, []);

  /** Sum (not "latest") of fleet-marked-paid pending amounts per trip_id — a trip can be
   * paid in multiple installments, each with its own pending row, so every unsettled
   * fleet-marked row must count, not just the most recent one. */
  const pendingFleetPaidTotalByTripId = useMemo(() => {
    const byTrip: Record<string, number> = {};
    for (let i = 0; i < ledgerEntries.length; i++) {
      const e = ledgerEntries[i];
      const tid = e.trip_id?.trim() || null;
      if (!tid) continue;
      if (e.type === 'settlement') continue;
      const amt = Number(e.amount) || 0;
      if (amt <= 0) continue;
      const desc = e.description;
      if (!hasFleetPaidPendingToken(desc) && !isLegacyFleetPendingEvidence(desc)) continue;
      byTrip[tid] = (byTrip[tid] ?? 0) + amt;
    }
    return byTrip;
  }, [ledgerEntries, hasFleetPaidPendingToken, isLegacyFleetPendingEvidence]);

  // Cash balance:
  // - trip-related cash includes verified settlements.
  // - if a trip is fleet-marked paid but not yet verified, show that pending-paid amount immediately.
  // - a trip can be paid in installments: only the portion of fleet-marked-paid amount
  //   still exceeding what's been verified-settled for that trip counts as pending, so a
  //   later installment isn't hidden just because an earlier installment was already verified.
  // - non-trip ledger entries (salary/reimbursement/etc) still affect cash as before.
  const _totalReceived = useMemo(() => {
    const verifiedTripReceived = Object.values(receivedByTripId).reduce(
      (sum, amount) => sum + (Number(amount) || 0),
      0,
    );
    const pendingTripReceived = Object.entries(
      pendingFleetPaidTotalByTripId,
    ).reduce((sum, [tripId, pendingAmt]) => {
      const settled = receivedByTripId[tripId] ?? 0;
      const remaining = Math.max(0, pendingAmt - settled);
      return sum + remaining;
    }, 0);
    const nonTripReceived = nonTripLedgerEntries.reduce(
      (sum, e) => sum + (Number(e.amount) || 0),
      0,
    );
    return Math.round(verifiedTripReceived + pendingTripReceived + nonTripReceived);
  }, [
    receivedByTripId,
    pendingFleetPaidTotalByTripId,
    nonTripLedgerEntries,
  ]);

  const extractUtr = useCallback((raw?: string | null) => {
    const s = (raw ?? '').trim();
    if (!s) return null;
    // Common formats: "UTR: 61229011223", "UTR 61229011223", "utr=61229011223"
    const m = s.match(/\bUTR\b\s*[:=]?\s*([0-9A-Za-z-]{8,24})\b/i);
    return m?.[1] ?? null;
  }, []);

  const derivePaymentMode = useCallback((raw?: string | null) => deriveDriverPaymentMode(raw), []);

  const buildCashReceiptHtml = useCallback((p: {
    title: string;
    amount: number;
    transactionId: string;
    utr: string;
    paymentMode: string;
    capturedAt: string;
    reference: string;
    settledTo: string;
    route?: string | null;
  }) => {
    const {
      title,
      amount,
      transactionId,
      utr,
      paymentMode,
      capturedAt,
      reference,
      settledTo,
      route,
    } = p;
    const safe = (s: string) =>
      String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial; margin: 0; color: #0f172a; }
      .page { padding: 24px; }
      .card { border: 1px solid #e2e8f0; border-radius: 18px; overflow: hidden; }
      .hero { padding: 28px 22px 20px; text-align: center; background: #f8fafc; }
      .check { width: 64px; height: 64px; border-radius: 999px; background: #dcfce7; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 14px; }
      .check svg { width: 30px; height: 30px; color: #16a34a; }
      .eyebrow { font-size: 10px; letter-spacing: 0.24em; text-transform: uppercase; color: #16a34a; margin-bottom: 10px; }
      .amount { font-size: 44px; font-weight: 700; letter-spacing: -0.04em; margin: 0; }
      .divider { border-top: 1px dashed #e2e8f0; }
      .rows { padding: 18px 18px 10px; }
      .row { display: flex; justify-content: space-between; gap: 14px; padding: 10px 0; }
      .k { font-size: 10px; letter-spacing: 0.22em; text-transform: uppercase; color: #64748b; min-width: 120px; }
      .v { font-size: 14px; font-weight: 600; color: #0f172a; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .footer { padding: 16px 18px 18px; font-size: 11px; color: #94a3b8; }
    </style>
  </head>
  <body>
    <div class="page">
      <div class="card">
        <div class="hero">
          <div class="check" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
          <div class="eyebrow">${safe(title)}</div>
          <p class="amount">₹${Math.round(amount).toLocaleString('en-IN')}</p>
        </div>
        <div class="divider"></div>
        <div class="rows">
          <div class="row"><div class="k">Transaction ID</div><div class="v">${safe(transactionId)}</div></div>
          <div class="row"><div class="k">UTR</div><div class="v">${safe(utr)}</div></div>
          <div class="row"><div class="k">Payment mode</div><div class="v">${safe(paymentMode)}</div></div>
          <div class="row"><div class="k">Captured at</div><div class="v">${safe(capturedAt)}</div></div>
          <div class="row"><div class="k">Reference</div><div class="v">${safe(reference)}</div></div>
          <div class="row"><div class="k">Settled to</div><div class="v">${safe(settledTo)}</div></div>
          ${route ? `<div class="row"><div class="k">Route</div><div class="v">${safe(route)}</div></div>` : ``}
        </div>
        <div class="footer">Generated from Pulse Driver · ${safe(capturedAt)}</div>
      </div>
    </div>
  </body>
</html>`;
  }, []);

  const shareCashReceiptPdf = useCallback(
    async (p: {
      title: string;
      amount: number;
      transactionId: string;
      utr: string;
      paymentMode: string;
      capturedAt: string;
      reference: string;
      settledTo: string;
      route?: string | null;
    }) => {
      const html = buildCashReceiptHtml(p);
      const file = await Print.printToFileAsync({ html: injectPulseWatermarkIntoHtml(html) });
      if (Platform.OS === 'web') {
        // Best-effort: open the generated file in a new tab.
        window.open(file.uri, '_blank');
        return;
      }
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert('Share unavailable', 'Sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/pdf',
        dialogTitle: 'Share receipt',
        UTI: 'com.adobe.pdf',
      });
    },
    [buildCashReceiptHtml],
  );

  const buildTripClaimHtml = useCallback((p: {
    fleetName: string;
    displayId: string;
    amount: number;
    from: string;
    to: string;
    status: string;
    capturedAt: string;
    driverName?: string | null;
    driverPhone?: string | null;
    tripDate?: string | null;
    /** DB salary_request id — printed on PDF for fleet reconciliation */
    paymentRequestId?: string | null;
  }) => {
    const safe = (s: string) =>
      String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    const driverLine = [p.driverName?.trim() || null, p.driverPhone?.trim() || null].filter(Boolean).join(' · ');
    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial; margin: 0; color: #0f172a; background: #ffffff; }
      .page { padding: 24px; }
      .card { border: 1px solid #e2e8f0; border-radius: 18px; overflow: hidden; }
      .hero { padding: 22px; background: #0b1220; color: #ffffff; }
      .eyebrow { font-size: 10px; letter-spacing: 0.24em; text-transform: uppercase; color: rgba(255,255,255,0.65); margin-bottom: 10px; }
      .title { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; margin: 0 0 8px; }
      .sub { font-size: 12px; color: rgba(255,255,255,0.62); margin: 0; }
      .amount { font-size: 38px; font-weight: 800; letter-spacing: -0.04em; margin: 14px 0 0; color: #fb923c; }
      .rows { padding: 18px; }
      .row { display: flex; justify-content: space-between; gap: 14px; padding: 10px 0; border-bottom: 1px dashed #e2e8f0; }
      .row:last-child { border-bottom: 0; }
      .k { font-size: 10px; letter-spacing: 0.22em; text-transform: uppercase; color: #64748b; min-width: 120px; }
      .v { font-size: 14px; font-weight: 600; color: #0f172a; text-align: right; white-space: normal; word-break: break-word; overflow-wrap: anywhere; }
      .footer { padding: 14px 18px 18px; font-size: 11px; color: #94a3b8; }
    </style>
  </head>
  <body>
    <div class="page">
      <div class="card">
        <div class="hero">
          <div class="eyebrow">Payment request · Trip settlement</div>
          <p class="title">${safe(p.displayId)}</p>
          <p class="sub">${safe(p.fleetName)}</p>
          <p class="sub">${safe(p.from)} → ${safe(p.to)}</p>
          ${driverLine ? `<p class="sub">${safe(driverLine)}</p>` : ``}
          ${p.tripDate ? `<p class="sub">${safe(p.tripDate)}</p>` : ``}
          <p class="amount">₹${Math.round(p.amount).toLocaleString('en-IN')}</p>
        </div>
        <div class="rows">
          ${p.paymentRequestId ? `<div class="row"><div class="k">Request reference</div><div class="v">${safe(p.paymentRequestId)}</div></div>` : ``}
          <div class="row"><div class="k">Request type</div><div class="v">Trip-based payment</div></div>
          <div class="row"><div class="k">Fleet</div><div class="v">${safe(p.fleetName)}</div></div>
          <div class="row"><div class="k">Status</div><div class="v">${safe(p.status)}</div></div>
          <div class="row"><div class="k">Captured at</div><div class="v">${safe(p.capturedAt)}</div></div>
          <div class="row"><div class="k">Trip</div><div class="v">${safe(p.displayId)}</div></div>
          <div class="row"><div class="k">Route</div><div class="v">${safe(`${p.from} → ${p.to}`)}</div></div>
        </div>
        <div class="footer">Share this PDF with your fleet accounts team. Generated from Pulse Driver · ${safe(p.capturedAt)}</div>
      </div>
    </div>
  </body>
</html>`;
  }, []);

  const shareTripClaimPdf = useCallback(
    async (p: {
      fleetName: string;
      displayId: string;
      amount: number;
      from: string;
      to: string;
      status: string;
      capturedAt: string;
      driverName?: string | null;
      driverPhone?: string | null;
      tripDate?: string | null;
      paymentRequestId?: string | null;
    }) => {
      const html = buildTripClaimHtml(p);
      const file = await Print.printToFileAsync({ html: injectPulseWatermarkIntoHtml(html) });
      if (Platform.OS === 'web') {
        window.open(file.uri, '_blank');
        return;
      }
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert('Share unavailable', 'Sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/pdf',
        dialogTitle: 'Share payment request (PDF)',
        UTI: 'com.adobe.pdf',
      });
    },
    [buildTripClaimHtml],
  );

  const buildBulkClaimHtml = useCallback((p: {
    driverName?: string | null;
    driverPhone?: string | null;
    generatedAt: string;
    groups: {
      fleetName: string;
      total: number;
      trips: { displayId: string; amount: number; date: string; route: string; status: string }[];
    }[];
  }) => {
    const safe = (s: string) =>
      String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    const driverLine = [p.driverName?.trim() || null, p.driverPhone?.trim() || null].filter(Boolean).join(' · ');
    const groupsHtml = p.groups
      .map((g) => {
        const tripsHtml = g.trips
          .map(
            (t) => `
            <div class="trip">
              <div class="tripTop">
                <div class="tripId">${safe(t.displayId)}</div>
                <div class="tripAmt">₹${Math.round(t.amount).toLocaleString('en-IN')}</div>
              </div>
              <div class="tripMeta">${safe(t.date)} · ${safe(t.status)}</div>
              <div class="tripRoute">${safe(t.route)}</div>
            </div>`,
          )
          .join('');
        return `
          <div class="group">
            <div class="groupHead">
              <div class="groupName">${safe(g.fleetName)}</div>
              <div class="groupTotal">₹${Math.round(g.total).toLocaleString('en-IN')}</div>
            </div>
            ${tripsHtml}
          </div>`;
      })
      .join('');

    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial; margin: 0; color: #0f172a; background: #ffffff; }
      .page { padding: 22px; }
      .hero { border: 1px solid #e2e8f0; border-radius: 18px; padding: 18px; background: #0b1220; color: #fff; }
      .eyebrow { font-size: 10px; letter-spacing: 0.24em; text-transform: uppercase; color: rgba(255,255,255,0.65); margin-bottom: 10px; }
      .title { font-size: 18px; font-weight: 700; margin: 0 0 6px; }
      .sub { font-size: 12px; color: rgba(255,255,255,0.62); margin: 0; }
      .group { margin-top: 16px; border: 1px solid #e2e8f0; border-radius: 18px; overflow: hidden; }
      .groupHead { display:flex; justify-content: space-between; gap: 14px; padding: 14px 16px; background: #f8fafc; border-bottom: 1px dashed #e2e8f0; }
      .groupName { font-size: 13px; font-weight: 700; }
      .groupTotal { font-size: 14px; font-weight: 800; color: #fb923c; }
      .trip { padding: 12px 16px; border-bottom: 1px solid #eef2f7; }
      .trip:last-child { border-bottom: 0; }
      .tripTop { display:flex; justify-content: space-between; gap: 12px; }
      .tripId { font-size: 12px; font-weight: 700; }
      .tripAmt { font-size: 12px; font-weight: 800; }
      .tripMeta { margin-top: 6px; font-size: 11px; color: #64748b; }
      .tripRoute { margin-top: 6px; font-size: 12px; color: #0f172a; word-break: break-word; overflow-wrap: anywhere; }
      .footer { margin-top: 14px; font-size: 11px; color: #94a3b8; }
    </style>
  </head>
  <body>
    <div class="page">
      <div class="hero">
        <div class="eyebrow">Pending trip claims</div>
        <div class="title">Claim summary</div>
        ${driverLine ? `<p class="sub">${safe(driverLine)}</p>` : ``}
        <p class="sub">Generated at ${safe(p.generatedAt)}</p>
      </div>
      ${groupsHtml}
      <div class="footer">Generated from Pulse Driver · ${safe(p.generatedAt)}</div>
    </div>
  </body>
</html>`;
  }, []);

  const shareBulkClaimPdf = useCallback(
    async (p: Parameters<typeof buildBulkClaimHtml>[0]) => {
      const html = buildBulkClaimHtml(p);
      const file = await Print.printToFileAsync({ html: injectPulseWatermarkIntoHtml(html) });
      if (Platform.OS === 'web') {
        window.open(file.uri, '_blank');
        return;
      }
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert('Share unavailable', 'Sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/pdf',
        dialogTitle: 'Share claim PDF',
        UTI: 'com.adobe.pdf',
      });
    },
    [buildBulkClaimHtml],
  );

  const buildTripSettlementHtml = useCallback((p: {
    fleetName: string;
    displayId: string;
    amount: number;
    transactionId: string;
    utr: string;
    paymentMode: string;
    capturedAt: string;
    route: string;
  }) => {
    const safe = (s: string) =>
      String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial; margin: 0; color: #0f172a; }
      .page { padding: 24px; }
      .card { border: 1px solid #e2e8f0; border-radius: 18px; overflow: hidden; }
      .hero { padding: 28px 22px 20px; text-align: center; background: #f8fafc; }
      .check { width: 64px; height: 64px; border-radius: 999px; background: #dcfce7; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 14px; }
      .check svg { width: 30px; height: 30px; color: #16a34a; }
      .eyebrow { font-size: 10px; letter-spacing: 0.24em; text-transform: uppercase; color: #16a34a; margin-bottom: 10px; }
      .amount { font-size: 44px; font-weight: 700; letter-spacing: -0.04em; margin: 0; }
      .sub { margin-top: 10px; font-size: 12px; color: #64748b; }
      .divider { border-top: 1px dashed #e2e8f0; }
      .rows { padding: 18px 18px 10px; }
      .row { display: flex; justify-content: space-between; gap: 14px; padding: 10px 0; }
      .k { font-size: 10px; letter-spacing: 0.22em; text-transform: uppercase; color: #64748b; min-width: 120px; }
      .v { font-size: 14px; font-weight: 600; color: #0f172a; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .footer { padding: 16px 18px 18px; font-size: 11px; color: #94a3b8; }
    </style>
  </head>
  <body>
    <div class="page">
      <div class="card">
        <div class="hero">
          <div class="check" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
          <div class="eyebrow">Settlement received</div>
          <p class="amount">₹${Math.round(p.amount).toLocaleString('en-IN')}</p>
          <div class="sub">${safe(p.displayId)} · ${safe(p.fleetName)}</div>
        </div>
        <div class="divider"></div>
        <div class="rows">
          <div class="row"><div class="k">Transaction ID</div><div class="v">${safe(p.transactionId)}</div></div>
          <div class="row"><div class="k">UTR</div><div class="v">${safe(p.utr)}</div></div>
          <div class="row"><div class="k">Payment mode</div><div class="v">${safe(p.paymentMode)}</div></div>
          <div class="row"><div class="k">Captured at</div><div class="v">${safe(p.capturedAt)}</div></div>
          <div class="row"><div class="k">Route</div><div class="v">${safe(p.route)}</div></div>
        </div>
        <div class="footer">Generated from Pulse Driver · ${safe(p.capturedAt)}</div>
      </div>
    </div>
  </body>
</html>`;
  }, []);

  const _shareTripSettlementPdf = useCallback(
    async (p: {
      fleetName: string;
      displayId: string;
      amount: number;
      transactionId: string;
      utr: string;
      paymentMode: string;
      capturedAt: string;
      route: string;
    }) => {
      const html = buildTripSettlementHtml(p);
      const file = await Print.printToFileAsync({ html: injectPulseWatermarkIntoHtml(html) });
      if (Platform.OS === 'web') {
        window.open(file.uri, '_blank');
        return;
      }
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert('Share unavailable', 'Sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/pdf',
        dialogTitle: 'Share receipt PDF',
        UTI: 'com.adobe.pdf',
      });
    },
    [buildTripSettlementHtml],
  );

  const _claimTripInAppAndShare = useCallback(
    async (p: { trip: tripsService.TripRow; displayId: string; fleetName: string; amount: number; from: string; to: string; status: string }) => {
      const { trip, displayId, fleetName, amount, from, to, status } = p;
      const driverId = trip.driver_id ?? linkedDrivers[0]?.id ?? null;
      // Route to the driver's OWN fleet-owner org, not trip.organization_id —
      // on an aggregator/subcontracted trip those can be different orgs.
      const orgId =
        linkedDrivers.find((d) => String(d.id) === String(driverId))?.organization_id ??
        trip.organization_id ??
        null;
      const reqAmount = Math.round(amount);
      if (!driverId || !orgId) return;
      if (!Number.isFinite(reqAmount) || reqAmount <= 0) return;

      setRequestPaymentLoadingTripId(trip.id);
      try {
        const { error, request } = await salaryRequestsService.createSalaryRequest(driverId, orgId, 'trip_based', reqAmount, {
          createdBy: profile?.uid ?? null,
          tripIds: [trip.id],
          note: `Request for payment (wallet): ${displayId}`,
        });
        if (error) {
          if (Platform.OS === 'web') window.alert(`Could not create claim: ${error.message}`);
          else Alert.alert('Could not create claim', error.message);
          return;
        }

        const capturedAt = phonePeMetaDate(trip.completed_at ?? trip.updated_at ?? trip.created_at);
        const driverRow = linkedDrivers.find((d) => String(d.id) === String(driverId)) ?? linkedDrivers[0] ?? null;
        const tripDate = new Date(trip.completed_at ?? trip.updated_at ?? trip.created_at ?? '').toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
        const paymentRequestId = request?.id ? String(request.id) : null;
        await shareTripClaimPdf({
          fleetName,
          displayId,
          amount: reqAmount,
          from,
          to,
          status,
          capturedAt,
          driverName: driverRow?.name ?? null,
          driverPhone: driverRow?.phone ?? null,
          tripDate,
          paymentRequestId,
        });

        const msg = buildTripClaimWhatsappMessage({
          fleetName,
          tripId: displayId,
          amount: reqAmount,
          status,
          from,
          to,
          tripDate,
          driverName: driverRow?.name ?? null,
          driverPhone: driverRow?.phone ?? null,
        });
        await openWhatsAppReminder(msg);
      } finally {
        if (walletAliveRef.current) setRequestPaymentLoadingTripId(null);
      }
    },
    [linkedDrivers, profile?.uid, shareTripClaimPdf, openWhatsAppReminder],
  );

  /** Latest trip-based payment reminder timestamp per trip (for 24h cooldown). */
  const earningsLastReminderAtByTripId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of salaryRequests) {
      if ((r.request_type || '').toLowerCase() !== 'trip_based') continue;
      const createdAt = r.created_at;
      if (!createdAt) continue;
      const at = new Date(createdAt).getTime();
      if (!Number.isFinite(at)) continue;
      for (const tid of r.trip_ids ?? []) {
        if (!tid) continue;
        const id = String(tid);
        const prev = map[id];
        if (!prev || at > new Date(prev).getTime()) {
          map[id] = createdAt;
        }
      }
    }
    return map;
  }, [salaryRequests]);

  /**
   * Trips already inside a pending / approved / paid payment request.
   * A second request for the same trip would let the fleet pay it twice, so
   * the reminder must not create another request while one is still open.
   */
  const openRequestStatusByTripId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of salaryRequests) {
      const status = String(r.status ?? '').toLowerCase();
      if (status !== 'pending' && status !== 'approved' && status !== 'paid') continue;
      for (const tid of r.trip_ids ?? []) {
        if (tid) map[String(tid)] = status;
      }
    }
    return map;
  }, [salaryRequests]);

  const openRequestMessage = useCallback(
    (trip: tripsService.TripRow): string | null => {
      const status = openRequestStatusByTripId[String(trip.id)];
      if (!status) return null;
      const displayId = getDriverTripDisplayNumber(trip, driverTripNumberById);
      return status === 'paid'
        ? `${displayId} was already paid through a payment request.`
        : `${displayId} is already in a payment request waiting for the fleet.`;
    },
    [openRequestStatusByTripId, driverTripNumberById],
  );

  /** Earnings follow-up: create in-app salary request (Pulse alert for fleet). */
  const sendEarningsPulseReminder = useCallback(
    async (tripId: string) => {
      const trip = completedTrips.find((t) => String(t.id) === String(tripId));
      if (!trip) {
        return { ok: false as const, errorMessage: 'Trip not found.' };
      }

      // Hard gate: never create a salary request for a trip with no agreed
      // payout terms (e.g. an aggregate/open trip assigned by a shipper with
      // no employer relationship). Do not fall through with an amount of 0 —
      // refuse outright.
      if (!hasAgreedPayoutTermsForTrip(trip)) {
        return { ok: false as const, errorMessage: 'No agreed payout terms for this trip.' };
      }

      const alreadyRequested = openRequestMessage(trip);
      if (alreadyRequested) {
        return { ok: false as const, errorMessage: alreadyRequested };
      }

      const lastAt = earningsLastReminderAtByTripId[String(trip.id)];
      if (lastAt) {
        const remaining = new Date(lastAt).getTime() + 24 * 60 * 60 * 1000 - Date.now();
        if (remaining > 0) {
          const hours = Math.ceil(remaining / (60 * 60 * 1000));
          return {
            ok: false as const,
            errorMessage: `Reminder already sent. Try again in about ${hours}h.`,
            lastReminderAt: lastAt,
          };
        }
      }

      // Salary / payment requests go only to the active employer — never the
      // shipper/dispatcher on trip.organization_id (aggregate / open loads).
      const employerTarget = employerSalaryTargetRef.current;
      if (!employerTarget?.orgId) {
        return {
          ok: false as const,
          errorMessage: 'No active employer connection. Connect to a fleet to request payment.',
        };
      }
      const orgId = employerTarget.orgId;
      const driverId =
        employerTarget.driverId ||
        trip.driver_id ||
        linkedDrivers[0]?.id ||
        null;
      const earned = Math.round(tripEarnings(trip, payoutTermsForTrip(trip)));
      const received = Math.round(receivedByTripId[trip.id] ?? 0);
      // Only the unpaid balance. (The old `|| earned` asked for the FULL amount
      // again when the trip was already fully received.)
      const reqAmount = Math.max(0, earned - received);
      const displayId = getDriverTripDisplayNumber(trip, driverTripNumberById);
      if (!driverId || !orgId) {
        return { ok: false as const, errorMessage: 'Missing driver or fleet for this trip.' };
      }
      if (!Number.isFinite(reqAmount) || reqAmount <= 0) {
        return { ok: false as const, errorMessage: 'Nothing pending to request.' };
      }

      setRequestPaymentLoadingTripId(trip.id);
      try {
        const { error, request } = await salaryRequestsService.createSalaryRequest(
          driverId,
          orgId,
          'trip_based',
          reqAmount,
          {
            createdBy: profile?.uid ?? null,
            tripIds: [trip.id],
            note: `Request for payment (earnings follow-up): ${displayId}`,
          },
        );
        if (error) {
          return { ok: false as const, errorMessage: error.message };
        }
        if (request && walletAliveRef.current) {
          setSalaryRequests((prev) => [request, ...prev.filter((r) => r.id !== request.id)]);
        }
        return {
          ok: true as const,
          paymentRequestId: request?.id ? String(request.id) : null,
          lastReminderAt: request?.created_at ?? new Date().toISOString(),
        };
      } finally {
        if (walletAliveRef.current) setRequestPaymentLoadingTripId(null);
      }
    },
    [
      completedTrips,
      linkedDrivers,
      profile?.uid,
      receivedByTripId,
      driverTripNumberById,
      earningsLastReminderAtByTripId,
      payoutTermsForTrip,
      hasAgreedPayoutTermsForTrip,
      openRequestMessage,
    ],
  );

  const shareEarningsFollowUpPdf = useCallback(
    async (input: { tripId: string; html: string; message: string }) => {
      setEarningsPdfSharingTripId(input.tripId);
      try {
        const file = await Print.printToFileAsync({
          html: injectPulseWatermarkIntoHtml(input.html),
        });
        if (Platform.OS === 'web') {
          window.open(file.uri, '_blank');
          return;
        }
        const canShare = await Sharing.isAvailableAsync();
        if (!canShare) {
          Alert.alert('Share unavailable', 'Sharing is not available on this device.');
          return;
        }
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Share payment request PDF (choose WhatsApp)',
          UTI: 'com.adobe.pdf',
        });
      } finally {
        if (walletAliveRef.current) setEarningsPdfSharingTripId(null);
      }
    },
    [],
  );

  /** Bulk earnings follow-up: one salary request for many trip_ids + total amount. */
  const sendEarningsBulkPulseReminder = useCallback(
    async (tripIds: string[]) => {
      const uniqueIds = Array.from(new Set(tripIds.map(String).filter(Boolean)));
      if (uniqueIds.length === 0) {
        return { ok: false as const, errorMessage: 'No trips selected.' };
      }

      const trips = uniqueIds
        .map((id) => completedTrips.find((t) => String(t.id) === id))
        .filter((t): t is tripsService.TripRow => Boolean(t));
      if (trips.length === 0) {
        return { ok: false as const, errorMessage: 'Trips not found.' };
      }

      // Always the active employer — never shipper/dispatcher trip.organization_id.
      const employerTarget = employerSalaryTargetRef.current;
      if (!employerTarget?.orgId) {
        return {
          ok: false as const,
          errorMessage: 'No active employer connection. Connect to a fleet to request payment.',
        };
      }
      const orgId = employerTarget.orgId;

      // Hard gate: refuse the whole batch if any selected trip has no agreed
      // payout terms — never create a request that includes a fabricated amount.
      const ungatedTrip = trips.find((trip) => !hasAgreedPayoutTermsForTrip(trip));
      if (ungatedTrip) {
        const displayId = getDriverTripDisplayNumber(ungatedTrip, driverTripNumberById);
        return {
          ok: false as const,
          errorMessage: `${displayId} has no agreed payout terms and can't be included in a request.`,
        };
      }

      for (const trip of trips) {
        const alreadyRequested = openRequestMessage(trip);
        if (alreadyRequested) {
          return { ok: false as const, errorMessage: alreadyRequested };
        }
      }

      for (const trip of trips) {
        const lastAt = earningsLastReminderAtByTripId[String(trip.id)];
        if (lastAt) {
          const remaining = new Date(lastAt).getTime() + 24 * 60 * 60 * 1000 - Date.now();
          if (remaining > 0) {
            const displayId = getDriverTripDisplayNumber(trip, driverTripNumberById);
            return {
              ok: false as const,
              errorMessage: `${displayId} already had a reminder in the last 24 hours.`,
              lastReminderAt: lastAt,
            };
          }
        }
      }

      const driverId =
        employerTarget.driverId ||
        trips[0].driver_id ||
        linkedDrivers[0]?.id ||
        null;
      if (!driverId) {
        return { ok: false as const, errorMessage: 'Missing driver for these trips.' };
      }

      let total = 0;
      for (const trip of trips) {
        const earned = Math.round(tripEarnings(trip, payoutTermsForTrip(trip)));
        const received = Math.round(receivedByTripId[trip.id] ?? 0);
        total += Math.max(0, earned - received);
      }
      if (!Number.isFinite(total) || total <= 0) {
        return { ok: false as const, errorMessage: 'Nothing pending to request.' };
      }

      setRequestPaymentLoadingTripId(trips[0].id);
      try {
        const { error, request } = await salaryRequestsService.createSalaryRequest(
          driverId,
          orgId,
          'trip_based',
          total,
          {
            createdBy: profile?.uid ?? null,
            tripIds: trips.map((t) => t.id),
            note: `Request for payment (earnings bulk follow-up): ${trips.length} trips`,
          },
        );
        if (error) {
          return { ok: false as const, errorMessage: error.message };
        }
        if (request && walletAliveRef.current) {
          setSalaryRequests((prev) => [request, ...prev.filter((r) => r.id !== request.id)]);
        }
        return {
          ok: true as const,
          paymentRequestId: request?.id ? String(request.id) : null,
          lastReminderAt: request?.created_at ?? new Date().toISOString(),
        };
      } finally {
        if (walletAliveRef.current) setRequestPaymentLoadingTripId(null);
      }
    },
    [
      completedTrips,
      linkedDrivers,
      profile?.uid,
      receivedByTripId,
      driverTripNumberById,
      earningsLastReminderAtByTripId,
      payoutTermsForTrip,
      hasAgreedPayoutTermsForTrip,
      openRequestMessage,
    ],
  );

  const { receivedTrips, filteredTrips } = useMemo(() => {
    const visibleTrips = [...completedTrips]
      .sort((a, b) => {
        const da = new Date(a.completed_at ?? a.updated_at ?? a.created_at).getTime();
        const db = new Date(b.completed_at ?? b.updated_at ?? b.created_at).getTime();
        return db - da;
      });

    const pending = visibleTrips.filter((t) => (receivedByTripId[t.id] ?? 0) === 0);
    const received = visibleTrips.filter((t) => (receivedByTripId[t.id] ?? 0) > 0);
    // Only trips with actual agreed payout terms contribute to the totals —
    // an aggregate/direct-shipper trip with no agreed terms is worth ₹0, not
    // a 10%-of-price guess. gatedTripEarnings also scopes to driverOrgIds.
    const pendingSum = pending.reduce((s, t) => s + gatedTripEarnings(t), 0);
    const receivedSum = received.reduce((s, t) => s + gatedTripEarnings(t), 0);
    const list =
      transactionFilter === 'pending'
        ? pending
        : transactionFilter === 'received'
          ? received
          : visibleTrips;
    return {
      pendingTrips: pending,
      receivedTrips: received,
      filteredTrips: list,
      pendingTotal: pendingSum,
      receivedTotal: receivedSum,
    };
  }, [completedTrips, receivedByTripId, transactionFilter, gatedTripEarnings]);

  /** UPI-style: trips grouped by date section (Today, Yesterday, 5 Mar, ...) */
  const _transactionSections = useMemo(() => {
    const list = filteredTrips.slice(0, 50);
    const bySection: { sectionLabel: string; dateKey: string; trips: typeof list }[] = [];
    let currentKey = '';
    let currentGroup: typeof list = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const raw = t.completed_at ?? t.updated_at ?? t.created_at ?? '';
      const dateKey = raw ? new Date(raw).toISOString().slice(0, 10) : '';
      if (dateKey !== currentKey) {
        if (currentGroup.length > 0) {
          const first = currentGroup[0];
          bySection.push({
            sectionLabel: formatTransactionDateSection(first.completed_at ?? first.updated_at ?? first.created_at ?? ''),
            dateKey: currentKey,
            trips: currentGroup,
          });
        }
        currentKey = dateKey;
        currentGroup = [t];
      } else {
        currentGroup.push(t);
      }
    }
    if (currentGroup.length > 0) {
      const first = currentGroup[0];
      bySection.push({
        sectionLabel: formatTransactionDateSection(first.completed_at ?? first.updated_at ?? first.created_at ?? ''),
        dateKey: currentKey,
        trips: currentGroup,
      });
    }
    return bySection;
  }, [filteredTrips]);

  const _receivedTripSections = useMemo(() => {
    const list = receivedTrips.slice(0, 50);
    const bySection: { sectionLabel: string; dateKey: string; trips: typeof list }[] = [];
    let currentKey = '';
    let currentGroup: typeof list = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const raw = t.completed_at ?? t.updated_at ?? t.created_at ?? '';
      const dateKey = raw ? new Date(raw).toISOString().slice(0, 10) : '';
      if (dateKey !== currentKey) {
        if (currentGroup.length > 0) {
          const first = currentGroup[0];
          bySection.push({
            sectionLabel: formatTransactionDateSection(first.completed_at ?? first.updated_at ?? first.created_at ?? ''),
            dateKey: currentKey,
            trips: currentGroup,
          });
        }
        currentKey = dateKey;
        currentGroup = [t];
      } else {
        currentGroup.push(t);
      }
    }
    if (currentGroup.length > 0) {
      const first = currentGroup[0];
      bySection.push({
        sectionLabel: formatTransactionDateSection(first.completed_at ?? first.updated_at ?? first.created_at ?? ''),
        dateKey: currentKey,
        trips: currentGroup,
      });
    }
    return bySection;
  }, [receivedTrips]);

  /** Cash card: pulse + watermark motion (reference wallet hero). */
  const cashCardSparklePulse = useSharedValue(0);
  const cashCardWatermarkDrift = useSharedValue(0);
  useEffect(() => {
    cashCardSparklePulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.2, { duration: 1500 })
      ),
      -1,
      false
    );
    cashCardWatermarkDrift.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 4000, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 4000 })
      ),
      -1,
      false
    );
  }, [cashCardSparklePulse, cashCardWatermarkDrift]);

  /** Narrow band so the Sparkles glyph reads as steady (wide opacity looked like flashing). */
  const cashSparkleAnimStyle = useAnimatedStyle(() => ({
    opacity: 0.88 + cashCardSparklePulse.value * 0.12,
    transform: [{ scale: 0.97 + cashCardSparklePulse.value * 0.03 }],
  }));

  const cashWatermarkAnimStyle = useAnimatedStyle(() => ({
    opacity: 0.1 + cashCardWatermarkDrift.value * 0.08,
    transform: [
      { rotate: (-8 + cashCardWatermarkDrift.value * 16) + 'deg' },
      { translateY: cashCardWatermarkDrift.value * 6 - 3 },
    ],
  }));

  /** Salary request: all connected fleets. Org name resolved from invite → DB org name → fallback. */
  /**
   * org_id → name, sourced from the driver's own trips. `organizations` RLS is
   * is_org_member(id) and a driver is never a member of the org that hires them,
   * so the embedded `d.organizations` join comes back null and every name fell
   * through to the literal 'Fleet'. trips_driver_view resolves the name
   * server-side, so the trips list is the only client-visible source of truth.
   */
  const orgNameFromTrips = useMemo(() => {
    const map: Record<string, string> = {};
    trips.forEach((t) => {
      const orgId = String(t.organization_id ?? '');
      const name = t.organization_name?.trim();
      if (orgId && name && !map[orgId]) map[orgId] = name;
    });
    return map;
  }, [trips]);

  const salaryRequestOrgOptions = useMemo(() => {
    const accepted = invites.filter((i) => (i.status || '').toLowerCase() === 'accepted');
    const acceptedOrgIds = new Set(
      accepted.map((i) => String(i.from_organization_id ?? '')).filter(Boolean),
    );
    const hasPayArrangement = (d: driversService.DriverRow): boolean =>
      (d.payable_amount != null && Number(d.payable_amount) > 0) ||
      (d.commission_percent != null && Number(d.commission_percent) > 0) ||
      (d.commission_per_km != null && Number(d.commission_per_km) > 0) ||
      accepted.some(
        (i) =>
          String(i.from_organization_id ?? '') === String(d.organization_id ?? '') &&
          (
            (i.payable_amount != null && Number(i.payable_amount) > 0) ||
            (i.commission_percent != null && Number(i.commission_percent) > 0) ||
            (i.commission_per_km != null && Number(i.commission_per_km) > 0)
          ),
      );

    // Employers only — never shipper / client tracking links.
    // Prefer accepted fleet invite; without invites, require explicit pay terms.
    const activeEmployers = linkedDrivers.filter((d) => {
      if (!isActiveFleetMembership(d, accepted)) return false;
      if (!driversService.isSalaryEligibleDriver(d)) return false;
      const orgId = String(d.organization_id ?? '');
      if (!orgId) return false;
      if (acceptedOrgIds.size > 0) return acceptedOrgIds.has(orgId);
      return hasPayArrangement(d);
    });
    return activeEmployers.map((d) => {
      const inv = accepted.find(
        (i) => String(i.from_organization_id || '') === String(d.organization_id || '')
      );
      const inviteName =
        (inv as { from_org_name?: string | null } | undefined)?.from_org_name?.trim() || null;
      const dbOrgName = (d.organizations as { name?: string } | null | undefined)?.name?.trim() || null;
      const tripOrgName = orgNameFromTrips[String(d.organization_id ?? '')] ?? null;
      const resolved = inviteName ?? dbOrgName ?? tripOrgName ?? 'Fleet';
      return {
        driverId: d.id,
        orgId: d.organization_id,
        orgName: resolved,
      };
    });
  }, [linkedDrivers, invites, orgNameFromTrips]);

  /** org_id → org display name, covering ALL linked orgs (including left) + all invites. */
  const orgNameById = useMemo(() => {
    const map: Record<string, string> = {};
    linkedDrivers.forEach((d) => {
      const orgId = String(d.organization_id ?? '');
      if (!orgId) return;
      const name = (d.organizations as { name?: string } | null | undefined)?.name?.trim();
      if (name && !map[orgId]) map[orgId] = name;
    });
    invites.forEach((i) => {
      const orgId = String(i.from_organization_id ?? '');
      if (!orgId) return;
      const name = i.from_org_name?.trim();
      if (name && !map[orgId]) map[orgId] = name;
    });
    // Last resort: names resolved by trips_driver_view. Covers dispatching orgs the
    // driver has no invite/membership row for (RLS blocks reading them directly).
    Object.entries(orgNameFromTrips).forEach(([orgId, name]) => {
      if (!map[orgId]) map[orgId] = name;
    });
    return map;
  }, [linkedDrivers, invites, orgNameFromTrips]);

  /** org_id → branding (invite RPC fields + org owner logo/seed/url from DB). */
  const orgAvatarById = useMemo(() => {
    const map: Record<
      string,
      { logoUrl: string | null; avatarUrl: string | null; avatarSeed: string | null }
    > = {};
    for (const [orgId, row] of Object.entries(fetchedOrgBrandingById)) {
      map[orgId] = {
        logoUrl: row.logoUrl,
        avatarUrl: row.avatarUrl,
        avatarSeed: row.avatarSeed,
      };
    }
    invites.forEach((i) => {
      const orgId = String(i.from_organization_id ?? '');
      if (!orgId) return;
      const prev = map[orgId];
      const inviteLogo = (i.from_org_logo_url ?? '').trim();
      const inviteUrl = (i.from_org_avatar_url ?? '').trim();
      const inviteSeed = (i.from_org_avatar_seed ?? '').trim();
      // Prefer invite branding when present; never let empty invite strings wipe
      // owner seed/logo fetched via get_org_branding_for_driver.
      map[orgId] = {
        logoUrl: inviteLogo || prev?.logoUrl || null,
        avatarUrl: inviteUrl || prev?.avatarUrl || null,
        avatarSeed: inviteSeed || prev?.avatarSeed || null,
      };
    });
    return map;
  }, [invites, fetchedOrgBrandingById]);

  useEffect(() => {
    let cancelled = false;
    const orgIds = [
      ...invites.map((i) => String(i.from_organization_id ?? '').trim()),
      ...trips.flatMap((t) => [
        String(t.organization_id ?? '').trim(),
        String(t.supplier_id ?? '').trim(),
      ]),
      ...linkedDrivers.map((d) => String(d.organization_id ?? '').trim()),
    ].filter((id) => id.length > 0);
    if (orgIds.length === 0) {
      setFetchedOrgBrandingById({});
      return;
    }
    void fetchOrgBrandingByIds(orgIds).then((map) => {
      if (!cancelled) setFetchedOrgBrandingById(map);
    });
    return () => {
      cancelled = true;
    };
  }, [invites, trips, linkedDrivers]);

  const fleetCards = useMemo(() => {
    return salaryRequestOrgOptions.map((fleet) => {
      const fleetTrips = completedTrips.filter(
        (trip) =>
          String(trip.organization_id ?? '') === String(fleet.orgId) &&
          String(trip.driver_id ?? '') === String(fleet.driverId),
      );
      const earned = Math.round(fleetTrips.reduce((sum, trip) => sum + tripEarnings(trip, payoutTermsForTrip(trip), driverOrgIds), 0));
      // Received for trip progress = only verified settlements.
      const received = Math.round(
        ledgerEntries
          .filter(
            (entry) =>
              entry.type === 'settlement' &&
              !!entry.trip_id &&
              String(entry.organization_id ?? '') === String(fleet.orgId) &&
              String(entry.driver_id ?? '') === String(fleet.driverId),
          )
          .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0),
      );
      const pending = Math.max(0, earned - received);
      const progress = earned > 0 ? Math.min(100, Math.round((received / earned) * 100)) : 0;

      return {
        ...fleet,
        tripsCompleted: fleetTrips.length,
        earned,
        received,
        pending,
        progress,
      };
    });
  }, [salaryRequestOrgOptions, completedTrips, ledgerEntries]);

  /**
   * Org IDs that are (or were) employers — have/had a formal pay arrangement.
   * left_at is NOT filtered: a trip assigned by a former employer is still a fleet trip.
   *
   * When the driver has any accepted invites, ONLY those invite orgs qualify as employers
   * (prevents client orgs that merely set payable_amount from being misclassified).
   * When there are no accepted invites at all, fall back to pay-arrangement-only check.
   */
  const employerOrgIdSet = useMemo(() => {
    // Same pay-arrangement gate as isEmployerOrgAtDate in tripJourneyItems.
    const salaryOrgIds = new Set(
      salaryRequests.map((r) => String(r.organization_id ?? '')).filter(Boolean),
    );
    const hasPayArrangement = (orgId: string): boolean => {
      if (salaryOrgIds.has(orgId)) return true;
      if (linkedDrivers.some(
        (d) =>
          String(d.organization_id ?? '') === orgId &&
          (
            (d.payable_amount     != null && Number(d.payable_amount)     > 0) ||
            (d.commission_percent != null && Number(d.commission_percent) > 0) ||
            (d.commission_per_km  != null && Number(d.commission_per_km)  > 0)
          ),
      )) return true;
      if (invites.some(
        (i) =>
          String(i.from_organization_id ?? '') === orgId &&
          (i.status || '').toLowerCase() === 'accepted' &&
          (
            (i.payable_amount     != null && Number(i.payable_amount)     > 0) ||
            (i.commission_percent != null && Number(i.commission_percent) > 0) ||
            (i.commission_per_km  != null && Number(i.commission_per_km)  > 0)
          ),
      )) return true;
      return false;
    };

    const set = new Set<string>();
    // Path 1: accepted fleet invite + pay arrangement
    invites
      .filter((i) => (i.status || '').toLowerCase() === 'accepted')
      .forEach((i) => {
        const orgId = String(i.from_organization_id ?? '');
        if (orgId && hasPayArrangement(orgId)) set.add(orgId);
      });
    // Path 2: non-tracking-only active membership + pay arrangement
    linkedDrivers.forEach((d) => {
      if (d.left_at) return;
      if (d.tracking_only === true) return;
      const orgId = String(d.organization_id ?? '');
      if (orgId && hasPayArrangement(orgId)) set.add(orgId);
    });
    return set;
  }, [linkedDrivers, invites, salaryRequests]);

  const tripJourneyItems = useMemo(() => {
    // Orgs to which the driver has explicitly submitted salary requests.
    // Salary requests are fleet-only (drivers don't submit salary requests to shippers),
    // making this the strongest employer signal available.
    const salaryHistoryOrgIds = new Set(
      salaryRequests.map((r) => String(r.organization_id ?? '')).filter(Boolean),
    );

    return completedTrips.map((trip) => {
      const tripOrgId = String(trip.organization_id ?? '');
      const tripDateRaw = trip.pickup_date ?? trip.started_at ?? trip.created_at ?? '';
      const tripTs = tripDateRaw ? new Date(tripDateRaw).getTime() : Date.now();

      // ── Employer classification ──────────────────────────────────────────────
      //
      // An org is a fleet EMPLOYER only when the driver has BOTH:
      //   A) A formal connection signal (accepted invite or non-tracking membership row)
      //   B) A pay-arrangement signal (salary/commission terms set OR salary request history)
      //
      // The pay-arrangement check is critical because shippers (Mohana) can also
      // send fleet invites or create non-tracking rows for trip-tracking purposes,
      // yet they never set pay terms and the driver never requests salary from them.
      //
      // Excluded explicitly:
      //   • tracking_only = true  — phone-assignment stubs created by open trips
      //   • accepted invite alone — shippers connect via invites too; need pay terms
      //   • supplier_id field     — dispatcher (org_id) is what matters here

      // True when this org has any pay arrangement with the driver.
      const hasPayArrangement = (orgId: string): boolean => {
        // Strongest signal: driver explicitly sent a salary request to this org
        if (salaryHistoryOrgIds.has(orgId)) return true;
        // Pay amounts set in the driver row (salary/commission contract)
        if (linkedDrivers.some(
          (d) =>
            String(d.organization_id ?? '') === orgId &&
            (
              (d.payable_amount     != null && Number(d.payable_amount)     > 0) ||
              (d.commission_percent != null && Number(d.commission_percent) > 0) ||
              (d.commission_per_km  != null && Number(d.commission_per_km)  > 0)
            ),
        )) return true;
        // Pay amounts baked into the accepted invite
        if (invites.some(
          (i) =>
            String(i.from_organization_id ?? '') === orgId &&
            (i.status || '').toLowerCase() === 'accepted' &&
            (
              (i.payable_amount     != null && Number(i.payable_amount)     > 0) ||
              (i.commission_percent != null && Number(i.commission_percent) > 0) ||
              (i.commission_per_km  != null && Number(i.commission_per_km)  > 0)
            ),
        )) return true;
        return false;
      };

      const isEmployerOrgAtDate = (orgId: string): boolean => {
        if (!orgId) return false;
        // Must have a pay arrangement — rules out shippers who invited for tracking
        if (!hasPayArrangement(orgId)) return false;

        // Path 1: accepted fleet invite (+ pay arrangement already confirmed above)
        const hasAcceptedInvite = invites.some(
          (i) =>
            (i.status || '').toLowerCase() === 'accepted' &&
            String(i.from_organization_id ?? '') === orgId,
        );
        if (hasAcceptedInvite) return true;

        // Path 2: non-tracking membership row, active at trip time
        return linkedDrivers.some((d) => {
          if (String(d.organization_id ?? '') !== orgId) return false;
          if (d.tracking_only === true) return false;
          if (d.left_at) {
            const leftTs = new Date(d.left_at).getTime();
            if (leftTs < tripTs - 24 * 60 * 60 * 1000) return false;
          }
          return true;
        });
      };

      // Fleet trip = employer (Aiman Logs) dispatched this trip directly to the driver.
      // Open trip  = any shipper/non-employer (Mohana) sent the trip — even if the employer
      //              appears as supplier_id on that trip, the dispatcher is NOT the employer.
      // Rule: check ONLY organization_id (the dispatcher). supplier_id is irrelevant here.
      const isFleetOwnerTrip = isEmployerOrgAtDate(tripOrgId);

      const fleetOrgName =
        salaryRequestOrgOptions.find(
          (o) =>
            String(o.orgId ?? '') === String(trip.organization_id ?? '') &&
            String(o.driverId ?? '') === String(trip.driver_id ?? ''),
        )?.orgName ??
        salaryRequestOrgOptions.find((o) => String(o.orgId ?? '') === String(trip.organization_id ?? ''))?.orgName ??
        null;

      // For direct trips always resolve the assigning org's name so it matches the avatar.
      // orgNameById only covers orgs the driver is linked to (invite/membership rows),
      // so it misses orgs that merely dispatched a trip — those fell through to the
      // generic 'Fleet' label. trip.organization_name comes from trips_driver_view,
      // which resolves it server-side because `organizations` RLS blocks drivers.
      const assigningOrgName =
        orgNameById[String(trip.organization_id ?? '')] ??
        (trip.organization_name?.trim() || null);
      const provider = isFleetOwnerTrip
        ? (fleetOrgName ?? assigningOrgName ?? 'Fleet')
        : (fleetOrgName ?? assigningOrgName ?? 'Assigned Trip');

      const view = buildDriverTripSettlementView({
        trip,
        ledgerEntries,
        fleetOrgName: provider,
        driverTripNumberById,
        tripCompleted: true,
        isFleetLinked: isFleetOwnerTrip,
      });

      const status: 'Pending' | 'Action Required' | 'Settled' =
        view.status === 'settled'
          ? 'Settled'
          : view.status === 'action_required'
            ? 'Action Required'
            : 'Pending';

      return {
        trip,
        id: view.displayId,
        rawDate: trip.completed_at ?? trip.updated_at ?? trip.created_at ?? '',
        date: formatTransactionDateSection(trip.completed_at ?? trip.updated_at ?? trip.created_at ?? ''),
        amount: view.amount,
        expectedAmount: view.expectedAmount,
        outstandingAmount: view.outstandingAmount,
        writeOffAmount: view.writeOffAmount,
        hasPaymentShortfall: view.hasPaymentShortfall,
        partialPaymentAccepted: view.partialPaymentAccepted,
        status,
        subStatus: view.statusLabel,
        isSalary: view.isSalary,
        provider,
        isFleetOwnerTrip,
        from: view.from,
        to: view.to,
        time: new Date(trip.completed_at ?? trip.updated_at ?? trip.created_at ?? '').toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }),
        fleetPendingLedger: view.fleetPendingLedger,
      };
    });
  }, [completedTrips, ledgerEntries, salaryRequestOrgOptions, orgNameById, driverTripNumberById, linkedDrivers, invites, salaryRequests]);

  const isFleetMarkedAwaitingVerify = useCallback(
    (item: (typeof tripJourneyItems)[number]) =>
      item.status !== 'Settled' && !!item.fleetPendingLedger,
    [],
  );

  const pastLinkedDrivers = useMemo(
    () =>
      [...linkedDrivers.filter((d) => !!d.left_at)].sort(
        (a, b) => new Date(b.left_at!).getTime() - new Date(a.left_at!).getTime(),
      ),
    [linkedDrivers],
  );

  const currentEmployer = useMemo(() => {
    // A formal accepted invite is the authoritative employer signal.
    // Orgs that merely have a drivers row with pay set (but no accepted invite)
    // are clients/dispatchers, NOT employers — prevents e.g. GOGOX overriding MK Logistics.
    const acceptedOrgIds = new Set(
      invites
        .filter((i) => (i.status || '').toLowerCase() === 'accepted')
        .map((i) => String(i.from_organization_id ?? ''))
        .filter(Boolean),
    );

    const accepted = invites.filter((i) => (i.status || '').toLowerCase() === 'accepted');

    // Primary: accepted invite + explicit pay arrangement (strongest signal)
    const withInviteAndPay = fleetCards.find((f) => {
      if (!acceptedOrgIds.has(String(f.orgId ?? ''))) return false;
      const d = linkedDrivers.find(
        (row) =>
          isActiveFleetMembership(row, accepted) &&
          String(row.organization_id ?? '') === String(f.orgId ?? ''),
      );
      return (
        d &&
        (
          (d.payable_amount != null && d.payable_amount > 0) ||
          (d.commission_percent != null && d.commission_percent > 0) ||
          (d.commission_per_km != null && d.commission_per_km > 0)
        )
      );
    });
    if (withInviteAndPay) return withInviteAndPay;

    // Secondary: accepted invite + monthly salary requests
    const monthlySalaryOrgIds = new Set(
      salaryRequests
        .filter((r) => r.request_type === 'monthly')
        .map((r) => String(r.organization_id ?? ''))
        .filter(Boolean),
    );
    const withInviteAndMonthly = fleetCards.find(
      (f) =>
        acceptedOrgIds.has(String(f.orgId ?? '')) &&
        monthlySalaryOrgIds.has(String(f.orgId ?? '')),
    );
    if (withInviteAndMonthly) return withInviteAndMonthly;

    // Tertiary: accepted invite + any salary request
    const anySalaryOrgIds = new Set(
      salaryRequests.map((r) => String(r.organization_id ?? '')).filter(Boolean),
    );
    const withInviteAndSalary = fleetCards.find(
      (f) =>
        acceptedOrgIds.has(String(f.orgId ?? '')) &&
        anySalaryOrgIds.has(String(f.orgId ?? '')),
    );
    if (withInviteAndSalary) return withInviteAndSalary;

    // Quaternary: accepted invite only (no salary data yet — new relationship)
    const withInviteOnly = fleetCards.find((f) => acceptedOrgIds.has(String(f.orgId ?? '')));
    if (withInviteOnly) return withInviteOnly;

    // Recover stale reconnect: invite accepted after leave_fleet but left_at was not cleared (legacy RPC bug).
    const acceptedSorted = invites
      .filter((i) => (i.status || '').toLowerCase() === 'accepted')
      .sort(
        (a, b) =>
          new Date(b.responded_at ?? b.created_at).getTime() -
          new Date(a.responded_at ?? a.created_at).getTime(),
      );
    for (const inv of acceptedSorted) {
      const orgId = String(inv.from_organization_id ?? '');
      if (!orgId) continue;
      const d = linkedDrivers.find((row) => String(row.organization_id ?? '') === orgId);
      if (!d?.left_at || !inv.responded_at) continue;
      if (new Date(inv.responded_at).getTime() < new Date(d.left_at).getTime()) continue;
      const orgName =
        inv.from_org_name?.trim() ||
        (d.organizations as { name?: string } | null | undefined)?.name?.trim() ||
        orgNameById[orgId] ||
        'Fleet';
      const fleetTrips = completedTrips.filter(
        (trip) =>
          String(trip.organization_id ?? '') === orgId &&
          String(trip.driver_id ?? '') === String(d.id),
      );
      const earned = Math.round(fleetTrips.reduce((sum, trip) => sum + tripEarnings(trip, payoutTermsForTrip(trip), driverOrgIds), 0));
      const received = Math.round(
        ledgerEntries
          .filter(
            (entry) =>
              entry.type === 'settlement' &&
              !!entry.trip_id &&
              String(entry.organization_id ?? '') === orgId &&
              String(entry.driver_id ?? '') === String(d.id),
          )
          .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0),
      );
      return {
        driverId: d.id,
        orgId,
        orgName,
        tripsCompleted: fleetTrips.length,
        earned,
        received,
        pending: Math.max(0, earned - received),
        progress: earned > 0 ? Math.min(100, Math.round((received / earned) * 100)) : 0,
      };
    }

    // Last resort: pay arrangement with no invite (legacy / manual add flows)
    const withPayNoInvite = fleetCards.find((f) => {
      const d = linkedDrivers.find(
        (row) =>
          isActiveFleetMembership(row, accepted) &&
          String(row.organization_id ?? '') === String(f.orgId ?? ''),
      );
      return (
        d &&
        (
          (d.payable_amount != null && d.payable_amount > 0) ||
          (d.commission_percent != null && d.commission_percent > 0) ||
          (d.commission_per_km != null && d.commission_per_km > 0)
        )
      );
    });
    if (withPayNoInvite) return withPayNoInvite;

    // Final fallback: every tier above requires a pay/invite/salary signal —
    // none of them fire for a driver who is genuinely on an org's active
    // roster (isActiveFleetMembership) but has no pay terms configured yet
    // (e.g. a brand-new relationship, or an org linked purely through Reach
    // referral rewards with no trip-based salary/commission at all). That
    // driver still has a real employer, just no financial data behind it —
    // only apply this when exactly one active membership exists, so we never
    // guess which of several is "current" the way the tiers above can.
    const activeMemberships = linkedDrivers.filter((row) => isActiveFleetMembership(row, accepted));
    if (activeMemberships.length === 1) {
      const onlyActive = activeMemberships[0]!;
      const orgId = String(onlyActive.organization_id ?? '');
      const match = fleetCards.find((f) => String(f.orgId ?? '') === orgId);
      if (match) return match;
    }

    return null;
  }, [fleetCards, linkedDrivers, invites, salaryRequests, completedTrips, ledgerEntries, orgNameById]);

  useEffect(() => {
    if (!currentEmployer?.orgId) {
      employerSalaryTargetRef.current = null;
      return;
    }
    employerSalaryTargetRef.current = {
      orgId: String(currentEmployer.orgId),
      driverId: String(currentEmployer.driverId ?? ''),
    };
  }, [currentEmployer]);

  const pastEmployerFleetCards = useMemo(() => {
    const accepted = invites.filter((i) => (i.status || '').toLowerCase() === 'accepted');
    return pastLinkedDrivers.map((d) => {
      const orgId = String(d.organization_id ?? '');
      const inv = accepted.find((i) => String(i.from_organization_id ?? '') === orgId);
      const invName = (inv as { from_org_name?: string | null } | undefined)?.from_org_name?.trim() || null;
      const dbOrgName = (d.organizations as { name?: string } | null | undefined)?.name?.trim() || null;
      const orgName = invName ?? dbOrgName ?? orgNameById[orgId] ?? 'Fleet';
      const fleetTrips = completedTrips.filter(
        (t) =>
          String(t.organization_id ?? '') === orgId &&
          String(t.driver_id ?? '') === String(d.id),
      );
      const earned = Math.round(fleetTrips.reduce((sum, t) => sum + tripEarnings(t, payoutTermsForTrip(t), driverOrgIds), 0));
      return {
        driverId: d.id,
        orgId,
        orgName,
        tripsCompleted: fleetTrips.length,
        earned,
        joinedAt: d.created_at,
        leftAt: d.left_at!,
      };
    });
  }, [pastLinkedDrivers, completedTrips, invites, orgNameById]);

  /** All former (and leftover current) fleet employers — DCO history preview. */
  const preDcoFleetHistoryCards = useMemo(() => {
    const past: Array<{
      orgId: string;
      orgName: string;
      driverId: string;
      earned: number;
      pending: number;
      received: number;
      tripsCompleted: number;
      joinedAt: string;
      leftAt: string | null;
      isCurrent: boolean;
    }> = pastEmployerFleetCards
      .filter((past) => {
        const row = pastLinkedDrivers.find((d) => d.id === past.driverId);
        return row?.tracking_only !== true;
      })
      .map((past) => {
        const fleetTrips = completedTrips.filter(
          (t) =>
            String(t.organization_id ?? '') === String(past.orgId ?? '') &&
            String(t.driver_id ?? '') === String(past.driverId ?? ''),
        );
        const received = Math.round(
          fleetTrips.reduce((sum, t) => sum + (Number(receivedByTripId[t.id] ?? 0) || 0), 0),
        );
        const pending = Math.max(0, past.earned - received);
        return {
          orgId: String(past.orgId ?? ''),
          orgName: past.orgName,
          driverId: past.driverId,
          earned: past.earned,
          pending,
          received,
          tripsCompleted: past.tripsCompleted,
          joinedAt: past.joinedAt,
          leftAt: past.leftAt ?? null,
          isCurrent: false,
        };
      })
      .filter((row) => row.orgId.length > 0);

    if (isDco && currentEmployer?.orgId) {
      const orgId = String(currentEmployer.orgId ?? '');
      if (orgId && !past.some((row) => row.orgId === orgId)) {
        const joinedAt =
          linkedDrivers.find(
            (d) => !d.left_at && String(d.organization_id ?? '') === orgId,
          )?.created_at ?? new Date().toISOString();
        past.unshift({
          orgId,
          orgName: currentEmployer.orgName,
          driverId: String(currentEmployer.driverId ?? ''),
          earned: currentEmployer.earned,
          pending: currentEmployer.pending,
          received: currentEmployer.received,
          tripsCompleted: currentEmployer.tripsCompleted,
          joinedAt,
          leftAt: null,
          isCurrent: true,
        });
      }
    }
    return past;
  }, [
    pastEmployerFleetCards,
    pastLinkedDrivers,
    completedTrips,
    receivedByTripId,
    isDco,
    currentEmployer,
    linkedDrivers,
  ]);

  const preDcoFleetHistoryTrips = useMemo(() => {
    const key = new Set(
      preDcoFleetHistoryCards.flatMap((f) => [`${f.orgId}:${f.driverId}`, f.orgId]),
    );
    const nameByOrg = new Map(preDcoFleetHistoryCards.map((f) => [f.orgId, f.orgName]));
    return [...completedTrips]
      .filter((t) => {
        const orgId = String(t.organization_id ?? '');
        const driverId = String(t.driver_id ?? '');
        return key.has(`${orgId}:${driverId}`) || key.has(orgId);
      })
      .sort((a, b) => {
        const da = new Date(a.completed_at ?? a.updated_at ?? a.created_at).getTime();
        const db = new Date(b.completed_at ?? b.updated_at ?? b.created_at).getTime();
        return db - da;
      })
      .slice(0, 80)
      .map((t) => {
        const earned = gatedTripEarnings(t);
        const received = Math.round(Number(receivedByTripId[t.id] ?? 0) || 0);
        const pending = Math.max(0, earned - received);
        const orgId = String(t.organization_id ?? '');
        return {
          tripId: t.id,
          displayId: getDriverTripDisplayNumber(t, driverTripNumberById),
          orgName: nameByOrg.get(orgId) ?? orgNameById[orgId] ?? 'Fleet',
          route: `${t.pickup_area ?? ''} → ${t.drop_location ?? ''}`.trim(),
          earned,
          received,
          pending,
          dateLabel: formatTransactionDateSection(
            t.completed_at ?? t.updated_at ?? t.created_at,
          ),
        };
      });
  }, [
    preDcoFleetHistoryCards,
    completedTrips,
    gatedTripEarnings,
    receivedByTripId,
    driverTripNumberById,
    orgNameById,
  ]);

  /** Trip IDs the driver has attributed to their current employer via trip_based salary requests. */
  const _fleetAttributedTripIds = useMemo(() => {
    const set = new Set<string>();
    if (!currentEmployer) return set;
    const employerOrgId = String(currentEmployer.orgId ?? '');
    salaryRequests.forEach((r) => {
      if (r.request_type === 'trip_based' && String(r.organization_id ?? '') === employerOrgId) {
        (r.trip_ids ?? []).forEach((id) => set.add(id));
      }
    });
    return set;
  }, [salaryRequests, currentEmployer]);

  const fleetAttributedApprovedTripIds = useMemo(() => {
    const set = new Set<string>();
    if (!currentEmployer) return set;
    const employerOrgId = String(currentEmployer.orgId ?? '');
    salaryRequests.forEach((r) => {
      const status = String(r.status ?? '').toLowerCase();
      if (
        r.request_type === 'trip_based' &&
        String(r.organization_id ?? '') === employerOrgId &&
        (status === 'approved' || status === 'paid')
      ) {
        (r.trip_ids ?? []).forEach((id) => set.add(id));
      }
    });
    return set;
  }, [salaryRequests, currentEmployer]);

  const filteredTripJourneyItems = useMemo(() => {
    const search = journeySearch.trim().toLowerCase();
    return tripJourneyItems.filter((item) => {
      // Sub-tab primary gate
      if (tripsSubTab === 'fleet' && !item.isFleetOwnerTrip) return false;
      if (tripsSubTab === 'open' && item.isFleetOwnerTrip) return false;
      if (tripsSubTab === 'attributed' && !fleetAttributedApprovedTripIds.has(item.trip.id)) return false;

      const matchesSearch =
        search.length === 0 ||
        item.id.toLowerCase().includes(search) ||
        item.from.toLowerCase().includes(search) ||
        item.to.toLowerCase().includes(search) ||
        item.provider.toLowerCase().includes(search);

      const fleetMarked = isFleetMarkedAwaitingVerify(item);
      const matchesFilter =
        journeyFilter === 'all' ||
        (journeyFilter === 'settled' && item.status === 'Settled') ||
        (journeyFilter === 'fleet_marked' && fleetMarked && tripsSubTab === 'fleet') ||
        (journeyFilter === 'fleet_attributed' &&
          (tripsSubTab === 'open' || tripsSubTab === 'attributed') &&
          fleetAttributedApprovedTripIds.has(item.trip.id)) ||
        (journeyFilter === 'pending' &&
          item.status !== 'Settled' &&
          !fleetMarked &&
          (item.status === 'Pending' || item.status === 'Action Required'));

      return matchesSearch && matchesFilter;
    });
  }, [
    tripJourneyItems,
    journeySearch,
    journeyFilter,
    tripsSubTab,
    isFleetMarkedAwaitingVerify,
    fleetAttributedApprovedTripIds,
  ]);

  const pendingTripJourneyItems = useMemo(() => {
    return filteredTripJourneyItems.filter((i) => i.status === 'Action Required' || (i.status === 'Pending' && !i.fleetPendingLedger));
  }, [filteredTripJourneyItems]);

  const _claimAllPendingTrips = useCallback(async () => {
    if (claimAllLoading) return;
    if (pendingTripJourneyItems.length === 0) return;
    setClaimAllLoading(true);

    try {
      const groups = new Map<
        string,
        {
          orgId: string;
          driverId: string;
          fleetName: string;
          tripIds: string[];
          total: number;
          trips: { displayId: string; amount: number; date: string; route: string; status: string }[];
        }
      >();

      for (const item of pendingTripJourneyItems) {
        const driverId = item.trip.driver_id ?? '';
        // Route to the driver's OWN fleet-owner org, not trip.organization_id —
        // on an aggregator/subcontracted trip those can be different orgs.
        const orgId =
          linkedDrivers.find((d) => String(d.id) === String(driverId))?.organization_id ??
          item.trip.organization_id ??
          '';
        if (!orgId || !driverId) continue;
        // Already in a pending / approved / paid request — don't claim it twice.
        if (openRequestStatusByTripId[String(item.trip.id)]) continue;
        const key = `${orgId}:${driverId}`;
        const g =
          groups.get(key) ?? {
            orgId,
            driverId,
            fleetName: item.provider.split("'")[0],
            tripIds: [],
            total: 0,
            trips: [],
          };
        g.tripIds.push(item.trip.id);
        g.total += Math.round(item.amount);
        const date = new Date(item.trip.completed_at ?? item.trip.updated_at ?? item.trip.created_at ?? '').toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
        g.trips.push({
          displayId: item.id,
          amount: Math.round(item.amount),
          date,
          route: `${item.from} → ${item.to}`,
          status: item.subStatus || item.status,
        });
        groups.set(key, g);
      }

      if (Array.from(groups.values()).every((g) => g.tripIds.length === 0 || g.total <= 0)) {
        throw new Error('These trips are already in a payment request waiting for the fleet.');
      }
      for (const g of groups.values()) {
        if (g.tripIds.length === 0 || g.total <= 0) continue;
        const { error: claimError } = await salaryRequestsService.createSalaryRequest(
          g.driverId,
          g.orgId,
          'trip_based',
          g.total,
          {
            createdBy: profile?.uid ?? null,
            tripIds: g.tripIds,
            note: `Bulk claim (${g.tripIds.length} trips)`,
          },
        );
        // Stop before the PDF / WhatsApp: telling the fleet "claimed" when
        // nothing reached them made the driver tap again → duplicate claim.
        if (claimError) throw new Error(`Claim not sent to ${g.fleetName}: ${claimError.message}`);
      }
      requestWalletRefresh({ force: true });

      const primaryDriver = linkedDrivers[0] ?? null;
      const generatedAt = new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });

      await shareBulkClaimPdf({
        driverName: primaryDriver?.name ?? null,
        driverPhone: primaryDriver?.phone ?? null,
        generatedAt,
        groups: Array.from(groups.values()).map((g) => ({
          fleetName: g.fleetName,
          total: g.total,
          trips: g.trips,
        })),
      });

      const totalAmount = Array.from(groups.values()).reduce((sum, g) => sum + g.total, 0);
      const msg = buildBulkTripClaimWhatsappMessage({
        tripCount: pendingTripJourneyItems.length,
        totalAmount,
        driverName: primaryDriver?.name ?? null,
        driverPhone: primaryDriver?.phone ?? null,
      });
      await openWhatsAppReminder(msg);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not claim pending trips.';
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert('Claim failed', message);
    } finally {
      if (walletAliveRef.current) setClaimAllLoading(false);
    }
  }, [claimAllLoading, pendingTripJourneyItems, linkedDrivers, profile?.uid, shareBulkClaimPdf, openWhatsAppReminder, openRequestStatusByTripId, requestWalletRefresh]);

  const handleLeaveFleet = useCallback(
    async (orgId: string, orgName: string) => {
      const fleetPending =
        fleetCards.find((f) => String(f.orgId ?? '') === orgId)?.pending ?? 0;
      const openSalary = salaryRequests.filter(
        (r) =>
          String(r.organization_id ?? '') === orgId &&
          String(r.status ?? '').toLowerCase() === 'pending',
      );
      const pendingSalaryRequestInr = openSalary.reduce(
        (sum, r) => sum + (Number(r.amount) || 0),
        0,
      );
      const confirmed = await confirmDialog({
        title: fleetDisconnectConfirmTitle(orgName),
        message: buildFleetDisconnectConfirmMessage({
          orgName,
          pendingTripPayInr: fleetPending,
          pendingSalaryRequestInr,
          openSalaryRequestCount: openSalary.length,
        }),
        confirmLabel: 'Disconnect',
        destructive: true,
      });
      if (!confirmed) return;
      setLeaveFleetLoading(true);
      const { error } = await driversService.leaveFleet(orgId);
      if (!walletAliveRef.current) return;
      setLeaveFleetLoading(false);
      if (error) {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.alert(error.message);
        } else {
          Alert.alert('Error', error.message);
        }
        return;
      }
      const leftAt = new Date().toISOString();
      setLinkedDrivers((prev) =>
        prev.map((d) =>
          String(d.organization_id ?? '') === orgId && !d.left_at
            ? { ...d, left_at: leftAt, relationship_status: 'disconnected' }
            : d,
        ),
      );
      invalidateOperatingMode();
      requestWalletRefresh({ force: true });
    },
    [requestWalletRefresh, invalidateOperatingMode, fleetCards, salaryRequests],
  );

  /**
   * One entry per org the driver is still linked to. tracking_only rows are trip-assignment
   * identities (market_award = the shipper that awarded a Marketplace/Reach bid) — the
   * shipper is not an employer or fleet, so those rows never appear here.
   */
  const dcoFleetLinks = useMemo(() => {
    const byOrg = new Map<
      string,
      { orgId: string; orgName: string; isEmployee: boolean; since: string }
    >();
    const stillEmployed = operatingMode.mode === 'DCO_EMPLOYMENT_CONFLICT';
    for (const d of linkedDrivers) {
      const orgId = String(d.organization_id ?? '');
      if (!orgId || d.left_at || d.tracking_only === true) continue;
      const isEmployee = d.relationship_status === 'active_employee';
      if (isEmployee && !stillEmployed) continue;
      const existing = byOrg.get(orgId);
      if (existing) {
        existing.isEmployee = existing.isEmployee || isEmployee;
        continue;
      }
      byOrg.set(orgId, {
        orgId,
        orgName: orgNameById[orgId] ?? 'Fleet',
        isEmployee,
        since: d.created_at ?? '',
      });
    }
    return Array.from(byOrg.values());
  }, [linkedDrivers, orgNameById, operatingMode.mode]);

  /**
   * Find which employer the driver was connected to at the time of a given trip.
   * Checks ALL linked orgs (including left) with a pay arrangement, matching by date window.
   */
  const _findEmployerAtTripDate = useCallback(
    (trip: tripsService.TripRow): { orgId: string; orgName: string; driverRowId: string } | null => {
      const tripDateRaw = trip.pickup_date ?? trip.started_at ?? trip.created_at ?? '';
      const tripTs = tripDateRaw ? new Date(tripDateRaw).getTime() : Date.now();
      const match = linkedDrivers.find((d) => {
        const orgId = String(d.organization_id ?? '');
        if (!orgId) return false;
        if (!employerOrgIdSet.has(orgId)) return false;
        // org must have joined before (or on) the trip date
        const joinTs = d.created_at ? new Date(d.created_at).getTime() : 0;
        if (joinTs > tripTs + 24 * 60 * 60 * 1000) return false;
        // if driver left, they must have left after the trip date
        if (d.left_at) {
          const leftTs = new Date(d.left_at).getTime();
          if (leftTs < tripTs - 24 * 60 * 60 * 1000) return false;
        }
        return true;
      });
      if (!match) return null;
      const orgId = String(match.organization_id ?? '');
      const orgName =
        orgNameById[orgId] ??
        invites.find((i) => String(i.from_organization_id ?? '') === orgId)?.from_org_name?.trim() ??
        'Employer';
      return { orgId, orgName, driverRowId: match.id };
    },
    [linkedDrivers, employerOrgIdSet, orgNameById, invites],
  );

  const _handleMarkAsFleetTrip = useCallback(
    async (trip: tripsService.TripRow, employer?: { orgId: string; orgName: string; driverRowId: string }) => {
      const target = employer ?? (currentEmployer ? { orgId: String(currentEmployer.orgId), orgName: currentEmployer.orgName, driverRowId: linkedDrivers.find((d) => !d.left_at && String(d.organization_id ?? '') === String(currentEmployer.orgId ?? ''))?.id ?? '' } : null);
      if (!target || !target.driverRowId) return;
      const tripId = trip.id;
      setMarkFleetTripLoadingId(tripId);
      try {
        const earnings = Math.round(tripEarnings(trip, payoutTermsForTrip(trip), driverOrgIds));
        if (earnings <= 0) {
          Alert.alert('No earnings', 'Trip earnings could not be calculated. Please check trip details.');
          return;
        }
        const tripDate = trip.pickup_date ?? trip.started_at ?? trip.created_at ?? '';
        const tripDateStr = tripDate
          ? new Date(tripDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
          : '';
        const tripRef = getDriverTripDisplayNumber(trip, driverTripNumberById);
        const attrNote = [
          `Fleet trip · ${tripRef}`,
          tripDateStr,
          `₹${earnings.toLocaleString('en-IN')}`,
        ].filter(Boolean).join(' · ');
        const { error } = await salaryRequestsService.createSalaryRequest(
          target.driverRowId,
          target.orgId,
          'trip_based',
          earnings,
          {
            tripIds: [tripId],
            note: attrNote,
            createdBy: profile?.uid ?? null,
          },
        );
        if (error) {
          Alert.alert('Error', error.message);
        } else {
          Alert.alert(
            'Trip attributed',
            `This trip has been sent to ${target.orgName} for review. They will see it in their salary requests.`,
          );
          requestWalletRefresh({ force: true });
        }
      } finally {
        if (walletAliveRef.current) setMarkFleetTripLoadingId(null);
      }
    },
    [currentEmployer, linkedDrivers, profile?.uid, requestWalletRefresh, driverTripNumberById],
  );

  const _filteredTripJourneySections = useMemo(() => {
    const map = new Map<string, typeof filteredTripJourneyItems>();
    filteredTripJourneyItems.forEach((item) => {
      const bucket = map.get(item.date) ?? [];
      bucket.push(item);
      map.set(item.date, bucket);
    });
    return Array.from(map.entries()).map(([sectionLabel, items]) => ({ sectionLabel, items }));
  }, [filteredTripJourneyItems]);

  const tripsById = useMemo(() => {
    const map: Record<string, tripsService.TripRow> = {};
    for (const trip of trips) map[trip.id] = trip;
    return map;
  }, [trips]);

  const spentByTripId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of tripExpenses) {
      const id = String(row.tripId ?? '').trim();
      if (!id) continue;
      map[id] = (map[id] ?? 0) + Math.max(0, Math.round(Number(row.amount) || 0));
    }
    return map;
  }, [tripExpenses]);

  const openSelfTripReceipt = useCallback(
    (tripId: string) => {
      const trip = trips.find((row) => String(row.id) === String(tripId));
      if (!trip) {
        router.push(`/driver-trip/${tripId}` as never);
        return;
      }
      const received = Math.max(0, Math.round(Number(receivedByTripId[trip.id] ?? 0) || 0));
      const expenses = Math.max(0, Math.round(Number(spentByTripId[trip.id] ?? 0) || 0));
      const pnl = selfManagedTripPnlFromTrip(trip, received, expenses);
      const partyName =
        tripReceivablePartyName(trip) ||
        String(trip.client_name ?? "").trim() ||
        "Party";
      const tripNo = getDriverTripDisplayNumber(trip, driverTripNumberById);
      const from = String(trip.pickup_area ?? "").trim();
      const to = String(trip.drop_location ?? "").trim();
      const route = [from, to].filter(Boolean).join(" → ");
      const due = pnl.due;
      const kind = driverTripCardKindLabel(trip, isFleetDispatchedTrip(trip));

      setLedgerReceiptPreview({
        statusLabel: due > 0 ? "Due" : "Settled",
        tags: kind ? [kind] : ["Self-Managed"],
        title: due > 0 ? "Outstanding" : "Trip P&L",
        amount: due > 0 ? due : pnl.received > 0 ? pnl.received : pnl.sales,
        isIn: due <= 0 && pnl.received > 0,
        partyAvatar: {
          name: partyName,
          entityType: "client",
          initialsColorSeed: trip.client_id ?? trip.organization_id ?? trip.id,
        },
        financeSnapshot: {
          sales: pnl.sales,
          received: pnl.received,
          expenses: pnl.expenses,
          margin: pnl.margin,
        },
        details: buildDriverLedgerReceiptDetails({
          paymentDateRaw: trip.completed_at ?? trip.pickup_date ?? trip.created_at,
          partyName,
          tripDisplay: tripNo,
          route,
          dateLabel: "Trip date",
          category: kind || "Self-Managed",
        }),
        heroAnimation: false,
        tripAction: {
          label: "Log expense",
          onPress: () => {
            pushDriverTripExpense(router, trip.id);
          },
        },
        primaryAction:
          due > 0
            ? {
                label: "Capture",
                onPress: () => {
                  router.push(
                    ROUTES.driverCapturePayment({
                      tripId: trip.id,
                      due,
                      lane: "shipper",
                      partyName,
                    }) as never,
                  );
                },
              }
            : undefined,
      });
    },
    [
      driverTripNumberById,
      isFleetDispatchedTrip,
      receivedByTripId,
      router,
      spentByTripId,
      trips,
    ],
  );

  const walletTransactions = useMemo(
    () =>
      buildDriverWalletTransactions({
        settlements: receivedLedgerEntries,
        expenses: tripExpenses,
        tripsById,
        tripDisplay: (trip, tripId) =>
          trip ? getDriverTripDisplayNumber(trip, driverTripNumberById) : tripId ? tripId.slice(0, 8) : "Trip",
        partyNameForTrip: (trip) => {
          const orgId = String(trip?.organization_id ?? "");
          const orgName =
            orgNameById[orgId] ??
            salaryRequestOrgOptions.find((o) => String(o.orgId ?? "") === orgId)?.orgName ??
            "Party";
          return walletTxnPartyFallback(trip, orgName);
        },
        includeExpenses: true,
        collections: bookCollections,
      }),
    [
      bookCollections,
      driverTripNumberById,
      orgNameById,
      receivedLedgerEntries,
      salaryRequestOrgOptions,
      tripExpenses,
      tripsById,
    ],
  );

  const filteredTxnSections = useMemo(
    () =>
      groupDriverWalletTransactions(
        filterDriverWalletTransactions(walletTransactions, journeySearch),
        formatTransactionDateSection,
      ),
    [journeySearch, walletTransactions],
  );

  /** Request payment for this trip: route user to Salary Request screen. */
  const _openSalaryRequestForTrip = useCallback(
    (_trip: tripsService.TripRow) => {
      // Keep Wallet self-contained: route to existing Salary Request flow.
      // (Salary Request screen already supports trip-based requests.)
      router.push('/(driver)/salary-request');
      setLedgerReceiptPreview(null);
    },
    [router]
  );

  /** Mark trip as paid (settlement ledger entry). */
  const markTripAsPaid = useCallback(
    async (
      trip: tripsService.TripRow,
      amount: number,
      sourceLedger?: driversService.DriverLedgerRow | null,
    ) => {
      const driverId = trip.driver_id ?? linkedDrivers[0]?.id;
      if (!driverId || !trip.organization_id) {
        Alert.alert('Error', 'Missing driver or organization.');
        return;
      }

      const rawDescription = sourceLedger?.description ?? `Trip ${getDriverTripDisplayNumber(trip, driverTripNumberById)}`;
      // Remove the "pending verification" token so the settled receipt looks clean.
      const settledDescription = rawDescription.replace(/\s*\|\s*Sync\s*:\s*FLEET_PAID_PENDING\s*/i, '').trim();

      setMarkPaidLoadingTripId(trip.id);
      const { error, row } = await driversService.confirmFleetPaidSettlement({
        orgId: trip.organization_id,
        driverId,
        amount,
        tripId: trip.id,
        createdBy: profile?.uid ?? null,
        description: settledDescription,
        sourceLedgerId: sourceLedger?.id ?? null,
      });
      if (!walletAliveRef.current) return;
      setMarkPaidLoadingTripId(null);
      if (error) {
        const isDriverLedgerRls =
          /row-level security policy.*driver_ledger|driver_ledger.*row-level security/i.test(error.message);
        const message = isDriverLedgerRls
          ? "You don't have permission to record this payment yet. Please contact support."
          : error.message;
        if (Platform.OS === 'web') {
          window.alert(`Could not mark as paid: ${message}`);
        } else {
          Alert.alert('Could not mark as paid', message);
        }
        return;
      }
      
      if (row) {
        setLedgerEntries(prev => [row!, ...prev]);
      }
      setLedgerReceiptPreview(null);
      requestWalletRefresh({ force: true });

      const tripDisplay = getDriverTripDisplayNumber(trip, driverTripNumberById);
      const roundedAmount = Math.round(amount);
      const expectedAmt = Math.round(tripEarnings(trip, payoutTermsForTrip(trip), driverOrgIds));
      const writeOffAmt = expectedAmt > roundedAmount ? expectedAmt - roundedAmount : 0;
      if (sourceLedger) {
        setSettledSuccessState({
          tripDisplay,
          amount: roundedAmount,
          writeOffAmount: writeOffAmt > 0 ? writeOffAmt : undefined,
        });
      } else if (Platform.OS === 'web') {
        window.alert(`${tripDisplay} · ₹${roundedAmount.toLocaleString('en-IN')} recorded as received.`);
      } else {
        Alert.alert(
          'Payment recorded',
          `${tripDisplay} · ₹${roundedAmount.toLocaleString('en-IN')} has been marked as received.`,
        );
      }
    },
    [linkedDrivers, profile?.uid, requestWalletRefresh, driverTripNumberById]
  );

  /** Confirm then mark trip as paid. */
  const _confirmMarkAsPaid = useCallback(
    (
      trip: tripsService.TripRow,
      amount: number,
      sourceLedger?: driversService.DriverLedgerRow | null,
      shortfall?: {
        expectedAmount: number;
        writeOffAmount: number;
        hasPaymentShortfall: boolean;
      },
    ) => {
      setMarkPaidConfirmState({
        trip,
        amount,
        expectedAmount: shortfall?.expectedAmount ?? Math.round(tripEarnings(trip, payoutTermsForTrip(trip), driverOrgIds)),
        writeOffAmount: shortfall?.writeOffAmount ?? 0,
        hasPaymentShortfall: shortfall?.hasPaymentShortfall ?? false,
        sourceLedger: sourceLedger ?? null,
      });
    },
    [],
  );

  const openSelfTipComposer = useCallback(() => {
    setEditSelfTrip(null);
    setLogOfflineTripOpen(true);
  }, []);

  const openSelfTipEditor = useCallback((trip: TripRow) => {
    setEditSelfTrip(trip);
    setLogOfflineTripOpen(true);
  }, []);

  const deleteSelfTip = useCallback(
    async (trip: TripRow) => {
      if (!canTagOfflineParty || !profile?.uid) return;
      const { deleteDriverSelfAccountingTrip } = await import(
        '@/features/drivers/services/driverOfflinePaymentTrip.service'
      );
      const ok = await confirmDialog({
        title:
          canManageIndieBook && !canManageDcoSelfBook
            ? 'Delete Self-Managed trip?'
            : 'Delete Self tip?',
        message:
          canManageIndieBook && !canManageDcoSelfBook
            ? 'Removes this Self-Managed trip from your receivables. Collected amounts are not reversed here.'
            : 'Removes this Self tip from your book. Collected receivables are not reversed here.',
        confirmLabel: 'Delete',
        cancelLabel: 'Keep',
        destructive: true,
      });
      if (!ok) return;
      const res = await deleteDriverSelfAccountingTrip({
        tripId: trip.id,
        userId: profile.uid,
      });
      if (res.error) {
        showAppAlert('Could not delete', res.error.message);
        return;
      }
      setTrips((prev) => prev.filter((t) => t.id !== trip.id));
      requestWalletRefresh({ force: true });
    },
    [canTagOfflineParty, profile?.uid, requestWalletRefresh],
  );

  const openSelfTipMemo = useCallback(
    (trip: TripRow) => {
      // Always open the memo sheet — never the Add party / tip wizard.
      setMemoVehicleTypeFallback(null);
      setMemoVehiclePresets([]);
      setMemoTrip(trip);
      void (async () => {
        try {
          if (canManageOwnerVehicles && profile?.uid) {
            const { listOwnerVehicles, ownerVehicleMemoLabel } = await import(
              '@/features/driver/services/ownerVehicles.service'
            );
            const res = await listOwnerVehicles(profile.uid);
            const rows = (res.vehicles ?? []).filter((v) => !v.deleted_at);
            const active = rows.filter((v) => v.status === 'active');
            const pool = active.length > 0 ? active : rows;
            const labels = pool.map((v) => ownerVehicleMemoLabel(v)).filter(Boolean);
            const preferredId = String(
              (trip as { owner_vehicle_id?: string | null }).owner_vehicle_id ?? '',
            ).trim();
            const preferred =
              pool.find((v) => v.id === preferredId) ?? pool[0] ?? null;
            setMemoVehiclePresets(labels);
            if (preferred) {
              setMemoVehicleTypeFallback(ownerVehicleMemoLabel(preferred));
            } else if (labels[0]) {
              setMemoVehicleTypeFallback(labels[0]);
            }
            return;
          }

          // Non-DCO / indie: fleet assigned vehicle as memo fallback.
          const active =
            linkedDrivers.find((d) => !d.left_at) ?? linkedDrivers[0] ?? null;
          const vehicleId = String(active?.assigned_vehicle_id ?? '').trim();
          const orgId = String(active?.organization_id ?? '').trim();
          if (!vehicleId || !orgId) return;
          const { getVehicleById } = await import(
            '@/features/vehicles/services/vehicles.service'
          );
          const res = await getVehicleById(orgId, vehicleId);
          const type = String(res.vehicle?.vehicle_type ?? '').trim();
          const number = String(res.vehicle?.vehicle_number ?? '').trim();
          const label =
            type && number ? `${type} · ${number}` : type || number;
          if (label) {
            setMemoVehicleTypeFallback(label);
            setMemoVehiclePresets([label]);
          }
        } catch {
          // optional vehicle preset only
        }
      })();
    },
    [canManageOwnerVehicles, linkedDrivers, profile?.uid],
  );

  const showSelfBookLedger = canManageDcoSelfBook || canManageIndieBook;

  if (loading) {
    return (
      <View style={[styles.loadingWrap, { paddingTop: insets.top, backgroundColor: colors.background }]}>
        <LoadingIndicator size="large" color={colors.emerald} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>Loading…</Text>
      </View>
    );
  }

  return (
    <>
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{
        paddingBottom: insets.bottom + 100 + Layout.tabBarHeight,
      }}
      showsVerticalScrollIndicator={false}
    >
      <DriverHeader
        colors={colors}
        avatarUri={avatarUri}
        driverName={driverName}
        isOnline={false}
        variant="assigned"
      />

      <View style={styles.creditsSection}>
        <View style={styles.creditsTitleRow}>
          <Text style={[styles.creditsTitle, { color: EMERALD_500, flex: 1, minWidth: 0 }]}>EARNINGS.</Text>
          {isDco ? (
            <TouchableOpacity
              style={[
                styles.formerFleetHistoryBtn,
                {
                  backgroundColor: isDark ? colors.surfaceElevated : Theme.driverEmeraldMuted,
                  borderColor: isDark ? colors.borderSubtle : Theme.driverEmeraldBorderSoft,
                },
              ]}
              onPress={() => setFormerFleetHistoryOpen(true)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Pre-DCO fleet earnings history"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <History size={14} color={colors.emerald} strokeWidth={2.2} />
              <Text style={[styles.formerFleetHistoryLabel, { color: colors.emerald }]}>History</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={[styles.creditsSubtitle, { color: GRAY_700 }]}>Financial audit & settlements.</Text>
      </View>

      <View
        style={[
          styles.mainTabsWrap,
          {
            backgroundColor: isDark ? colors.surfaceElevated : 'rgba(226,232,240,0.55)',
            borderColor: isDark ? colors.borderSubtle : 'rgba(255,255,255,0.7)',
          },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.mainTab,
            mainTab === 'earnings' && [
              styles.mainTabActive,
              { backgroundColor: colors.surface, borderColor: isDark ? colors.borderSubtle : colors.border },
            ],
          ]}
          onPress={() => setMainTab('earnings')}
          activeOpacity={0.92}
        >
          <FontAwesome name="line-chart" size={12} color={mainTab === 'earnings' ? colors.emerald : colors.textMuted} />
          <Text
            style={[styles.mainTabText, mainTab === 'earnings' ? { color: colors.emerald } : { color: colors.textMuted }]}
            numberOfLines={1}
          >
            Earnings
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.mainTab,
            mainTab === 'fleet' && [
              styles.mainTabActive,
              { backgroundColor: colors.surface, borderColor: isDark ? colors.borderSubtle : colors.border },
            ],
          ]}
          onPress={() => setMainTab('fleet')}
          activeOpacity={0.92}
        >
          <FontAwesome name="building" size={12} color={mainTab === 'fleet' ? colors.emerald : colors.textMuted} />
          <Text
            style={[styles.mainTabText, mainTab === 'fleet' ? { color: colors.emerald } : { color: colors.textMuted }]}
            numberOfLines={1}
          >
            Fleet
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.mainTab,
            mainTab === 'cash' && [
              styles.mainTabActive,
              { backgroundColor: colors.surface, borderColor: isDark ? colors.borderSubtle : colors.border },
            ],
          ]}
          onPress={() => setMainTab('cash')}
          activeOpacity={0.92}
        >
          <FontAwesome name="list-alt" size={12} color={mainTab === 'cash' ? colors.emerald : colors.textMuted} />
          <Text
            style={[styles.mainTabText, mainTab === 'cash' ? { color: colors.emerald } : { color: colors.textMuted }]}
            numberOfLines={1}
          >
            Transactions
          </Text>
        </TouchableOpacity>
      </View>

      {mainTab === 'earnings' ? (
        <View>
          <View style={[hubChrome.tabHeaderRow, styles.walletUnderlineTabRow]}>
            <HubMobileUnderlineTab
              label="Sales"
              isActive={earningsSubTab === 'sales'}
              onPress={() => setEarningsSubTab('sales')}
              accentColor={colors.emerald}
            />
            <HubMobileUnderlineTab
              label="Balance"
              isActive={earningsSubTab === 'balance'}
              onPress={() => setEarningsSubTab('balance')}
              accentColor={colors.emerald}
              accessibilityLabel={`${walletBookLabel} balance`}
            />
          </View>
          <View style={hubChrome.tabDivider} />
        </View>
      ) : null}

      {mainTab === 'cash' && (
        <View style={styles.searchSection}>
          <SearchBar
            value={journeySearch}
            onChangeText={setJourneySearch}
            style={styles.tripsSearchBar}
            inputProps={{ style: styles.tripsSearchInput }}
            placeholder="Search transactions..."
          />

        </View>
      )}

      {(mainTab === 'earnings' && earningsSubTab === 'balance') || mainTab === 'fleet' ? (
        isDco ? (
          <View style={styles.ledgerSection}>
            {mainTab === 'fleet' ? (
            dcoFleetLinks.length > 0 ? (
              <View style={{ gap: 10, marginBottom: 18 }}>
                <Text style={[styles.transactionHistoryTitle, { color: colors.text }]}>Linked fleets</Text>
                {operatingMode.mode === 'DCO_EMPLOYMENT_CONFLICT' ? (
                  <View
                    style={[
                      styles.dcoConflictNote,
                      { backgroundColor: Theme.warningMuted, borderColor: Theme.warning },
                    ]}
                  >
                    <FontAwesome name="exclamation-triangle" size={12} color={Theme.warning} />
                    <Text style={[styles.dcoConflictNoteText, { color: Theme.warning }]}>
                      Marketplace is locked while you are linked to a fleet as a driver. Disconnect below to operate independently as a DCO.
                    </Text>
                  </View>
                ) : null}
                {dcoFleetLinks.map((link) => (
                  <View
                    key={link.orgId}
                    style={[
                      styles.fleetCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: isDark ? colors.borderSubtle : 'rgba(226,232,240,0.9)',
                        shadowColor: isDark ? '#000' : 'rgba(15,23,42,0.10)',
                      },
                    ]}
                  >
                    <View style={styles.fleetCardTopRowNew}>
                      <TouchableOpacity
                        style={styles.fleetCardTopLeft}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel={`View ${link.orgName}`}
                        onPress={() =>
                          router.push({
                            pathname: `/(driver)/passbook/${link.orgId}`,
                            params: { orgName: link.orgName, from: 'wallet' },
                          } as Parameters<typeof router.push>[0])
                        }
                      >
                        <View
                          style={[
                            styles.fleetCardLogoNew,
                            {
                              backgroundColor: isDark ? colors.surfaceElevated : 'rgba(248,250,252,0.92)',
                              overflow: 'hidden',
                              borderWidth: 1,
                              borderColor: isDark ? colors.borderSubtle : 'rgba(226,232,240,0.9)',
                            },
                          ]}
                        >
                          <Image
                            source={{
                              uri: resolveDriverOrgAvatarUri({
                                orgId: link.orgId,
                                orgName: link.orgName,
                                branding: orgAvatarById[link.orgId],
                              }),
                            }}
                            style={styles.fleetCardLogoImage}
                            resizeMode="cover"
                          />
                        </View>
                        <View style={styles.fleetCardBody}>
                          <Text style={[styles.fleetCardTitle, { color: colors.text }]} numberOfLines={1}>
                            {link.orgName}
                          </Text>
                          <Text style={[styles.fleetMetaText, { color: colors.textMuted, marginTop: 2 }]} numberOfLines={1}>
                            {link.isEmployee ? 'Employee driver' : 'Roster driver'}
                            {link.since ? ` · ${formatEmploymentDuration(link.since)}` : ''}
                          </Text>
                        </View>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.fleetDisconnectBtn,
                          {
                            borderColor: isDark ? 'rgba(239,68,68,0.35)' : 'rgba(239,68,68,0.22)',
                            backgroundColor: isDark ? 'rgba(239,68,68,0.10)' : 'rgba(254,242,242,0.7)',
                          },
                        ]}
                        activeOpacity={0.75}
                        disabled={leaveFleetLoading}
                        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                        accessibilityRole="button"
                        accessibilityLabel={`Disconnect from ${link.orgName}`}
                        onPress={() => handleLeaveFleet(link.orgId, link.orgName)}
                      >
                        <FontAwesome name="unlink" size={12} color={Theme.negative} />
                        <Text style={[styles.fleetDisconnectBtnText, { color: Theme.negative }]}>
                          {leaveFleetLoading ? 'Leaving…' : 'Disconnect'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <View
                style={[
                  styles.fleetCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: isDark ? colors.borderSubtle : 'rgba(226,232,240,0.9)',
                  },
                ]}
              >
                <View style={[styles.ledgerEmpty, { borderBottomWidth: 0, paddingVertical: 16 }]}>
                  <FontAwesome name="building" size={28} color={colors.textMuted} />
                  <Text style={[styles.ledgerEmptyText, { color: colors.textMuted }]}>
                    No active employer
                  </Text>
                  <Text style={[styles.fleetMetaText, { color: colors.textMuted, textAlign: 'center', textTransform: 'none', letterSpacing: 0.2 }]}>
                    Accept a fleet invite to get connected
                  </Text>
                </View>
              </View>
            )
            ) : (
            <>
            <View style={[styles.walletCardWrap, { paddingHorizontal: 0, marginBottom: 16 }]}>
              <LinearGradient
                colors={
                  isDark
                    ? [EMERALD_950, Theme.driverEmeraldDark]
                    : [Theme.driverEmeraldDark, Theme.driverEmerald]
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[
                  styles.walletCard,
                  {
                    borderWidth: 1,
                    borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.22)',
                    shadowColor: isDark ? 'rgba(2,44,34,0.85)' : 'rgba(6,95,70,0.38)',
                    shadowOffset: { width: 0, height: 20 },
                    shadowOpacity: 1,
                    shadowRadius: 40,
                    elevation: 8,
                  },
                ]}
              >
                <Animated.View
                  style={[styles.walletCardWatermarkWrap, cashWatermarkAnimStyle, { pointerEvents: 'none' }]}
                >
                  <Wallet size={112} color={EMERALD_400} strokeWidth={1.4} />
                </Animated.View>
                <View style={styles.walletCardContent}>
                  <View style={styles.walletCardLabelRow}>
                    <Animated.View style={cashSparkleAnimStyle}>
                      <Sparkles size={17} color="rgba(236,253,245,0.95)" strokeWidth={2.5} />
                    </Animated.View>
                    <Text style={[styles.walletCardLabel, { color: EMERALD_200_90 }]}>Total outstanding</Text>
                  </View>
                  <View style={styles.walletCardBalanceRow}>
                    <Text style={[styles.walletCardBalanceRupee, { color: '#ffffff' }]}>₹</Text>
                    <Text
                      style={[
                        styles.walletCardBalanceNumber,
                        isAndroid && styles.walletCardBalanceNumberAndroid,
                        { color: '#ffffff' },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                    >
                      {Math.round(indieReceivableSummary.due).toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={styles.walletCollectionBlock}>
                    <View style={styles.walletCollectionMeta}>
                      <Text style={styles.walletCollectionLabel}>Collection</Text>
                      <Text style={styles.walletCollectionPct}>
                        {indieReceivableSummary.collectionPercent}%
                      </Text>
                    </View>
                    <View style={styles.walletCollectionTrack}>
                      <View
                        style={[
                          styles.walletCollectionFill,
                          {
                            width: `${Math.max(
                              0,
                              Math.min(100, indieReceivableSummary.collectionPercent),
                            )}%`,
                          },
                        ]}
                      />
                    </View>
                    <View style={styles.walletCollectionAmounts}>
                      <Text style={styles.walletCollectionReceived}>
                        ₹{Math.round(indieReceivableSummary.received).toLocaleString('en-IN')}
                      </Text>
                      <Text style={styles.walletCollectionOf}>
                        of ₹{Math.round(indieReceivableSummary.billed).toLocaleString('en-IN')}
                      </Text>
                    </View>
                  </View>
                </View>
              </LinearGradient>
            </View>
            <DriverSelfReceivablesPanel
              rows={selfPartyReceivables}
              trips={trips}
              receivedByTripId={receivedByTripId}
              isFleetDispatched={isFleetDispatchedTrip}
              colors={colors}
              isDark={isDark}
              audience={canManageIndieBook && !canManageDcoSelfBook ? "indie" : "dco"}
              hideSummary
            />
            {showSelfBookLedger ? (
              <DriverSelfLedgerPanel
                variant={canManageIndieBook && !canManageDcoSelfBook ? "indie" : "dco"}
                trips={trips}
                receivedByTripId={receivedByTripId}
                spentByTripId={spentByTripId}
                tripNumberById={driverTripNumberById}
                colors={colors}
                isDark={isDark}
                onAddTrip={
                  canTagOfflineParty && offlineTripBook
                    ? openSelfTipComposer
                    : undefined
                }
                onEditTrip={
                  canTagOfflineParty && offlineTripBook
                    ? openSelfTipEditor
                    : undefined
                }
                onDeleteTrip={canTagOfflineParty ? deleteSelfTip : undefined}
                onMemoTrip={openSelfTipMemo}
                onOpenTrip={openSelfTripReceipt}
              />
            ) : null}
            </>
            )}
          </View>
        ) : (
        <View style={styles.ledgerSection}>
          {mainTab !== 'fleet' ? (
          <View style={[styles.walletCardWrap, { paddingHorizontal: 0, marginBottom: 16 }]}>
            <LinearGradient
              colors={
                isDark
                  ? [EMERALD_950, Theme.driverEmeraldDark]
                  : [Theme.driverEmeraldDark, Theme.driverEmerald]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[
                styles.walletCard,
                {
                  borderWidth: 1,
                  borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.22)',
                  shadowColor: isDark ? 'rgba(2,44,34,0.85)' : 'rgba(6,95,70,0.38)',
                  shadowOffset: { width: 0, height: 20 },
                  shadowOpacity: 1,
                  shadowRadius: 40,
                  elevation: 8,
                },
              ]}
            >
              <Animated.View
                style={[styles.walletCardWatermarkWrap, cashWatermarkAnimStyle, { pointerEvents: 'none' }]}
              >
                <Wallet size={112} color={EMERALD_400} strokeWidth={1.4} />
              </Animated.View>
              <View style={styles.walletCardContent}>
                <View style={styles.walletCardLabelRow}>
                  <Animated.View style={cashSparkleAnimStyle}>
                    <Sparkles size={17} color="rgba(236,253,245,0.95)" strokeWidth={2.5} />
                  </Animated.View>
                  <Text style={[styles.walletCardLabel, { color: EMERALD_200_90 }]}>Total outstanding</Text>
                </View>
                <View style={styles.walletCardBalanceRow}>
                  <Text style={[styles.walletCardBalanceRupee, { color: '#ffffff' }]}>₹</Text>
                  <Text
                    style={[
                      styles.walletCardBalanceNumber,
                      isAndroid && styles.walletCardBalanceNumberAndroid,
                      { color: '#ffffff' },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                  >
                    {Math.round(indieReceivableSummary.due).toLocaleString('en-IN')}
                  </Text>
                </View>
                <View style={styles.walletCollectionBlock}>
                  <View style={styles.walletCollectionMeta}>
                    <Text style={styles.walletCollectionLabel}>Collection</Text>
                    <Text style={styles.walletCollectionPct}>
                      {indieReceivableSummary.collectionPercent}%
                    </Text>
                  </View>
                  <View style={styles.walletCollectionTrack}>
                    <View
                      style={[
                        styles.walletCollectionFill,
                        {
                          width: `${Math.max(
                            0,
                            Math.min(100, indieReceivableSummary.collectionPercent),
                          )}%`,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.walletCollectionAmounts}>
                    <Text style={styles.walletCollectionReceived}>
                      ₹{Math.round(indieReceivableSummary.received).toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.walletCollectionOf}>
                      of ₹{Math.round(indieReceivableSummary.billed).toLocaleString('en-IN')}
                    </Text>
                  </View>
                </View>
              </View>
            </LinearGradient>
          </View>
          ) : null}

          {mainTab !== 'fleet' ? (
          <View>
          <DriverSelfReceivablesPanel
            rows={selfPartyReceivables}
            trips={trips}
            receivedByTripId={receivedByTripId}
            isFleetDispatched={isFleetDispatchedTrip}
            colors={colors}
            isDark={isDark}
            audience={canManageIndieBook ? 'indie' : 'offline'}
            hideSummary
          />

          {showSelfBookLedger ? (
            <DriverSelfLedgerPanel
              variant={canManageIndieBook && !canManageDcoSelfBook ? "indie" : "dco"}
              trips={trips}
              receivedByTripId={receivedByTripId}
              spentByTripId={spentByTripId}
              tripNumberById={driverTripNumberById}
              colors={colors}
              isDark={isDark}
              onAddTrip={
                canTagOfflineParty && offlineTripBook
                  ? openSelfTipComposer
                  : undefined
              }
              onEditTrip={
                canTagOfflineParty && offlineTripBook
                  ? openSelfTipEditor
                  : undefined
              }
              onDeleteTrip={canTagOfflineParty ? deleteSelfTip : undefined}
              onMemoTrip={openSelfTipMemo}
              onOpenTrip={openSelfTripReceipt}
            />
          ) : null}
          </View>
          ) : (
          <View>
          {/* ── CURRENT EMPLOYER ── */}
          <Text style={[styles.transactionHistoryTitle, { color: colors.text }]}>Current employer</Text>
          {currentEmployer ? (
            <View
              style={[
                styles.fleetCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: isDark ? colors.borderSubtle : 'rgba(226,232,240,0.9)',
                  shadowColor: isDark ? '#000' : 'rgba(15,23,42,0.10)',
                },
              ]}
            >
              <View style={styles.fleetCardTopRowNew}>
                <View style={styles.fleetCardTopLeft}>
                  <View
                    style={[
                      styles.fleetCardLogoNew,
                      {
                        backgroundColor: isDark ? colors.surfaceElevated : 'rgba(248,250,252,0.92)',
                        shadowColor: isDark ? '#000' : 'rgba(4,120,87,0.35)',
                        overflow: 'hidden',
                        borderWidth: 1,
                        borderColor: isDark ? colors.borderSubtle : 'rgba(226,232,240,0.9)',
                      },
                    ]}
                  >
                    <Image
                      source={{ uri: (() => { const oid = String(currentEmployer.orgId ?? ''); const a = orgAvatarById[oid]; return resolveDriverOrgAvatarUri({ orgId: oid, orgName: currentEmployer.orgName, branding: a }); })() }}
                      style={styles.fleetCardLogoImage}
                      resizeMode="cover"
                    />
                  </View>
                  <View style={styles.fleetCardBody}>
                    <Text style={[styles.fleetCardTitle, { color: colors.text }]} numberOfLines={1}>
                      {currentEmployer.orgName}
                    </Text>
                    <Text style={[styles.fleetMetaText, { color: colors.textMuted, marginTop: 2 }]} numberOfLines={1}>
                      {formatEmploymentPeriod(
                        linkedDrivers.find((d) => !d.left_at && String(d.organization_id ?? '') === String(currentEmployer.orgId ?? ''))?.created_at ?? '',
                      )} · {formatEmploymentDuration(
                        linkedDrivers.find((d) => !d.left_at && String(d.organization_id ?? '') === String(currentEmployer.orgId ?? ''))?.created_at ?? '',
                      )}
                    </Text>
                  </View>
                </View>
                <View style={styles.fleetTopRight}>
                  {!isDco ? (
                    <TouchableOpacity
                      onPress={() =>
                        router.push({
                          pathname: '/(driver)/salary-request',
                          params: {
                            orgId: String(currentEmployer.orgId ?? ''),
                            orgName: currentEmployer.orgName,
                            driverId: String(currentEmployer.driverId ?? ''),
                          },
                        } as Parameters<typeof router.push>[0])
                      }
                      style={[
                        styles.employerSalaryIconBtn,
                        {
                          borderColor: isDark ? colors.borderSubtle : Theme.borderMedium,
                          backgroundColor: isDark
                            ? colors.surfaceElevated
                            : Theme.surfaceGray,
                        },
                      ]}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="Request salary from employer"
                      activeOpacity={0.85}
                    >
                      <Banknote size={16} color={colors.emerald} strokeWidth={2.3} />
                    </TouchableOpacity>
                  ) : null}
                  <View
                    style={[
                      styles.fleetStatusPillNew,
                      {
                        backgroundColor: isDark ? 'rgba(4,120,87,0.18)' : 'rgba(4,120,87,0.10)',
                        borderColor: isDark ? 'rgba(4,120,87,0.35)' : 'rgba(4,120,87,0.18)',
                      },
                    ]}
                  >
                    <Text style={[styles.fleetStatusTextNew, { color: colors.emerald }]}>Active</Text>
                  </View>
                </View>
              </View>

              <View style={styles.fleetStatsGridNew}>
                <View
                  style={[
                    styles.fleetStatBox,
                    {
                      backgroundColor: isDark ? colors.surfaceElevated : 'rgba(248,250,252,0.85)',
                      borderColor: isDark ? colors.borderSubtle : 'rgba(226,232,240,0.8)',
                    },
                  ]}
                >
                  <Text style={[styles.fleetStatBoxLabel, { color: colors.textMuted }]}>Lifetime earned</Text>
                  <Text style={[styles.fleetStatBoxValue, { color: colors.text }]}>₹{currentEmployer.earned.toLocaleString('en-IN')}</Text>
                  {currentEmployer.tripsCompleted > 0 && (
                    <Text style={[styles.fleetTripCountBadge, { color: colors.emerald }]}>
                      {currentEmployer.tripsCompleted} trip{currentEmployer.tripsCompleted !== 1 ? 's' : ''}
                    </Text>
                  )}
                </View>
                <View
                  style={[
                    styles.fleetStatBox,
                    styles.fleetStatBoxPending,
                    {
                      backgroundColor: isDark ? colors.surfaceElevated : 'rgba(248,250,252,0.85)',
                      borderColor: isDark ? colors.borderSubtle : 'rgba(226,232,240,0.8)',
                      borderLeftColor:
                        currentEmployer.pending > 0
                          ? isDark
                            ? 'rgba(251,191,36,0.55)'
                            : Theme.warning
                          : isDark
                            ? colors.borderSubtle
                            : 'rgba(226,232,240,0.8)',
                    },
                  ]}
                >
                  <Text style={[styles.fleetStatBoxLabel, { color: colors.textMuted }]}>Pending</Text>
                  <Text
                    style={[
                      styles.fleetStatBoxValue,
                      styles.fleetStatBoxValuePending,
                      {
                        color:
                          currentEmployer.pending > 0
                            ? isDark
                              ? '#fbbf24'
                              : Theme.warning
                            : colors.textMuted,
                      },
                    ]}
                  >
                    ₹{currentEmployer.pending.toLocaleString('en-IN')}
                  </Text>
                </View>
              </View>

              <View style={styles.clientActionsRow}>
                <TouchableOpacity
                  style={[
                    styles.fleetPrimaryButtonNew,
                    styles.clientRequestBtn,
                    {
                      backgroundColor: '#0f172a',
                      shadowColor: isDark ? '#000' : 'rgba(15,23,42,0.35)',
                    },
                  ]}
                  activeOpacity={0.85}
                  onPress={() =>
                    router.push({
                      pathname: `/(driver)/passbook/${currentEmployer.orgId}`,
                      params: { orgName: currentEmployer.orgName, from: 'wallet' },
                    } as Parameters<typeof router.push>[0])
                  }
                >
                  <View style={styles.fleetPrimaryButtonLeft}>
                    <View style={[styles.fleetPrimaryRing, { borderColor: colors.emerald }]}>
                      <View style={[styles.fleetPrimaryRingDot, { backgroundColor: colors.emerald }]} />
                    </View>
                    <Text style={[styles.fleetPrimaryButtonText, { color: Theme.textOnPrimary }]}>Inspect fleet center</Text>
                  </View>
                  <FontAwesome name="chevron-right" size={12} color={Theme.textOnPrimary} style={styles.fleetPrimaryButtonArrow} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.fleetDisconnectBtn,
                    {
                      borderColor: isDark ? 'rgba(239,68,68,0.35)' : 'rgba(239,68,68,0.22)',
                      backgroundColor: isDark ? 'rgba(239,68,68,0.10)' : 'rgba(254,242,242,0.7)',
                    },
                  ]}
                  activeOpacity={0.75}
                  disabled={leaveFleetLoading}
                  onPress={() => handleLeaveFleet(String(currentEmployer.orgId ?? ''), currentEmployer.orgName)}
                >
                  <FontAwesome name="unlink" size={12} color="#ef4444" />
                  <Text style={[styles.fleetDisconnectBtnText, { color: '#ef4444' }]}>
                    {leaveFleetLoading ? 'Leaving…' : 'Disconnect'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (() => {
            const pendingWalletInvites = invites.filter((i) => (i.status || '').toLowerCase() === 'pending');
            if (pendingWalletInvites.length > 0) {
              return (
                <View style={{ gap: 10 }}>
                  {pendingWalletInvites.map((inv) => {
                    const orgName = inv.from_org_name?.trim() || 'Fleet';
                    const logoUri = resolveDriverOrgAvatarUri({
                      orgId: inv.from_organization_id,
                      orgName,
                      branding: orgAvatarById[String(inv.from_organization_id ?? '')],
                      logoUrl: inv.from_org_logo_url,
                      avatarSeed: inv.from_org_avatar_seed,
                      avatarUrl: inv.from_org_avatar_url,
                    });
                    const salaryLines = buildDriverInviteSalaryLines(inv);
                    const isBusy = walletInviteActionId === inv.id;
                    return (
                      <View
                        key={inv.id}
                        style={[
                          styles.fleetCard,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.emerald,
                            borderWidth: 1.5,
                          },
                        ]}
                      >
                        {/* Header */}
                        <View style={styles.walletInviteHeader}>
                          <View style={[styles.walletInviteLogoWrap, { backgroundColor: colors.emeraldMuted }]}>
                            <Image
                              source={{ uri: logoUri }}
                              style={styles.walletInviteLogoImg}
                              resizeMode="cover"
                            />
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={[styles.walletInviteOrgName, { color: colors.text }]} numberOfLines={1}>
                              {orgName}
                            </Text>
                            <Text style={[styles.walletInviteMeta, { color: colors.textMuted }]}>
                              Fleet invite · Pending your response
                            </Text>
                          </View>
                          <View style={[styles.walletInviteBadge, { backgroundColor: colors.emeraldMuted }]}>
                            <Text style={[styles.walletInviteBadgeText, { color: colors.emerald }]}>NEW</Text>
                          </View>
                        </View>

                        {/* Pay terms */}
                        {salaryLines.length > 0 ? (
                          <View style={[styles.walletInviteTermsRow, { borderTopColor: colors.border }]}>
                            {salaryLines.map((line) => (
                              <View key={line.label} style={styles.walletInviteTerm}>
                                <Text style={[styles.walletInviteTermLabel, { color: colors.textMuted }]}>{line.label}</Text>
                                <Text style={[styles.walletInviteTermValue, { color: colors.text }]}>{line.value}</Text>
                              </View>
                            ))}
                          </View>
                        ) : (
                          <View style={[styles.walletInviteTermsRow, { borderTopColor: colors.border }]}>
                            <Text style={[styles.walletInviteMeta, { color: colors.textMuted }]}>
                              No pay terms set · Review offer before accepting
                            </Text>
                          </View>
                        )}

                        {/* Actions */}
                        <View style={[styles.walletInviteActions, { borderTopColor: colors.border }]}>
                          <TouchableOpacity
                            style={[styles.walletInviteDeclineBtn, { borderColor: colors.border }]}
                            disabled={isBusy}
                            activeOpacity={0.8}
                            onPress={async () => {
                              setWalletInviteActionId(inv.id);
                              await driversService.rejectDriverInvite(inv.id);
                              if (!walletAliveRef.current) return;
                              setWalletInviteActionId(null);
                              requestWalletRefresh({ force: true });
                            }}
                          >
                            <Text style={[styles.walletInviteDeclineText, { color: colors.textMuted }]}>
                              {isBusy ? '…' : 'Decline'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.walletInviteAcceptBtn, { backgroundColor: colors.emerald }]}
                            disabled={isBusy}
                            activeOpacity={0.8}
                            onPress={async () => {
                              setWalletInviteActionId(inv.id);
                              const { error } = await driversService.acceptDriverInvite(inv.id);
                              if (!walletAliveRef.current) return;
                              setWalletInviteActionId(null);
                              if (!error) requestWalletRefresh({ force: true });
                              else Alert.alert('Error', error.message);
                            }}
                          >
                            {isBusy ? (
                              <ActivityIndicator size="small" color="#fff" />
                            ) : (
                              <>
                                <FontAwesome name="check" size={13} color="#fff" />
                                <Text style={styles.walletInviteAcceptText}>Accept & Join Fleet</Text>
                              </>
                            )}
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              );
            }
            return (
              <View
                style={[
                  styles.fleetCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: isDark ? colors.borderSubtle : 'rgba(226,232,240,0.9)',
                  },
                ]}
              >
                <View style={[styles.ledgerEmpty, { borderBottomWidth: 0, paddingVertical: 16 }]}>
                  <FontAwesome name="building" size={28} color={colors.textMuted} />
                  <Text style={[styles.ledgerEmptyText, { color: colors.textMuted }]}>
                    No active employer
                  </Text>
                  <Text style={[styles.fleetMetaText, { color: colors.textMuted, textAlign: 'center', textTransform: 'none', letterSpacing: 0.2 }]}>
                    Accept a fleet invite to get connected
                  </Text>
                </View>
              </View>
            );
          })()}

          {/* ── CAREER HISTORY ── */}
          {pastEmployerFleetCards.length > 0 && (
            <>
              <Text style={[styles.transactionHistoryTitle, { color: colors.text, marginTop: 20 }]}>
                Career history
              </Text>
              <View style={styles.careerTimeline}>
                {pastEmployerFleetCards.map((past, idx) => (
                  <View key={`${past.driverId}-${past.orgId}`} style={styles.careerTimelineItem}>
                    {/* Connector line */}
                    <View style={styles.careerTimelineLeft}>
                      <View
                        style={[
                          styles.careerTimelineDot,
                          { backgroundColor: isDark ? colors.borderSubtle : '#cbd5e1' },
                        ]}
                      />
                      {idx < pastEmployerFleetCards.length - 1 && (
                        <View
                          style={[
                            styles.careerTimelineLine,
                            { backgroundColor: isDark ? colors.borderSubtle : '#e2e8f0' },
                          ]}
                        />
                      )}
                    </View>

                    {/* Card */}
                    <TouchableOpacity
                      style={[
                        styles.careerCard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: isDark ? colors.borderSubtle : 'rgba(226,232,240,0.9)',
                        },
                      ]}
                      activeOpacity={0.82}
                      onPress={() =>
                        router.push({
                          pathname: `/(driver)/passbook/${past.orgId}`,
                          params: { orgName: past.orgName, from: 'wallet' },
                        } as Parameters<typeof router.push>[0])
                      }
                    >
                      <View style={styles.careerCardRow}>
                        <View
                          style={[
                            styles.careerLogo,
                            {
                              backgroundColor: isDark ? colors.surfaceElevated : 'rgba(248,250,252,0.9)',
                              borderColor: isDark ? colors.borderSubtle : 'rgba(226,232,240,0.9)',
                              overflow: 'hidden',
                            },
                          ]}
                        >
                          {(() => {
                            const orgAvatar = orgAvatarById[past.orgId];
                            const uri = resolveDriverOrgAvatarUri({
                              orgId: past.orgId,
                              orgName: past.orgName,
                              branding: orgAvatar,
                            });
                            return (
                              <Image
                                source={{ uri }}
                                style={styles.careerLogoImage}
                                resizeMode="cover"
                              />
                            );
                          })()}
                        </View>
                        <View style={styles.careerCardBody}>
                          <Text style={[styles.careerOrgName, { color: colors.text }]} numberOfLines={1}>
                            {past.orgName}
                          </Text>
                          <Text style={[styles.careerPeriod, { color: colors.textMuted }]} numberOfLines={1}>
                            {formatEmploymentPeriod(past.joinedAt, past.leftAt)}
                          </Text>
                          <Text style={[styles.careerDuration, { color: colors.textMuted }]} numberOfLines={1}>
                            {formatEmploymentDuration(past.joinedAt, past.leftAt)}
                            {past.tripsCompleted > 0
                              ? ` · ${past.tripsCompleted} trip${past.tripsCompleted !== 1 ? 's' : ''}`
                              : ''}
                            {past.earned > 0
                              ? ` · ₹${past.earned.toLocaleString('en-IN')} earned`
                              : ''}
                          </Text>
                        </View>
                        <FontAwesome name="chevron-right" size={11} color={colors.textMuted} />
                      </View>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </>
          )}
          </View>
          )}

        </View>
        )
      ) : mainTab === 'earnings' && earningsSubTab === 'sales' ? (
        <DriverWalletEarningsPanel
          completedTrips={earningsListTrips}
          fleets={salaryRequestOrgOptions.map((f) => ({
            orgId: String(f.orgId ?? ''),
            orgName: f.orgName,
          })).filter((f) => f.orgId.length > 0)}
          tripEarnings={earningsRevenueForTrip}
          hasAgreedPayoutTerms={() => true}
          receivedByTripId={receivedByTripId}
          tripMeta={(trip) => {
            const earned = Math.round(earningsRevenueForTrip(trip));
            const received = Math.round(receivedByTripId[trip.id] ?? 0);
            const pending = Math.max(0, earned - received);
            const orgId = String(trip.organization_id ?? '');
            const fleetName =
              orgNameById[orgId] ||
              (trip as { organization_name?: string | null }).organization_name ||
              String(trip.client_name ?? '').trim() ||
              'Trip';
            const from = String(trip.pickup_area ?? '').trim() || '—';
            const to = String(trip.drop_location ?? '').trim() || '—';
            return {
              displayId: getDriverTripDisplayNumber(trip, driverTripNumberById),
              fleetName,
              from,
              to,
              statusLabel: pending > 0 ? 'Pending payment' : 'Received',
              tripDate: phonePeMetaDate(
                trip.completed_at ?? trip.pickup_date ?? trip.updated_at ?? trip.created_at,
              ),
              lastReminderAt: earningsLastReminderAtByTripId[String(trip.id)] ?? null,
            };
          }}
          driverName={linkedDrivers.find((d) => !d.left_at)?.name ?? linkedDrivers[0]?.name ?? null}
          driverPhone={
            linkedDrivers.find((d) => !d.left_at)?.phone ?? linkedDrivers[0]?.phone ?? null
          }
          pulseLoadingTripId={requestPaymentLoadingTripId}
          pdfSharingTripId={earningsPdfSharingTripId}
          onSendPulseReminder={sendEarningsPulseReminder}
          onSendBulkPulseReminder={sendEarningsBulkPulseReminder}
          onSharePaymentPdf={shareEarningsFollowUpPdf}
          colors={colors}
          isDark={isDark}
          showMonthPnl
          showSalaryRequest={false}
          tripExpenses={tripExpenses}
          isFleetDispatched={isFleetDispatchedTrip}
        />
      ) : (
        <View style={styles.ledgerSection}>
          <Text style={[styles.transactionHistoryTitle, { color: colors.text }]}>Transactions</Text>
          {filteredTxnSections.length === 0 ? (
            <View style={[styles.ledgerCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.ledgerEmpty, { borderBottomWidth: 0 }]}>
                <FontAwesome name="search" size={32} color={colors.textMuted} />
                <Text style={[styles.ledgerEmptyText, { color: colors.textMuted }]}>No transactions yet</Text>
              </View>
            </View>
          ) : (
            <View style={styles.cashPremiumWrap}>
              {filteredTxnSections.map(({ sectionLabel, rows }) => (
                <View key={sectionLabel} style={styles.cashPremiumSection}>
                  <Text style={[styles.cashPremiumSectionLabel, { color: colors.textMuted }]}>{sectionLabel}</Text>
                  <View
                    style={[
                      styles.cashPremiumGroup,
                      {
                        backgroundColor: isDark ? colors.surface : 'rgba(255,255,255,0.62)',
                        borderColor: isDark ? colors.borderSubtle : 'rgba(255,255,255,0.85)',
                      },
                    ]}
                  >
                    {rows.map((txn: DriverWalletTxn, idx: number) => {
                      const trip = txn.tripId ? tripsById[txn.tripId] : undefined;
                      const routeSummary = trip
                        ? [trip.pickup_area?.trim(), trip.drop_location?.trim()].filter(Boolean).join(" → ")
                        : "";
                      const tripRef = txn.tripRef;
                      const receivedAmt = txn.amount;
                      const listDivider = isDark ? colors.borderSubtle : Theme.borderMedium;
                      const isLastTrip = idx === rows.length - 1;
                      const cashOrgId = String(trip?.organization_id ?? "");
                      const fleetName = txn.title;
                      const cashOrgAvatar = orgAvatarById[cashOrgId];
                      const fleetAvatarUri = resolveDriverOrgAvatarUri({
                        orgId: cashOrgId,
                        orgName: fleetName,
                        branding: cashOrgAvatar,
                      });
                      const ledger = txn.ledger;
                      const paymentMode = derivePaymentMode(ledger?.description) ?? "—";
                      const utr = extractUtr(ledger?.description) ?? "—";
                      const capturedAt = phonePeMetaDate(txn.at);
                      const txnId = ledger?.id ?? txn.id;
                      const isOut = txn.kind === "out";
                      return (
                        <View
                          key={txn.id}
                          style={[
                            styles.cashPremiumRow,
                            !isLastTrip && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: listDivider },
                          ]}
                        >
                          <TouchableOpacity
                            style={styles.cashPremiumRowTouch}
                            activeOpacity={0.8}
                            onPress={() => {
                              const partyName = isOut
                                ? walletTxnPartyFallback(trip, fleetName)
                                : fleetName;
                              const openTrip = txn.tripId
                                ? () => {
                                    setLedgerReceiptPreview(null);
                                    router.push(`/driver-trip/${txn.tripId}` as never);
                                  }
                                : undefined;
                              setLedgerReceiptPreview({
                                statusLabel: isOut ? "Expense" : "Payment received",
                                tags: trip
                                  ? [driverTripCardKindLabel(trip, isFleetDispatchedTrip(trip))]
                                  : undefined,
                                title: "Transaction",
                                amount: receivedAmt,
                                isIn: !isOut,
                                partyAvatar: {
                                  name: partyName,
                                  entityType: "supplier",
                                  organizationImageUrl:
                                    cashOrgAvatar?.logoUrl ?? cashOrgAvatar?.avatarUrl ?? null,
                                  organizationAvatarSeed: cashOrgAvatar?.avatarSeed ?? null,
                                  initialsColorSeed: cashOrgId || txn.id,
                                },
                                details: buildDriverLedgerReceiptDetails({
                                  paymentDateRaw: ledger?.created_at ?? txn.at,
                                  partyName,
                                  tripDisplay: tripRef,
                                  paymentMode: isOut ? "—" : paymentMode,
                                  reference: isOut ? "—" : utr && utr !== "—" ? utr : "—",
                                  route: routeSummary,
                                  dateLabel: isOut ? "Expense date" : "Payment date",
                                  category: isOut ? txn.title : null,
                                }),
                                tripAction: openTrip
                                  ? { label: "View trip", onPress: openTrip }
                                  : undefined,
                                secondaryAction: {
                                  label: "Share",
                                  onPress: () => {
                                    const msg = buildSettlementShareMessage({
                                      fleetName: partyName,
                                      tripId: tripRef,
                                      amount: receivedAmt,
                                      transactionId: String(txnId),
                                      utr: String(isOut ? "—" : utr),
                                    });
                                    Share.share({ message: msg }).catch(() => {});
                                  },
                                },
                                primaryAction: {
                                  label: "PDF receipt",
                                  onPress: () => {
                                    void shareCashReceiptPdf({
                                      title: isOut ? "TRIP EXPENSE" : "SETTLEMENT RECEIVED",
                                      amount: receivedAmt,
                                      transactionId: String(txnId ?? "—"),
                                      utr: String(isOut ? "—" : utr ?? "—"),
                                      paymentMode: String(isOut ? "—" : paymentMode ?? "—"),
                                      capturedAt: String(capturedAt ?? "—"),
                                      reference: String(tripRef ?? "—"),
                                      settledTo: String(partyName ?? "—"),
                                      route: routeSummary || null,
                                    }).catch((e) => {
                                      const message =
                                        e instanceof Error ? e.message : "Could not generate receipt.";
                                      if (Platform.OS === "web") window.alert(message);
                                      else Alert.alert("Receipt failed", message);
                                    });
                                  },
                                },
                              });
                            }}
                          >
                              <View style={styles.cashPremiumLeft}>
                              <View
                                style={[
                                  styles.cashPremiumAvatar,
                                  { backgroundColor: isDark ? colors.surfaceElevated : 'rgba(248,250,252,0.92)' },
                                ]}
                              >
                                <View
                                  style={[
                                    styles.cashPremiumAvatarImageClip,
                                    {
                                      borderColor: 'rgba(226,232,240,0.7)',
                                      backgroundColor: isDark ? colors.surfaceElevated : 'rgba(248,250,252,0.92)',
                                    },
                                  ]}
                                >
                                  <Image
                                    source={{ uri: fleetAvatarUri }}
                                    style={styles.cashPremiumAvatarImage}
                                    resizeMode="cover"
                                  />
                                </View>
                                <View style={[styles.cashPremiumAvatarBadge, { backgroundColor: colors.surface }]}>
                                  <FontAwesome
                                    name={isOut ? "arrow-up" : "arrow-down"}
                                    size={10}
                                    color={isOut ? Theme.negative : colors.emerald}
                                  />
                                </View>
                              </View>
                              <View style={styles.cashPremiumBody}>
                                <Text style={[styles.cashPremiumSource, { color: colors.text }]} numberOfLines={1}>
                                  {fleetName}
                                </Text>
                                <Text style={[styles.cashPremiumMethod, { color: colors.textMuted }]} numberOfLines={1}>
                                  {tripRef} • {phonePeMetaDate(txn.at)}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.cashPremiumRightWrap}>
                              <View style={styles.cashPremiumRight}>
                                <Text
                                  style={[
                                    styles.cashPremiumAmount,
                                    { color: isOut ? Theme.negative : colors.emerald },
                                  ]}
                                >
                                  {isOut ? "-" : "+"}₹{receivedAmt.toLocaleString("en-IN")}
                                </Text>
                                <View style={styles.cashPremiumStatusRow}>
                                  <FontAwesome
                                    name={isOut ? "minus-circle" : "check-circle"}
                                    size={8}
                                    color={isOut ? Theme.negative : colors.emerald}
                                  />
                                  <Text
                                    style={[
                                      styles.cashPremiumStatus,
                                      { color: isOut ? Theme.negative : colors.emerald },
                                    ]}
                                  >
                                    {isOut ? "EXPENSE" : "SUCCESS"}
                                  </Text>
                                </View>
                              </View>
                              <FontAwesome
                                name="chevron-right"
                                size={10}
                                color={colors.textMuted}
                              />
                            </View>
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </ScrollView>

    <DriverLedgerReceiptPreviewModal
      visible={!!ledgerReceiptPreview}
      receipt={ledgerReceiptPreview}
      onClose={() => setLedgerReceiptPreview(null)}
    />

    {canTagOfflineParty &&
    (canManageDcoSelfBook || canManageIndieBook) &&
    mainTab === 'earnings' &&
    earningsSubTab === 'balance' &&
    addClientPartyActions.length > 0 ? (
      <PartySpeedDialFab
        actions={addClientPartyActions}
        bottom={
          Layout.tabBarDockHeight +
          6 +
          driverTabBarBottomPad(layout.bottom) +
          12
        }
        tone="driver"
        addPartyLabel={canManageIndieBook && !canManageDcoSelfBook ? 'Add customer' : 'Add party'}
        closeLabel={canManageIndieBook && !canManageDcoSelfBook ? 'Close add customer' : 'Close add party'}
      />
    ) : null}

    {offlineTripBook ? (
      <DriverLogOfflineTripSheet
        visible={logOfflineTripOpen}
        onClose={() => {
          setLogOfflineTripOpen(false);
          setEditSelfTrip(null);
        }}
        book={offlineTripBook}
        driverId={offlineTripDriver?.id ?? null}
        organizationId={offlineTripDriver?.organization_id ?? null}
        trips={trips}
        editTrip={editSelfTrip}
        onCreated={() => {
          setEditSelfTrip(null);
          requestWalletRefresh({ force: true });
        }}
        onUpdated={() => {
          setEditSelfTrip(null);
          requestWalletRefresh({ force: true });
        }}
      />
    ) : null}

    <DriverMemoBillSheet
      visible={!!memoTrip}
      trip={memoTrip}
      tripDisplay={
        memoTrip
          ? getDriverTripDisplayNumber(memoTrip, driverTripNumberById)
          : null
      }
      driverNameFallback={
        linkedDrivers.find((d) => !d.left_at)?.name ??
        linkedDrivers[0]?.name ??
        driverName
      }
      businessNameFallback={
        linkedDrivers.find((d) => !d.left_at)?.name ??
        linkedDrivers[0]?.name ??
        driverName
      }
      vehicleTypeFallback={memoVehicleTypeFallback}
      vehiclePresets={memoVehiclePresets}
      vehicleEditable={!memoTrip || isSelfAccountingTrip(memoTrip)}
      colors={colors}
      isDark={isDark}
      onClose={() => {
        setMemoTrip(null);
        setMemoVehicleTypeFallback(null);
        setMemoVehiclePresets([]);
      }}
      onEditLinkedTip={
        canTagOfflineParty && offlineTripBook && memoTrip
          ? () => {
              const tip = memoTrip;
              setMemoTrip(null);
              setMemoVehicleTypeFallback(null);
              setMemoVehiclePresets([]);
              setEditSelfTrip(tip);
              setLogOfflineTripOpen(true);
            }
          : undefined
      }
      onSave={async (extras: DriverMemoBillExtras) => {
        if (!memoTrip || !profile?.uid) {
          return { error: new Error('Missing tip or session.') };
        }
        const res = await saveDriverSelfMemoBill({
          tripId: memoTrip.id,
          userId: profile.uid,
          extras,
        });
        if (res.error) return res;
        const ymd =
          normalizeTripDateYmd(extras.issuedAt) ??
          normalizeTripDateYmd(memoTrip.pickup_date);
        const atIso = ymd ? tripDateYmdToIso(ymd) : null;
        const patchTrip = (t: TripRow): TripRow => {
          if (t.id !== memoTrip.id) return t;
          return {
            ...t,
            notes: applyMemoBillToNotes(t.notes, {
              ...extras,
              issuedAt: atIso ?? extras.issuedAt,
            }),
            ...(ymd
              ? {
                  pickup_date: ymd,
                  started_at: atIso,
                  completed_at: atIso,
                }
              : null),
          };
        };
        setTrips((prev) => prev.map(patchTrip));
        setMemoTrip((prev) => (prev ? patchTrip(prev) : prev));
        if (res.tipDateSynced) {
          showAppAlert(
            'Memo & tip linked',
            'Trip date on this memo updated the trip calendar day too.',
          );
        }
        return { error: null };
      }}
      onShareWhatsApp={openWhatsAppReminder}
    />

    <Modal
      visible={formerFleetHistoryOpen}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => setFormerFleetHistoryOpen(false)}
    >
      <DriverPreDcoFleetHistoryView
        colors={colors}
        isDark={isDark}
        fleets={preDcoFleetHistoryCards}
        trips={preDcoFleetHistoryTrips}
        orgAvatarById={orgAvatarById}
        onClose={() => setFormerFleetHistoryOpen(false)}
        onOpenPassbook={(orgId, orgName) => {
          setFormerFleetHistoryOpen(false);
          router.push({
            pathname: `/(driver)/passbook/${orgId}`,
            params: { orgName, from: 'wallet' },
          } as Parameters<typeof router.push>[0]);
        }}
        onOpenTrip={(tripId) => {
          setFormerFleetHistoryOpen(false);
          router.push(`/driver-trip/${tripId}`);
        }}
      />
    </Modal>

    <ThemedConfirmModal
      variant="positive"
      visible={!!markPaidConfirmState}
      title={markPaidConfirmState?.sourceLedger ? 'Verify and mark as paid' : 'Mark as paid'}
      message={
        markPaidConfirmState
          ? buildMarkPaidConfirmMessage({
              tripDisplay: getDriverTripDisplayNumber(markPaidConfirmState.trip, driverTripNumberById),
              expectedAmount: markPaidConfirmState.expectedAmount,
              paymentAmount: markPaidConfirmState.amount,
              writeOffAmount: markPaidConfirmState.writeOffAmount,
              hasPaymentShortfall: markPaidConfirmState.hasPaymentShortfall,
              utr: markPaidConfirmState.sourceLedger
                ? extractDriverPaymentUtr(markPaidConfirmState.sourceLedger.description)
                : null,
              mode: markPaidConfirmState.sourceLedger
                ? deriveDriverPaymentMode(markPaidConfirmState.sourceLedger.description)
                : null,
              isFleetVerify: !!markPaidConfirmState.sourceLedger,
            })
          : ''
      }
      cancelText="Cancel"
      confirmText={markPaidLoadingTripId && markPaidConfirmState ? 'Saving...' : 'Proceed'}
      confirmVariant="primary"
      onCancel={() => {
        if (!markPaidLoadingTripId) setMarkPaidConfirmState(null);
      }}
      onConfirm={() => {
        const next = markPaidConfirmState;
        if (!next) return;
        setMarkPaidConfirmState(null);
        void markTripAsPaid(next.trip, next.amount, next.sourceLedger ?? null);
      }}
    />
    <ThemedConfirmModal
      variant="positive"
      visible={!!settledSuccessState}
      title="Payment settled"
      message={
        settledSuccessState
          ? settledSuccessState.writeOffAmount
            ? `${settledSuccessState.tripDisplay} · ₹${settledSuccessState.amount.toLocaleString('en-IN')} verified · ₹${settledSuccessState.writeOffAmount.toLocaleString('en-IN')} written off. Your cash balance is updated.`
            : `${settledSuccessState.tripDisplay} · ₹${settledSuccessState.amount.toLocaleString('en-IN')} has been verified and marked as settled. Your cash balance is updated.`
          : ''
      }
      cancelText="Done"
      confirmText="View settled"
      onCancel={() => setSettledSuccessState(null)}
      onConfirm={() => {
        setSettledSuccessState(null);
        setJourneyFilter('settled');
      }}
    />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.driverBackground,
  },
  loadingWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Theme.driverBackground,
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: Theme.textMuted,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Layout.driverHeaderHorizontalPadding,
    paddingBottom: Layout.driverHeaderBottomPadding,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Layout.driverHeaderGap,
    flex: 1,
    minWidth: 0,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  avatarBtn: { padding: 2 },
  avatarCircle: {
    width: Layout.driverHeaderAvatarSize,
    height: Layout.driverHeaderAvatarSize,
    borderRadius: Layout.driverHeaderAvatarSize / 2,
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
    borderRadius: Layout.driverHeaderAvatarSize / 2,
  },
  welcomeTitle: {
    ...Typography.headerTitle,
    textTransform: 'none',
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  creditsSection: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
  },
  creditsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  formerFleetHistoryBtn: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  formerFleetHistoryLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  formerFleetModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  formerFleetSheet: {
    marginHorizontal: 12,
    marginBottom: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingTop: 14,
    gap: 10,
  },
  formerFleetSheetHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 4,
  },
  formerFleetSheetTitle: {
    ...driverUISemiBold,
    fontSize: 15,
  },
  formerFleetSheetSub: {
    ...driverBodySecondary,
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  formerFleetCloseBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formerFleetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 56,
  },
  formerFleetName: {
    ...driverUISemiBold,
    fontSize: 13,
  },
  formerFleetMeta: {
    ...driverBodySecondary,
    fontSize: 10,
    marginTop: 2,
  },
  formerFleetDue: {
    ...driverUISemiBold,
    fontSize: 13,
    letterSpacing: -0.2,
  },
  creditsTitle: {
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: -2,
    lineHeight: 44,
    fontStyle: 'italic',
    textTransform: 'uppercase',
  },
  creditsSubtitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginTop: 6,
    textTransform: 'uppercase',
  },
  walletCardWrap: {
    paddingHorizontal: 20,
    paddingTop: 0,
  },
  walletCard: {
    borderRadius: 22,
    paddingVertical: 16,
    paddingHorizontal: 24,
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  walletCardWatermarkWrap: {
    position: 'absolute',
    top: 4,
    right: -8,
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
  },
  walletCardLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 4,
  },
  walletCardContent: {
    width: '100%',
    alignItems: 'center',
  },
  walletCardLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
    marginBottom: 4,
    fontStyle: 'italic',
    textTransform: 'uppercase',
  },
  walletCardSublabel: {
    fontSize: 9,
    fontWeight: '500',
    letterSpacing: 0.4,
    marginBottom: 12,
    textTransform: 'uppercase',
  },
  walletCardBalanceRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 10,
    paddingHorizontal: 18,
  },
  walletCollectionBlock: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 280,
    marginTop: 0,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(236,253,245,0.20)',
    gap: 6,
  },
  walletCollectionMeta: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  walletCollectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: 'rgba(167,243,208,0.88)',
  },
  walletCollectionPct: {
    fontSize: 14,
    fontWeight: '800',
    fontStyle: 'italic',
    letterSpacing: -0.2,
    color: '#ecfdf5',
    includeFontPadding: false,
  },
  walletCollectionTrack: {
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
    overflow: 'hidden',
  },
  walletCollectionFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#a7f3d0',
  },
  walletCollectionAmounts: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  walletCollectionReceived: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: -0.15,
    color: '#ffffff',
    includeFontPadding: false,
  },
  walletCollectionOf: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(167,243,208,0.75)',
    includeFontPadding: false,
  },
  walletCardBalanceRupee: {
    fontSize: 34,
    fontWeight: '600',
    fontStyle: 'italic',
    lineHeight: 40,
    marginRight: -4,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  walletCardBalanceNumber: {
    flexShrink: 1,
    fontSize: 34,
    fontWeight: '600',
    fontStyle: 'italic',
    lineHeight: 40,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  walletCardBalanceNumberAndroid: {
    fontSize: 30,
    lineHeight: 36,
    includeFontPadding: true,
    paddingLeft: 2,
    paddingRight: 8,
    fontStyle: 'normal',
  },
  walletCardWithdrawBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 20,
    alignItems: 'center',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 4,
  },
  walletCardWithdrawText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2.6,
    fontStyle: 'italic',
    textTransform: 'uppercase',
  },
  mainTabsWrap: {
    marginTop: 8,
    marginHorizontal: Layout.screenPaddingHorizontal,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18,
    padding: 3,
    gap: 3,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: {
        elevation: 0,
      },
      default: {},
    }),
  },
  mainTab: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 5,
    minHeight: 32,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  mainTabActive: {
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 3,
      },
      android: {
        elevation: 1,
      },
      default: {},
    }),
  },
  mainTabText: {
    flexShrink: 1,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  walletUnderlineTabRow: {
    paddingHorizontal: Layout.screenPaddingHorizontal,
    marginTop: 4,
  },
  earningsSubTabsWrap: {
    marginTop: 8,
    marginHorizontal: Layout.screenPaddingHorizontal,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 3,
  },
  earningsSubTab: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 30,
    paddingHorizontal: 8,
    borderRadius: 11,
  },
  earningsSubTabActive: {},
  earningsSubTabText: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  tripsItalicText: {
    fontStyle: 'italic',
  },
  searchSection: {
    paddingHorizontal: Layout.screenPaddingHorizontal,
    paddingTop: 8,
    gap: 8,
  },
  tripsSearchBar: {
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 12,
    gap: 8,
  },
  tripsSearchInput: {
    fontSize: 13,
    fontWeight: '600',
    color: Theme.textPrimary,
  },
  tripsSubTabRow: {
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 3,
    gap: 3,
    marginBottom: 8,
    overflow: 'hidden',
  },
  tripsSubTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  tripsSubTabBtnActive: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  tripsSubTabText: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  filterChipScrollWrap: {
    minHeight: 30,
    marginTop: 0,
  },
  filterChipRow: {
    gap: 6,
    paddingRight: 4,
    paddingBottom: 2,
    alignItems: 'center',
  },
  tripsTabTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  tripsTabTagIdle: {
    backgroundColor: '#f8fafc',
    borderColor: '#e2e8f0',
  },
  tripsTabTagIdleDark: {
    backgroundColor: 'rgba(15,23,42,0.35)',
    borderColor: 'rgba(148,163,184,0.22)',
  },
  tripsTabTagActive: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
  },
  tripsTabTagActiveOpen: {
    backgroundColor: 'rgba(99,102,241,0.09)',
    borderColor: 'rgba(99,102,241,0.28)',
  },
  tripsTabTagText: {
    fontSize: 9,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.55,
  },
  bulkClaimButton: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  bulkClaimButtonText: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1,
    color: Theme.buttonPrimaryText,
  },
  ledgerSection: {
    paddingTop: 12,
    paddingHorizontal: Layout.screenPaddingHorizontal,
  },
  tripsListArea: {
    marginHorizontal: -Layout.screenPaddingHorizontal,
    paddingHorizontal: Layout.screenPaddingHorizontal,
    paddingBottom: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  transactionHistoryTitle: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  salaryRequestList: {
    gap: 10,
    paddingBottom: 24,
  },
  salaryRequestCard: {
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  salaryRequestTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  salaryRequestTopLeft: {
    flex: 1,
    minWidth: 0,
  },
  salaryRequestFleet: {
    fontSize: 13,
    fontWeight: '700',
  },
  salaryRequestMeta: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 1.4,
  },
  salaryRequestAmount: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  salaryRequestBottomRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  salaryRequestNote: {
    flex: 1,
    minWidth: 0,
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'right',
  },
  clientActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clientRequestBtn: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 1,
  },
  fleetDisconnectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  fleetDisconnectBtnText: {
    fontSize: 8,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  dcoConflictNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  dcoConflictNoteText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 17,
  },
  careerTimeline: {
    gap: 0,
    paddingBottom: 24,
  },
  careerTimelineItem: {
    flexDirection: 'row',
    gap: 10,
  },
  careerTimelineLeft: {
    alignItems: 'center',
    width: 16,
    paddingTop: 14,
  },
  careerTimelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    flexShrink: 0,
  },
  careerTimelineLine: {
    flex: 1,
    width: 2,
    marginTop: 4,
    borderRadius: 1,
  },
  careerCard: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  careerCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  careerLogo: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  careerLogoImage: {
    width: '100%',
    height: '100%',
  },
  careerCardBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  careerOrgName: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  careerPeriod: {
    fontSize: 9,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  careerDuration: {
    fontSize: 9,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  fleetList: {
    gap: 12,
    paddingBottom: 24,
  },
  fleetCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 10,
  },
  fleetCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  fleetCardTopRowNew: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
    gap: 8,
  },
  offlineTripsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  offlineTripsMeta: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  offlineDueChip: {
    flexShrink: 0,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '42%',
  },
  offlineDueChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  offlineTripList: {
    gap: 8,
    marginBottom: 12,
  },
  offlineTripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  offlineTripRoute: {
    fontSize: 13,
    fontWeight: '700',
  },
  offlineTripMeta: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  offlineTripAmt: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 0,
  },
  offlineTripEmpty: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 12,
  },
  fleetCardTopLeft: {
    flexDirection: 'row',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  fleetCardLogo: {
    width: 56,
    height: 56,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fleetCardLogoNew: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  fleetCardLogoImage: {
    width: '100%',
    height: '100%',
  },
  fleetCardBody: {
    flex: 1,
    minWidth: 0,
  },
  fleetCardTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  fleetMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fleetMetaText: {
    fontSize: 8,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    flex: 1,
    minWidth: 0,
  },
  fleetTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  employerSalaryIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fleetStatusPillNew: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  fleetStatusTextNew: {
    fontSize: 8,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  fleetMetaRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fleetMetaTextRight: {
    fontSize: 8,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 2.2,
  },
  fleetCardRateRow: {
    fontSize: 12,
    lineHeight: 17,
  },
  fleetStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  fleetStatusText: {
    fontSize: 10,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  fleetStatsCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
  },
  fleetStatsGridNew: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 8,
  },
  fleetStatBox: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  fleetStatBoxPending: {
    borderLeftWidth: 2,
  },
  fleetStatBoxLabel: {
    ...FinanceTxnTypography.chipLabel,
    marginBottom: 3,
  },
  fleetStatBoxValue: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  fleetStatBoxValuePending: {
    fontStyle: 'italic',
  },
  fleetStatRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  fleetStatLabel: {
    fontSize: 12,
    fontWeight: '400',
  },
  fleetStatValue: {
    fontSize: 15,
    fontWeight: '500',
  },
  fleetPrimaryButton: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 6,
  },
  fleetPrimaryButtonNew: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 999,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 2,
  },
  fleetPrimaryButtonLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fleetPrimaryRing: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fleetPrimaryRingDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  fleetPrimaryButtonText: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  fleetPrimaryButtonArrow: {
    opacity: 0.45,
  },
  referenceSectionWrap: {
    gap: 28,
    paddingBottom: 28,
  },
  tripsPremiumWrap: {
    gap: 12,
    paddingBottom: 20,
  },
  tripsPremiumSection: {
    gap: 6,
  },
  tripsSectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 2,
    marginBottom: 2,
  },
  tripsSectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: Theme.driverBackground,
  },
  tripsPremiumSectionLabel: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    paddingHorizontal: 2,
  },
  tripsTimeline: {
    position: 'relative',
    paddingLeft: 0,
  },
  tripsTimelineLine: {
    display: 'none',
  },
  tripsTimelineList: {
    gap: 10,
  },
  tripsCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  tripsCardExpanded: {
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  tripsCardTouch: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
  },
  tripsCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
    gap: 8,
  },
  tripsCardTopLeft: {
    flexDirection: 'row',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  tripsIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tripsIconImage: {
    width: '100%',
    height: '100%',
  },
  tripsIconStack: {
    position: 'relative',
    overflow: 'visible',
  },
  tripsIconBadge: {
    position: 'absolute',
    bottom: -3,
    right: -3,
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  tripsHeadText: {
    flex: 1,
    minWidth: 0,
  },
  tripsTripId: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  tripsMetaInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tripsAttributedAvatarRow: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tripsAttributedAvatarStack: {
    width: 30,
    height: 18,
    position: 'relative',
  },
  tripsAttributedAvatar: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fff',
    position: 'absolute',
    top: 1,
  },
  tripsAttributedAvatarFront: {
    left: 0,
    zIndex: 2,
  },
  tripsAttributedAvatarBack: {
    left: 12,
    zIndex: 1,
  },
  tripsAttributedAvatarText: {
    fontSize: 8,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  tripsMetaText: {
    fontSize: 8,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  tripsMetaDot: {
    fontSize: 8,
    fontWeight: '400',
  },
  tripsCardRight: {
    alignItems: 'flex-end',
    flexShrink: 0,
    paddingTop: 1,
  },
  tripsAmount: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  tripsAmountSub: {
    fontSize: 9,
    fontWeight: '500',
    marginTop: 1,
    textAlign: 'right',
  },
  tripsCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  tripsStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tripsStatusPill: {
    fontSize: 9,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.55,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
    flexShrink: 1,
    borderWidth: 1,
  },
  tripsStatusWarning: {
    backgroundColor: '#fff7ed',
    color: '#c2410c',
    borderColor: '#fed7aa',
  },
  tripsStatusInfo: {
    backgroundColor: '#eff6ff',
    color: '#1d4ed8',
    borderColor: '#bfdbfe',
  },
  tripsStatusSuccess: {
    backgroundColor: '#ecfdf5',
    color: Theme.driverEmerald,
    borderColor: '#a7f3d0',
  },
  tripsStatusFleet: {
    backgroundColor: '#ecfdf5',
    color: Theme.driverEmerald,
    borderColor: '#a7f3d0',
  },
  salaryRequestStatusPending: {
    backgroundColor: '#fffbeb',
    color: '#b45309',
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  salaryRequestStatusRejected: {
    backgroundColor: '#fef2f2',
    color: '#b91c1c',
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  salaryRequestInlineNote: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 16,
  },
  tripsChevronExpanded: {
    transform: [{ rotate: '180deg' }],
  },
  tripsFooterLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    minWidth: 0,
  },
  tripsDirectBadge: {
    fontSize: 8,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
  },
  fleetTripCountBadge: {
    fontSize: 8,
    fontWeight: '600',
    marginTop: 2,
    letterSpacing: 0.2,
  },
  tripVerifyPanel: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  tripVerifyHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  tripVerifyIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  tripVerifyHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  tripVerifyTitle: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  tripVerifySubtitle: {
    fontSize: 10,
    fontWeight: '400',
    lineHeight: 14,
  },
  tripVerifyMetaGrid: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    overflow: 'hidden',
  },
  tripVerifyMetaCell: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 1,
  },
  tripVerifyMetaDivider: {
    width: StyleSheet.hairlineWidth,
  },
  tripVerifyMetaLabel: {
    fontSize: 8,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  tripVerifyMetaValue: {
    fontSize: 10,
    fontWeight: '400',
    letterSpacing: -0.05,
  },
  tripVerifyTimestamp: {
    fontSize: 9,
    fontWeight: '400',
    marginTop: -2,
  },
  tripsRouteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
    gap: 6,
  },
  tripsRouteSide: {
    flex: 1,
    minWidth: 0,
  },
  tripsRouteSideRight: {
    alignItems: 'flex-end',
  },
  tripsRouteLabel: {
    fontSize: 8,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 2,
  },
  tripsRouteValue: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 14,
    letterSpacing: -0.15,
  },
  tripsRouteValueRight: {
    textAlign: 'right',
  },
  tripsRouteMiddle: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 18,
    flexShrink: 0,
    alignSelf: 'stretch',
    paddingVertical: 4,
  },
  tripsRouteDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  tripsRouteLine: {
    width: StyleSheet.hairlineWidth,
    flex: 1,
    minHeight: 14,
    marginVertical: 2,
  },
  tripVerifyBtn: {
    minHeight: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 1,
  },
  tripVerifyBtnText: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: -0.05,
    color: Theme.buttonPrimaryText,
  },
  tripsExpanded: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(226,232,240,0.7)',
    gap: 10,
  },
  tripsAttention: {
    marginTop: 14,
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tripsAttentionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  tripsAttentionText: {
    flex: 1,
    minWidth: 0,
  },
  tripsAttentionLabel: {
    fontSize: 8,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 1.7,
    color: '#9a3412',
    marginBottom: 2,
  },
  tripsAttentionValue: {
    fontSize: 12,
    fontWeight: '500',
  },
  tripsExpandedGrid: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  tripsPendingActionsWrap: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tripsPendingActionPrimary: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  tripsPendingActionPrimaryText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: -0.05,
    color: Theme.textOnPrimary,
  },
  tripsPendingActionSecondary: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tripsPendingActionSecondaryText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: -0.05,
  },
  tripsMiniCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    justifyContent: 'space-between',
    minHeight: 68,
  },
  tripsShareCard: {
    justifyContent: 'center',
    gap: 10,
  },
  tripsMiniLabel: {
    fontSize: 8,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 1.7,
    marginBottom: 8,
  },
  tripsCopyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tripsCopyText: {
    fontSize: 11,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  tripsReceiptButton: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tripsReceiptButtonLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tripsReceiptButtonText: {
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  tripsReceiptCardWrap: {
    paddingTop: 12,
  },
  tripsReceiptCard: {
    borderWidth: 1,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: 'rgba(4,120,87,0.18)',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.12,
    shadowRadius: 32,
    elevation: 10,
  },
  tripsReceiptHero: {
    alignItems: 'center',
    paddingTop: 20,
    paddingBottom: 16,
    paddingHorizontal: 18,
  },
  tripsReceiptIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  tripsReceiptEyebrow: {
    fontSize: 8,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 2,
    marginBottom: 6,
  },
  tripsReceiptAmount: {
    fontSize: 28,
    fontWeight: '500',
    letterSpacing: -1,
  },
  tripsReceiptMeta: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 10,
  },
  tripsReceiptMetaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  tripsReceiptMetaLabel: {
    fontSize: 8,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 1.7,
    minWidth: 128,
  },
  tripsReceiptMetaValue: {
    fontSize: 11,
    fontWeight: '400',
    textAlign: 'right',
    flexShrink: 1,
  },
  tripsReceiptActions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 18,
  },
  tripsReceiptActionSecondary: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 14,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  tripsReceiptActionSecondaryText: {
    fontSize: 11,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 1.4,
  },
  tripsReceiptActionPrimary: {
    flex: 1,
    borderRadius: 18,
    paddingVertical: 14,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  tripsReceiptActionPrimaryText: {
    fontSize: 11,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 1.4,
    color: Theme.textOnPrimary,
  },
  referenceSection: {
    gap: 14,
  },
  cashPremiumWrap: {
    gap: 16,
    paddingBottom: 24,
  },
  cashPremiumSection: {
    gap: 8,
  },
  cashPremiumSectionLabel: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: 2,
  },
  cashPremiumGroup: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: 'rgba(15,23,42,0.12)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  cashPremiumRow: {
    paddingHorizontal: 6,
  },
  cashPremiumRowTouch: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    justifyContent: 'space-between',
  },
  cashPremiumLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  cashPremiumAvatar: {
    width: 40,
    height: 40,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cashPremiumAvatarImageClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  cashPremiumAvatarImage: {
    width: '100%',
    height: '100%',
  },
  cashPremiumAvatarText: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  cashPremiumAvatarBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.7)',
    zIndex: 2,
    elevation: 4,
  },
  cashPremiumBody: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  cashPremiumSource: {
    ...FinanceTxnTypography.partyTitle,
    fontWeight: '300',
    letterSpacing: -0.5,
  },
  cashPremiumMethod: {
    ...FinanceTxnTypography.dateLine,
    marginTop: 4,
  },
  cashPremiumRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
  },
  cashPremiumRightWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 8,
  },
  cashPremiumAmount: {
    fontSize: 13,
    fontWeight: '600',
    fontStyle: 'italic',
    letterSpacing: -0.2,
  },
  cashPremiumStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cashPremiumStatus: {
    fontSize: 8,
    fontWeight: '600',
    fontStyle: 'italic',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  cashPremiumChevronExpanded: {
    transform: [{ rotate: '180deg' }],
  },
  cashPremiumReceiptWrap: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 16,
    alignItems: 'center',
  },
  cashPremiumReceiptCard: {
    borderWidth: 1,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: 'rgba(4,120,87,0.18)',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.16,
    shadowRadius: 34,
    elevation: 10,
    width: '100%',
    maxWidth: 720,
  },
  cashPremiumReceiptHero: {
    alignItems: 'center',
    paddingTop: 22,
    paddingBottom: 18,
    paddingHorizontal: 18,
  },
  cashPremiumReceiptIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  cashPremiumReceiptEyebrow: {
    fontSize: 8,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 2,
    marginBottom: 6,
  },
  cashPremiumReceiptAmount: {
    fontSize: 28,
    fontWeight: '500',
    letterSpacing: -1,
  },
  cashPremiumReceiptMeta: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 10,
  },
  cashPremiumReceiptMetaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  cashPremiumReceiptMetaLabel: {
    fontSize: 8,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 1.7,
    minWidth: 128,
  },
  cashPremiumReceiptMetaValue: {
    fontSize: 11,
    fontWeight: '400',
    textAlign: 'right',
    flexShrink: 1,
  },
  cashPremiumReceiptBankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  cashPremiumReceiptActions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 18,
  },
  cashPremiumReceiptButtonSecondary: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 14,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  cashPremiumReceiptButtonSecondaryText: {
    fontSize: 11,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 1.4,
  },
  cashPremiumReceiptButtonPrimary: {
    flex: 1,
    borderRadius: 18,
    paddingVertical: 14,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  cashPremiumReceiptButtonPrimaryText: {
    fontSize: 11,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 1.4,
    color: Theme.textOnPrimary,
  },
  referenceDateLabel: {
    fontSize: 8,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 2,
    paddingHorizontal: 2,
  },
  referenceTripList: {
    gap: 16,
  },
  referenceTripCard: {
    borderWidth: 1,
    borderRadius: 28,
    overflow: 'hidden',
  },
  referenceTripCardExpanded: {
    shadowColor: Theme.driverEmerald,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 8,
  },
  referenceTripTouch: {
    padding: 18,
  },
  referenceTripTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
    gap: 12,
  },
  referenceTripTopLeft: {
    flexDirection: 'row',
    gap: 14,
    flex: 1,
    minWidth: 0,
  },
  referenceTripIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  referenceTripHeadText: {
    flex: 1,
    minWidth: 0,
  },
  referenceTripId: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.2,
    marginBottom: 4,
  },
  referenceTripMetaInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  referenceTripMetaText: {
    fontSize: 9,
    fontWeight: '400',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  referenceTripMetaDot: {
    fontSize: 10,
    fontWeight: '400',
  },
  referenceTripRight: {
    alignItems: 'flex-end',
    gap: 8,
  },
  referenceTripAmount: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  referenceTripStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  referenceTripStatusPill: {
    fontSize: 8,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  referenceTripStatusWarning: {
    backgroundColor: '#ffedd5',
    color: '#ea580c',
    borderWidth: 1,
    borderColor: '#fdba74',
  },
  referenceTripStatusInfo: {
    backgroundColor: '#eff6ff',
    color: '#2563eb',
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  referenceTripStatusSuccess: {
    backgroundColor: '#ecfdf5',
    color: Theme.driverEmerald,
    borderWidth: 1,
    borderColor: '#a7f3d0',
  },
  referenceChevronExpanded: {
    transform: [{ rotate: '180deg' }],
  },
  referenceRouteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  referenceRouteSide: {
    flex: 1,
    minWidth: 0,
  },
  referenceRouteSideRight: {
    alignItems: 'flex-end',
  },
  referenceRouteLabel: {
    fontSize: 8,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.3,
    marginBottom: 4,
  },
  referenceRouteValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  referenceRouteMiddle: {
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  referenceRouteDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  referenceRouteLine: {
    width: 1,
    height: 18,
    marginVertical: 2,
  },
  referenceExpanded: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    paddingTop: 2,
    borderTopWidth: 1,
    borderTopColor: 'rgba(226,232,240,0.7)',
  },
  referenceExpandedStatus: {
    marginTop: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  referenceExpandedStatusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  referenceExpandedStatusIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  referenceExpandedStatusLabel: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.4,
    marginBottom: 2,
  },
  referenceExpandedStatusValue: {
    fontSize: 12,
    fontWeight: '800',
  },
  referenceExpandedGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  referenceExpandedInfoCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
  },
  referenceExpandedInfoHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
    opacity: 0.55,
  },
  referenceExpandedInfoLabel: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.4,
  },
  referenceExpandedCopy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  referenceExpandedCopyText: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  referenceExpandedInfoValue: {
    fontSize: 12,
    fontWeight: '900',
  },
  referenceExpandedButton: {
    marginTop: 14,
    borderRadius: 18,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  referenceExpandedButtonText: {
    color: Theme.buttonPrimaryText,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  referenceTransactionGroup: {
    borderWidth: 1,
    borderRadius: 28,
    overflow: 'hidden',
  },
  referenceCashRow: {
    paddingHorizontal: 0,
  },
  referenceCashRowTouch: {
    paddingHorizontal: 18,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  referenceCashAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  referenceCashAvatarText: {
    fontSize: 16,
    fontWeight: '900',
  },
  referenceCashAvatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  referenceCashBody: {
    flex: 1,
    minWidth: 0,
  },
  referenceCashSource: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 4,
  },
  referenceCashMethod: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  referenceCashRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  referenceCashAmount: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  referenceCashStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  referenceCashStatus: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  referenceCashReceiptWrap: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    paddingTop: 2,
    borderTopWidth: 1,
    borderTopColor: 'rgba(226,232,240,0.7)',
  },
  referenceCashReceiptCard: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
  },
  referenceCashReceiptHero: {
    alignItems: 'center',
    marginBottom: 18,
  },
  referenceCashReceiptIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  referenceCashReceiptEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.6,
    marginBottom: 4,
  },
  referenceCashReceiptAmount: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  referenceCashReceiptMeta: {
    paddingTop: 14,
    borderTopWidth: 1,
    gap: 12,
  },
  referenceCashReceiptMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  referenceCashReceiptMetaLabel: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  referenceCashReceiptMetaValue: {
    fontSize: 11,
    fontWeight: '800',
  },
  referenceCashReceiptBankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  referenceCashReceiptActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
  },
  referenceCashReceiptButtonSecondary: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  referenceCashReceiptButtonSecondaryText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  referenceCashReceiptButtonPrimary: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  referenceCashReceiptButtonPrimaryText: {
    color: Theme.textOnPrimary,
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  filterTabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 6,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
  },
  filterTabPill: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterTabPillText: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  filterSummaryRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    marginBottom: 12,
  },
  filterSummaryTile: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  filterSummaryTilePending: {
    backgroundColor: '#991b1b',
  },
  filterSummaryTileReceived: {
    backgroundColor: '#065f46',
  },
  filterSummaryTileActive: {
    transform: [{ scale: 1.02 }],
  },
  filterSummaryWatermarkWrap: {
    position: 'absolute',
    right: -6,
    top: -6,
    width: 88,
    height: 88,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '12deg' }],
  },
  filterSummaryWatermarkIcon: {
    opacity: 0.2,
  },
  filterSummaryContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  filterSummaryLabelOnDark: {
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.85)',
  },
  filterSummaryAmountOnDark: {
    fontSize: 18,
    fontWeight: '500',
    letterSpacing: 0.2,
    color: Theme.textOnPrimary,
  },
  filterSummaryLabel: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  filterSummaryAmountPending: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.2,
    color: Theme.negative,
  },
  filterSummaryAmountReceived: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.2,
    color: Theme.driverEmerald,
  },
  filterScroll: {
    marginBottom: 8,
  },
  filterScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingRight: 24,
  },
  filterTab: {
    position: 'relative' as const,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginRight: 8,
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  filterTabUnderline: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 4,
    height: 2,
    borderRadius: 1,
  },
  filterSummary: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.2,
    marginBottom: 12,
  },
  ledgerTitle: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.3,
    marginBottom: 10,
  },
  ledgerCard: {
    borderWidth: 1,
    borderRadius: 16,
    overflow: 'hidden',
  },
  ledgerEmpty: {
    padding: 32,
    alignItems: 'center',
    gap: 12,
  },
  ledgerEmptyText: {
    fontSize: 14,
    color: Theme.textMuted,
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 20,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: Theme.driverBorder,
    gap: 16,
  },
  ledgerIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Theme.driverEmerald,
    borderWidth: 1,
    borderColor: Theme.driverEmerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ledgerIconWrapDebit: {
    backgroundColor: Theme.driverSurface,
  },
  ledgerDesc: { flex: 1 },
  ledgerDescText: {
    ...driverBodyPrimary,
    fontSize: 13,
    color: Theme.textOnDark,
  },
  ledgerDate: {
    ...driverBodySecondary,
    fontSize: 9,
    color: Theme.textMuted,
    marginTop: 2,
  },
  ledgerAmount: {
    fontSize: 15,
    fontWeight: '500',
    color: Theme.driverEmerald,
  },
  ledgerAmountDebit: {
    color: Theme.textMuted,
  },
  upiListWrap: {
    gap: 14,
    paddingBottom: 24,
  },
  upiSection: {
    gap: 6,
  },
  upiSectionHeader: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.15,
    paddingHorizontal: 0,
  },
  upiListBlock: {
    borderRadius: 0,
    borderWidth: 0,
    overflow: 'visible',
    paddingVertical: 0,
  },
  /** PhonePe-style trip / ledger row */
  ppTxCard: {
    paddingVertical: 13,
    paddingHorizontal: 0,
  },
  ppPrimaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  ppTxTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  ppIconSq: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  ppMiddle: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  ppPrimary: {
    ...driverBodyPrimary,
    fontSize: 14,
    flexShrink: 1,
  },
  txStatusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  txStatusPillText: {
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 0.25,
  },
  ppSecondary: {
    ...driverBodySecondary,
    fontSize: 11,
    marginTop: 4,
    lineHeight: 16,
  },
  ppAmount: {
    ...driverUISemiBold,
    fontSize: 12,
    letterSpacing: 0,
    flexShrink: 0,
    maxWidth: '40%',
    textAlign: 'right',
  },
  ppAmountAndroid: {
    includeFontPadding: true,
  },
  ppMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingLeft: 58,
    paddingRight: 2,
  },
  ppMetaLeft: {
    ...driverBodySecondary,
    fontSize: 10,
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },
  ppMetaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
    maxWidth: '52%',
    justifyContent: 'flex-end',
  },
  ppMetaRightText: {
    ...driverBodySecondary,
    fontSize: 10,
    textAlign: 'right',
    flexShrink: 1,
  },
  ppMetaBankIcon: {
    marginTop: 1,
  },
  dropdownWrap: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    paddingTop: 16,
  },
  dropdownGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  dropdownCard: {
    flex: 1,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  dropdownCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
    opacity: 0.5,
  },
  dropdownCardLabel: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  dropdownCardValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  fareBreakdownWrap: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    marginTop: 16,
  },
  fareBreakdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  fareBreakdownTitle: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  copyBtnText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  fareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  fareLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  fareValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  fareTotalRow: {
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  fareTotalLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fareTotalLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  fareTotalValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  dropdownActions: { flexDirection: 'row', marginTop: 18, gap: 12 },
  dropdownActionBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dropdownActionBtnText: { fontSize: 14, fontWeight: '400', letterSpacing: 0 },
  dropdownPrimaryBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  dropdownPrimaryBtnText: { fontSize: 16, fontWeight: '500', letterSpacing: 0 },
  dropdownSecondaryRow: { flexDirection: 'row', gap: 12 },
  dropdownSecondaryBtn: {
    flex: 1,
    borderWidth: 1,
    paddingVertical: 13,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  dropdownSecondaryBtnText: { fontSize: 15, fontWeight: '400', letterSpacing: 0 },
  dropdownTrustRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 16 },
  dropdownTrustDot: { width: 4, height: 4, borderRadius: 2 },
  dropdownTrustText: { fontSize: 10, fontWeight: '500' },
  tripCard: {
    borderWidth: 0,
    borderRadius: 0,
    marginHorizontal: 0,
    marginVertical: 0,
    backgroundColor: 'transparent',
  },
  upiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  upiRowLast: {
    borderBottomWidth: 0,
  },
  upiRowIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upiRowIconStyle: {
    opacity: 0.39,
  },
  upiRowBody: {
    flex: 1,
    minWidth: 0,
  },
  upiRowTitle: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0,
  },
  upiRowSub: {
    fontSize: 11,
    fontWeight: '400',
    marginTop: 2,
    letterSpacing: 0,
  },
  upiRowRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
  },
  upiRowAmount: {
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0,
  },
  upiRowStatus: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  upiRowChevron: {
    marginLeft: 4,
  },
  upiExpandedPanel: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
    borderBottomWidth: 1,
  },
  upiExpandedCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: 'rgba(4,120,87,0.35)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  upiExpandedDetailRowTwoCol: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  upiExpandedDetailRowLast: {
    borderBottomWidth: 0,
  },
  upiExpandedDetailCell: {
    flex: 1,
    minWidth: 0,
  },
  upiExpandedDetailCellRight: {
    paddingLeft: 8,
  },
  upiExpandedLabel: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  upiExpandedValue: {
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 19,
  },
  upiExpandedAmountValue: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: 0,
  },
  upiExpandedActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
  },
  upiExpandedBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  upiExpandedBtnPrimary: {
    shadowColor: 'rgba(4,120,87,0.35)',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  upiExpandedBtnSecondary: {
    borderWidth: 1,
  },
  upiExpandedBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  upiExpandedAdHocCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 16,
    paddingTop: 16,
    paddingBottom: 4,
    borderTopWidth: 1,
    paddingHorizontal: 4,
  },
  upiExpandedAdHocIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upiExpandedAdHocTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  upiExpandedAdHocTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  upiExpandedAdHocBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  earningsListRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  earningsListRowLast: {
    borderBottomWidth: 0,
  },
  earningsListStatusIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  earningsListStatusIconWrapSettled: {
    backgroundColor: Theme.driverEmerald,
  },
  earningsListStatusIconWrapNotSettled: {
    backgroundColor: Theme.negative,
  },
  earningsListBody: {
    flex: 1,
    minWidth: 0,
  },
  earningsListHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  earningsListTripId: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  earningsListRideBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  earningsListRideBadgeText: {
    fontSize: 10,
    fontWeight: '400',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  earningsListSubtext: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 3,
  },
  earningsListLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    minWidth: 0,
  },
  earningsListLocationIcon: {
    marginRight: 5,
  },
  earningsListLocation: {
    flex: 1,
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 0.1,
  },
  earningsListRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
  },
  earningsListAmount: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  earningsCardStatusTagText: {
    fontSize: 10,
    fontWeight: '400',
    letterSpacing: 0.2,
  },
  tripBlock: {
    borderBottomWidth: 1,
    borderBottomColor: Theme.driverBorder,
  },
  tripEarningsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 0,
    gap: 16,
  },
  receivedSubrowWrap: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    paddingLeft: 56,
    borderLeftWidth: 3,
    borderLeftColor: Theme.driverEmeraldBorderSoft ?? Theme.driverEmerald,
    marginLeft: 20,
    marginRight: 20,
    marginBottom: 4,
  },
  receivedSubrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ledgerIconWrapSmall: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receivedLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  ledgerAmountSmall: {
    fontSize: 14,
    fontWeight: '500',
  },
  notReceivedLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  walletCardPendingSubLabel: {
    fontSize: 11,
    marginTop: 2,
    marginBottom: 4,
  },
  walletInviteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  walletInviteLogoWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  walletInviteLogoImg: {
    width: 38,
    height: 38,
    borderRadius: 10,
  },
  walletInviteOrgName: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 18,
  },
  walletInviteMeta: {
    fontSize: 11,
    lineHeight: 15,
  },
  walletInviteBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    marginLeft: 'auto',
    flexShrink: 0,
  },
  walletInviteBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  walletInviteTermsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  walletInviteTerm: {
    flex: 1,
    minWidth: 80,
    gap: 2,
  },
  walletInviteTermLabel: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  walletInviteTermValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  walletInviteActions: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  walletInviteDeclineBtn: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletInviteDeclineText: {
    fontSize: 13,
    fontWeight: '600',
  },
  walletInviteAcceptBtn: {
    flex: 2,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  walletInviteAcceptText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
});
