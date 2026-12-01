/**
 * DCO Self — tag this offline trip to a saved shipper or middleman.
 * Tagging is what rolls the trip into that party's AR. Collect is a
 * separate step and uses the tagged party.
 */
import { PartyAvatar } from "@/components/PartyAvatar";
import {
  EMPTY_DRIVER_PARTY_AVATAR,
  type DriverPartyAvatarFields,
} from "@/features/drivers/utils/driverPartyAvatar.util";
import { FinanceTxnTypography } from "@/constants/FinanceTxnTypography";
import Theme from "@/constants/Theme";
import { listTagPartyChoices } from "@/features/drivers/utils/driverSelectableParties.util";
import { useAuth } from "@/contexts/AuthContext";
import { rememberDriverOfflineParty } from "@/features/drivers/offline/driverOfflineParty";
import {
  markTripAsFleetTrip,
  tagTripWithDcoClient,
} from "@/features/drivers/services/driverTripClient.service";
import {
  getMyActiveFleet,
  type DriverActiveFleet,
} from "@/features/drivers/utils/driverActiveFleet.util";
import { type DriverCaptureLane } from "@/features/drivers/utils/driverCapturePayment.util";
import {
  parseDcoPartyTagFromNotes,
} from "@/features/drivers/utils/dcoTripPartyTag.util";
import {
  isTripTaggedToParty,
  offlineTripEnteredBilled,
  tripReceivablePartyName,
} from "@/features/drivers/utils/driverPartyReceivables.util";
import {
  partyMatchesAssigner,
  sortTagPartyOptions,
  tagPartyListDetail,
} from "@/features/drivers/utils/driverPartyTagRecommend.util";
import {
  DriverTagPartyDialogs,
  TagPartyStepPlan,
} from "@/features/drivers/components/DriverTagPartyDialogs";
import { showAppAlert } from "@/lib/appAlert";
import { queryKeys } from "@/lib/queryKeys";
import { useDriverOperatingModeQuery } from "@/lib/queries/useDriverOperatingModeQuery";
import { ROUTES } from "@/lib/routes";
import type { TripRow } from "@/features/trips/services/trips.service";
import { useQueryClient } from "@tanstack/react-query";
import { type Href, useRouter } from "expo-router";
import { Plus } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function knownPartyOptions(
  rows: Array<{ id: string; name: string; phone?: string | null }>,
  taggedPartyId: string,
  assigner: string,
  recommendFleet: boolean,
): PartyOption[] {
  const seen = new Set<string>();
  const named = new Set<string>();
  const mapped: PartyOption[] = [];
  for (const party of rows) {
    const name = party.name.trim();
    const key = name.toLowerCase();
    if (!party.id || seen.has(party.id) || named.has(key)) continue;
    seen.add(party.id);
    named.add(key);
    mapped.push({
      id: party.id,
      name,
      phone: party.phone ?? null,
      linkedToTrip: !!taggedPartyId && party.id === taggedPartyId,
      matchesAssigner: partyMatchesAssigner(name, assigner),
      avatar: EMPTY_DRIVER_PARTY_AVATAR,
    });
  }
  return sortTagPartyOptions(mapped, recommendFleet);
}

function samePartyOptions(prev: PartyOption[], next: PartyOption[]): boolean {
  if (prev.length !== next.length) return false;
  return prev.every(
    (row, index) =>
      row.id === next[index]?.id &&
      row.name === next[index]?.name &&
      row.phone === next[index]?.phone &&
      row.linkedToTrip === next[index]?.linkedToTrip,
  );
}

type PartyOption = {
  id: string;
  name: string;
  phone?: string | null;
  contactPerson?: string | null;
  linkedOrganizationId?: string | null;
  linkedToTrip?: boolean;
  matchesAssigner?: boolean;
  avatar: DriverPartyAvatarFields;
};

type Props = {
  visible: boolean;
  trip: TripRow;
  due: number;
  lane?: DriverCaptureLane;
  assignerName?: string | null;
  /**
   * `editBilled` — skip the party list and open amount entry for the
   * already-tagged bill-to party (Yield tap on history cards).
   */
  startAt?: "pick" | "editBilled";
  onClose: () => void;
  onTagged?: (party: { id: string; name: string }) => void;
};

