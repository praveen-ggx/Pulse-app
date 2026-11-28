/**
 * Full-page party receivable (Marketplace / shipper) — Finance client layout,
 * light app chrome, compact type. Not a modal and not driver dark mode.
 */
import { CenteredLoadingView } from "@/components/CenteredLoadingView";
import { DetailPageLayout } from "@/components/DetailPageLayout";
import { PartyAvatar } from "@/components/PartyAvatar";
import { DriverCapturePaymentButton } from "@/features/drivers/components/DriverCapturePaymentButton";
import { DriverTripTypeChip } from "@/features/drivers/components/DriverTripTypeChip";
import { DriverCollectFromSheet } from "@/features/drivers/components/DriverCollectFromSheet";
import { FinanceTxnTypography } from "@/constants/FinanceTxnTypography";
import Theme from "@/constants/Theme";
import { useAuth } from "@/contexts/AuthContext";
import { useDriverOperatingModeQuery } from "@/lib/queries/useDriverOperatingModeQuery";
import {
  buildDriverTripNumberMap,
  getDriverTripDisplayNumber,
} from "@/features/driver/utils/driverTripSequence.util";
import {
  listDriverBookCollections,
  receivedByTripFromDriverBooks,
} from "@/features/drivers/services/driverCapturePayment.service";
import {
  listSelfAccountingTripsForUser,
  mergeTripsWithSelfAccountingTips,
} from "@/features/drivers/services/driverOfflinePaymentTrip.service";
import * as driversService from "@/features/drivers/services/drivers.service";
import {
  EMPTY_DRIVER_PARTY_AVATAR,
  resolveDriverPartyAvatar,
  resolveDriverTripCounterpartyAvatarMap,
  type DriverPartyAvatarFields,
} from "@/features/drivers/utils/driverPartyAvatar.util";
import {
  buildDriverPartyReceivables,
  isSelfAccountingTrip,
  isTripTaggedToParty,
  normalizePartyNameKey,
  preferPartyDisplayName,
  tripNeedsPartyTag,
  tripReceivablePartyName,
  tripsForDriverParty,
} from "@/features/drivers/utils/driverPartyReceivables.util";
import * as tripsService from "@/features/trips/services/trips.service";
import { showAppAlert } from "@/lib/appAlert";
import { ROUTES } from "@/lib/routes";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowDownLeft, ArrowUpRight, IndianRupee, Tag, type LucideIcon } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

function cleanPlace(raw: string | null | undefined): string {
  return String(raw ?? "")
    .replace(/\s+/g, " ")
    .replace(/\s*·\s*/g, ", ")
    .trim();
}

function decodePartyId(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

type ScoreMoneyTone = "received" | "due" | "clear";

function ScoreMoneyCell({
  label,
  amount,
  tone,
  Icon,
}: {
  label: string;
  amount: string;
  tone: ScoreMoneyTone;
  Icon: LucideIcon;
}) {
  const pulse = useRef(new Animated.Value(0)).current;
  const active = tone !== "clear";

  useEffect(() => {
    if (!active) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1600,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const ringScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.55],
  });
  const ringOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 0],
  });

  const accent =
    tone === "received"
      ? Theme.driverPrimary
      : tone === "due"
        ? Theme.warning
        : Theme.driverPrimary;
  const valueColor =
    tone === "received"
      ? "#34D399"
      : tone === "due"
        ? "#FBBF24"
        : "#6EE7B7";

  return (
    <View style={styles.scoreCell}>
      <View style={styles.scoreCellIconWrap}>
        {active ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.scoreCellPulse,
              {
                borderColor: accent,
                opacity: ringOpacity,
                transform: [{ scale: ringScale }],
              },
            ]}
          />
        ) : null}
        <View style={styles.scoreCellIcon}>
          <Icon size={14} color={accent} strokeWidth={2.5} />
        </View>
      </View>
      <View style={styles.scoreCellCopy}>
        <Text style={styles.scoreGridLabel}>{label}</Text>
        <Text style={[styles.scoreAmt, { color: valueColor }]} numberOfLines={1}>
          {amount}
        </Text>
      </View>
    </View>
  );
}

