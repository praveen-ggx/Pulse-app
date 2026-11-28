/**
 * Full-screen trip history detail (stack route).
 */
import { releaseStoragePreviewUrl } from "@/features/trips/utils/storagePreviewObjectUrl.util";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import Layout from "@/constants/Layout";
import Theme from "@/constants/Theme";
import { useAuth } from "@/contexts/AuthContext";
import { useDriverTheme, useDriverThemeColors } from "@/contexts/DriverThemeContext";
import { getLatestAssignmentAuditByTripIds } from "@/features/trips/services/trip-assignment-audit.service";
import {
  buildAssignerDisplayForTrip,
} from "@/features/trips/utils/driverAssignerDisplay.util";
import {
  buildDriverTripNumberMap,
  getDriverTripDisplayNumber,
} from "@/features/driver/utils/driverTripSequence.util";
import { formatINR, formatLedgerDateTime } from "@/lib/format";
import { formatEstimatedDuration } from "@/lib/formatEstimatedDuration";
import { withWebSafeShadows } from "@/lib/platformViewStyle.util";
import { getOptimalRoute } from "@/lib/routingService";
import * as tripDocumentsService from "@/features/trips/services/tripDocuments.service";
import * as driversService from "@/features/drivers/services/drivers.service";
import * as salaryRequestsService from "@/features/drivers/services/salaryRequests.service";
import * as tripsService from "@/features/trips/services/trips.service";
import {
  canTagPartyOnTrip,
  isTripTaggedToParty,
  tripNeedsPartyTag,
  tripReceivablePartyName,
  tripReceivableBilled,
} from "@/features/drivers/utils/driverPartyReceivables.util";
import { parseDcoPartyTagFromNotes } from "@/features/drivers/utils/dcoTripPartyTag.util";
import {
  readTripOpsLatLon,
  resolveTripOpsPlaceCoords,
} from "@/features/trips/utils/tripOpsReport.model";
import {
  buildGpsOdometerCompareModel,
  resolveDriverDisplayDistanceKm,
} from "@/features/drivers/utils/driverDisplayDistance.util";
import { resolveDriverTripPayoutTerms } from "@/features/drivers/utils/driverUtils.util";
import { isClientSupplierTaggedTrip } from "@/features/drivers/domain/driverOperatingMode";
import { useDriverOperatingModeQuery } from "@/lib/queries/useDriverOperatingModeQuery";
import { ROUTES } from "@/lib/routes";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useFocusEffect } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { type Href, useRouter } from "expo-router";
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  FileImage,
  IndianRupee,
  MessageSquare,
  Navigation,
  Pencil,
  Route,
  Share2,
  ShieldCheck,
  Tag,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Alert,
  ScrollView,
  Image,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getTripAppLocationsForTimeline } from "@/features/driver/services/driverLocation.service";
import { reverseGeocodeCityStateLabel } from "@/lib/reverseGeocodePlace.util";
import {
  attachDriverAppLocations,
  buildMissionLog,
  formatDistance,
  formatDurationForTrip,
  getTripProgressTitle,
  isCompleted,
  isInTransitStatus,
  toEtaInterval,
  type DriverAppLocationPoint,
} from "@/features/driver/tripHistory/tripHistoryDetail.util";
import { tripHistoryDetailStyles as styles } from "@/features/driver/tripHistory/tripHistoryDetail.styles";
import { splitMissionPlaceHero } from "@/features/driver/utils/missionPlaceHero.util";
import { TripDetailSettlementPanel } from "@/features/driver/components/TripDetailSettlementPanel";
import { DriverCollectFromSheet } from "@/features/drivers/components/DriverCollectFromSheet";
import { driverCaptureLaneForTrip } from "@/features/drivers/utils/driverCapturePayment.util";
import { DriverDocumentGalleryPreview } from "@/features/driver/components/DriverDocumentGalleryPreview";
import { useTripVerificationSync } from "@/features/trips/verification";
import { DriverTripOperationsTab } from "@/features/driver/components/DriverTripOperationsTab";
import { useRegisterDriverContextTrip } from "@/contexts/DriverTripOpsContext";
import { resolveAgreedPayTerms } from "@/features/drivers/utils/driverPayTerms.util";

function TimelinePulseIcon({
  expanded,
  children,
  style,
}: {
  expanded: boolean;
  children: ReactNode;
  style?: object;
}) {
  const scale = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(scale);
    if (expanded) {
      scale.value = withRepeat(
        withSequence(withTiming(1.07, { duration: 700 }), withTiming(1, { duration: 700 })),
        -1,
        false,
      );
    } else {
      scale.value = withTiming(1, { duration: 220 });
    }
  }, [expanded, scale]);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  return <Animated.View style={[animatedStyle, style]}>{children}</Animated.View>;
}

export type DriverTripHistoryDetailScreenProps = {
  tripId: string;
  initialTab?: "journey" | "operations" | "settlement";
  initialSelectedExpenseId?: string | null;
};

const mountedDriverDetailTrips = new Map<string, tripsService.TripRow>();

/** Currently mounted Driver Trip Detail trip, if any. Used by Odometer/Expense routes to skip a redundant fetch. */
export function peekMountedDriverDetailTrip(tripId: string): tripsService.TripRow | null {
  const id = tripId.trim();
  if (!id) return null;
  return mountedDriverDetailTrips.get(id) ?? null;
}

export function rememberMountedDriverDetailTrip(
  tripId: string,
  trip: tripsService.TripRow | null,
): void {
  const id = tripId.trim();
  if (!id) return;
  if (trip && trip.id === id) mountedDriverDetailTrips.set(id, trip);
  else mountedDriverDetailTrips.delete(id);
}

export function forgetMountedDriverDetailTrip(tripId: string): void {
  const id = tripId.trim();
  if (id) mountedDriverDetailTrips.delete(id);
}

