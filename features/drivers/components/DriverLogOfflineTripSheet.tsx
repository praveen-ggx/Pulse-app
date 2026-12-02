/**
 * Full-page wizard: payment-only offline accounting tip.
 * DCO Self or independent DRIVER indie book — Party → Yield → Route → Review.
 */
import {
  FullPageWizardFooter,
  FullPageWizardProgress,
  FullPageWizardShell,
  WizardEntityPicker,
  WizardNumericKeypadFlow,
  WizardPriorSelections,
  fullPageWizardStyles,
  WIZARD_PARTY_GRID_COLUMNS,
  WIZARD_PARTY_GRID_COLUMNS_DESKTOP,
  type WizardEntityPickerItem,
} from "@/components/full-page-wizard";
import { DocumentDateCalendar } from "@/components/DocumentDateCalendar";
import { PartyAvatar } from "@/components/PartyAvatar";
import { FinanceTxnTypography } from "@/constants/FinanceTxnTypography";
import Theme from "@/constants/Theme";
import Layout from "@/constants/Layout";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "@/contexts/AuthContext";
import { listDcoSelfParties } from "@/features/dco-self/services/dcoSelfReceivable.service";
import { listDriverIndieParties } from "@/features/driver-indie/services/driverIndieReceivable.service";
import {
  createDriverOfflinePaymentTrip,
  updateDriverSelfAccountingTrip,
  type OfflinePaymentTripBook,
} from "@/features/drivers/services/driverOfflinePaymentTrip.service";
import {
  isSelfAccountingTrip,
  parseDcoPartyTagFromNotes,
} from "@/features/drivers/utils/dcoTripPartyTag.util";
import {
  formatMemoDate,
  hasMemoBill,
  normalizeTripDateYmd,
  todayTripDateYmd,
  tripDateYmdToIso,
} from "@/features/drivers/utils/driverMemoBill.util";
import { listTagPartyChoices } from "@/features/drivers/utils/driverSelectableParties.util";
import { LocationSearchField } from "@/features/trips/components/add-trip/LocationSearchField";
import type { TripRow } from "@/features/trips/services/trips.service";
import { showAppAlert } from "@/lib/appAlert";
import { coordsOrUnset } from "@/lib/maps/placeSearch.util";
import { useDriverOperatingModeQuery } from "@/lib/queries/useDriverOperatingModeQuery";
import { ROUTES } from "@/lib/routes";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import {
  ArrowRight,
  ArrowUpDown,
  CalendarDays,
  CheckCircle2,
  IndianRupee,
  MapPin,
  Navigation,
  Pencil,
  Sparkles,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";

type WizardStep = "party" | "yield" | "route" | "review";

type PartyChoice = { id: string; name: string; phone?: string | null };

type PartyTripCounts = { total: number; self: number };

type Props = {
  visible: boolean;
  onClose: () => void;
  onCreated: (result: { tripId: string }) => void;
  onUpdated?: (result: { tripId: string }) => void;
  book: OfflinePaymentTripBook;
  driverId?: string | null;
  organizationId?: string | null;
  /** Driver trips — used for per-party trip / Self counts on the picker. */
  trips?: readonly TripRow[];
  /** When set, wizard prefills and updates this Self tip instead of creating. */
  editTrip?: TripRow | null;
};

function tripMatchesParty(trip: TripRow, party: PartyChoice): boolean {
  const noted = parseDcoPartyTagFromNotes(trip.notes);
  const partyId = String(party.id ?? "").trim();
  const partyName = party.name.trim().toLowerCase();
  if (noted?.id && partyId && noted.id === partyId) return true;
  if (noted?.name && noted.name.trim().toLowerCase() === partyName) return true;
  const clientId = String(trip.client_id ?? "").trim();
  if (clientId && partyId && clientId === partyId) return true;
  const clientName = String(trip.client_name ?? "").trim().toLowerCase();
  if (clientName && clientName === partyName) return true;
  return false;
}

function countsForParty(
  trips: readonly TripRow[],
  party: PartyChoice,
): PartyTripCounts {
  let total = 0;
  let self = 0;
  for (const trip of trips) {
    if (!tripMatchesParty(trip, party)) continue;
    if (isSelfAccountingTrip(trip)) self += 1;
    else total += 1;
  }
  return { total, self };
}

function formatTripCount(n: number): string {
  if (n <= 0) return "No trips yet";
  return n === 1 ? "1 trip" : `${n} trips`;
}

const STEPS: readonly { id: WizardStep; label: string }[] = [
  { id: "party", label: "Party" },
  { id: "yield", label: "Yield" },
  { id: "route", label: "Route" },
  { id: "review", label: "Confirm" },
];

function StageBody({
  step,
  fill,
  children,
}: {
  step: WizardStep;
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <View key={step} style={fill ? styles.stageFill : styles.stage}>
      {children}
    </View>
  );
}

export function DriverLogOfflineTripSheet({
  visible,
  onClose,
  onCreated,
  onUpdated,
  book,
  driverId,
  organizationId,
  trips = [],
  editTrip = null,
}: Props) {
  const { profile } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= Layout.wizardDesktopGridMinWidth;
  const { canTagOfflineParty } = useDriverOperatingModeQuery(profile?.uid ?? null);
  const isIndieBook = book === "driver_indie";
  const partyNoun = isIndieBook ? "customer" : "party";
  /** Set when this open is an edit. Create runs only when this stays empty. */
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const isEditing = Boolean(editingTripId);

  const [step, setStep] = useState<WizardStep>("party");
  const [parties, setParties] = useState<PartyChoice[]>([]);
  const [loadingParties, setLoadingParties] = useState(false);
  const [partySearch, setPartySearch] = useState("");
  const [partyId, setPartyId] = useState<string | null>(null);
  const [partyName, setPartyName] = useState("");
  const [yieldRaw, setYieldRaw] = useState("");
  const [pickup, setPickup] = useState("");
  const [drop, setDrop] = useState("");
  const [pickupLat, setPickupLat] = useState<number | null>(null);
  const [pickupLon, setPickupLon] = useState<number | null>(null);
  const [dropLat, setDropLat] = useState<number | null>(null);
  const [dropLon, setDropLon] = useState<number | null>(null);
  const [tripDateYmd, setTripDateYmd] = useState(todayTripDateYmd());
  const [iosDateOpen, setIosDateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /** Review is the preview. The write runs only after a second confirm. */
  const [confirmArmed, setConfirmArmed] = useState(false);
  /** Self trips logged this session before wallet refresh lands. */
  const [sessionSelfByParty, setSessionSelfByParty] = useState<Record<string, number>>(
    {},
  );

  const selected = useMemo(
    () => parties.find((p) => p.id === partyId) ?? null,
    [parties, partyId],
  );
  const effectivePartyName = String(selected?.name || partyName).trim();
  const yieldAmount = Math.round(Number(String(yieldRaw).replace(/[^\d.]/g, "")) || 0);

  const filteredParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        String(p.phone ?? "").includes(q),
    );
  }, [parties, partySearch]);

  const partyItems: WizardEntityPickerItem[] = useMemo(
    () =>
      filteredParties.map((p) => {
        const counts = countsForParty(trips, p);
        const sessionKey = p.name.trim().toLowerCase();
        const sessionSelf = sessionSelfByParty[sessionKey] ?? 0;
        const self = counts.self + sessionSelf;
        // Main count stays operational only — Self tips never inflate it.
        return {
          id: p.id,
          name: p.name,
          subtitle: formatTripCount(counts.total),
          footnote: self > 0 ? `+${self} self` : null,
          entityType: "client" as const,
          initialsColorSeed: p.id,
        };
      }),
    [filteredParties, sessionSelfByParty, trips],
  );

  const selfTripsOnPage = useMemo(() => {
    let n = 0;
    for (const trip of trips) {
      if (isSelfAccountingTrip(trip)) n += 1;
    }
    for (const v of Object.values(sessionSelfByParty)) n += v;
    return n;
  }, [sessionSelfByParty, trips]);

  const partyColumns = isWide ? WIZARD_PARTY_GRID_COLUMNS_DESKTOP : WIZARD_PARTY_GRID_COLUMNS;
  /** Hug the customers that exist. A reserved tall list leaves a blank hole. */
  const partyListMaxHeight = Math.min(
    isWide ? 280 : 220,
    Math.max(96, Math.ceil(Math.max(partyItems.length, 1) / partyColumns) * 78),
  );

  const reset = useCallback(() => {
    setStep("party");
    setPartySearch("");
    setPartyId(null);
    setPartyName("");
    setYieldRaw("");
    setPickup("");
    setDrop("");
    setPickupLat(null);
    setPickupLon(null);
    setDropLat(null);
    setDropLon(null);
    setTripDateYmd(todayTripDateYmd());
    setIosDateOpen(false);
    setSubmitting(false);
    setConfirmArmed(false);
  }, []);

  const applyEditTrip = useCallback((trip: TripRow) => {
    const noted = parseDcoPartyTagFromNotes(trip.notes);
    const name =
      noted?.name?.trim() || String(trip.client_name ?? "").trim() || "";
    const idHint = noted?.id?.trim() || String(trip.client_id ?? "").trim() || null;
    const billed = Math.round(Number(trip.client_price) || 0);
    setPartyId(idHint);
    setPartyName(name);
    setYieldRaw(billed > 0 ? String(billed) : "");
    setPickup(String(trip.pickup_area ?? "").trim());
    setDrop(String(trip.drop_location ?? "").trim());
    setPickupLat(
      trip.pickup_lat != null && Number.isFinite(Number(trip.pickup_lat))
        ? Number(trip.pickup_lat)
        : null,
    );
    setPickupLon(
      trip.pickup_lon != null && Number.isFinite(Number(trip.pickup_lon))
        ? Number(trip.pickup_lon)
        : null,
    );
    setDropLat(
      trip.drop_lat != null && Number.isFinite(Number(trip.drop_lat))
        ? Number(trip.drop_lat)
        : null,
    );
    setDropLon(
      trip.drop_lon != null && Number.isFinite(Number(trip.drop_lon))
        ? Number(trip.drop_lon)
        : null,
    );
    setTripDateYmd(
      normalizeTripDateYmd(trip.pickup_date) ||
        normalizeTripDateYmd(trip.completed_at) ||
        todayTripDateYmd(),
    );
    setStep("review");
  }, []);

  const openTripDatePicker = useCallback(() => {
    const current = new Date(tripDateYmdToIso(tripDateYmd));
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: current,
        mode: "date",
        maximumDate: new Date(),
        onChange: (_event, date) => {
          if (!date) return;
          const ymd = normalizeTripDateYmd(date.toISOString());
          if (ymd) setTripDateYmd(ymd);
        },
      });
      return;
    }
    setIosDateOpen((open) => !open);
  }, [tripDateYmd]);

  // Drop optimistic session bumps once wallet trips reflect the Self rows.
  useEffect(() => {
    setSessionSelfByParty((prev) => {
      const keys = Object.keys(prev);
      if (!keys.length) return prev;
      let changed = false;
      const next = { ...prev };
      for (const nameKey of keys) {
        const bump = next[nameKey] ?? 0;
        if (bump <= 0) continue;
        const matched = trips.filter((t) => {
          if (!isSelfAccountingTrip(t)) return false;
          const noted = parseDcoPartyTagFromNotes(t.notes);
          const name =
            noted?.name?.trim().toLowerCase() ||
            String(t.client_name ?? "").trim().toLowerCase();
          return name === nameKey;
        }).length;
        if (matched > 0) {
          delete next[nameKey];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [trips]);

  const loadParties = useCallback(async () => {
    setLoadingParties(true);
    try {
      const bookRows =
        book === "driver_indie"
          ? await listDriverIndieParties()
              .then((r) => r.parties ?? [])
              .catch(() => [])
          : await listDcoSelfParties()
              .then((r) => r.parties ?? [])
              .catch(() => []);
      const rows = await listTagPartyChoices(
        profile?.uid,
        bookRows.map((p) => ({
          id: String(p.id),
          name: String(p.name ?? ""),
          phone: p.phone ?? null,
        })),
      );
      setParties(rows);
    } catch {
      setParties([]);
    } finally {
      setLoadingParties(false);
    }
  }, [book, profile?.uid]);

  useEffect(() => {
    if (!visible) {
      setEditingTripId(null);
      return;
    }
    const id = String(editTrip?.id ?? "").trim();
    setEditingTripId(id || null);
    if (id && editTrip) applyEditTrip(editTrip);
    else reset();
    void loadParties();
    // Keyed by trip id so a parent refresh of the same tip does not restart the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed by id
  }, [visible, editTrip?.id, applyEditTrip, reset, loadParties]);

  const openAddParty = useCallback(() => {
    onClose();
    router.push(ROUTES.driverAddClient() as never);
  }, [onClose, router]);

  const selectParty = useCallback((id: string) => {
    const row = parties.find((p) => p.id === id);
    if (!row) return;
    void Haptics.selectionAsync().catch(() => {});
    setPartyId(row.id);
    setPartyName(row.name);
  }, [parties]);

  const swapRoute = useCallback(() => {
    setPickup((prev) => {
      const nextPickup = drop;
      setDrop(prev);
      return nextPickup;
    });
    setPickupLat((prevLat) => {
      const nextLat = dropLat;
      setDropLat(prevLat);
      return nextLat;
    });
    setPickupLon((prevLon) => {
      const nextLon = dropLon;
      setDropLon(prevLon);
      return nextLon;
    });
  }, [drop, dropLat, dropLon]);

  const canContinueParty = effectivePartyName.length > 0;
  const canContinueYield = yieldAmount > 0;
  const canContinueRoute =
    pickup.trim().length > 0 && drop.trim().length > 0;
  const canConfirm =
    canContinueParty && canContinueYield && canContinueRoute && !submitting;

  useEffect(() => {
    setConfirmArmed(false);
  }, [step, effectivePartyName, yieldAmount, pickup, drop, tripDateYmd]);

  const goBack = useCallback(() => {
    if (step === "party") {
      onClose();
      return;
    }
    if (step === "yield") setStep("party");
    else if (step === "route") setStep("yield");
    else setStep("route");
  }, [onClose, step]);

  const goNext = useCallback(() => {
    if (step === "party") {
      if (!canContinueParty) return;
      setStep("yield");
      return;
    }
    if (step === "yield") {
      if (!canContinueYield) return;
      setStep("route");
      return;
    }
    if (step === "route") {
      if (!canContinueRoute) return;
      void Haptics.selectionAsync().catch(() => {});
      setStep("review");
    }
  }, [canContinueParty, canContinueRoute, canContinueYield, step]);

  const handleSubmit = useCallback(async () => {
    if (!canConfirm || !profile?.uid) return;
    setSubmitting(true);
    try {
      if (editingTripId) {
        const updated = await updateDriverSelfAccountingTrip({
          tripId: editingTripId,
          userId: profile.uid,
          partyName: effectivePartyName,
          partyIdHint: selected?.id ?? partyId,
          yieldAmount,
          pickup,
          drop,
          pickupLat,
          pickupLon,
          dropLat,
          dropLon,
          tripDate: tripDateYmd,
        });
        if (updated.error) {
          showAppAlert("Could not update tip", updated.error.message);
          return;
        }
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {},
        );
        if (updated.linkedMemoSynced || hasMemoBill(editTrip?.notes)) {
          showAppAlert(
            "Tip & memo linked",
            `Party, yield, route, and trip date (${formatMemoDate(tripDateYmdToIso(tripDateYmd))}) updated on the memo bill too.`,
          );
        }
        onUpdated?.({ tripId: editingTripId });
        onClose();
        return;
      }

      const result = await createDriverOfflinePaymentTrip({
        userId: profile.uid,
        party: {
          id: selected?.id ?? partyId,
          name: effectivePartyName,
          phone: selected?.phone ?? null,
        },
        yieldAmount,
        pickup,
        drop,
        pickupLat,
        pickupLon,
        dropLat,
        dropLon,
        tripDate: tripDateYmd,
        book,
        driverId,
        organizationId,
      });
      if (result.error && !result.tripId) {
        showAppAlert(
          isIndieBook ? "Could not add Self-Managed trip" : "Could not add trip",
          result.error.message,
        );
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (result.tripId) {
        const key = effectivePartyName.toLowerCase();
        setSessionSelfByParty((prev) => ({
          ...prev,
          [key]: (prev[key] ?? 0) + 1,
        }));
        onCreated({ tripId: result.tripId });
      }
      if (result.pending) {
        showAppAlert(
          "Tip logged — sync pending",
          "Receivable will open on your book when you are back online.",
        );
      }
      onClose();
    } catch (e) {
      showAppAlert(
        isEditing
          ? isIndieBook
            ? "Could not update Self-Managed trip"
            : "Could not update tip"
          : isIndieBook
            ? "Could not add Self-Managed trip"
            : "Could not add trip",
        e instanceof Error ? e.message : "Something went wrong.",
      );
    } finally {
      setSubmitting(false);
    }
  }, [
    book,
    isIndieBook,
    canConfirm,
    driverId,
    drop,
    dropLat,
    dropLon,
    editingTripId,
    editTrip?.notes,
    effectivePartyName,
    isEditing,
    onClose,
    onCreated,
    onUpdated,
    organizationId,
    partyId,
    pickup,
    pickupLat,
    pickupLon,
    profile?.uid,
    selected,
    tripDateYmd,
    yieldAmount,
  ]);

  const stepIndex =
    step === "party" ? 1 : step === "yield" ? 2 : step === "route" ? 3 : 4;
  const stepTitle =
    step === "party"
      ? isIndieBook
        ? "Tag customer"
        : "Tag party"
      : step === "yield"
        ? "Yield"
        : step === "route"
          ? "Route"
          : isEditing
            ? "Confirm changes"
            : isIndieBook
              ? "Confirm Self-Managed trip"
              : "Confirm tip";
  const stepSubtitle =
    step === "party"
      ? isIndieBook
        ? "Record the customer this receivable is for. This does not assign a Fleet Trip or a shipper trip."
        : "Bill this tip to a Self party."
      : step === "yield"
        ? isIndieBook
          ? `Amount owed to you by this ${partyNoun}. This is your receivable — not salary, commission, or fleet payable.`
          : `Amount billed to this ${partyNoun}.`
        : step === "route"
          ? isIndieBook
            ? "Pickup, drop, and trip date for a trip you are recording yourself."
            : "Pickup, drop, and trip date — payment only (not a tracked trip)."
          : "Preview party, yield, route, and date — then proceed.";

  const tripDateLabel = formatMemoDate(tripDateYmdToIso(tripDateYmd));

  const priorItems = useMemo(() => {
    const items = [];
    if (step !== "party" && effectivePartyName) {
      items.push({
        id: "party",
        label: isIndieBook ? "Customer" : "Party",
        name: effectivePartyName,
        subtitle: selected?.phone?.trim() || (isIndieBook ? "Receivables" : "Self"),
        entityType: "client" as const,
        onPress: () => setStep("party"),
      });
    }
    if ((step === "route" || step === "review") && yieldAmount > 0) {
      items.push({
        id: "yield",
        label: "Yield",
        name: `₹${yieldAmount.toLocaleString("en-IN")}`,
        entityType: "client" as const,
        onPress: () => setStep("yield"),
      });
    }
    return items;
  }, [effectivePartyName, isIndieBook, selected?.phone, step, yieldAmount]);

  const showPartySearch = parties.length > 6;

  const footer =
    step === "party" ? (
      <FullPageWizardFooter
        secondaryLabel="Close"
        onSecondaryPress={onClose}
        primaryLabel="Continue"
        onPrimaryPress={goNext}
        primaryDisabled={!canContinueParty}
        primaryTone="ink"
        hint={
          !canContinueParty
            ? `Select a ${partyNoun} to continue`
            : null
        }
      />
    ) : step === "yield" ? (
      <FullPageWizardFooter
        secondaryLabel="Back"
        onSecondaryPress={goBack}
        primaryLabel="Continue"
        onPrimaryPress={goNext}
        primaryDisabled={!canContinueYield}
        primaryTone="ink"
        hint={!canContinueYield ? "Enter yield to continue" : null}
      />
    ) : step === "route" ? (
      <FullPageWizardFooter
        secondaryLabel="Back"
        onSecondaryPress={goBack}
        primaryLabel="Review tip"
        onPrimaryPress={goNext}
        primaryDisabled={!canContinueRoute}
        primaryTone="ink"
        hint={!canContinueRoute ? "Add pickup and drop" : null}
      />
    ) : (
      <FullPageWizardFooter
        secondaryLabel="Back"
        onSecondaryPress={goBack}
        primaryLabel={
          submitting
            ? isEditing
              ? "Updating…"
              : "Logging…"
            : confirmArmed
              ? isEditing
                ? `Update · ₹${yieldAmount.toLocaleString("en-IN")}`
                : `Log trip · ₹${yieldAmount.toLocaleString("en-IN")}`
              : isEditing
                ? "Confirm update"
                : "Confirm preview"
        }
        onPrimaryPress={() => {
          if (!confirmArmed) {
            setConfirmArmed(true);
            return;
          }
          void handleSubmit();
        }}
        primaryDisabled={!canConfirm}
        loading={submitting}
        primaryTone="ink"
        hint={
          !canConfirm && !submitting
            ? "Finish party, yield, and route first"
            : confirmArmed
              ? `${effectivePartyName} · ₹${yieldAmount.toLocaleString("en-IN")} · ${pickup.trim()} → ${drop.trim()} · ${tripDateLabel}`
              : isEditing
                ? "Preview is filled in. Confirm once more to update."
                : "Preview the trip, then confirm to log it."
        }
      />
    );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <FullPageWizardShell
        title={stepTitle}
        subtitle={stepSubtitle}
        stepIndex={stepIndex}
        stepTotal={4}
        onBack={goBack}
        backLabel={step === "party" ? "Close" : "Back"}
        onClose={onClose}
        closeLabel="Close tip"
        progress={
          <FullPageWizardProgress
            steps={STEPS}
            currentStepId={step}
            onStepPress={(id) => {
              if (isEditing) {
                setStep(id as WizardStep);
                return;
              }
              const idx = STEPS.findIndex((s) => s.id === id);
              const cur = STEPS.findIndex((s) => s.id === step);
              if (idx >= 0 && idx <= cur) setStep(id as WizardStep);
            }}
          />
        }
        fillBody={step === "yield"}
        scrollBody={step !== "yield"}
        insightPreset="trip"
        footer={footer}
      >
        {step === "party" ? (
          <StageBody step="party">
            <LinearGradient
              colors={[Theme.driverEmeraldDark, Theme.driverEmerald]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.stageHero}
            >
              <View style={styles.heroTopRow}>
                <View style={styles.heroBadge}>
                  <Sparkles size={11} color="#ecfdf5" strokeWidth={2.4} />
                  <Text style={styles.heroBadgeText}>
                    {isEditing ? "Edit trip" : "Self-Managed"}
                  </Text>
                </View>
                <Text style={styles.heroTripCount}>
                  {selfTripsOnPage} on book
                </Text>
              </View>
              <Text style={styles.heroTitle}>
                {isIndieBook ? "Who owes this trip?" : "Who is this billed to?"}
              </Text>
              <Text style={styles.heroSub}>
                Receivable only · stays off Assigned Trips
              </Text>
            </LinearGradient>

            <View style={styles.surfaceCard}>
              <Text style={styles.kicker}>
                {isIndieBook ? "Customer" : "Party"}
              </Text>
              <TextInput
                value={partyName}
                onChangeText={(t) => {
                  setPartyName(t);
                  if (!selected || t.trim() !== selected.name) setPartyId(null);
                }}
                placeholder="e.g. Godrej India"
                placeholderTextColor={Theme.textMuted}
                style={[fullPageWizardStyles.wizardFieldInput, styles.searchInput]}
                autoCapitalize="words"
              />
              <Text style={styles.metaLine}>
                {isEditing
                  ? "Name is filled from this trip. Change it, or pick another below."
                  : "Type a name, or pick a saved row."}
              </Text>
            </View>
            {showPartySearch ? (
              <TextInput
                value={partySearch}
                onChangeText={setPartySearch}
                placeholder="Search"
                placeholderTextColor={Theme.textMuted}
                style={[fullPageWizardStyles.wizardFieldInput, styles.searchInput]}
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
              />
            ) : null}
            <View style={styles.surfaceCardTight}>
              <WizardEntityPicker
                title={isIndieBook ? "Your customers" : "Your parties"}
                totalCount={parties.length}
                items={partyItems}
                loading={loadingParties && parties.length === 0}
                selectedId={partyId}
                onSelect={selectParty}
                onAdd={canTagOfflineParty ? openAddParty : undefined}
                addLabel={isIndieBook ? "+ Add customer" : "+ Add party"}
                emptyMessage={
                  partySearch.trim()
                    ? "No match."
                    : isIndieBook
                      ? "No saved customers yet. Type a name above."
                      : "No saved parties yet. Type a name above."
                }
                listMaxHeight={partyListMaxHeight}
                columns={partyColumns}
                embedded
                footerHint={
                  selfTripsOnPage > 0
                    ? `${selfTripsOnPage} self-managed ${selfTripsOnPage === 1 ? "tip" : "tips"} already on this book`
                    : undefined
                }
              />
            </View>
          </StageBody>
        ) : null}

        {step === "yield" ? (
          <StageBody step="yield" fill>
            <LinearGradient
              colors={[Theme.driverEmeraldDark, Theme.driverEmerald]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.yieldHero}
            >
              <View style={styles.heroTopRow}>
                <View style={styles.heroBadge}>
                  <IndianRupee size={11} color="#ecfdf5" strokeWidth={2.4} />
                  <Text style={styles.heroBadgeText}>Yield billed</Text>
                </View>
                <Pressable onPress={() => setStep("party")} hitSlop={8}>
                  <Text style={styles.heroTripCount} numberOfLines={1}>
                    {effectivePartyName || partyNoun}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.heroAmountRow}>
                <Text style={styles.heroRupee}>₹</Text>
                <Text
                  style={styles.heroAmount}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {yieldAmount > 0 ? yieldAmount.toLocaleString("en-IN") : "0"}
                </Text>
              </View>
              <Text style={styles.heroSub}>
                Opens a receivable against this {partyNoun}
              </Text>
            </LinearGradient>
            <View style={styles.saleKeypadWrap}>
              <WizardNumericKeypadFlow
                compact
                fields={[
                  {
                    id: "yield",
                    label: "Yield",
                    rawValue: yieldRaw,
                    onRawValueChange: setYieldRaw,
                  },
                ]}
                partyPreview={{
                  name: effectivePartyName || "Party",
                  subtitle: selected?.phone?.trim() || "Self receivable",
                  entityType: "client",
                }}
                onPartyPress={() => setStep("party")}
                prefix="₹"
                showDecimal={false}
                hint="Receivable · not fleet pay"
              />
            </View>
          </StageBody>
        ) : null}

        {step === "route" ? (
          <StageBody step="route">
            {priorItems.length > 0 ? (
              <WizardPriorSelections items={priorItems} compact />
            ) : null}
            <View style={styles.journeyCard}>
              <Text style={styles.kicker}>Route</Text>
              <View style={styles.journeyRow}>
                <View style={styles.journeyCol}>
                  <Text style={styles.journeyKicker}>From</Text>
                  <LocationSearchField
                    label="Pickup"
                    placeholder="Search pickup"
                    value={pickup}
                    onChangeText={(v) => {
                      setPickup(v);
                      setPickupLat(null);
                      setPickupLon(null);
                    }}
                    onSelectPlace={(name, coords) => {
                      setPickup(name);
                      const { lat, lon } = coordsOrUnset(coords);
                      setPickupLat(lat);
                      setPickupLon(lon);
                    }}
                    leadingIcon={
                      <MapPin size={14} color={Theme.driverEmerald} strokeWidth={2} />
                    }
                    presentation="desktopShell"
                    compact
                  />
                </View>
                <Pressable
                  onPress={swapRoute}
                  style={styles.swapPill}
                  accessibilityRole="button"
                  accessibilityLabel="Swap pickup and drop"
                >
                  <ArrowUpDown size={13} color={Theme.driverEmerald} strokeWidth={2.4} />
                </Pressable>
                <View style={[styles.journeyCol, styles.journeyColEnd]}>
                  <Text style={[styles.journeyKicker, styles.journeyEnd]}>To</Text>
                  <LocationSearchField
                    label="Drop"
                    placeholder="Search drop"
                    value={drop}
                    onChangeText={(v) => {
                      setDrop(v);
                      setDropLat(null);
                      setDropLon(null);
                    }}
                    onSelectPlace={(name, coords) => {
                      setDrop(name);
                      const { lat, lon } = coordsOrUnset(coords);
                      setDropLat(lat);
                      setDropLon(lon);
                    }}
                    leadingIcon={
                      <Navigation size={14} color={Theme.driverEmerald} strokeWidth={2} />
                    }
                    presentation="desktopShell"
                    compact
                  />
                </View>
              </View>
            </View>

            <Pressable
              onPress={openTripDatePicker}
              style={styles.dateCard}
              accessibilityRole="button"
              accessibilityLabel="Choose trip date"
            >
              <View style={styles.dateBtnIcon}>
                <CalendarDays size={14} color={Theme.driverEmerald} strokeWidth={2.4} />
              </View>
              <View style={styles.dateBtnCopy}>
                <Text style={styles.kicker}>Trip date</Text>
                <Text style={styles.partyName}>{tripDateLabel}</Text>
                <Text style={styles.metaLine}>Linked to the memo bill</Text>
              </View>
              <Pencil size={12} color={Theme.textMuted} strokeWidth={2.4} />
            </Pressable>
            {Platform.OS === "web" && iosDateOpen ? (
              <View style={styles.webDateCard}>
                <DocumentDateCalendar
                  selectedIso={tripDateYmd}
                  maxDate={todayTripDateYmd()}
                  onSelect={(iso) => {
                    const ymd = normalizeTripDateYmd(iso);
                    if (ymd) setTripDateYmd(ymd);
                    setIosDateOpen(false);
                  }}
                />
              </View>
            ) : null}
            {Platform.OS === "ios" && iosDateOpen ? (
              <View style={styles.iosDateWrap}>
                <DateTimePicker
                  value={new Date(tripDateYmdToIso(tripDateYmd))}
                  mode="date"
                  display="inline"
                  maximumDate={new Date()}
                  onChange={(_event, date) => {
                    if (!date) return;
                    const ymd = normalizeTripDateYmd(date.toISOString());
                    if (ymd) setTripDateYmd(ymd);
                  }}
                />
                <Pressable
                  onPress={() => setIosDateOpen(false)}
                  style={styles.iosDateDone}
                  accessibilityRole="button"
                >
                  <Text style={styles.iosDateDoneText}>Done</Text>
                </Pressable>
              </View>
            ) : null}
          </StageBody>
        ) : null}

        {step === "review" ? (
          <StageBody step="review">
            <LinearGradient
              colors={[Theme.driverEmeraldDark, Theme.driverEmerald]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.stageHero}
            >
              <View style={styles.heroTopRow}>
                <View style={styles.heroBadge}>
                  <Sparkles size={11} color="#ecfdf5" strokeWidth={2.4} />
                  <Text style={styles.heroBadgeText}>
                    {isEditing ? "Confirm update" : "Confirm trip"}
                  </Text>
                </View>
                <Text style={styles.heroTripCount}>Off Assigned Trips</Text>
              </View>
              <View style={styles.heroAmountRow}>
                <Text style={styles.heroRupee}>₹</Text>
                <Text
                  style={styles.heroAmount}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {yieldAmount.toLocaleString("en-IN")}
                </Text>
              </View>
              <Text style={styles.heroSub}>
                {effectivePartyName || partyNoun} · receivable
              </Text>
            </LinearGradient>

            <Pressable
              onPress={() => setStep("party")}
              style={styles.partyRow}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${partyNoun}`}
            >
              <PartyAvatar
                name={effectivePartyName || "?"}
                entityType="client"
                initialsColorSeed={partyId || effectivePartyName || "customer"}
                size={32}
                shape="rounded"
              />
              <View style={styles.partyMid}>
                <Text style={styles.partyName} numberOfLines={1}>
                  {effectivePartyName || "—"}
                </Text>
                <Text style={styles.metaLine} numberOfLines={1}>
                  {selected?.phone?.trim() ||
                    (isIndieBook ? "Indie receivables" : "DCO Self book")}
                </Text>
              </View>
              <Pencil size={12} color={Theme.driverEmerald} strokeWidth={2.3} />
            </Pressable>

            <Pressable
              onPress={() => setStep("route")}
              style={styles.journeyCard}
              accessibilityRole="button"
              accessibilityLabel="Edit route"
            >
              <Text style={styles.kicker}>Route</Text>
              <View style={styles.previewJourney}>
                <View style={styles.journeyCol}>
                  <Text style={styles.journeyKicker}>From</Text>
                  <Text style={styles.routePlace} numberOfLines={2}>
                    {pickup.trim() || "—"}
                  </Text>
                </View>
                <View style={styles.routeArrow}>
                  <View style={styles.routeRail} />
                  <ArrowRight size={14} color={Theme.driverEmerald} strokeWidth={2.4} />
                  <View style={styles.routeRail} />
                </View>
                <View style={[styles.journeyCol, styles.journeyColEnd]}>
                  <Text style={[styles.journeyKicker, styles.journeyEnd]}>To</Text>
                  <Text style={[styles.routePlace, styles.journeyEnd]} numberOfLines={2}>
                    {drop.trim() || "—"}
                  </Text>
                </View>
              </View>
              <View style={styles.datePreview}>
                <CalendarDays size={12} color={Theme.driverEmerald} strokeWidth={2.4} />
                <Text style={styles.metaLine}>{tripDateLabel}</Text>
                <Text style={styles.editLink}>Change</Text>
              </View>
            </Pressable>

            <View style={styles.footnoteRow}>
              <CheckCircle2 size={13} color={Theme.driverEmerald} strokeWidth={2.4} />
              <Text style={styles.footnote}>
                Memo stays linked to {partyNoun}, yield, route, and this date.
              </Text>
            </View>
          </StageBody>
        ) : null}
      </FullPageWizardShell>
    </Modal>
  );
}

const styles = StyleSheet.create({
  stage: {
    width: "100%",
    gap: 10,
  },
  stageFill: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    gap: 10,
  },
  stageHero: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 6,
    overflow: "hidden",
  },
  yieldHero: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 4,
    overflow: "hidden",
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heroBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  heroBadgeText: {
    ...FinanceTxnTypography.chatFilterPill,
    color: "rgba(236,253,245,0.95)",
  },
  heroTripCount: {
    ...FinanceTxnTypography.dateLine,
    color: "rgba(167,243,208,0.9)",
  },
  heroTitle: {
    fontSize: 13,
    fontWeight: "600",
    fontStyle: "italic",
    color: "#ffffff",
    letterSpacing: -0.2,
  },
  heroSub: {
    ...FinanceTxnTypography.dateLine,
    color: "rgba(167,243,208,0.88)",
  },
  heroAmountRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 2,
  },
  heroRupee: {
    fontSize: 16,
    fontWeight: "600",
    fontStyle: "italic",
    color: "rgba(255,255,255,0.88)",
    marginTop: 2,
  },
  heroAmount: {
    fontSize: 28,
    fontWeight: "600",
    fontStyle: "italic",
    letterSpacing: -0.6,
    color: "#ffffff",
    lineHeight: 32,
    flexShrink: 1,
  },
  surfaceCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  surfaceCardTight: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    overflow: "hidden",
  },
  kicker: {
    ...FinanceTxnTypography.fieldLabel,
  },
  metaLine: {
    ...FinanceTxnTypography.dateLine,
  },
  searchInput: {
    minHeight: 38,
    paddingVertical: 6,
    fontSize: 13,
  },
  saleKeypadWrap: {
    flex: 1,
    minHeight: 0,
    width: "100%",
  },
  journeyCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  journeyRow: {
    gap: 8,
  },
  journeyCol: {
    minWidth: 0,
    gap: 4,
  },
  journeyColEnd: {
    alignItems: "stretch",
  },
  journeyKicker: {
    ...FinanceTxnTypography.fieldLabel,
  },
  journeyEnd: {
    textAlign: "right",
  },
  swapPill: {
    alignSelf: "center",
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.driverEmeraldMuted,
  },
  dateCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: Theme.cardWhite,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    minHeight: 52,
  },
  dateBtnIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.driverEmeraldMuted,
  },
  dateBtnCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  webDateCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  iosDateWrap: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: Theme.cardWhite,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  iosDateDone: {
    alignSelf: "flex-end",
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  iosDateDoneText: {
    ...FinanceTxnTypography.partyTitle,
    color: Theme.driverEmerald,
  },
  partyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
  },
  partyMid: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  partyName: {
    ...FinanceTxnTypography.partyTitle,
  },
  previewJourney: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  routePlace: {
    ...FinanceTxnTypography.partyTitle,
    textTransform: "none",
  },
  routeArrow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
    paddingTop: 8,
  },
  routeRail: {
    width: 10,
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.borderLight,
  },
  datePreview: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.borderLight,
  },
  editLink: {
    marginLeft: "auto",
    ...FinanceTxnTypography.tripId,
    color: Theme.driverEmerald,
  },
  footnoteRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 4,
  },
  footnote: {
    flex: 1,
    minWidth: 0,
    ...FinanceTxnTypography.dateLine,
    textTransform: "none",
    letterSpacing: 0.2,
  },
});