function partyIdNameSlug(partyId: string): string | null {
  const rest = partyId.startsWith("shipper:")
    ? partyId.slice("shipper:".length)
    : partyId;
  if (rest.startsWith("name:")) return rest.slice("name:".length) || null;
  if (rest.startsWith("offline:")) return rest.slice("offline:".length) || null;
  return null;
}

export default function DriverPartyReceivableScreen() {
  const router = useRouter();
  /** Always return to Self earnings — never pop onto a stacked empty receivable. */
  const onBack = useCallback(() => {
    router.replace(ROUTES.driverWalletSelf() as never);
  }, [router]);
  const { partyId: partyIdParam, name: partyNameParam } = useLocalSearchParams<{
    partyId?: string;
    name?: string;
  }>();
  const partyId = decodePartyId(partyIdParam);
  const partyNameHint = decodePartyId(partyNameParam);
  const { profile } = useAuth();
  const { canManageIndieBook, canManageDcoSelfBook } = useDriverOperatingModeQuery(
    profile?.uid ?? null,
  );
  const selfBookLabel =
    canManageIndieBook && !canManageDcoSelfBook ? "Self-Managed" : "Self";

  const [loading, setLoading] = useState(true);
  const [trips, setTrips] = useState<tripsService.TripRow[]>([]);
  const [receivedByTripId, setReceivedByTripId] = useState<Record<string, number>>({});
  const [partyNameByTripId, setPartyNameByTripId] = useState<Record<string, string>>({});
  const [linkedDrivers, setLinkedDrivers] = useState<driversService.DriverRow[]>([]);
  const [tagTrip, setTagTrip] = useState<tripsService.TripRow | null>(null);
  /** All trips for this party; Trips / Self-Managed narrow the list. */
  const [listFilter, setListFilter] = useState<"all" | "trips" | "self">("all");
  const hasLoadedRef = useRef(false);

  const load = useCallback(async () => {
    if (!profile?.uid) {
      setLoading(false);
      return;
    }
    if (!hasLoadedRef.current) setLoading(true);
    try {
      const driversRes = await driversService.getLinkedDriversForCurrentUser(profile.uid);
      const drivers = driversRes.drivers ?? [];
      setLinkedDrivers(drivers);
      const driverIds = drivers.map((d) => d.id);
      const [tRes, selfTipsRes, ledgerRes, collections] = await Promise.all([
        driverIds.length > 0
          ? tripsService.getDriverUiTripsByDriverIds(driverIds)
          : Promise.resolve({ error: null as Error | null, trips: [] as tripsService.TripRow[] }),
        listSelfAccountingTripsForUser(profile.uid),
        driverIds.length > 0
          ? driversService.getDriverLedgerByDriverIds(driverIds)
          : Promise.resolve({ error: null as Error | null, entries: [] }),
        listDriverBookCollections().catch(() => []),
      ]);
      // A failed load used to show every trip as fully unpaid (no ledger →
      // nothing received), inviting the driver to collect again. Keep the
      // last good numbers and say so instead.
      if (tRes.error || ledgerRes.error) {
        showAppAlert(
          "Couldn't refresh",
          hasLoadedRef.current
            ? "Showing the last loaded amounts. Pull back in when you have signal."
            : "Could not load payments for this party. Check your connection and try again.",
        );
        if ((selfTipsRes.trips ?? []).length === 0) return;
      }
      setTrips(
        mergeTripsWithSelfAccountingTips(tRes.trips ?? [], selfTipsRes.trips ?? []),
      );
      const byTrip: Record<string, number> = {};
      for (const entry of ledgerRes.entries ?? []) {
        const tid = entry.trip_id?.trim() || null;
        if (!tid || entry.type !== "settlement") continue;
        byTrip[tid] = (byTrip[tid] ?? 0) + (Number(entry.amount) || 0);
      }
      const bookReceived = await receivedByTripFromDriverBooks();
      for (const [tripId, amount] of Object.entries(bookReceived)) {
        byTrip[tripId] = (byTrip[tripId] ?? 0) + amount;
      }
      setReceivedByTripId(byTrip);
      const nameByTrip: Record<string, string> = {};
      for (const row of collections) {
        const tripId = String(row.tripId ?? "").trim();
        const name = String(row.partyName ?? "").trim();
        if (!tripId || !name || name === "Party") continue;
        nameByTrip[tripId] = preferPartyDisplayName(nameByTrip[tripId], name);
      }
      setPartyNameByTripId(nameByTrip);
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
    }
  }, [profile?.uid]);

  useFocusEffect(
    useCallback(() => {
      if (tagTrip) return;
      void load();
    }, [load, tagTrip]),
  );

  const isFleetDispatched = useCallback(
    (trip: tripsService.TripRow) => {
      const tripOrgId = String(trip.organization_id ?? "").trim();
      if (!tripOrgId) return false;
      return linkedDrivers.some((row) => {
        if (String(row.organization_id ?? "").trim() !== tripOrgId) return false;
        if (row.tracking_only === true) return false;
        return driversService.isActiveFleetRelationshipDriver(row);
      });
    },
    [linkedDrivers],
  );

  const partyRows = useMemo(
    () =>
      buildDriverPartyReceivables(
        trips,
        receivedByTripId,
        isFleetDispatched,
        partyNameByTripId,
      ),
    [trips, receivedByTripId, isFleetDispatched, partyNameByTripId],
  );

  const party = useMemo(() => {
    const exact = partyRows.find((row) => row.id === partyId) ?? null;
    if (exact) return exact;
    const nameKey = normalizePartyNameKey(partyNameHint);
    if (nameKey && nameKey !== "party") {
      const byName =
        partyRows.find((row) => normalizePartyNameKey(row.name) === nameKey) ?? null;
      if (byName) return byName;
    }
    // Stale offline:/name: ids after coalesce — recover by commercial name slug.
    const slug = partyIdNameSlug(partyId);
    if (!slug) return null;
    return (
      partyRows.find((row) => {
        const key = normalizePartyNameKey(row.name).replace(/\s+/g, "-");
        return key === slug || key.startsWith(`${slug}-`) || slug.startsWith(`${key}-`);
      }) ?? null
    );
  }, [partyId, partyNameHint, partyRows]);

  // Empty orphan receivable (no matching party) — leave the stack; go to Self.
  useEffect(() => {
    if (loading) return;
    if (!partyId) {
      router.replace(ROUTES.driverWalletSelf() as never);
      return;
    }
    if (!party) {
      router.replace(ROUTES.driverWalletSelf() as never);
    }
  }, [loading, party, partyId, router]);

  const resolvedPartyId = party?.id ?? partyId;

  const partyTrips = useMemo(
    () =>
      resolvedPartyId
        ? tripsForDriverParty(
            trips,
            receivedByTripId,
            isFleetDispatched,
            resolvedPartyId,
            party?.name,
          )
        : [],
    [trips, receivedByTripId, isFleetDispatched, resolvedPartyId, party?.name],
  );

  const operationalPartyTrips = useMemo(
    () => partyTrips.filter((line) => !isSelfAccountingTrip(line.trip)),
    [partyTrips],
  );
  const selfPartyTrips = useMemo(
    () => partyTrips.filter((line) => isSelfAccountingTrip(line.trip)),
    [partyTrips],
  );
  const visiblePartyTrips =
    listFilter === "self"
      ? selfPartyTrips
      : listFilter === "trips"
        ? operationalPartyTrips
        : partyTrips;

  const tripNumbers = useMemo(() => buildDriverTripNumberMap(trips), [trips]);
  const [avatar, setAvatar] = useState<DriverPartyAvatarFields>(EMPTY_DRIVER_PARTY_AVATAR);
  const [tripAvatarById, setTripAvatarById] = useState<
    Record<string, DriverPartyAvatarFields>
  >({});

  useEffect(() => {
    let cancelled = false;
    setAvatar(EMPTY_DRIVER_PARTY_AVATAR);
    void resolveDriverPartyAvatar(
      partyId,
      partyTrips.map((line) => line.trip),
    ).then((fields) => {
      if (!cancelled) setAvatar(fields);
    });
    return () => {
      cancelled = true;
    };
  }, [partyId, partyTrips]);

  useEffect(() => {
    let cancelled = false;
    const tripRows = partyTrips.map((line) => line.trip);
    if (tripRows.length === 0) {
      setTripAvatarById({});
      return;
    }
    void resolveDriverTripCounterpartyAvatarMap(tripRows).then((map) => {
      if (!cancelled) setTripAvatarById(map);
    });
    return () => {
      cancelled = true;
    };
  }, [partyTrips]);

  if (loading) {
    return <CenteredLoadingView message="Loading…" color={Theme.primary} />;
  }

  const isMarketplace = party?.kind === "marketplace";
  const kicker = isMarketplace ? "Pulse Exchange" : "Shipper · Client";
  const entityType = isMarketplace ? "supplier" : "client";
  const captureLane = isMarketplace ? "marketplace" : "shipper";
  const billed = party?.billed ?? 0;
  const received = party?.received ?? 0;
  const due = party?.due ?? 0;
  const collectPct = billed > 0 ? Math.min(100, Math.round((received / billed) * 100)) : 0;

  return (
    <DetailPageLayout
      title={party?.name ?? "Receivable"}
      titleAlign="left"
      compact
      titleLeading={
        <View style={styles.headerAvatar} accessibilityLabel={`${party?.name ?? "Party"} avatar`}>
          <PartyAvatar
            name={party?.name ?? "Party"}
            initialsColorSeed={party?.id ?? partyId}
            avatarUrl={avatar.avatarUrl}
            avatarSeed={avatar.avatarSeed}
            organizationImageUrl={avatar.organizationImageUrl}
            organizationAvatarSeed={avatar.organizationAvatarSeed}
            entityType={entityType}
            isIntegrated={avatar.isIntegrated}
            size={32}
            shape="rounded"
          />
        </View>
      }
      titleSubline={
        <View style={styles.kickerRow}>
          <View style={styles.kickerDot} />
          <Text style={styles.kicker}>{kicker}</Text>
        </View>
      }
      onBack={onBack}
      onRefresh={load}
      refreshing={loading}
    >
      <View style={styles.scorecard}>
        <LinearGradient
          colors={[Theme.actionBtnInk, Theme.driverEmeraldDark]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.scoreHero}
        >
          <View style={styles.scoreHeroTop}>
            <Text style={styles.scoreLabel}>Financial overview</Text>
            <Text style={styles.scorePct}>{collectPct}% collected</Text>
          </View>
          <Text style={styles.scoreBilledLabel}>Billed</Text>
          <Text style={styles.scoreBilled}>{inr(billed)}</Text>
          <View style={styles.scoreTrack}>
            <View style={[styles.scoreFill, { width: `${collectPct}%` }]} />
          </View>
        </LinearGradient>
        <View style={styles.scoreGrid}>
          <ScoreMoneyCell
            label="Sales"
            amount={inr(billed)}
            tone={billed > 0 ? "received" : "clear"}
            Icon={IndianRupee}
          />
          <ScoreMoneyCell
            label="Received"
            amount={inr(received)}
            tone={received > 0 ? "received" : "clear"}
            Icon={ArrowDownLeft}
          />
          <ScoreMoneyCell
            label="Due"
            amount={inr(due)}
            tone={due > 0 ? "due" : "clear"}
            Icon={ArrowUpRight}
          />
        </View>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Receivables</Text>
        {partyTrips.length > 1 ||
        (operationalPartyTrips.length > 0 && selfPartyTrips.length > 0) ? (
          <View
            style={styles.filterRow}
            accessibilityRole="tablist"
            accessibilityLabel="Receivable trip filter"
          >
            {(
              [
                {
                  id: "all" as const,
                  label: "All",
                  count: partyTrips.length,
                },
                {
                  id: "trips" as const,
                  label: "Trips",
                  count: operationalPartyTrips.length,
                },
                {
                  id: "self" as const,
                  label: selfBookLabel,
                  count: selfPartyTrips.length,
                },
              ] as const
            ).map((tab) => {
              const active = listFilter === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => setListFilter(tab.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${tab.label}, ${tab.count}`}
                  style={({ pressed }) => [
                    styles.filterChip,
                    active && styles.filterChipActive,
                    pressed && { opacity: 0.88 },
                  ]}
                  hitSlop={4}
                >
                  <Text
                    style={[styles.filterChipLabel, active && styles.filterChipLabelActive]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                  <View
                    style={[styles.filterCount, active && styles.filterCountActive]}
                  >
                    <Text
                      style={[
                        styles.filterCountText,
                        active && styles.filterCountTextActive,
                      ]}
                    >
                      {tab.count}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
      <View style={styles.table}>
        {visiblePartyTrips.length === 0 ? (
          <Text style={styles.empty}>
            {listFilter === "self"
              ? `No ${selfBookLabel} trips for this party.`
              : listFilter === "trips"
                ? "No assigned trips for this party."
                : "No trips for this party."}
          </Text>
        ) : (
          visiblePartyTrips.map((line, idx) => {
            const last = idx === visiblePartyTrips.length - 1;
            const tripNo = getDriverTripDisplayNumber(line.trip, tripNumbers);
            const partyName = tripReceivablePartyName(line.trip);
            const showParty =
              isMarketplace &&
              partyName &&
              partyName !== "Shipper" &&
              partyName !== "Untagged";
            const needsTag = tripNeedsPartyTag(line.trip, false);
            const isSelfTip = isSelfAccountingTrip(line.trip);
            const canCapture =
              !needsTag &&
              line.due > 0 &&
              (isMarketplace || isTripTaggedToParty(line.trip));
            const rowAvatar =
              tripAvatarById[line.trip.id] ?? (isMarketplace ? EMPTY_DRIVER_PARTY_AVATAR : avatar);
            const fromPlace = cleanPlace(line.trip.pickup_area) || "—";
            const toPlace = cleanPlace(line.trip.drop_location) || "—";
            const settled = line.due <= 0;
            const partial = line.received > 0 && line.due > 0;
            const statusLabel = settled ? "Settled" : partial ? "Partial" : "Due";
            const statusColor = settled
              ? Theme.driverEmerald
              : partial
                ? Theme.warning
                : Theme.negative;
            const heroAmt = settled
              ? line.received > 0
                ? line.received
                : line.billed
              : line.due;
            return (
              <View
                key={line.trip.id}
                style={[styles.row, !last && styles.rowBorder]}
              >
                <Pressable
                  style={styles.txnTouch}
                  onPress={() => router.push(`/driver-trip/${line.trip.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open trip ${tripNo}${isSelfTip ? `, ${selfBookLabel}` : ""}${showParty ? `, ${partyName}` : ""}`}
                >
                  <View style={styles.txnLeft}>
                    <View style={styles.rowAvatar}>
                      <PartyAvatar
                        name={showParty ? partyName : party?.name ?? "Party"}
                        initialsColorSeed={line.trip.client_id ?? line.trip.organization_id ?? line.trip.id}
                        avatarUrl={rowAvatar.avatarUrl}
                        avatarSeed={rowAvatar.avatarSeed}
                        organizationImageUrl={rowAvatar.organizationImageUrl}
                        organizationAvatarSeed={rowAvatar.organizationAvatarSeed}
                        entityType="client"
                        isIntegrated={rowAvatar.isIntegrated}
                        size={32}
                        shape="rounded"
                      />
                    </View>
                    <View style={styles.missionCopy}>
                      {showParty ? (
                        <Text style={styles.partyName} numberOfLines={1}>
                          {partyName}
                        </Text>
                      ) : null}
                      <View style={styles.missionIdRow}>
                        <Text style={styles.missionId} numberOfLines={1}>
                          {tripNo}
                        </Text>
                        <DriverTripTypeChip
                          trip={line.trip}
                          isFleetDispatched={isFleetDispatched(line.trip)}
                        />
                      </View>
                      <Text style={styles.routeLine} numberOfLines={1}>
                        {fromPlace} → {toPlace}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.txnRight}>
                    <Text
                      style={[styles.heroAmt, { color: statusColor }]}
                      numberOfLines={1}
                    >
                      {inr(heroAmt)}
                    </Text>
                    <Text style={[styles.statusLine, { color: statusColor }]}>
                      {statusLabel}
                    </Text>
                  </View>
                </Pressable>
                <View style={styles.statRow}>
                  <View style={styles.statStrip}>
                    <View style={styles.statCell}>
                      <Text style={styles.statLabel}>Sales</Text>
                      <Text style={styles.statValue}>{inr(line.billed)}</Text>
                    </View>
                    <View style={styles.statRule} />
                    <View style={styles.statCell}>
                      <Text style={styles.statLabel}>Received</Text>
                      <Text style={[styles.statValue, { color: Theme.driverEmerald }]}>
                        {inr(line.received)}
                      </Text>
                    </View>
                    <View style={styles.statRule} />
                    <View style={styles.statCell}>
                      <Text style={styles.statLabel}>Due</Text>
                      <Text
                        style={[
                          styles.statValue,
                          { color: line.due > 0 ? Theme.negative : Theme.driverEmerald },
                        ]}
                      >
                        {inr(line.due)}
                      </Text>
                    </View>
                  </View>
                  {needsTag ? (
                    <Pressable
                      onPress={() => setTagTrip(line.trip)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Tag party for ${tripNo}`}
                      style={({ pressed }) => [
                        styles.tagBtn,
                        { opacity: pressed ? 0.82 : 1 },
                      ]}
                    >
                      <Tag size={11} color={Theme.driverEmerald} strokeWidth={2.4} />
                      <Text style={styles.tagBtnText}>Tag</Text>
                    </Pressable>
                  ) : canCapture ? (
                    <DriverCapturePaymentButton
                      tripId={line.trip.id}
                      due={line.due}
                      lane={captureLane}
                      partyName={showParty ? partyName : party?.name}
                      compact
                      label="Capture"
                    />
                  ) : null}
                </View>
              </View>
            );
          })
        )}
      </View>
      {tagTrip ? (
        <DriverCollectFromSheet
          visible
          trip={tagTrip}
          due={Math.max(0, partyTrips.find((line) => line.trip.id === tagTrip.id)?.due ?? 0)}
          lane={captureLane === "marketplace" ? "marketplace" : "shipper"}
          onClose={() => setTagTrip(null)}
          onTagged={() => {
            setTagTrip(null);
            void load();
          }}
        />
      ) : null}
    </DetailPageLayout>
  );
}