export function DriverTripHistoryDetailScreen({
  tripId,
  initialTab,
  initialSelectedExpenseId,
}: DriverTripHistoryDetailScreenProps) {
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const colors = useDriverThemeColors();
  const { theme } = useDriverTheme();
  const isDark = theme === "dark";
  const router = useRouter();
  useTripVerificationSync();
  const [trip, setTrip] = useState<tripsService.TripRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [driver, setDriver] = useState<driversService.DriverRow | null>(null);
  const [invites, setInvites] = useState<
    Awaited<ReturnType<typeof driversService.getDriverInvitesReceived>>["invites"]
  >([]);
  const [assignmentActorByTripId, setAssignmentActorByTripId] = useState<Record<string, string>>({});
  const [routeMetricsByTripId, setRouteMetricsByTripId] = useState<
    Record<string, { distance: number; estimated_duration: string }>
  >({});
  const [detailTab, setDetailTab] = useState<"journey" | "operations" | "settlement">(
    initialTab ?? (initialSelectedExpenseId ? "settlement" : "journey"),
  );
  const [collectFromOpen, setCollectFromOpen] = useState(false);
  const [collectStartAt, setCollectStartAt] = useState<"pick" | "editBilled">("pick");
  const [expandedLogIndex, setExpandedLogIndex] = useState<number | null>(null);
  const [detailPodDocuments, setDetailPodDocuments] = useState<tripDocumentsService.TripDocumentRow[]>([]);
  const [detailPodLoading, setDetailPodLoading] = useState(false);
  const [detailPodViewUrls, setDetailPodViewUrls] = useState<Record<string, string>>({});
  const detailPodUrlRequestedRef = useRef<Set<string>>(new Set());
  const [podPreviewIndex, setPodPreviewIndex] = useState<number | null>(null);
  useRegisterDriverContextTrip(trip);
  const heldPodPreviewUrls = useRef<Map<string, string>>(new Map());
  useEffect(() => () => {
    for (const url of heldPodPreviewUrls.current.values()) releaseStoragePreviewUrl(url);
    heldPodPreviewUrls.current.clear();
  }, []);
  const retainPodPreview = (docId: string, url: string | null) => {
    const previous = heldPodPreviewUrls.current.get(docId);
    if (previous) {
      releaseStoragePreviewUrl(previous);
      heldPodPreviewUrls.current.delete(docId);
    }
    if (url) heldPodPreviewUrls.current.set(docId, url);
    return url;
  };
  const resolveDetailPodPreview = useCallback(
    async (
      doc: tripDocumentsService.TripDocumentRow,
      opts?: { force?: boolean },
    ): Promise<string | null> => {
      const cached = detailPodViewUrls[doc.id];
      if (!opts?.force && cached) return cached;
      if (opts?.force) {
        retainPodPreview(doc.id, null);
        setDetailPodViewUrls((prev) => {
          if (!prev[doc.id]) return prev;
          const next = { ...prev };
          delete next[doc.id];
          return next;
        });
      }
      const url = retainPodPreview(
        doc.id,
        await (opts?.force
          ? tripDocumentsService.refreshDocumentViewUrl(doc.storage_path)
          : tripDocumentsService.tryGetDocumentViewUrl(doc.storage_path)),
      );
      if (!url) return null;
      setDetailPodViewUrls((prev) => ({ ...prev, [doc.id]: url }));
      return url;
    },
    [detailPodViewUrls],
  );
  useEffect(() => {
    const live = new Set(detailPodDocuments.map((doc) => doc.id));
    for (const [id, url] of heldPodPreviewUrls.current) {
      if (live.has(id)) continue;
      releaseStoragePreviewUrl(url);
      heldPodPreviewUrls.current.delete(id);
    }
  }, [detailPodDocuments]);

  useEffect(() => {
    if (detailTab !== "journey") return;
    if (!trip?.id) {
      setAppLocationPoints([]);
      return;
    }
    let mounted = true;
    void getTripAppLocationsForTimeline(
      trip.id,
      trip.driver_id,
      trip.created_at,
      trip.completed_at ?? trip.updated_at,
    ).then(async ({ points }) => {
      if (!mounted) return;
      const labeled = points.map((point) => ({
        latitude: point.latitude,
        longitude: point.longitude,
        recorded_at: point.recorded_at,
        address_label: point.address_label,
        source: point.source,
      }));
      setAppLocationPoints(labeled);

      const missing = labeled.filter((point) => !point.address_label?.trim());
      const seen = new Set<string>();
      const unique = missing.filter((point) => {
        const key = `${point.latitude.toFixed(3)},${point.longitude.toFixed(3)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(0, 8);

      if (unique.length === 0) return;
      const resolved = new Map<string, string>();
      await Promise.all(
        unique.map(async (point) => {
          const label = await reverseGeocodeCityStateLabel(point.latitude, point.longitude);
          if (label?.trim()) {
            resolved.set(`${point.latitude.toFixed(3)},${point.longitude.toFixed(3)}`, label.trim());
          }
        }),
      );
      if (!mounted || resolved.size === 0) return;
      setAppLocationPoints((current) =>
        current.map((point) => {
          if (point.address_label?.trim()) return point;
          const key = `${point.latitude.toFixed(3)},${point.longitude.toFixed(3)}`;
          const label = resolved.get(key);
          return label ? { ...point, address_label: label } : point;
        }),
      );
    });
    return () => {
      mounted = false;
    };
  }, [detailTab, trip?.id, trip?.driver_id, trip?.created_at, trip?.completed_at, trip?.updated_at]);

  const { canTagOfflineParty } = useDriverOperatingModeQuery();
  const [linkedDriversFull, setLinkedDriversFull] = useState<driversService.DriverRow[]>([]);
  const [attrSalaryRequests, setAttrSalaryRequests] = useState<
    salaryRequestsService.SalaryRequestRow[]
  >([]);
  const [attributeLoading, setAttributeLoading] = useState(false);

  const tripRef = useRef<tripsService.TripRow | null>(null);
  tripRef.current = trip;

  const loadTrip = useCallback(async (isMounted: () => boolean) => {
    const hasLoadedTrip = tripRef.current != null && tripRef.current.id === tripId;
    // Only the first load for this tripId may take the full-screen spinner.
    if (isMounted() && !hasLoadedTrip) setLoading(true);
    const res = await tripsService.getDriverTripById(tripId);
    if (!isMounted()) return;
    if (res.trip) {
      setTrip(tripsService.driverRowToTripRow(res.trip));
    } else if (!hasLoadedTrip) {
      setTrip(null);
    }
    if (isMounted()) setLoading(false);
  }, [tripId]);

  // useFocusEffect also runs on first focus (initial mount). Do not also fetch in a
  // mount useEffect — that duplicated getDriverTripById and blanked the screen on back.
  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      void loadTrip(() => mounted);
      return () => {
        mounted = false;
      };
    }, [loadTrip]),
  );

  useEffect(() => {
    rememberMountedDriverDetailTrip(tripId, trip);
    return () => {
      forgetMountedDriverDetailTrip(tripId);
    };
  }, [trip, tripId]);

  useEffect(() => {
    const uid = profile?.uid;
    if (!uid) return;
    let mounted = true;
    void driversService.getLinkedDriversForCurrentUser(uid).then((res) => {
      if (!mounted) return;
      const d = res.drivers?.[0] ?? null;
      setDriver(d);
      // Keep ALL rows (including left_at) so former-employer trips classify as fleet trips.
      const allRows = res.drivers ?? [];
      setLinkedDriversFull(allRows);
      if (!d?.id) return;
      void driversService.getDriverInvitesReceived().then((inv) => {
        if (!mounted || inv.error) return;
        setInvites(inv.invites);
      });
      const activeRows = allRows.filter((r) => !r.left_at);
      if (activeRows.length > 0) {
        void salaryRequestsService
          .getSalaryRequestsByDriverIds(activeRows.map((r) => r.id))
          .then((sRes) => {
            if (mounted) setAttrSalaryRequests(sRes.requests ?? []);
          });
      }
    });
    return () => {
      mounted = false;
    };
  }, [profile?.uid]);

  useEffect(() => {
    if (!tripId) return;
    let mounted = true;
    void getLatestAssignmentAuditByTripIds([tripId]).then(({ byTripId }) => {
      if (!mounted) return;
      const map: Record<string, string> = {};
      byTripId.forEach((value, key) => {
        const actorId = String(value.changed_by ?? "").trim();
        if (actorId) map[key] = actorId;
      });
      setAssignmentActorByTripId(map);
    });
    return () => {
      mounted = false;
    };
  }, [tripId]);

  const seenTripIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (seenTripIdRef.current === tripId) return;
    const isTripSwitch = seenTripIdRef.current != null;
    seenTripIdRef.current = tripId;
    setExpandedLogIndex(null);
    if (isTripSwitch) {
      setDetailTab(initialTab ?? (initialSelectedExpenseId ? "settlement" : "journey"));
    }
  }, [tripId, initialTab, initialSelectedExpenseId]);

  useEffect(() => {
    if (!trip?.id) {
      setDetailPodDocuments([]);
      setDetailPodViewUrls({});
      detailPodUrlRequestedRef.current.clear();
      setPodPreviewIndex(null);
      return;
    }
    const tid = trip.id;
    detailPodUrlRequestedRef.current.clear();
    setDetailPodViewUrls({});
    setDetailPodLoading(true);
    let cancelled = false;
    tripDocumentsService.getDocumentsByTripId(tid, { includeStorageFallback: true }).then(({ documents, error }) => {
      if (cancelled) return;
      setDetailPodLoading(false);
      if (!error) setDetailPodDocuments(documents.filter((d) => d.document_type === 'pod'));
      else setDetailPodDocuments([]);
    });
    return () => {
      cancelled = true;
    };
  }, [trip?.id]);

  useEffect(() => {
    let cancelled = false;
    detailPodDocuments.forEach((doc) => {
      const requestKey = `${doc.id}:${doc.storage_path}`;
      if (detailPodUrlRequestedRef.current.has(requestKey)) return;
      detailPodUrlRequestedRef.current.add(requestKey);
      void tripDocumentsService.tryGetDocumentViewUrl(doc.storage_path).then((url) => {
        if (cancelled) {
          detailPodUrlRequestedRef.current.delete(requestKey);
          releaseStoragePreviewUrl(url);
          return;
        }
        retainPodPreview(doc.id, url);
        if (!url) return;
        setDetailPodViewUrls((prev) => ({ ...prev, [doc.id]: url }));
      });
    });
    return () => {
      cancelled = true;
    };
  }, [detailPodDocuments]);

  const handleUnusablePodDocument = useCallback(
    (doc: tripDocumentsService.TripDocumentRow) => {
      setDetailPodDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      setDetailPodViewUrls((prev) => {
        if (!prev[doc.id]) return prev;
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    if (!trip) return;
    const tid = String(trip.id ?? "").trim();
    const plannedKm = resolveDriverDisplayDistanceKm(trip);
    const hasDistance = plannedKm != null && plannedKm > 0;
    const hasEta = Boolean(trip.estimated_duration?.trim());
    if (!tid || (hasDistance && hasEta)) return;

    const placeCoords = (lat: unknown, lon: unknown, place: string | null | undefined) => {
      const pin = readTripOpsLatLon(lat as number | string | null, lon as number | string | null);
      if (pin) return pin;
      const fromPlace = resolveTripOpsPlaceCoords(place);
      if (fromPlace) return fromPlace;
      const tokens = String(place ?? "")
        .split(/[·,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (let i = tokens.length - 1; i >= 0; i -= 1) {
        const hit = resolveTripOpsPlaceCoords(tokens[i]);
        if (hit) return hit;
      }
      return null;
    };

    const from = placeCoords(trip.pickup_lat, trip.pickup_lon, trip.pickup_area);
    const to = placeCoords(trip.drop_lat, trip.drop_lon, trip.drop_location);
    if (!from || !to) return;
    let cancelled = false;
    void getOptimalRoute(from, to).then((route) => {
      if (cancelled || !route) return;
      const distanceKm = Math.max(1, Math.round(route.distance / 1000));
      const etaInterval = toEtaInterval(route.duration);
      setRouteMetricsByTripId((prev) => ({
        ...prev,
        [tid]: { distance: distanceKm, estimated_duration: etaInterval },
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [trip]);

  const driverTripNumberById = useMemo(
    () => (trip ? buildDriverTripNumberMap([trip]) : {}),
    [trip],
  );

  const assignerDisplay = useMemo(() => {
    if (!trip) return "Fleet dispatcher";
    return (
      buildAssignerDisplayForTrip(trip, invites, driver?.organization_id ?? null, {
        assignmentActorByTripId,
        assignerNamesByUserId: {},
        assignerOrgNameByUserId: {},
        assignerDisplayByTripId: {},
        assignerTripOrgNameByTripId: {},
        organizationNamesById: {},
      }).assignedByName || "Fleet dispatcher"
    );
  }, [trip, invites, driver?.organization_id, assignmentActorByTripId]);

  const [appLocationPoints, setAppLocationPoints] = useState<DriverAppLocationPoint[]>([]);

  const archiveMissionLog = useMemo(() => {
    if (!trip) return [];
    return attachDriverAppLocations(buildMissionLog(trip), appLocationPoints);
  }, [trip, appLocationPoints]);
  const pickupHero = useMemo(() => {
    const extra = trip as
      | {
          pickup_address?: string | null;
          pickup_location?: string | null;
        }
      | null;
    const raw = [trip?.pickup_area, extra?.pickup_address, extra?.pickup_location]
      .map((part) => String(part ?? "").trim())
      .filter((part, idx, all) => part && part !== "—" && all.indexOf(part) === idx)
      .join(", ");
    return splitMissionPlaceHero(raw);
  }, [trip]);
  const dropHero = useMemo(() => {
    const extra = trip as
      | {
          drop_area?: string | null;
          dropoff_address?: string | null;
        }
      | null;
    const raw = [trip?.drop_location, extra?.drop_area, extra?.dropoff_address]
      .map((part) => String(part ?? "").trim())
      .filter((part, idx, all) => part && part !== "—" && all.indexOf(part) === idx)
      .join(", ");
    return splitMissionPlaceHero(raw);
  }, [trip]);
  const routeFallback = useMemo(() => {
    if (!trip) return null;
    return routeMetricsByTripId[String(trip.id)] ?? null;
  }, [trip, routeMetricsByTripId]);
  const distanceDisplay = useMemo(() => {
    if (!trip) return "—";
    const resolved = resolveDriverDisplayDistanceKm(trip);
    if (resolved != null && resolved > 0) return formatDistance(resolved);
    if (routeFallback?.distance) return formatDistance(routeFallback.distance);
    return "—";
  }, [trip, routeFallback]);
  const distanceComparisonHint = useMemo(() => {
    if (!trip) return null;
    const model = buildGpsOdometerCompareModel(trip);
    if (model.canCompare) {
      const bits = [
        model.odometerKm != null
          ? `Odo ${model.odometerKm.toLocaleString("en-IN", { maximumFractionDigits: 1 })}`
          : null,
        model.gpsKm != null
          ? `GPS ${model.gpsKm.toLocaleString("en-IN", { maximumFractionDigits: 1 })}`
          : null,
        model.discrepancyKm != null
          ? `Δ ${model.discrepancyKm.toLocaleString("en-IN", { maximumFractionDigits: 1 })}`
          : null,
        model.hasConflict ? "mismatch" : null,
      ];
      return bits.filter(Boolean).join(" · ");
    }
    if (model.gpsKm != null) {
      return `GPS ${model.gpsKm.toLocaleString("en-IN", { maximumFractionDigits: 1 })}`;
    }
    return null;
  }, [trip]);
  const durationDisplay = useMemo(() => {
    if (!trip) return "—";
    if (trip.started_at && trip.completed_at) {
      const live = formatDurationForTrip(trip);
      if (live !== "—") return live;
    }
    if (routeFallback?.estimated_duration) {
      const fromRoute = formatEstimatedDuration(routeFallback.estimated_duration);
      if (fromRoute !== "—") return fromRoute;
    }
    return formatDurationForTrip(trip);
  }, [trip, routeFallback]);

  const yieldDisplay = useMemo(() => {
    if (!trip) return "—";
    const noted = parseDcoPartyTagFromNotes(trip.notes)?.billed;
    if (noted != null && noted > 0) return formatINR(noted);
    const billed = tripReceivableBilled(trip);
    const shipper = Math.max(0, Math.round(Number(trip.client_price ?? 0) || 0));
    if (billed > 0 && billed !== shipper) return formatINR(billed);
    return "—";
  }, [trip]);

  const historyEmployerOrgIdSet = useMemo(() => {
    const set = new Set<string>();
    linkedDriversFull.forEach((d) => {
      if (
        (d.payable_amount != null && d.payable_amount > 0) ||
        (d.commission_percent != null && d.commission_percent > 0) ||
        (d.commission_per_km != null && d.commission_per_km > 0)
      ) {
        const orgId = String(d.organization_id ?? "");
        if (orgId) set.add(orgId);
      }
    });
    return set;
  }, [linkedDriversFull]);

  const historyCurrentEmployer = useMemo(() => {
    const d =
      linkedDriversFull.find((row) => !row.left_at && historyEmployerOrgIdSet.has(String(row.organization_id ?? ""))) ??
      linkedDriversFull.find((row) => historyEmployerOrgIdSet.has(String(row.organization_id ?? "")));
    if (!d) return null;
    const orgName =
      invites.find((i) => String(i.from_organization_id ?? "") === String(d.organization_id ?? ""))?.from_org_name?.trim() ||
      "Employer";
    return { orgId: String(d.organization_id ?? ""), driverRowId: d.id, orgName };
  }, [linkedDriversFull, historyEmployerOrgIdSet, invites]);

  const isTripHistoryFleet = useMemo(() => {
    if (!trip) return false;
    const tripOrgId = String(trip.organization_id ?? "").trim();
    if (!tripOrgId) return false;
    if (String(trip.source ?? "").trim() === "market_bid") return false;
    if (isClientSupplierTaggedTrip(trip)) return false;
    return linkedDriversFull.some((row) => {
      if (String(row.organization_id ?? "").trim() !== tripOrgId) return false;
      if (row.tracking_only === true) return false;
      if (String(row.relationship_origin ?? "").trim().toLowerCase() === "market_award") {
        return false;
      }
      return (
        driversService.isActiveFleetRelationshipDriver(row) ||
        row.relationship_status === "disconnected" ||
        (row.left_at != null && String(row.left_at).trim() !== "")
      );
    });
  }, [trip, linkedDriversFull]);

  const historyCaptureLane = trip
    ? driverCaptureLaneForTrip(trip, isTripHistoryFleet)
    : "shipper";

  const isTripHistoryAttributed = useMemo(() => {
    if (!historyCurrentEmployer || !trip) return false;
    return attrSalaryRequests.some(
      (r) =>
        r.request_type === "trip_based" &&
        String(r.organization_id ?? "") === historyCurrentEmployer.orgId &&
        (r.trip_ids ?? []).includes(trip.id),
    );
  }, [attrSalaryRequests, historyCurrentEmployer, trip]);

  const handleHistoryAttributeTrip = useCallback(async () => {
    if (!historyCurrentEmployer || !trip) return;
    setAttributeLoading(true);
    try {
      const driverRow = linkedDriversFull.find(
        (d) => d.id === historyCurrentEmployer.driverRowId,
      );
      const invite = invites.find(
        (i) =>
          String(i.status ?? "").toLowerCase() === "accepted" &&
          String(i.from_organization_id ?? "") === historyCurrentEmployer.orgId,
      );
      const { hasAgreedPayoutTerms, commissionDetail } = resolveDriverTripPayoutTerms(
        trip,
        resolveAgreedPayTerms(driverRow, invite ?? null),
      );
      if (!hasAgreedPayoutTerms || commissionDetail.amount <= 0) {
        Alert.alert(
          "No agreed payout terms",
          "This trip has no agreed payout terms and can't be attributed.",
        );
        return;
      }
      const earnings = Math.round(commissionDetail.amount);
      const tripDate = trip.pickup_date ?? trip.started_at ?? trip.created_at ?? "";
      const tripDateStr = tripDate
        ? new Date(tripDate).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })
        : "";
      const tripRef = getDriverTripDisplayNumber(trip, driverTripNumberById);
      const attrNote = [`Fleet trip · ${tripRef}`, tripDateStr, `₹${earnings.toLocaleString("en-IN")}`]
        .filter(Boolean)
        .join(" · ");
      const { error } = await salaryRequestsService.createSalaryRequest(
        historyCurrentEmployer.driverRowId,
        historyCurrentEmployer.orgId,
        "trip_based",
        earnings,
        { tripIds: [trip.id], note: attrNote, createdBy: profile?.uid ?? null },
      );
      if (error) {
        Alert.alert("Error", error.message);
      } else {
        Alert.alert("Trip attributed", `Sent to ${historyCurrentEmployer.orgName} for review.`);
        void salaryRequestsService
          .getSalaryRequestsByDriverIds(linkedDriversFull.map((d) => d.id))
          .then((sRes) => setAttrSalaryRequests(sRes.requests ?? []));
      }
    } finally {
      setAttributeLoading(false);
    }
  }, [
    historyCurrentEmployer,
    trip,
    driverTripNumberById,
    linkedDriversFull,
    invites,
    profile?.uid,
  ]);

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(driver)/trip-history");
  };

  if (loading || !trip) {
    return (
      <View style={[styles.detailWrap, { paddingTop: insets.top, backgroundColor: colors.background }]}>
        <View style={styles.detailLoading}>
          <LoadingIndicator color={colors.emerald} />
          <Text style={{ color: colors.textMuted, marginTop: 12 }}>Loading trip…</Text>
        </View>
      </View>
    );
  }

  const selectedTrip = trip;
  const isOfflinePartyTrip =
    canTagOfflineParty && canTagPartyOnTrip(trip, isTripHistoryFleet);
  const needsOfflinePartyTag =
    isOfflinePartyTrip && tripNeedsPartyTag(trip, isTripHistoryFleet);
  const taggedOfflineParty =
    isOfflinePartyTrip && isTripTaggedToParty(trip)
      ? tripReceivablePartyName(trip)
      : null;
  const showHistoryAttributionBar =
    detailTab === "settlement" &&
    !isTripHistoryFleet &&
    !isClientSupplierTaggedTrip(trip) &&
    !!historyCurrentEmployer;
  const showTagPartyBar =
    detailTab === "settlement" && needsOfflinePartyTag && !showHistoryAttributionBar;

  return (
    <View
      style={[
        styles.detailWrap,
        {
          paddingTop: insets.top,
          backgroundColor: colors.background,
        },
      ]}
    >
            <View
              style={[
                styles.detailHeaderRef,
                styles.detailHeaderStyled,
                {
                  paddingTop: 12,
                  paddingBottom: 12,
                  paddingHorizontal: Layout.screenPaddingHorizontal,
                  backgroundColor: colors.surface,
                  borderBottomColor: colors.border,
                },
              ]}
            >
              <TouchableOpacity
                onPress={() => onBack()}
                style={[
                  styles.detailBack,
                  styles.detailBackStyled,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
                hitSlop={{ top: 12, right: 16, bottom: 12, left: 16 }}
                activeOpacity={0.75}
                accessibilityLabel="Back"
              >
                <FontAwesome
                  name="chevron-left"
                  size={18}
                  color={colors.text}
                />
              </TouchableOpacity>
              <View style={styles.tdHeaderCenter}>
                <Text
                  style={[
                    styles.detailHeaderLabelRef,
                    { color: colors.textMuted },
                  ]}
                >
                  TRIP HISTORY
                </Text>
                <View style={styles.detailHeaderIdRowRef}>
                  <Text
                    style={[styles.detailTitleRef, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {getDriverTripDisplayNumber(selectedTrip, driverTripNumberById)}
                  </Text>
                  <View
                    style={[
                      styles.tdStatusDot,
                      {
                        backgroundColor: colors.emerald,
                      },
                    ]}
                  />
                </View>
              </View>
              <View style={styles.detailHeaderActions}>
                {selectedTrip.driver_id ? (
                  <TouchableOpacity
                    style={[
                      styles.detailBack,
                      styles.detailBackStyled,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={() => {
                      const id = encodeURIComponent(String(selectedTrip.id));
                      router.push(`/(driver)/chat?tripId=${id}` as Href);
                    }}
                    activeOpacity={0.75}
                    accessibilityLabel="Trip chat"
                  >
                    <MessageSquare size={17} color={colors.text} />
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={[
                    styles.detailBack,
                    styles.detailBackStyled,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                  onPress={() => {
                    void Share.share({
                      message: `Trip ${getDriverTripDisplayNumber(selectedTrip, driverTripNumberById)}`,
                    }).catch(() => {});
                  }}
                  activeOpacity={0.75}
                  accessibilityLabel="Share trip"
                >
                  <Share2 size={17} color={colors.text} />
                </TouchableOpacity>
              </View>
            </View>
            <ScrollView
              style={[
                styles.detailScrollRef,
                { backgroundColor: colors.background },
              ]}
              contentContainerStyle={[
                styles.detailContentRef,
                {
                  paddingHorizontal: Layout.screenPaddingHorizontal,
                  paddingBottom:
                    Layout.modalBottomPadding +
                    insets.bottom +
                    Layout.tabBarDockHeight +
                    (showTagPartyBar || showHistoryAttributionBar ? 88 : 0),
                  paddingTop: 16,
                },
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              bounces
            >
              <View style={styles.tdHeroOuter}>
                <LinearGradient
                  colors={["#0f172a", "#020617"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.tdHeroCard}
                >
                  <View style={styles.tdHeroGlow} pointerEvents="none" />
                  <View style={styles.tdHeroWatermark} pointerEvents="none">
                    <Route size={128} color="rgba(255,255,255,0.08)" />
                  </View>
                  <View style={styles.tdHeroInner}>
                    <Text style={styles.tdHeroKicker}>Route Logic History</Text>
                    <View style={styles.tdHeroRouteRow}>
                      <View style={styles.tdHeroRouteLane}>
                        <Text style={styles.tdHeroLaneKicker}>Origin</Text>
                        <Text
                          style={styles.tdHeroCity}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                        >
                          {(pickupHero.city || "Origin").toUpperCase()}
                        </Text>
                        {pickupHero.address ? (
                          <Text style={styles.tdHeroState} numberOfLines={2}>
                            {pickupHero.address}
                          </Text>
                        ) : null}
                      </View>

                      <View style={styles.tdHeroRouteConnector}>
                        <View style={[styles.tdHeroDot, { backgroundColor: Theme.driverEmerald }]} />
                        <Text style={[styles.tdHeroToLabel, { color: Theme.driverPrimary }]}>TO</Text>
                        <View style={[styles.tdHeroDot, { backgroundColor: Theme.driverPrimary }]} />
                      </View>

                      <View style={[styles.tdHeroRouteLane, styles.tdHeroRouteLaneEnd]}>
                        <Text style={[styles.tdHeroLaneKicker, styles.tdHeroLaneKickerEnd]}>
                          Destination
                        </Text>
                        <Text
                          style={[styles.tdHeroCity, styles.tdHeroCityRight]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                        >
                          {(dropHero.city || "Destination").toUpperCase()}
                        </Text>
                        {dropHero.address ? (
                          <Text style={[styles.tdHeroState, styles.tdHeroStateRight]} numberOfLines={2}>
                            {dropHero.address}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <View style={styles.tdHeroDivider} />
                    <View style={styles.tdHeroMetaRow}>
                      <View style={styles.tdHeroMetaItem}>
                        <View style={styles.tdHeroMetaIconWrap}>
                          <Navigation size={16} color={Theme.driverPrimary} />
                        </View>
                        <View>
                          <Text style={styles.tdHeroMetaKicker}>Distance</Text>
                          <Text style={styles.tdHeroMetaValue}>
                            {distanceDisplay}
                          </Text>
                          {distanceComparisonHint ? (
                            <Text style={styles.tdHeroMetaCompare} numberOfLines={2}>
                              {distanceComparisonHint}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      <View style={styles.tdHeroMetaItem}>
                        <View style={styles.tdHeroMetaIconWrap}>
                          <Clock size={16} color={Theme.driverPrimary} />
                        </View>
                        <View>
                          <Text style={styles.tdHeroMetaKicker}>Duration</Text>
                          <Text style={styles.tdHeroMetaValue}>
                            {durationDisplay}
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        style={styles.tdHeroMetaItem}
                        disabled={!isOfflinePartyTrip}
                        onPress={() => {
                          if (!isOfflinePartyTrip) return;
                          setCollectStartAt(
                            taggedOfflineParty ? "editBilled" : "pick",
                          );
                          setCollectFromOpen(true);
                        }}
                        activeOpacity={isOfflinePartyTrip ? 0.75 : 1}
                        accessibilityRole={
                          isOfflinePartyTrip ? "button" : undefined
                        }
                        accessibilityLabel={
                          isOfflinePartyTrip
                            ? taggedOfflineParty
                              ? `Yield ${yieldDisplay}. Tap to update`
                              : `Yield ${yieldDisplay}. Tag party and set yield`
                            : `Yield ${yieldDisplay}`
                        }
                      >
                        <View style={styles.tdHeroMetaIconWrap}>
                          <IndianRupee size={16} color={Theme.driverPrimary} />
                        </View>
                        <View style={styles.tdHeroAssignerCopy}>
                          <Text style={styles.tdHeroMetaKicker}>Yield</Text>
                          <View style={styles.tdHeroYieldValueRow}>
                            <Text style={styles.tdHeroMetaValue} numberOfLines={1}>
                              {yieldDisplay}
                            </Text>
                            {isOfflinePartyTrip ? (
                              <Pencil
                                size={11}
                                color={Theme.driverPrimary}
                                strokeWidth={2.6}
                              />
                            ) : null}
                          </View>
                        </View>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.tdHeroAssignerRow}>
                      <View style={styles.tdHeroAssignerPair}>
                        <ShieldCheck size={14} color={Theme.driverPrimary} />
                        <View style={styles.tdHeroAssignerCopy}>
                          <Text style={styles.tdHeroAssignerLabel}>Assigned by</Text>
                          <Text style={styles.tdHeroAssignerValue} numberOfLines={1}>
                            {assignerDisplay}
                          </Text>
                        </View>
                      </View>
                      {needsOfflinePartyTag || taggedOfflineParty ? (
                        <>
                          <View style={styles.tdHeroAssignerDivider} />
                          <TouchableOpacity
                            style={styles.tdHeroAssignerPair}
                            onPress={() => {
                              if (taggedOfflineParty) {
                                router.push(
                                  ROUTES.driverAddClient({
                                    tripId: trip.id,
                                    partyName: trip.client_name || undefined,
                                  }) as Href,
                                );
                                return;
                              }
                              setCollectStartAt("pick");
                              setCollectFromOpen(true);
                            }}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={
                              taggedOfflineParty
                                ? `Bill to ${taggedOfflineParty}`
                                : "Tag party"
                            }
                          >
                            <Tag
                              size={14}
                              color={
                                taggedOfflineParty
                                  ? Theme.driverEmerald
                                  : Theme.accentBrown
                              }
                              strokeWidth={2.4}
                            />
                            <View style={styles.tdHeroAssignerCopy}>
                              <Text
                                style={[
                                  styles.tdHeroAssignerLabel,
                                  {
                                    color: taggedOfflineParty
                                      ? Theme.driverEmerald
                                      : Theme.accentBrown,
                                  },
                                ]}
                              >
                                {taggedOfflineParty ? "Bill to" : "Party"}
                              </Text>
                              <Text
                                style={styles.tdHeroAssignerValue}
                                numberOfLines={1}
                              >
                                {taggedOfflineParty ?? "Tag to track AR"}
                              </Text>
                            </View>
                            <ChevronRight
                              size={14}
                              color="rgba(148,163,184,0.95)"
                              strokeWidth={2.4}
                            />
                          </TouchableOpacity>
                        </>
                      ) : null}
                    </View>
                  </View>
                  <View style={[styles.tdHeroAccentBar, { backgroundColor: colors.emerald }]} />
                </LinearGradient>
              </View>

              <View style={[styles.tdTabBar, { backgroundColor: `${colors.border}99` }]}>
                <TouchableOpacity
                  style={[
                    styles.tdTabBtn,
                    detailTab === "journey" && styles.tdTabBtnActive,
                  ]}
                  onPress={() => setDetailTab("journey")}
                  activeOpacity={0.88}
                >
                  <Text
                    style={[
                      styles.tdTabLabel,
                      {
                        color: detailTab === "journey" ? "#ffffff" : colors.textMuted,
                      },
                    ]}
                  >
                    Journey
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.tdTabBtn,
                    detailTab === "operations" && styles.tdTabBtnActive,
                  ]}
                  onPress={() => setDetailTab("operations")}
                  activeOpacity={0.88}
                >
                  <Text
                    style={[
                      styles.tdTabLabel,
                      {
                        color: detailTab === "operations" ? "#ffffff" : colors.textMuted,
                      },
                    ]}
                  >
                    Operations
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.tdTabBtn,
                    detailTab === "settlement" && styles.tdTabBtnActive,
                  ]}
                  onPress={() => setDetailTab("settlement")}
                  activeOpacity={0.88}
                >
                  <Text
                    style={[
                      styles.tdTabLabel,
                      {
                        color: detailTab === "settlement" ? "#ffffff" : colors.textMuted,
                      },
                    ]}
                  >
                    Settlement
                  </Text>
                </TouchableOpacity>
              </View>

              {detailTab === "journey" ? (
                <View style={{ marginBottom: 12 }}>
                  <View style={styles.tdTimelineHeader}>
                    <View style={styles.tdTimelineHeaderIcon}>
                      <Calendar size={13} color="#ffffff" />
                    </View>
                    <Text style={[styles.tdTimelineHeaderTitle, { color: colors.text }]}>
                      Trip Timeline
                    </Text>
                  </View>

                  {archiveMissionLog.length === 0 ? (
                    <View
                      style={[
                        styles.tdTimelineCard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Text style={[styles.tdEmptyTimeline, { color: colors.textMuted }]}>
                        No timeline events for this trip yet.
                      </Text>
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.tdTimelineCard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      {archiveMissionLog.map((log, i) => {
                        const isLast = i === archiveMissionLog.length - 1;
                        const expanded = expandedLogIndex === i;
                        return (
                          <View key={`${log.status}-${i}`} style={styles.tdLogRowWrap}>
                            {!isLast ? (
                              <View
                                style={[styles.tdLogConnector, { backgroundColor: colors.border }]}
                              />
                            ) : null}
                            <TouchableOpacity
                              activeOpacity={0.85}
                              style={[
                                styles.tdLogTouchable,
                                expanded && {
                                  backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "#f8fafc",
                                  borderRadius: 10,
                                },
                              ]}
                              onPress={() =>
                                setExpandedLogIndex(expanded ? null : i)
                              }
                            >
                              <View style={styles.tdLogMarkerCol}>
                                <TimelinePulseIcon expanded={expanded}>
                                  <View
                                    style={[
                                      styles.tdLogCircle,
                                      {
                                        backgroundColor: colors.emerald,
                                        borderColor: colors.surface,
                                      },
                                    ]}
                                  >
                                    <CheckCircle2 size={11} color="#ffffff" />
                                  </View>
                                </TimelinePulseIcon>
                              </View>
                              <View style={styles.tdLogBody}>
                                <View style={styles.tdLogHead}>
                                  <Text style={[styles.tdLogStatus, { color: colors.text }]}>
                                    {log.status}
                                  </Text>
                                  <View style={styles.tdLogHeadRight}>
                                    <Text style={[styles.tdLogTime, { color: colors.textMuted }]}>
                                      {log.time}
                                    </Text>
                                    {expanded ? (
                                      <ChevronUp size={14} color={colors.textMuted} />
                                    ) : (
                                      <ChevronDown size={14} color={colors.textMuted} />
                                    )}
                                  </View>
                                </View>
                                <Text
                                  style={[
                                    styles.tdLogLoc,
                                    {
                                      color: isDark
                                        ? "rgba(248,250,252,0.78)"
                                        : Theme.textPrimaryDark,
                                    },
                                  ]}
                                  numberOfLines={expanded ? undefined : 2}
                                >
                                  {log.driverLoc ?? log.loc}
                                </Text>
                                {expanded ? (
                                  <View style={styles.tdLogExpanded}>
                                    <View
                                      style={[
                                        styles.tdLogFactCard,
                                        {
                                          backgroundColor: colors.background,
                                          borderColor: colors.border,
                                        },
                                      ]}
                                    >
                                      <View style={styles.tdLogDriverLocRow}>
                                        <View
                                          style={[
                                            styles.tdLogDriverLocIcon,
                                            { backgroundColor: isDark ? "rgba(255,255,255,0.08)" : Theme.surfaceGray },
                                          ]}
                                        >
                                          <Navigation size={12} color={colors.textMuted} />
                                        </View>
                                        <View style={styles.tdLogDriverLocCopy}>
                                          <Text style={[styles.tdLogFactLabel, { color: colors.textMuted }]}>
                                            {log.driverLocKind === "business"
                                              ? "Business location"
                                              : "Driver location"}
                                          </Text>
                                          <Text style={[styles.tdLogFactValue, { color: colors.text }]}>
                                            {log.driverLoc ?? "Not captured"}
                                          </Text>
                                        </View>
                                      </View>
                                      <View style={[styles.tdLogFactDivider, { backgroundColor: colors.border }]} />
                                      <View style={styles.tdLogFactGrid}>
                                        <View style={styles.tdLogFactCol}>
                                          <Text style={[styles.tdLogFactLabel, { color: colors.textMuted }]}>
                                            Scheduled stop
                                          </Text>
                                          <Text style={[styles.tdLogFactValue, { color: colors.text }]} numberOfLines={2}>
                                            {log.loc}
                                          </Text>
                                        </View>
                                        <View style={[styles.tdLogFactRule, { backgroundColor: colors.border }]} />
                                        <View style={styles.tdLogFactCol}>
                                          <Text style={[styles.tdLogFactLabel, { color: colors.textMuted }]}>
                                            Timestamp
                                          </Text>
                                          <Text style={[styles.tdLogFactValue, { color: colors.text }]}>
                                            {formatLedgerDateTime(log.atIso)}
                                          </Text>
                                        </View>
                                      </View>
                                    </View>
                                    {log.status.trim().toLowerCase() === "delivered" &&
                                    detailPodDocuments.length > 0 ? (
                                      <View style={styles.tdLogDocRow}>
                                        {detailPodDocuments.map((doc, docIndex) => {
                                          const previewUrl = detailPodViewUrls[doc.id];
                                          const isImage =
                                            (doc.mime_type ?? "").startsWith("image/") ||
                                            /\.(jpe?g|png|webp|gif)$/i.test(doc.file_name || doc.storage_path);
                                          return (
                                            <TouchableOpacity
                                              key={doc.id}
                                              style={[
                                                styles.tdLogDocThumb,
                                                { borderColor: colors.border, backgroundColor: colors.background },
                                              ]}
                                              onPress={() => setPodPreviewIndex(docIndex)}
                                              activeOpacity={0.85}
                                              accessibilityRole="button"
                                              accessibilityLabel={`Preview ${doc.file_name || "document"}`}
                                            >
                                              {isImage && previewUrl ? (
                                                <Image
                                                  source={{ uri: previewUrl }}
                                                  style={styles.tdLogDocImage}
                                                  resizeMode="cover"
                                                />
                                              ) : (
                                                <FileImage size={16} color={colors.textMuted} />
                                              )}
                                            </TouchableOpacity>
                                          );
                                        })}
                                      </View>
                                    ) : null}
                                    {isInTransitStatus(log.status) ? null : (
                                      <>
                                        <Text style={[styles.tdLogDetailsKicker, { color: colors.textMuted }]}>
                                          Details
                                        </Text>
                                        <View
                                          style={[
                                            styles.tdLogDetailsBox,
                                            {
                                              backgroundColor: colors.background,
                                              borderColor: colors.border,
                                            },
                                          ]}
                                        >
                                          <Text style={[styles.tdLogDetailsText, { color: colors.text }]}>
                                            {log.details}
                                          </Text>
                                        </View>
                                      </>
                                    )}
                                  </View>
                                ) : null}
                              </View>
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                    </View>
                  )}

                  <View style={styles.tdTimelineHeader}>
                    <View style={styles.tdTimelineHeaderIcon}>
                      <FileImage size={13} color="#ffffff" />
                    </View>
                    <Text
                      style={[styles.tdTimelineHeaderTitle, { color: colors.text }]}
                    >
                      Proof of delivery
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.tdTimelineCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    {detailPodLoading ? (
                      <LoadingIndicator
                        style={{ paddingVertical: 22 }}
                        color={colors.emerald}
                      />
                    ) : detailPodDocuments.length >= 1 ? (
                      detailPodDocuments.map((doc, index) => {
                        const name =
                          doc.file_name ||
                          doc.storage_path.split("/").pop() ||
                          "POD";
                        const previewUrl = detailPodViewUrls[doc.id];
                        const isImage =
                          (doc.mime_type ?? "").startsWith("image/") ||
                          /\.(jpe?g|png|webp|gif)$/i.test(doc.file_name || doc.storage_path);
                        return (
                          <TouchableOpacity
                            key={doc.id}
                            style={[
                              styles.tdPodRow,
                              index < detailPodDocuments.length - 1
                                ? { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }
                                : null,
                            ]}
                            onPress={() => setPodPreviewIndex(index)}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={`Preview ${name}`}
                          >
                            <View
                              style={[
                                styles.tdLogDocThumb,
                                { borderColor: colors.border, backgroundColor: colors.background },
                              ]}
                            >
                              {isImage && previewUrl ? (
                                <Image
                                  source={{ uri: previewUrl }}
                                  style={styles.tdLogDocImage}
                                  resizeMode="cover"
                                />
                              ) : (
                                <FileImage size={16} color={colors.textMuted} />
                              )}
                            </View>
                            <Text
                              style={[styles.tdPodFileName, { color: colors.text }]}
                              numberOfLines={1}
                            >
                              {name}
                            </Text>
                            <Text style={[styles.tdPodPreview, { color: colors.textMuted }]}>
                              Preview
                            </Text>
                          </TouchableOpacity>
                        );
                      })
                    ) : (
                      <Text
                        style={[
                          styles.tdEmptyTimeline,
                          { paddingVertical: 14, fontSize: 13 },
                        ]}
                      >
                        No proof of delivery uploaded for this trip.
                      </Text>
                    )}
                  </View>

                  {isCompleted(selectedTrip.status) ? (
                    <LinearGradient
                      colors={[Theme.driverEmeraldDark, Theme.driverEmerald]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.tdDeliveredBanner}
                    >
                      <View>
                        <Text style={styles.tdDeliveredKicker}>Status</Text>
                        <Text style={styles.tdDeliveredTitle}>DELIVERED SUCCESSFULLY</Text>
                      </View>
                      <View style={styles.tdDeliveredIconCircle}>
                        <CheckCircle2 size={24} color="#ffffff" />
                      </View>
                    </LinearGradient>
                  ) : (
                    <View
                      style={[
                        styles.tdProgressBanner,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <View>
                        <Text style={[styles.tdProgressKicker, { color: colors.textMuted }]}>
                          Status
                        </Text>
                        <Text style={[styles.tdProgressTitle, { color: colors.text }]}>
                          {getTripProgressTitle(selectedTrip)}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.tdDeliveredIconCircle,
                          { backgroundColor: `${colors.emerald}22` },
                        ]}
                      >
                        <Clock size={22} color={colors.emerald} />
                      </View>
                    </View>
                  )}
                </View>
              ) : null}

              {detailTab === "operations" && trip ? (
                <View style={{ marginBottom: 12 }}>
                  <DriverTripOperationsTab trip={trip} />
                </View>
              ) : null}

              {detailTab === "settlement" ? (
                <>
                  <TripDetailSettlementPanel
                    trip={selectedTrip}
                    isFleetLinked={isTripHistoryFleet}
                    initialSelectedExpenseId={initialSelectedExpenseId}
                    onPartyTagged={() => void loadTrip(() => true)}
                  />
                </>
              ) : null}
            </ScrollView>

            {showHistoryAttributionBar ? (
              <View
                style={[
                  histAttrStyles.stickyWrap,
                  {
                    bottom: Layout.tabBarDockHeight + 8,
                    backgroundColor: colors.surface,
                    borderTopColor: colors.border,
                  },
                ]}
              >
                <Text style={[histAttrStyles.label, { color: colors.textMuted }]}>
                  Fleet attribution
                </Text>
                {isTripHistoryAttributed ? (
                  <View style={histAttrStyles.doneBadge}>
                    <FontAwesome name="check-circle" size={13} color={Theme.buttonDarkText} />
                    <Text style={histAttrStyles.doneBadgeText}>
                      Sent to {historyCurrentEmployer?.orgName} for review
                    </Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={histAttrStyles.btn}
                    onPress={() => void handleHistoryAttributeTrip()}
                    disabled={attributeLoading}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Attribute to employer"
                  >
                    <FontAwesome name="building" size={12} color={Theme.buttonDarkText} />
                    <Text style={histAttrStyles.btnText}>
                      {attributeLoading
                        ? "Attributing…"
                        : `Attribute to ${historyCurrentEmployer?.orgName}`}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : null}

            {showTagPartyBar ? (
              <View
                style={[
                  histAttrStyles.stickyWrap,
                  {
                    bottom: Layout.tabBarDockHeight + 8,
                    backgroundColor: colors.surface,
                    borderTopColor: colors.border,
                  },
                ]}
              >
                <Text style={[histAttrStyles.label, { color: colors.textMuted }]}>
                  Tag party to track AR
                </Text>
                <TouchableOpacity
                  style={histAttrStyles.btn}
                  onPress={() => {
                    setCollectStartAt("pick");
                    setCollectFromOpen(true);
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Tag party"
                >
                  <FontAwesome name="tag" size={12} color={Theme.buttonDarkText} />
                  <Text style={histAttrStyles.btnText}>Tag party</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {trip && canTagOfflineParty ? (
              <DriverCollectFromSheet
                visible={collectFromOpen}
                trip={trip}
                due={0}
                lane="shipper"
                startAt={collectStartAt}
                assignerName={assignerDisplay}
                onClose={() => {
                  setCollectFromOpen(false);
                  setCollectStartAt("pick");
                }}
                onTagged={() => {
                  setCollectFromOpen(false);
                  setCollectStartAt("pick");
                  void loadTrip(() => true);
                }}
              />
            ) : null}

            <DriverDocumentGalleryPreview
              visible={podPreviewIndex != null}
              documents={detailPodDocuments}
              viewUrls={detailPodViewUrls}
              initialIndex={podPreviewIndex ?? 0}
              onClose={() => setPodPreviewIndex(null)}
              onResolvePreview={resolveDetailPodPreview}
              onUnusableDocument={handleUnusablePodDocument}
              fallbackLabel="POD"
            />
    </View>
  );
}

const histAttrStyles = withWebSafeShadows(
  StyleSheet.create({
  stickyWrap: {
    position: "absolute",
    left: Layout.screenPaddingHorizontal,
    right: Layout.screenPaddingHorizontal,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    shadowColor: Theme.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  label: {
    flex: 1,
    minWidth: 0,
    fontSize: 10,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Theme.accentBrown,
    backgroundColor: Theme.accentBrown,
    flexShrink: 0,
  },
  btnText: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.buttonDarkText,
  },
  doneBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Theme.accentBrown,
    backgroundColor: Theme.accentBrown,
    flexShrink: 0,
  },
  doneBadgeText: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.buttonDarkText,
  },
  }),
);

const histCollectStyles = StyleSheet.create({
  heroActions: {
    marginTop: 14,
    gap: 8,
    width: "100%",
  },
  heroCollectBtn: {
    minHeight: 48,
    width: "100%",
    borderRadius: 16,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  heroCollectText: {
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: -0.2,
    color: Theme.actionBtnInk,
  },
  heroTagBtn: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  heroTagText: {
    fontSize: 13,
    fontWeight: "600",
    color: "rgba(255,255,255,0.92)",
  },
});