export function DriverCollectFromSheet({
  visible,
  trip,
  due: _due,
  lane: _lane,
  assignerName,
  startAt = "pick",
  onClose,
  onTagged,
}: Props) {
  const router = useRouter();
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { canTagOfflineParty, isDco } = useDriverOperatingModeQuery();
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [parties, setParties] = useState<PartyOption[]>([]);
  const [pendingParty, setPendingParty] = useState<PartyOption | null>(null);
  const [receivableParty, setReceivableParty] = useState<PartyOption | null>(null);
  const [receivableAmount, setReceivableAmount] = useState("");
  const [billedForTag, setBilledForTag] = useState<number | null>(null);
  const [successParty, setSuccessParty] = useState<{ id: string; name: string } | null>(null);
  const [activeFleet, setActiveFleet] = useState<DriverActiveFleet | null>(null);
  const editingYield = startAt === "editBilled";

  const fleetAssignerName = useMemo(() => {
    return (
      String(assignerName ?? "").trim() ||
      String(trip.organization_name ?? "").trim() ||
      ""
    );
  }, [assignerName, trip.organization_name]);

  const currentName = useMemo(() => {
    if (fleetAssignerName) return fleetAssignerName;
    if (isTripTaggedToParty(trip)) {
      const tagged = tripReceivablePartyName(trip);
      if (tagged && tagged !== "Untagged") return tagged;
    }
    return "Shipper";
  }, [fleetAssignerName, trip]);

  const taggedPartyId = useMemo(() => {
    const fromClient = String(trip.client_id ?? "").trim();
    if (fromClient) return fromClient;
    return parseDcoPartyTagFromNotes(trip.notes)?.id ?? "";
  }, [trip.client_id, trip.notes]);

  const loadParties = useCallback(async () => {
    const assigner = fleetAssignerName || currentName;
    const [local, fleet] = await Promise.all([
      listTagPartyChoices(profile?.uid).catch(() => []),
      // DCOs never work under a fleet; only employee drivers get the fleet option.
      isDco ? Promise.resolve(null) : getMyActiveFleet(profile?.uid).catch(() => null),
    ]);
    setActiveFleet(fleet);
    const nextParties = knownPartyOptions(local, taggedPartyId, assigner, !isDco);
    setParties((prev) => (samePartyOptions(prev, nextParties) ? prev : nextParties));
    setLoading(false);
  }, [currentName, fleetAssignerName, isDco, profile?.uid, taggedPartyId]);

  const loadPartiesRef = useRef(loadParties);
  loadPartiesRef.current = loadParties;

  // Offline flow: never pre-fill a calculated amount — only what the driver typed before.
  const currentBilled = useMemo(() => offlineTripEnteredBilled(trip), [trip]);
  const confirmingRef = useRef(false);

  const resetFlow = useCallback(() => {
    setPendingParty(null);
    setReceivableParty(null);
    setReceivableAmount("");
    setBilledForTag(null);
    setSuccessParty(null);
    setBusyId(null);
    confirmingRef.current = false;
  }, []);

  useEffect(() => {
    if (!visible) {
      resetFlow();
      return;
    }
    void loadPartiesRef.current();
  }, [visible, trip.id, resetFlow]);

  // Yield tap: jump straight into amount entry for the tagged bill-to party.
  // Bill-to / Untagged always uses startAt "pick" and must not enter this path.
  useEffect(() => {
    if (!visible || !editingYield) return;
    if (!isTripTaggedToParty(trip)) return;
    const name =
      tripReceivablePartyName(trip).trim() ||
      String(trip.client_name ?? "").trim();
    const id =
      taggedPartyId ||
      parseDcoPartyTagFromNotes(trip.notes)?.id ||
      String(trip.client_id ?? "").trim() ||
      "tagged";
    if (!name || name === "Untagged") return;
    setBilledForTag(null);
    setPendingParty(null);
    setSuccessParty(null);
    setReceivableParty({
      id,
      name,
      linkedToTrip: true,
      avatar: EMPTY_DRIVER_PARTY_AVATAR,
    });
    // Prefill the filed yield so the driver confirms the same value or edits it.
    setReceivableAmount(currentBilled > 0 ? String(currentBilled) : "");
  }, [
    visible,
    editingYield,
    trip,
    taggedPartyId,
    currentBilled,
  ]);

  const beginAmountForParty = useCallback(
    (party: PartyOption) => {
      if (!party.id) return;
      setBilledForTag(null);
      setPendingParty(null);
      setSuccessParty(null);
      setReceivableParty(party);
      // If yield was set earlier, show that amount in the tag flow.
      setReceivableAmount(currentBilled > 0 ? String(currentBilled) : "");
    },
    [currentBilled],
  );

  const handlePick = useCallback(
    (party: PartyOption) => {
      if (busyId) return;
      beginAmountForParty(party);
    },
    [beginAmountForParty, busyId],
  );

  const handleConfirmTag = useCallback(async () => {
    if (!pendingParty?.id || busyId || confirmingRef.current) return;
    confirmingRef.current = true;
    setBusyId(pendingParty.id);
    const billed =
      billedForTag != null && billedForTag > 0
        ? billedForTag
        : currentBilled > 0
          ? currentBilled
          : undefined;
    try {
      const { error } = await tagTripWithDcoClient(
        trip.id,
        {
          id: pendingParty.id,
          name: pendingParty.name,
        },
        billed != null ? { billed } : undefined,
      );
      if (error) {
        showAppAlert("Could not tag party", error.message);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["q", "trips"] });
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(trip.id) });
      setSuccessParty({ id: pendingParty.id, name: pendingParty.name });
      setPendingParty(null);
      setReceivableParty(null);
      setBilledForTag(billed ?? null);
    } finally {
      confirmingRef.current = false;
      setBusyId(null);
    }
  }, [billedForTag, busyId, currentBilled, pendingParty, queryClient, trip.id]);

  const handleSuccessOk = useCallback(() => {
    const tagged = successParty;
    setSuccessParty(null);
    if (tagged) onTagged?.(tagged);
    onClose();
  }, [onClose, onTagged, successParty]);

  const openAddParty = useCallback(() => {
    onClose();
    router.push(
      ROUTES.driverAddClient({
        tripId: trip.id,
      }) as Href,
    );
  }, [onClose, router, trip.id]);

  const handleTagAssigner = useCallback(async () => {
    if (!fleetAssignerName || busyId) return;
    // Same path as picking a party: amount (prefilled yield) → confirm → tag.
    setBusyId("assigner");
    try {
      const key = fleetAssignerName.trim().toLowerCase();
      const saved = parties.find((row) => row.name.trim().toLowerCase() === key);
      const party: PartyOption = saved
        ? {
            id: saved.id,
            name: saved.name,
            phone: saved.phone,
            linkedToTrip: saved.linkedToTrip,
            matchesAssigner: true,
            avatar: saved.avatar,
          }
        : {
            ...(await rememberDriverOfflineParty({ name: fleetAssignerName })),
            linkedToTrip: false,
            matchesAssigner: true,
            avatar: EMPTY_DRIVER_PARTY_AVATAR,
          };
      setBusyId(null);
      beginAmountForParty(party);
    } catch (err) {
      setBusyId(null);
      showAppAlert(
        "Could not tag party",
        err instanceof Error ? err.message : "Try again.",
      );
    }
  }, [beginAmountForParty, busyId, fleetAssignerName, parties]);

  /** Fleet-connected driver only: this trip is my own fleet's work. */
  const handleMarkMyFleet = useCallback(async () => {
    if (!activeFleet || busyId || confirmingRef.current) return;
    confirmingRef.current = true;
    setBusyId("fleet");
    try {
      const { error } = await markTripAsFleetTrip(trip.id, {
        name: activeFleet.name,
        fleetOrgId: activeFleet.orgId,
      });
      if (error) {
        showAppAlert("Could not mark fleet trip", error.message);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["q", "trips"] });
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(trip.id) });
      setSuccessParty({ id: `fleet:${activeFleet.name}`, name: activeFleet.name });
    } finally {
      confirmingRef.current = false;
      setBusyId(null);
    }
  }, [activeFleet, busyId, queryClient, trip.id]);

  const flowOpen = !!(pendingParty || receivableParty || successParty);
  // Yield edit: amount/confirm overlays only — hide the party picker sheet.
  const showPartyPicker = visible && !editingYield;
  if (!visible && !flowOpen) return null;

  return (
    <>
    <Modal
      visible={showPartyPicker && !flowOpen}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <View style={styles.handleWrap}>
            <View style={styles.handle} />
          </View>
          <TagPartyStepPlan current={1} labels={["Party", "Amount", "Confirm"]} />
          <Text style={styles.kicker}>Tag party</Text>
          <Text style={styles.title}>Who do you bill?</Text>
          {fleetAssignerName ? (
            <View style={styles.assignerChip}>
              <Text style={styles.assignerKicker}>Assigned by</Text>
              <Text style={styles.assignerName} numberOfLines={1}>
                {fleetAssignerName}
              </Text>
            </View>
          ) : (
            <Text style={styles.hint}>
              Tag a shipper or middleman from Self. This trip then shows under that party’s
              receivables.
            </Text>
          )}

          {loading ? (
            <ActivityIndicator style={{ marginVertical: 28 }} color={Theme.primary} />
          ) : (
            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {fleetAssignerName ? (
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => void handleTagAssigner()}
                  disabled={!!busyId}
                  accessibilityRole="button"
                  accessibilityLabel={`Tag ${fleetAssignerName} as party`}
                >
                  {busyId === "assigner" ? (
                    <ActivityIndicator size="small" color={Theme.buttonDarkText} />
                  ) : (
                    <Text style={styles.primaryBtnText} numberOfLines={1}>
                      Tag {fleetAssignerName} as party
                    </Text>
                  )}
                </TouchableOpacity>
              ) : null}
              {activeFleet ? (
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => void handleMarkMyFleet()}
                  disabled={!!busyId}
                  accessibilityRole="button"
                  accessibilityLabel={`Mark as ${activeFleet.name} fleet trip`}
                >
                  {busyId === "fleet" ? (
                    <ActivityIndicator size="small" color={Theme.buttonDarkText} />
                  ) : (
                    <Text style={styles.primaryBtnText} numberOfLines={1}>
                      Mark as {activeFleet.name} fleet trip
                    </Text>
                  )}
                </TouchableOpacity>
              ) : null}
              <Text style={styles.sectionLabel}>Your parties</Text>
              {parties.length === 0 ? (
                <Text style={styles.hint}>
                  No saved parties yet. Add one, then tag this trip.
                </Text>
              ) : (
                <View style={styles.listCard}>
                  {parties.map((party, idx) => (
                    <TouchableOpacity
                      key={party.id}
                      style={[
                        styles.row,
                        idx < parties.length - 1 && styles.rowRule,
                        party.linkedToTrip && styles.rowActive,
                        busyId === party.id && styles.rowBusy,
                      ]}
                      onPress={() => void handlePick(party)}
                      disabled={!!busyId}
                      accessibilityRole="button"
                      accessibilityLabel={`Select ${party.name}`}
                    >
                      <PartyAvatar
                        name={party.name}
                        initialsColorSeed={party.id}
                        avatarUrl={party.avatar.avatarUrl}
                        avatarSeed={party.avatar.avatarSeed}
                        organizationImageUrl={party.avatar.organizationImageUrl}
                        organizationAvatarSeed={party.avatar.organizationAvatarSeed}
                        entityType="client"
                        isIntegrated={party.avatar.isIntegrated}
                        size={32}
                        shape="rounded"
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.rowName} numberOfLines={1}>
                          {party.name}
                        </Text>
                        <Text style={styles.rowMeta} numberOfLines={1}>
                          {tagPartyListDetail({
                            phone: party.phone,
                            contactPerson: party.contactPerson,
                            linkedOrganizationId: party.linkedOrganizationId,
                            matchesAssigner: party.matchesAssigner,
                            linkedToTrip: party.linkedToTrip,
                            recommendFleet: !isDco,
                          })}
                        </Text>
                      </View>
                      {busyId === party.id ? (
                        <ActivityIndicator size="small" color={Theme.primary} />
                      ) : (
                        <Text style={styles.rowAction}>
                          {party.linkedToTrip ? "Tagged" : "Select"}
                        </Text>
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {canTagOfflineParty ? (
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={openAddParty}
                  accessibilityRole="button"
                  accessibilityLabel="Add new party"
                >
                  <Plus size={16} color={Theme.buttonDarkText} strokeWidth={2.3} />
                  <Text style={styles.primaryBtnText}>Add new party</Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>
          )}

          <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityRole="button">
            <Text style={styles.closeText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
    {flowOpen ? (
    <DriverTagPartyDialogs
      pendingName={pendingParty?.name ?? null}
      confirming={!!busyId}
      successName={successParty?.name ?? null}
      successTitle={
        successParty?.id.startsWith("fleet:")
          ? `Marked as ${successParty.name} fleet trip`
          : editingYield
            ? "Yield updated"
            : billedForTag != null && billedForTag > 0
              ? `Tagged ${successParty?.name ?? "party"}`
              : null
      }
      successMessage={
        successParty?.id.startsWith("fleet:")
          ? "This trip is fleet work now. It leaves Untagged and no longer asks for a bill-to party."
          : editingYield && billedForTag != null && billedForTag > 0
            ? `Yield is ₹${Math.round(billedForTag).toLocaleString("en-IN")} for ${successParty?.name ?? "this party"}.`
            : billedForTag != null && billedForTag > 0
              ? `Bill to ${successParty?.name ?? "this party"} · Yield ₹${Math.round(billedForTag).toLocaleString("en-IN")}.`
              : null
      }
      billedAmount={billedForTag}
      amountLabel="Yield"
      editingYield={editingYield}
      receivable={
        receivableParty
          ? {
              partyName: receivableParty.name,
              amount: receivableAmount,
              subtitle: editingYield
                ? "Edit yield · client receivable"
                : tagPartyListDetail({
                    phone: receivableParty.phone,
                    contactPerson: receivableParty.contactPerson,
                    linkedOrganizationId: receivableParty.linkedOrganizationId,
                  }),
              avatarUrl: receivableParty.avatar.avatarUrl,
              avatarSeed: receivableParty.avatar.avatarSeed,
              organizationImageUrl: receivableParty.avatar.organizationImageUrl,
              organizationAvatarSeed: receivableParty.avatar.organizationAvatarSeed,
              isIntegrated: receivableParty.avatar.isIntegrated,
            }
          : null
      }
      onChangeReceivableAmount={setReceivableAmount}
      onCancelReceivable={() => {
        setReceivableParty(null);
        setReceivableAmount("");
        if (editingYield) onClose();
      }}
      onContinueReceivable={(value) => {
        if (!receivableParty || pendingParty) return;
        const amount = Math.round(Number(String(value ?? receivableAmount).replace(/,/g, "")) || 0);
        if (amount <= 0) return;
        setReceivableAmount(String(amount));
        setBilledForTag(amount);
        setPendingParty(receivableParty);
      }}
      onBackConfirm={() => {
        // Always return to the amount step so yield stays visible and editable.
        setPendingParty(null);
      }}
      onCancelConfirm={() => {
        setPendingParty(null);
        setBilledForTag(null);
        if (editingYield) onClose();
      }}
      onConfirm={() => void handleConfirmTag()}
      onSuccessOk={handleSuccessOk}
    />
    ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: Theme.overlayBackdrop,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: Theme.cardWhite,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 8,
    maxHeight: "82%",
  },
  handleWrap: {
    alignItems: "center",
    paddingBottom: 10,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Theme.surfaceBorder,
  },
  kicker: {
    ...FinanceTxnTypography.fieldLabel,
  },
  title: {
    ...FinanceTxnTypography.partyTitle,
    marginTop: 4,
    fontSize: 18,
  },
  hint: {
    ...FinanceTxnTypography.dateLine,
    textTransform: "none",
    letterSpacing: 0.2,
    lineHeight: 14,
    marginTop: 8,
    marginBottom: 4,
  },
  assignerChip: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    maxWidth: "100%",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Theme.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  assignerKicker: {
    ...FinanceTxnTypography.fieldLabel,
  },
  assignerName: {
    ...FinanceTxnTypography.partyTitle,
    flexShrink: 1,
  },
  list: {
    marginTop: 12,
  },
  listContent: {
    gap: 10,
    paddingBottom: 8,
  },
  sectionLabel: {
    ...FinanceTxnTypography.fieldLabel,
  },
  listCard: {
    backgroundColor: Theme.surface,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    overflow: "hidden",
  },
  row: {
    minHeight: 56,
    backgroundColor: Theme.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  rowRule: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  rowActive: {
    backgroundColor: Theme.driverEmeraldMuted,
  },
  rowBusy: {
    opacity: 0.7,
  },
  rowName: {
    ...FinanceTxnTypography.partyTitle,
  },
  rowMeta: {
    ...FinanceTxnTypography.dateLine,
    marginTop: 1,
  },
  rowAction: {
    ...FinanceTxnTypography.tripId,
  },
  primaryBtn: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: Theme.actionBtnInk,
    borderWidth: 1,
    borderColor: Theme.actionBtnInk,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: Theme.buttonDarkText,
  },
  closeBtn: {
    marginTop: 4,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: {
    ...FinanceTxnTypography.dateLine,
    fontSize: 13,
    color: Theme.textSecondary,
  },
});
