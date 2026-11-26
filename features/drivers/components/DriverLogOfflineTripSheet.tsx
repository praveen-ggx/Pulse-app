/**
 * Full-page wizard: payment-only offline accounting tip.
 * DCO Self or independent DRIVER indie book — Party → Yield → Route.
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
import {
  createDriverOfflinePaymentTrip,
  type OfflinePaymentTripBook,
} from "@/features/drivers/services/driverOfflinePaymentTrip.service";
import {
  isSelfAccountingTrip,
  parseDcoPartyTagFromNotes,
} from "@/features/drivers/utils/dcoTripPartyTag.util";
import { listTagPartyChoices } from "@/features/drivers/utils/driverSelectableParties.util";
import { LocationSearchField } from "@/features/trips/components/add-trip/LocationSearchField";
import type { TripRow } from "@/features/trips/services/trips.service";
import { showAppAlert } from "@/lib/appAlert";
import { coordsOrUnset } from "@/lib/maps/placeSearch.util";
import { useDriverOperatingModeQuery } from "@/lib/queries/useDriverOperatingModeQuery";
import { ROUTES } from "@/lib/routes";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { ArrowUpDown, MapPin, Navigation } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";

type WizardStep = "party" | "yield" | "route";

type PartyChoice = { id: string; name: string; phone?: string | null };

type PartyTripCounts = { total: number; self: number };

type Props = {
  visible: boolean;
  onClose: () => void;
  onCreated: (result: { tripId: string }) => void;
  book: OfflinePaymentTripBook;
  driverId?: string | null;
  organizationId?: string | null;
  /** Driver trips — used for per-party trip / Self counts on the picker. */
  trips?: readonly TripRow[];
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
];

export function DriverLogOfflineTripSheet({
  visible,
  onClose,
  onCreated,
  book,
  driverId,
  organizationId,
  trips = [],
}: Props) {
  const { profile } = useAuth();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const isWide = width >= Layout.wizardDesktopGridMinWidth;
  const { canTagOfflineParty } = useDriverOperatingModeQuery(profile?.uid ?? null);
  const isIndieBook = book === "driver_indie";
  const partyNoun = isIndieBook ? "customer" : "party";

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
    setSubmitting(false);
  }, []);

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
      const rows = await listTagPartyChoices(profile?.uid, book);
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
    void loadParties();
  }, [visible, reset, loadParties]);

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
  const canSubmitRoute =
    pickup.trim().length > 0 && drop.trim().length > 0 && !submitting;

  const goBack = useCallback(() => {
    if (step === "party") {
      onClose();
      return;
    }
    if (step === "yield") setStep("party");
    else setStep("yield");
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
    }
  }, [canContinueParty, canContinueYield, step]);

  const handleSubmit = useCallback(async () => {
    if (!canSubmitRoute || !profile?.uid || !canContinueParty || !canContinueYield) return;
    setSubmitting(true);
    try {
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
        book,
        driverId,
        organizationId,
      });
      if (result.error && !result.tripId) {
        showAppAlert("Could not add trip", result.error.message);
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
          "Trip saved offline",
          "Receivable will sync when you are back online.",
        );
      }
      onClose();
    } catch (e) {
      showAppAlert(
        "Could not add trip",
        e instanceof Error ? e.message : "Something went wrong.",
      );
    } finally {
      setSubmitting(false);
    }
  }, [
    book,
    canContinueParty,
    canContinueYield,
    canSubmitRoute,
    driverId,
    drop,
    dropLat,
    dropLon,
    effectivePartyName,
    onClose,
    onCreated,
    organizationId,
    partyId,
    pickup,
    pickupLat,
    pickupLon,
    profile?.uid,
    selected,
    yieldAmount,
  ]);

  const stepIndex = step === "party" ? 1 : step === "yield" ? 2 : 3;
  const stepTitle =
    step === "party"
      ? isIndieBook
        ? "Tag customer"
        : "Tag party"
      : step === "yield"
        ? "Yield"
        : "Route";
  const stepSubtitle =
    step === "party"
      ? isIndieBook
        ? "Bill this offline tip to a customer on your receivables book."
        : "Bill this offline tip to a Self party."
      : step === "yield"
        ? `Amount billed to this ${partyNoun}.`
        : "Pickup and drop — payment only (not a tracked trip).";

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
    if (step === "route" && yieldAmount > 0) {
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
    ) : (
      <FullPageWizardFooter
        secondaryLabel="Back"
        onSecondaryPress={goBack}
        primaryLabel={
          submitting
            ? "Adding…"
            : `Add trip · ₹${yieldAmount.toLocaleString("en-IN")}`
        }
        onPrimaryPress={() => void handleSubmit()}
        primaryDisabled={!canSubmitRoute}
        loading={submitting}
        primaryTone="ink"
        hint={
          !canSubmitRoute && !submitting ? "Add pickup and drop" : null
        }
      />
    );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={goBack}
    >
      <FullPageWizardShell
        title={stepTitle}
        subtitle={stepSubtitle}
        stepIndex={stepIndex}
        stepTotal={3}
        onBack={goBack}
        backLabel={step === "party" ? "Close" : "Back"}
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
            {pickup.trim() && drop.trim() ? (
              <View style={styles.previewRow}>
                <Text style={styles.previewText} numberOfLines={2}>
                  {effectivePartyName} · ₹{yieldAmount.toLocaleString("en-IN")}
                  {"\n"}
                  {pickup.trim()} → {drop.trim()}
                </Text>
              </View>
            ) : null}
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
  },
  previewText: {
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
    color: Theme.textSecondary,
  },
});
