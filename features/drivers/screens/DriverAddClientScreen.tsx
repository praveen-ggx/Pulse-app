/**
 * DCO Self — pick a saved shipper / middleman, or add a new one.
 * Selecting an existing party tags the trip and does not open the create form.
 */
import { CenteredLoadingView } from "@/components/CenteredLoadingView";
import { DetailPageLayout } from "@/components/DetailPageLayout";
import { PartyAvatar } from "@/components/PartyAvatar";
import {
  EMPTY_DRIVER_PARTY_AVATAR,
  type DriverPartyAvatarFields,
} from "@/features/drivers/utils/driverPartyAvatar.util";
import {
  AddClientModal,
  type AddClientFormData,
} from "@/features/clients/components/AddClientModal";
import {
  createConnectionRequest,
  getConnectionInviteeByPhone,
} from "@/features/connections/services/connectionRequests.service";
import { DriverTagPartyDialogs } from "@/features/drivers/components/DriverTagPartyDialogs";
import { rememberDriverOfflineParty } from "@/features/drivers/offline/driverOfflineParty";
import { listTagPartyChoices } from "@/features/drivers/utils/driverSelectableParties.util";
import { useAuth } from "@/contexts/AuthContext";
import { tagTripWithDcoClient } from "@/features/drivers/services/driverTripClient.service";
import { offlineTripEnteredBilled } from "@/features/drivers/utils/driverPartyReceivables.util";
import { FinanceTxnTypography } from "@/constants/FinanceTxnTypography";
import Theme from "@/constants/Theme";
import {
  partyMatchesAssigner,
  sortTagPartyOptions,
  tagPartyListDetail,
} from "@/features/drivers/utils/driverPartyTagRecommend.util";
import { queryKeys } from "@/lib/queryKeys";
import { useDriverOperatingModeQuery } from "@/lib/queries/useDriverOperatingModeQuery";
import { useTripDetailQuery } from "@/lib/queries/useTripsQuery";
import { ROUTES } from "@/lib/routes";
import { useSafeBack } from "@/lib/useSafeBack";
import type { CurrentOrganization } from "@/types/organization";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

const DCO_NO_WORKSPACE =
  "Could not open your shipper book. Refresh, or finish DCO approval if it is still pending.";

function param(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return String(value[0] ?? "").trim();
  return String(value ?? "").trim();
}

