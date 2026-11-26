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
import Theme from "@/constants/Theme";
import Layout from "@/constants/Layout";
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
  MapPin,
  Navigation,
  Pencil,
  Sparkles,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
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

function partyInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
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
  const { width, height } = useWindowDimensions();
  const isWide = width >= Layout.wizardDesktopGridMinWidth;
  const { canTagOfflineParty } = useDriverOperatingModeQuery(profile?.uid ?? null);
  const isIndieBook = book === "driver_indie";
  const partyNoun = isIndieBook ? "customer" : "party";
  const isEditing = Boolean(editTrip?.id);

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

  /** Dense commercial grid — fits the page without a tall empty scroll. */
  const partyListMaxHeight = Math.max(
    220,
    Math.min(360, Math.round(height * (isWide ? 0.36 : 0.38))),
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
    setIosDateOpen(true);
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
    if (!visible) return;
    reset();
    if (editTrip?.id) applyEditTrip(editTrip);
    void loadParties();
    // Prefer editTrip.id so a parent refresh of the same tip does not wipe in-progress edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed by id
  }, [visible, reset, loadParties, editTrip?.id, applyEditTrip]);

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
      if (isEditing && editTrip?.id) {
        const updated = await updateDriverSelfAccountingTrip({
          tripId: editTrip.id,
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
        if (updated.linkedMemoSynced || hasMemoBill(editTrip.notes)) {
          showAppAlert(
            "Tip & memo linked",
            `Party, yield, route, and trip date (${formatMemoDate(tripDateYmdToIso(tripDateYmd))}) updated on the memo bill too.`,
          );
        }
        onUpdated?.({ tripId: editTrip.id });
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
    editTrip?.id,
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
              ? "Saving…"
              : "Logging…"
            : isEditing
              ? `Save · ₹${yieldAmount.toLocaleString("en-IN")}`
              : `Confirm & log · ₹${yieldAmount.toLocaleString("en-IN")}`
        }
        onPrimaryPress={() => void handleSubmit()}
        primaryDisabled={!canConfirm}
        loading={submitting}
        primaryTone="ink"
        hint={
          !canConfirm && !submitting
            ? "Finish party, yield, and route first"
            : "Payment-only · stays off Trips count"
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
          <View style={styles.stepStack}>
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
            <WizardEntityPicker
              title={isIndieBook ? "Your customers" : "Your parties"}
              totalCount={parties.length}
              items={partyItems}
              loading={loadingParties}
              selectedId={partyId}
              onSelect={selectParty}
              onAdd={canTagOfflineParty ? openAddParty : undefined}
              addLabel={isIndieBook ? "+ Add customer" : "+ Add party"}
              emptyMessage={
                partySearch.trim()
                  ? "No match."
                  : isIndieBook
                    ? "No customers yet. Add one to continue."
                    : "No parties yet. Add one to continue."
              }
              listMaxHeight={partyListMaxHeight}
              columns={isWide ? WIZARD_PARTY_GRID_COLUMNS_DESKTOP : WIZARD_PARTY_GRID_COLUMNS}
              embedded
              footerHint={
                selfTripsOnPage > 0
                  ? `+${selfTripsOnPage} offline accounting tip${selfTripsOnPage === 1 ? "" : "s"} — not in Trips count`
                  : "Trips = operational. +N self = offline accounting tips only."
              }
            />
            {!partyId ? (
              <View style={styles.typePartyBlock}>
                <Text style={styles.typePartyLabel}>
                  {isIndieBook ? "New customer name" : "New party name"}
                </Text>
                <TextInput
                  value={partyName}
                  onChangeText={(t) => {
                    setPartyName(t);
                    setPartyId(null);
                  }}
                  placeholder="e.g. Godrej India"
                  placeholderTextColor={Theme.textMuted}
                  style={[fullPageWizardStyles.wizardFieldInput, styles.searchInput]}
                  autoCapitalize="words"
                />
              </View>
            ) : null}
          </View>
        ) : null}

        {step === "yield" ? (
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
              hint="Opens receivable against this party"
            />
          </View>
        ) : null}

        {step === "route" ? (
          <View style={styles.stepStack}>
            {priorItems.length > 0 ? (
              <WizardPriorSelections items={priorItems} compact />
            ) : null}
            <View style={styles.routeStack}>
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
                  <MapPin size={15} color={Theme.textRouteCard} strokeWidth={2} />
                }
                presentation="desktopShell"
                compact
              />
              <View style={styles.swapRow}>
                <Pressable
                  onPress={swapRoute}
                  style={styles.swapBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Swap pickup and drop"
                >
                  <ArrowUpDown size={13} color={Theme.textRouteCard} strokeWidth={2.4} />
                </Pressable>
              </View>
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
                  <Navigation size={15} color={Theme.textRouteCard} strokeWidth={2} />
                }
                presentation="desktopShell"
                compact
              />
            </View>

            <Pressable
              onPress={openTripDatePicker}
              style={styles.dateBtn}
              accessibilityRole="button"
              accessibilityLabel="Choose trip date"
            >
              <View style={styles.dateBtnIcon}>
                <CalendarDays size={15} color={Theme.driverEmerald} strokeWidth={2.4} />
              </View>
              <View style={styles.dateBtnCopy}>
                <Text style={styles.dateBtnLabel}>Trip date</Text>
                <Text style={styles.dateBtnValue}>{tripDateLabel}</Text>
                <Text style={styles.dateBtnHint}>
                  Used on the memo bill · linked to this tip
                </Text>
              </View>
              <Pencil size={13} color={Theme.textMuted} strokeWidth={2.4} />
            </Pressable>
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

            {pickup.trim() && drop.trim() ? (
              <Pressable
                onPress={() => setStep("review")}
                style={styles.previewRow}
                accessibilityRole="button"
                accessibilityLabel="Open confirm preview"
              >
                <Text style={styles.previewText} numberOfLines={3}>
                  {effectivePartyName} · ₹{yieldAmount.toLocaleString("en-IN")}
                  {"\n"}
                  {pickup.trim()} → {drop.trim()}
                  {"\n"}
                  {tripDateLabel}
                </Text>
                <View style={styles.previewCta}>
                  <Text style={styles.previewCtaText}>Preview</Text>
                  <ArrowRight size={12} color={Theme.driverEmerald} strokeWidth={2.6} />
                </View>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {step === "review" ? (
          <View style={styles.reviewStack}>
            <View style={styles.reviewHero}>
              <View style={styles.reviewHeroGlow} />
              <View style={styles.reviewBadgeRow}>
                <View style={styles.reviewBadge}>
                  <Sparkles size={12} color={Theme.driverEmerald} strokeWidth={2.4} />
                  <Text style={styles.reviewBadgeText}>
                    {isEditing
                      ? isIndieBook
                        ? "Edit Self-Managed trip"
                        : "Edit Self tip"
                      : isIndieBook
                        ? "Self-Managed"
                        : "Self tip · payment only"}
                  </Text>
                </View>
                <Text style={styles.reviewBadgeMuted}>Not in Assigned Trips</Text>
              </View>

              <View style={styles.reviewPartyRow}>
                <View style={styles.reviewAvatar}>
                  <Text style={styles.reviewAvatarText}>
                    {partyInitials(effectivePartyName || "?")}
                  </Text>
                </View>
                <View style={styles.reviewPartyMeta}>
                  <Text style={styles.reviewPartyLabel}>
                    {isIndieBook ? "Tagged customer" : "Tagged party"}
                  </Text>
                  <Text style={styles.reviewPartyName} numberOfLines={2}>
                    {effectivePartyName || "—"}
                  </Text>
                  <Text style={styles.reviewPartySub} numberOfLines={1}>
                    {selected?.phone?.trim() ||
                      (isIndieBook ? "Indie receivables book" : "DCO Self book")}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setStep("party")}
                  style={styles.reviewEditChip}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${partyNoun}`}
                >
                  <Pencil size={12} color={Theme.textSecondary} strokeWidth={2.4} />
                </Pressable>
              </View>

              <View style={styles.reviewYieldCard}>
                <Text style={styles.reviewYieldLabel}>Yield billed</Text>
                <Text style={styles.reviewYieldValue}>
                  ₹{yieldAmount.toLocaleString("en-IN")}
                </Text>
                <Pressable
                  onPress={() => setStep("yield")}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Edit yield"
                >
                  <Text style={styles.reviewEditLink}>Adjust yield</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.reviewRouteCard}>
              <Text style={styles.reviewRouteTitle}>Route snapshot</Text>
              <View style={styles.reviewRouteLine}>
                <View style={[styles.reviewDot, styles.reviewDotPickup]} />
                <View style={styles.reviewRouteCopy}>
                  <Text style={styles.reviewRouteKind}>Pickup</Text>
                  <Text style={styles.reviewRoutePlace} numberOfLines={2}>
                    {pickup.trim() || "—"}
                  </Text>
                </View>
              </View>
              <View style={styles.reviewRouteConnector} />
              <View style={styles.reviewRouteLine}>
                <View style={[styles.reviewDot, styles.reviewDotDrop]} />
                <View style={styles.reviewRouteCopy}>
                  <Text style={styles.reviewRouteKind}>Drop</Text>
                  <Text style={styles.reviewRoutePlace} numberOfLines={2}>
                    {drop.trim() || "—"}
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={() => setStep("route")}
                style={styles.reviewDateRow}
                accessibilityRole="button"
                accessibilityLabel="Edit trip date"
              >
                <CalendarDays size={13} color={Theme.driverEmerald} strokeWidth={2.4} />
                <Text style={styles.reviewDateText}>Trip date · {tripDateLabel}</Text>
                <Text style={styles.reviewEditLink}>Change</Text>
              </Pressable>
              <Pressable
                onPress={() => setStep("route")}
                style={styles.reviewRouteEdit}
                accessibilityRole="button"
                accessibilityLabel="Edit route"
              >
                <MapPin size={12} color={Theme.driverEmerald} strokeWidth={2.4} />
                <Text style={styles.reviewEditLink}>Edit route</Text>
              </Pressable>
            </View>

            <View style={styles.reviewFootnote}>
              <CheckCircle2 size={14} color={Theme.driverEmerald} strokeWidth={2.4} />
              <Text style={styles.reviewFootnoteText}>
                Opens a receivable against this {partyNoun}. Memo bill stays linked to
                party, yield, route, and this trip date.
              </Text>
            </View>
          </View>
        ) : null}
      </FullPageWizardShell>
    </Modal>
  );
}

const styles = StyleSheet.create({
  stepStack: {
    width: "100%",
    gap: 10,
  },
  searchInput: {
    minHeight: 40,
    paddingVertical: 8,
    fontSize: 14,
  },
  typePartyBlock: {
    gap: 6,
  },
  typePartyLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: Theme.textMuted,
  },
  /** Same fill contract as Attribution / Create Trip sale step. */
  saleKeypadWrap: {
    flex: 1,
    minHeight: 0,
    width: "100%",
  },
  routeStack: {
    width: "100%",
    gap: 8,
  },
  dateBtn: {
    marginTop: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Theme.surfaceLight,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    minHeight: 56,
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
  dateBtnLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.3,
    textTransform: "uppercase",
    color: Theme.textMuted,
  },
  dateBtnValue: {
    fontSize: 15,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
  },
  dateBtnHint: {
    fontSize: 11,
    color: Theme.textMuted,
    marginTop: 1,
  },
  iosDateWrap: {
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: Theme.surfaceLight,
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
    fontSize: 14,
    fontWeight: "700",
    color: Theme.driverEmerald,
  },
  reviewDateRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.borderLight,
  },
  reviewDateText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
  },
  swapRow: {
    alignItems: "center",
    height: 28,
    justifyContent: "center",
  },
  swapBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.surfaceLight,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  previewRow: {
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: Theme.surfaceLight,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  previewText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
    color: Theme.textSecondary,
  },
  previewCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  previewCtaText: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.driverEmerald,
  },
  reviewStack: {
    width: "100%",
    gap: 12,
  },
  reviewHero: {
    borderRadius: 16,
    padding: 16,
    backgroundColor: Theme.accentBrownWash,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.accentBrownBorder,
    overflow: "hidden",
    gap: 14,
  },
  reviewHeroGlow: {
    position: "absolute",
    top: -40,
    right: -20,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: Theme.accentGoldMuted,
  },
  reviewBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  reviewBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.accentBrownBorder,
  },
  reviewBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.accentBrownDeep,
  },
  reviewBadgeMuted: {
    fontSize: 10,
    fontWeight: "600",
    color: Theme.textMuted,
  },
  reviewPartyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  reviewAvatar: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.driverEmerald,
  },
  reviewAvatarText: {
    fontSize: 15,
    fontWeight: "800",
    color: Theme.buttonDarkText,
    letterSpacing: 0.4,
  },
  reviewPartyMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  reviewPartyLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: Theme.textMuted,
  },
  reviewPartyName: {
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.3,
    color: Theme.textPrimary,
  },
  reviewPartySub: {
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textSecondary,
  },
  reviewEditChip: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.8)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  reviewYieldCard: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "rgba(255,255,255,0.78)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    gap: 2,
  },
  reviewYieldLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.35,
    textTransform: "uppercase",
    color: Theme.textMuted,
  },
  reviewYieldValue: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.6,
    color: Theme.negative,
  },
  reviewEditLink: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: "700",
    color: Theme.driverEmerald,
  },
  reviewRouteCard: {
    borderRadius: 14,
    padding: 14,
    backgroundColor: Theme.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    gap: 8,
  },
  reviewRouteTitle: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.35,
    textTransform: "uppercase",
    color: Theme.textMuted,
    marginBottom: 2,
  },
  reviewRouteLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  reviewDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 4,
  },
  reviewDotPickup: {
    backgroundColor: Theme.driverEmerald,
  },
  reviewDotDrop: {
    backgroundColor: Theme.accentBrown,
  },
  reviewRouteCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  reviewRouteKind: {
    fontSize: 10,
    fontWeight: "700",
    color: Theme.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  reviewRoutePlace: {
    fontSize: 14,
    fontWeight: "600",
    color: Theme.textPrimary,
    lineHeight: 19,
  },
  reviewRouteConnector: {
    marginLeft: 4,
    width: 2,
    height: 12,
    borderRadius: 1,
    backgroundColor: Theme.borderLight,
  },
  reviewRouteEdit: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  reviewFootnote: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 4,
  },
  reviewFootnoteText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
    color: Theme.textSecondary,
  },
});