const styles = StyleSheet.create({
  kickerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  kickerDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: Theme.driverEmerald,
    flexShrink: 0,
  },
  kicker: {
    ...FinanceTxnTypography.fieldLabel,
    flexShrink: 1,
  },
  headerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: Theme.surfaceLight,
    alignItems: "center",
    justifyContent: "center",
  },
  scorecard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    overflow: "hidden",
    marginBottom: 12,
    backgroundColor: Theme.cardWhite,
  },
  scoreHero: {
    width: "100%",
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 12,
    alignItems: "stretch",
  },
  scoreHeroTop: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
  },
  scoreLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
    ...FinanceTxnTypography.fieldLabel,
    color: "rgba(167,243,208,0.85)",
  },
  scorePct: {
    ...FinanceTxnTypography.dateLine,
    color: "rgba(236,253,245,0.95)",
  },
  scoreBilledLabel: {
    ...FinanceTxnTypography.fieldLabel,
    color: "rgba(167,243,208,0.8)",
    marginBottom: 2,
  },
  scoreBilled: {
    fontSize: 26,
    fontWeight: "600",
    fontStyle: "italic",
    letterSpacing: -0.6,
    color: Theme.textOnDark,
    lineHeight: 30,
    fontVariant: ["tabular-nums"],
  },
  scoreTrack: {
    marginTop: 10,
    width: "100%",
    height: 4,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  scoreFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: Theme.driverPrimary,
  },
  scoreGrid: {
    flexDirection: "row",
    gap: 6,
    padding: 8,
    paddingTop: 8,
    alignItems: "stretch",
    backgroundColor: Theme.cardWhite,
  },
  scoreCell: {
    flex: 1,
    minWidth: 0,
    flexDirection: "column",
    alignItems: "flex-start",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
    minHeight: 54,
    backgroundColor: Theme.surfaceLight,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  scoreCellIconWrap: {
    position: "relative",
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  scoreCellPulse: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 11,
    borderWidth: 1.5,
  },
  scoreCellIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    borderWidth: 0,
  },
  scoreCellCopy: {
    width: "100%",
    minWidth: 0,
  },
  scoreGridLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.6,
    ...FinanceTxnTypography.fieldLabel,
    marginBottom: 2,
  },
  scoreAmt: {
    fontSize: 12,
    fontWeight: "600",
    fontStyle: "italic",
    letterSpacing: -0.2,
    fontVariant: ["tabular-nums"],
  },
  filterChipLabelActive: {
    color: Theme.driverEmeraldDark,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 8,
    minHeight: 28,
  },
  sectionTitle: {
    ...FinanceTxnTypography.fieldLabel,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 28,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: Theme.surfaceGray,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  filterChipActive: {
    backgroundColor: Theme.driverEmeraldMuted,
    borderColor: Theme.driverEmerald,
  },
  filterChipLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.textMuted,
    ...FinanceTxnTypography.chatFilterPill,
  },
  filterCount: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  filterCountActive: {
    backgroundColor: Theme.driverEmerald,
    borderColor: Theme.driverEmerald,
  },
  filterCountText: {
    fontSize: 10,
    fontWeight: "800",
    color: Theme.textMuted,
    fontVariant: ["tabular-nums"],
  },
  filterCountTextActive: {
    color: Theme.textOnPrimary,
  },
  table: {
    backgroundColor: Theme.screenBackground,
    borderRadius: 14,
    borderWidth: 0,
    backgroundColor: Theme.cardWhite,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    overflow: "hidden",
  },
  statRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  tagBtn: {
    height: 22,
    minWidth: 0,
    paddingHorizontal: 8,
    borderRadius: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: Theme.driverEmeraldMuted,
    flexShrink: 0,
  },
  tagBtnText: {
    fontSize: 9,
    fontWeight: "500",
    color: Theme.driverEmeraldDark,
  },
  row: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    backgroundColor: Theme.cardWhite,
  },
  txnTouch: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    minHeight: 44,
  },
  txnLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  txnRight: {
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 2,
    flexShrink: 0,
  },
  heroAmt: {
    fontSize: 13,
    fontWeight: "600",
    fontStyle: "italic",
    letterSpacing: -0.2,
    fontVariant: ["tabular-nums"],
  },
  statusLine: {
    ...FinanceTxnTypography.chatFilterPill,
  },
  routeLine: {
    ...FinanceTxnTypography.dateLine,
    marginTop: 2,
  },
  statStrip: {
    flexGrow: 1,
    flexBasis: 200,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "stretch",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.surfaceLight,
    overflow: "hidden",
  },
  statCell: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: 2,
    paddingVertical: 7,
    paddingHorizontal: 6,
  },
  statRule: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: Theme.borderLight,
    marginVertical: 6,
  },
  statLabel: {
    ...FinanceTxnTypography.fieldLabel,
  },
  statValue: {
    fontSize: 11,
    fontWeight: "600",
    fontStyle: "italic",
    letterSpacing: -0.15,
    fontVariant: ["tabular-nums"],
    color: Theme.textPrimaryDark,
  },
  rowAvatar: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    minWidth: 0,
    gap: 2,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  partyName: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    ...FinanceTxnTypography.partyTitle,
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  missionId: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: -0.2,
    ...FinanceTxnTypography.partyTitle,
    flexShrink: 1,
  },
  missionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  missionIdRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  empty: {
    padding: 16,
    ...FinanceTxnTypography.dateLine,
    textTransform: "none",
  },
});