export default function DriverAddClientScreen() {
  const onBack = useSafeBack(ROUTES.driverWalletSelf());
  const { profile } = useAuth();
  const { canTagOfflineParty, isDco, isLoading: modeLoading } =
    useDriverOperatingModeQuery();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ tripId?: string; partyName?: string }>();
  const tripId = param(params.tripId);
  const partyName = param(params.partyName);
  const [loading, setLoading] = useState(true);
  const [org, setOrg] = useState<CurrentOrganization | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [existingParties, setExistingParties] = useState<
    Array<{
      id: string;
      name: string;
      phone?: string | null;
      contactPerson?: string | null;
      linkedOrganizationId?: string | null;
      avatar?: DriverPartyAvatarFields;
    }>
  >([]);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [pendingParty, setPendingParty] = useState<{ id: string; name: string } | null>(null);
  const [receivableParty, setReceivableParty] = useState<{
    id: string;
    name: string;
    phone?: string | null;
    contactPerson?: string | null;
    linkedOrganizationId?: string | null;
    avatar?: DriverPartyAvatarFields;
  } | null>(null);
  const [receivableAmount, setReceivableAmount] = useState("");
  const [billedForTag, setBilledForTag] = useState<number | null>(null);
  const [successParty, setSuccessParty] = useState<{ id: string; name: string } | null>(null);
  const [createdSuccess, setCreatedSuccess] = useState(false);
  const tripQuery = useTripDetailQuery(tripId || null);
  const currentBilled = useMemo(
    // Offline flow: never pre-fill a calculated amount — only what the driver typed before.
    () => (tripQuery.data ? offlineTripEnteredBilled(tripQuery.data) : 0),
    [tripQuery.data],
  );
  const beginTag = useCallback(
    (row: {
      id: string;
      name: string;
      phone?: string | null;
      contactPerson?: string | null;
      linkedOrganizationId?: string | null;
      avatar?: DriverPartyAvatarFields;
    }) => {
      setBilledForTag(null);
      setPendingParty(null);
      setReceivableParty(row);
      setReceivableAmount(currentBilled > 0 ? String(currentBilled) : "");
    },
    [currentBilled],
  );

  const loadOrg = useCallback(async () => {
    if (modeLoading) return;
    if (!canTagOfflineParty) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setWorkspaceError(null);
    setOrg(null);
    try {
      const choices = await listTagPartyChoices(profile?.uid);
      setExistingParties(
        choices.map((row) => ({
          id: row.id,
          name: row.name,
          phone: row.phone,
          avatar: EMPTY_DRIVER_PARTY_AVATAR,
        })),
      );
    } finally {
      setLoading(false);
    }
  }, [canTagOfflineParty, modeLoading, profile?.uid]);

  // Only load when this route is focused. add-client is a hidden Tabs screen and
  // can otherwise mount beside Wallet/Self and probe ensure_dco_workspace.
  useFocusEffect(
    useCallback(() => {
      void loadOrg();
    }, [loadOrg]),
  );

  useEffect(() => {
    if (!modeLoading && !canTagOfflineParty) onBack();
  }, [modeLoading, canTagOfflineParty, onBack]);

  const matchingSavedParty = useMemo(() => {
    const key = partyName.trim().toLowerCase();
    if (!key) return null;
    return (
      existingParties.find((row) => row.name.trim().toLowerCase() === key) ?? null
    );
  }, [existingParties, partyName]);

  const sortedExistingParties = useMemo(
    () =>
      sortTagPartyOptions(
        existingParties.map((row) => ({
          ...row,
          matchesAssigner: partyMatchesAssigner(row.name, partyName),
        })),
        !isDco,
      ),
    [existingParties, isDco, partyName],
  );

  const finishWithClient = useCallback(
    async (client: { id: string; name: string }, billed?: number | null) => {
      if (!tripId) return { error: null as Error | null };
      const { error } = await tagTripWithDcoClient(
        tripId,
        client,
        billed != null && billed > 0 ? { billed } : undefined,
      );
      if (error) return { error };
      await queryClient.invalidateQueries({ queryKey: ["q", "trips"] });
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      return { error: null as Error | null };
    },
    [queryClient, tripId],
  );

  const handleClose = useCallback(() => {
    onBack();
  }, [onBack]);

  const handleMarkFleet = useCallback(async () => {
    if (!tripId || !partyName || pickingId) return;
    setPickingId("fleet");
    setWorkspaceError(null);
    try {
      // The assigner is the driver's own offline party (client-direct trip),
      // not fleet work. Tag it so the trip stays in the Offline lane.
      const key = partyName.trim().toLowerCase();
      const saved = existingParties.find((row) => row.name.trim().toLowerCase() === key);
      const party = saved
        ? { id: saved.id, name: saved.name }
        : await rememberDriverOfflineParty({ name: partyName });
      const { error } = await tagTripWithDcoClient(tripId, {
        id: party.id,
        name: party.name,
      });
      if (error) {
        setWorkspaceError(error.message);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["q", "trips"] });
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      setSuccessParty({ id: party.id, name: party.name });
    } finally {
      setPickingId(null);
    }
  }, [existingParties, partyName, pickingId, queryClient, tripId]);

  const handlePickExisting = useCallback((row: { id: string; name: string }) => {
    if (pickingId) return;
    setWorkspaceError(null);
    beginTag(row);
  }, [beginTag, pickingId]);

  const handleConfirmTag = useCallback(async () => {
    if (!pendingParty || pickingId) return;
    setPickingId(pendingParty.id);
    try {
      const { error } = await finishWithClient(pendingParty, billedForTag);
      if (error) {
        setWorkspaceError(error.message);
        setPendingParty(null);
        return;
      }
      setSuccessParty(pendingParty);
      setPendingParty(null);
    } catch (e) {
      setWorkspaceError(e instanceof Error ? e.message : String(e));
      setPendingParty(null);
    } finally {
      setPickingId(null);
    }
  }, [billedForTag, finishWithClient, pendingParty, pickingId]);

  const handleComplete = useCallback(
    async (data: AddClientFormData) => {
      const displayName =
        data.organizationName?.trim() || data.contactPerson?.trim() || "Party";
      const local = await rememberDriverOfflineParty({
        name: displayName,
        phone: data.phone,
      });
      const created = { id: local.id, name: local.name };
      setExistingParties((prev) =>
        prev.some((row) => row.id === created.id) ? prev : [created, ...prev],
      );
      setCreatedSuccess(true);
      if (tripId) {
        beginTag({ ...created, phone: data.phone, contactPerson: data.contactPerson });
      } else {
        const tagged = await finishWithClient(created);
        if (tagged.error) throw tagged.error;
        setSuccessParty(created);
      }
    },
    [beginTag, finishWithClient, tripId],
  );

  const searchInviteeByPhone = useCallback(
    async (phone: string) => {
      if (!org?.id) return null;
      const { error, invitee } = await getConnectionInviteeByPhone(phone, org.id);
      if (error || !invitee) return null;
      return {
        organization_id: invitee.organization_id,
        full_name: invitee.full_name,
        phone: invitee.phone,
        organization_name: invitee.organization_name,
        profile_company_name: invitee.profile_company_name,
        profile_role: invitee.profile_role,
      };
    },
    [org?.id],
  );

  const handleSendInvitation = useCallback(
    async (toOrgId: string) => {
      if (!org?.id) throw new Error(workspaceError ?? DCO_NO_WORKSPACE);
      const { error } = await createConnectionRequest(org.id, toOrgId, {
        requestShipperClient: true,
        requestCarrierSupplier: false,
      });
      if (error) throw error;
    },
    [org?.id, workspaceError],
  );

  const closeCreateForm = useCallback(() => {
    if (tripId && showCreate) {
      setShowCreate(false);
      return;
    }
    handleClose();
  }, [handleClose, showCreate, tripId]);

  const createForm = (
    <AddClientModal
      onClose={closeCreateForm}
      onComplete={handleComplete}
      organizationId={org?.id ?? null}
      noOrganizationMessage={
        org?.id
          ? null
          : workspaceError && !/not enabled on this environment/i.test(workspaceError)
            ? workspaceError
            : null
      }
      allowOfflineWithoutOrganization={!org?.id}
      onRefreshOrganization={loadOrg}
      searchInviteeByPhone={searchInviteeByPhone}
      onSendInvitation={handleSendInvitation}
      successEntity="client"
      initialOrganizationName={matchingSavedParty ? "" : partyName}
      showSuccessOnComplete={!tripId}
    />
  );

  const dialogs = (
    <DriverTagPartyDialogs
      pendingName={pendingParty?.name ?? null}
      confirming={!!pickingId}
      successName={successParty?.name ?? null}
      successTitle={
        successParty?.id.startsWith("fleet:")
          ? `Marked ${successParty.name} party trip`
          : null
      }
      successMessage={
        successParty?.id.startsWith("fleet:")
          ? "This trip is fleet work now. It leaves Untagged and no longer asks for a bill-to party."
          : null
      }
      created={createdSuccess}
      billedAmount={billedForTag}
      receivable={
        receivableParty
          ? {
              partyName: receivableParty.name,
              amount: receivableAmount,
              subtitle: tagPartyListDetail({
                phone: receivableParty.phone,
                contactPerson: receivableParty.contactPerson,
                linkedOrganizationId: receivableParty.linkedOrganizationId,
              }),
              avatarUrl: receivableParty.avatar?.avatarUrl,
              avatarSeed: receivableParty.avatar?.avatarSeed,
              organizationImageUrl: receivableParty.avatar?.organizationImageUrl,
              organizationAvatarSeed: receivableParty.avatar?.organizationAvatarSeed,
              isIntegrated: receivableParty.avatar?.isIntegrated,
            }
          : null
      }
      onChangeReceivableAmount={setReceivableAmount}
      onCancelReceivable={() => {
        setReceivableParty(null);
        setReceivableAmount("");
        setCreatedSuccess(false);
      }}
      onContinueReceivable={(value) => {
        if (!receivableParty) return;
        const amount = Math.round(Number(String(value ?? receivableAmount).replace(/,/g, "")) || 0);
        if (amount <= 0) return;
        setReceivableAmount(String(amount));
        setBilledForTag(amount);
        setPendingParty(receivableParty);
      }}
      onBackConfirm={() => {
        setPendingParty(null);
      }}
      onCancelConfirm={() => {
        setPendingParty(null);
        setBilledForTag(null);
      }}
      onConfirm={() => void handleConfirmTag()}
      onSuccessOk={() => {
        setSuccessParty(null);
        setCreatedSuccess(false);
        setBilledForTag(null);
        handleClose();
      }}
    />
  );

  if (modeLoading || !canTagOfflineParty || loading) {
    return <CenteredLoadingView message="Loading…" color={Theme.primary} />;
  }

  if (!tripId || showCreate) {
    return (
      <>
        {createForm}
        {tripId ? dialogs : null}
      </>
    );
  }

  return (
    <>
    <DetailPageLayout title="Select party" onBack={onBack} titleAlign="left">
      <Text style={styles.kicker}>Saved in Self</Text>
      <Text style={styles.hint}>
        Tap a party to tag this trip. Details are already on file — only add a new
        party if they are not in this list.
      </Text>
      {partyName ? (
        <TouchableOpacity
          style={styles.fleetBtn}
          onPress={() => void handleMarkFleet()}
          disabled={!!pickingId}
          accessibilityRole="button"
          accessibilityLabel={`Tag ${partyName} as party`}
        >
          {pickingId === "fleet" ? (
            <ActivityIndicator size="small" color={Theme.buttonDarkText} />
          ) : (
            <Text style={styles.fleetBtnText} numberOfLines={1}>
              Tag {partyName} as party
            </Text>
          )}
        </TouchableOpacity>
      ) : null}
      {workspaceError ? <Text style={styles.error}>{workspaceError}</Text> : null}
      <ScrollView
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {sortedExistingParties.length === 0 ? (
          <Text style={styles.hint}>No saved parties yet. Add one, then tag this trip.</Text>
        ) : (
          <View style={styles.listCard}>
            {sortedExistingParties.map((row, idx) => {
              const busy = pickingId === row.id;
              return (
                <TouchableOpacity
                  key={row.id}
                  style={[
                    styles.row,
                    idx < sortedExistingParties.length - 1 && styles.rowRule,
                    busy && styles.rowBusy,
                  ]}
                  onPress={() => void handlePickExisting(row)}
                  disabled={!!pickingId}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${row.name}`}
                >
                  <PartyAvatar
                    name={row.name}
                    initialsColorSeed={row.id}
                    avatarUrl={row.avatar?.avatarUrl}
                    avatarSeed={row.avatar?.avatarSeed}
                    organizationImageUrl={row.avatar?.organizationImageUrl}
                    organizationAvatarSeed={row.avatar?.organizationAvatarSeed}
                    entityType="client"
                    isIntegrated={row.avatar?.isIntegrated}
                    size={32}
                    shape="rounded"
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {row.name}
                    </Text>
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {tagPartyListDetail({
                        phone: row.phone,
                        contactPerson: row.contactPerson,
                        linkedOrganizationId: row.linkedOrganizationId,
                        matchesAssigner: row.matchesAssigner,
                        recommendFleet: !isDco,
                      })}
                    </Text>
                  </View>
                  {busy ? (
                    <ActivityIndicator size="small" color={Theme.primary} />
                  ) : (
                    <Text style={styles.rowAction}>Select</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
      <TouchableOpacity
        style={styles.addBtn}
        onPress={() => setShowCreate(true)}
        accessibilityRole="button"
        accessibilityLabel="Add new party"
      >
        <Plus size={16} color={Theme.buttonPrimaryText} strokeWidth={2.3} />
        <Text style={styles.addBtnText}>Add new party</Text>
      </TouchableOpacity>
    </DetailPageLayout>
    {dialogs}
    </>
  );
}

const styles = StyleSheet.create({
  kicker: {
    ...FinanceTxnTypography.fieldLabel,
    marginBottom: 4,
  },
  hint: {
    ...FinanceTxnTypography.dateLine,
    textTransform: "none",
    letterSpacing: 0.2,
    lineHeight: 14,
    marginBottom: 12,
  },
  error: {
    ...FinanceTxnTypography.dateLine,
    color: Theme.negative,
    textTransform: "none",
    marginBottom: 10,
  },
  list: {
    gap: 10,
    paddingBottom: 12,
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
  fleetBtn: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: Theme.buttonPrimary,
    borderWidth: Theme.buttonPrimaryBorderWidth,
    borderColor: Theme.buttonPrimaryBorder,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  fleetBtnText: {
    fontSize: 13,
    fontWeight: "600",
    fontStyle: "italic",
    color: Theme.buttonPrimaryText,
  },
  addBtn: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: Theme.buttonPrimary,
    borderWidth: Theme.buttonPrimaryBorderWidth,
    borderColor: Theme.buttonPrimaryBorder,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },
  addBtnText: {
    fontSize: 13,
    fontWeight: "600",
    fontStyle: "italic",
    color: Theme.buttonPrimaryText,
  },
});
