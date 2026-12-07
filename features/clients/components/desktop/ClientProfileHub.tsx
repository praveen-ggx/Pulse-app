/**
 * Client Profile Hub — Access Control–style layout:
 * compact header + full-width underline tabs + edge-to-edge panel
 * (no left rail / no wasted center gutter).
 * Contracts nest under a warehouse; lanes nest under a contract (Warehouses tab).
 */
import { PartyAvatar } from "@/components/PartyAvatar";
import Theme from "@/constants/Theme";
import { ClientProfileOverviewPanel } from "@/features/clients/components/desktop/ClientProfileOverviewPanel";
import { ClientProfileKycPanel } from "@/features/clients/components/desktop/ClientProfileKycPanel";
import {
  ClientProfileContactsPanel,
  ClientProfileFinancePanel,
  ClientProfileVaultPanel,
  ClientProfileWarehousesPanel,
} from "@/features/clients/components/desktop/ClientProfileDataPanels";
import {
  hubStyles as styles,
  METRONIC,
} from "@/features/clients/components/desktop/clientProfileHub.styles";
import type { ClientManagementBundle, ClientProfileTab } from "@/features/clients/types/clientManagement.types";
import type { ClientRow } from "@/features/clients/services/clients.service";
import { computeKycScore } from "@/features/clients/utils/clientManagement.util";
import { profileHubLayoutStyles as mobile } from "@/features/party/components/profileHubLayout.styles";
import {
  PartyProfileCompactChrome,
  publicEntityToChromeModel,
} from "@/features/party/components/PartyProfileCompactChrome";
import { clientToPublicEntity } from "@/features/public-profile/mappers";
import { useProfileHubCompact } from "@/features/party/hooks/useProfileHubCompact";
import { useLayoutInsets } from "@/lib/layoutInsets";
import { EditClientModal } from "@/features/clients/components/EditClientModal";
import {
  getLinkedOrgProfile,
  updateClient,
  updateClientLogo,
} from "@/features/clients/services/clients.service";
import { showAppAlert } from "@/lib/appAlert";
import { pickAndUploadClientAvatar } from "@/lib/avatarUpload";
import { queryKeys } from "@/lib/queryKeys";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, ChevronLeft } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

const TABS: { id: ClientProfileTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "contacts", label: "Contacts" },
  { id: "kyc", label: "KYC" },
  { id: "warehouses", label: "Warehouses" },
  { id: "finance", label: "Finance" },
  { id: "vault", label: "Document vault" },
];

type Props = {
  client: ClientRow;
  bundle: ClientManagementBundle;
  initialTab?: ClientProfileTab;
  onBack?: () => void;
  onRefresh?: () => void;
};

function HeaderPill({
  label,
  tone,
}: {
  label: string;
  tone?: "green" | "muted" | "warn" | "link";
}) {
  const bg =
    tone === "green" ? "#E8FFF3" : tone === "warn" ? "#FFF8DD" : tone === "link" ? "#EEF6FF" : "#F1F1F4";
  const color =
    tone === "green" ? "#50CD89" : tone === "warn" ? "#F6C000" : tone === "link" ? METRONIC.link : METRONIC.subtle;
  return (
    <View style={[ac.pill, { backgroundColor: bg }]}>
      <Text style={[ac.pillText, { color }]}>{label}</Text>
    </View>
  );
}

export function ClientProfileHub({
  client,
  bundle,
  initialTab = "overview",
  onBack,
  onRefresh,
}: Props) {
  const compact = useProfileHubCompact();
  const layoutInsets = useLayoutInsets();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<ClientProfileTab>(initialTab);
  const [editOpen, setEditOpen] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const orgId = String((bundle.client as Record<string, unknown>)?.organization_id ?? client.organization_id ?? "");
  const clientId = client.id;
  const kyc = computeKycScore(bundle.kyc_documents);
  const isIntegrated =
    client.is_integrated ?? Boolean(client.linked_organization_id);
  const status = (client as { client_status?: string | null }).client_status ?? "customer";
  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  const sharedProps = { bundle, orgId, clientId, onRefresh: onRefresh ?? (() => {}) };

  const invalidateClientCaches = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: queryKeys.clients.all(orgId),
    });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.invoicing.draftClientsRoot,
    });
    onRefresh?.();
  }, [orgId, onRefresh, queryClient]);

  const handleOfflineLogoPress = useCallback(async () => {
    if (isIntegrated) {
      showAppAlert(
        "Integrated client",
        "This logo comes from their Pulse workspace profile and updates automatically.",
      );
      return;
    }
    if (!orgId || !clientId || logoUploading) return;
    setLogoUploading(true);
    try {
      const picked = await pickAndUploadClientAvatar(clientId);
      if (picked.error) {
        showAppAlert("Upload failed", picked.error.message);
        return;
      }
      if (!picked.path) return;
      const { error } = await updateClientLogo(orgId, clientId, picked.path);
      if (error) {
        showAppAlert("Save failed", error.message);
        return;
      }
      await invalidateClientCaches();
    } finally {
      setLogoUploading(false);
    }
  }, [clientId, invalidateClientCaches, isIntegrated, logoUploading, orgId]);

  const overviewImport =
    isIntegrated && client.linked_organization_id
      ? async () => {
          const { error, profile } = await getLinkedOrgProfile(client.linked_organization_id!);
          if (error || !profile) return;
          const patch: Parameters<typeof updateClient>[2] = {
            organization_name: profile.organizationName || undefined,
            contact_person: profile.contactPerson || undefined,
            phone: profile.phone || undefined,
            email: profile.email || undefined,
          };
          if (profile.gstin && !client.gstin) patch.gstin = profile.gstin;
          if (profile.address && !client.address) patch.address = profile.address;
          await updateClient(orgId, clientId, patch);
          onRefresh?.();
        }
      : undefined;

  const panel = (() => {
    switch (tab) {
      case "overview":
        return (
          <ClientProfileOverviewPanel
            bundle={bundle}
            orgId={orgId}
            clientId={clientId}
            onRefresh={onRefresh}
            isIntegrated={isIntegrated}
            linkedOrgId={client.linked_organization_id}
            onImportFromProfile={overviewImport}
          />
        );
      case "contacts":
        return <ClientProfileContactsPanel {...sharedProps} />;
      case "kyc":
        return (
          <ClientProfileKycPanel
            bundle={bundle}
            onUploadDoc={() =>
              Alert.alert("Upload KYC", "Document upload will connect to storage in the next step.")
            }
          />
        );
      case "warehouses":
      case "contracts":
      case "commercials":
        return <ClientProfileWarehousesPanel {...sharedProps} />;
      case "finance":
        return <ClientProfileFinancePanel {...sharedProps} />;
      case "vault":
        return <ClientProfileVaultPanel bundle={bundle} />;
      default:
        return (
          <ClientProfileOverviewPanel
            bundle={bundle}
            orgId={orgId}
            clientId={clientId}
            onRefresh={onRefresh}
            isIntegrated={isIntegrated}
            linkedOrgId={client.linked_organization_id}
            onImportFromProfile={overviewImport}
          />
        );
    }
  })();

  const chromeModel = useMemo(
    () => publicEntityToChromeModel(clientToPublicEntity(client)),
    [client],
  );

  const isTabActive = (id: ClientProfileTab) =>
    id === tab || (id === "warehouses" && (tab === "contracts" || tab === "commercials"));

  const displayName = client.name?.trim() || "Client";

  // Desktop: driver-style identity header + vertical Explore rail + preview pane.
  const desktopLayout = (
    <View style={ac.root}>
      <View style={ac.header}>
        {onBack ? (
          <Pressable onPress={onBack} style={ac.backBtn} hitSlop={8} accessibilityRole="button">
            <ChevronLeft size={22} color={Theme.textPrimaryDark} strokeWidth={2.5} />
          </Pressable>
        ) : (
          <View style={ac.backBtnPlaceholder} />
        )}

        <View style={ac.headerIdentity}>
          <Pressable
            onPress={() => void handleOfflineLogoPress()}
            disabled={logoUploading}
            accessibilityRole="button"
            accessibilityLabel={
              isIntegrated
                ? `${displayName} logo from their Pulse profile`
                : `Update ${displayName} logo`
            }
            style={ac.headerAvatarHit}
          >
            <PartyAvatar
              entityType="client"
              name={displayName}
              avatarUrl={client.avatar_url}
              avatarSeed={client.avatar_seed}
              size={36}
            />
            {!isIntegrated ? (
              <View style={ac.headerCameraBadge} pointerEvents="none">
                {logoUploading ? (
                  <ActivityIndicator size="small" color={Theme.textOnPrimary} />
                ) : (
                  <Camera size={8} color={Theme.textOnPrimary} strokeWidth={2.4} />
                )}
              </View>
            ) : null}
          </Pressable>
          <View style={ac.headerTextCol}>
            <Text style={ac.headerEyebrow}>CLIENT PROFILE</Text>
            <Text style={ac.headerTitle} numberOfLines={1}>
              {displayName}
            </Text>
            <View style={ac.pillRow}>
              <HeaderPill label="ACTIVE" tone="green" />
              <HeaderPill
                label={isIntegrated ? "INTEGRATED" : "CORE"}
                tone={isIntegrated ? "green" : "muted"}
              />
              <HeaderPill label={status.toUpperCase()} tone="warn" />
              <HeaderPill
                label={`KYC ${kyc.score}%`}
                tone={kyc.score >= 80 ? "green" : "warn"}
              />
            </View>
          </View>
        </View>

        <View style={ac.headerRight}>
          <View style={ac.headerStats}>
            <View style={ac.headerStatTile}>
              <Text style={ac.headerStatLabel}>WH</Text>
              <Text style={ac.headerStatValue}>{bundle.warehouses.length}</Text>
            </View>
            <View style={ac.headerStatTile}>
              <Text style={ac.headerStatLabel}>CTR</Text>
              <Text style={ac.headerStatValue}>{bundle.agreements.length}</Text>
            </View>
            <View style={ac.headerStatTile}>
              <Text style={ac.headerStatLabel}>LANES</Text>
              <Text style={ac.headerStatValue}>{bundle.lane_rates.length}</Text>
            </View>
          </View>
          <Pressable
            style={ac.editBtn}
            onPress={() => setEditOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
          >
            <Text style={ac.editBtnText}>EDIT PROFILE</Text>
          </Pressable>
        </View>
      </View>

      <View style={ac.bodyRow}>
        <View style={ac.sideNav}>
          <Text style={ac.sideNavEyebrow}>Explore</Text>
          {TABS.map((t) => {
            const active = isTabActive(t.id);
            return (
              <Pressable
                key={t.id}
                style={[ac.sideNavItem, active && ac.sideNavItemActive]}
                onPress={() => setTab(t.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <View
                  style={[ac.sideNavAccent, active && ac.sideNavAccentActive]}
                />
                <Text
                  style={[ac.sideNavText, active && ac.sideNavTextActive]}
                  numberOfLines={1}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          style={ac.bodyScroll}
          contentContainerStyle={[
            ac.bodyContent,
            { paddingBottom: layoutInsets.scrollBottomPadding(24) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {panel}
        </ScrollView>
      </View>
    </View>
  );

  // Compact / mobile: stacked chrome + horizontal tab bar.
  const compactScroll = (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.scrollContent,
        mobile.scrollContentCompact,
        { paddingBottom: layoutInsets.scrollBottomPadding(16) },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <PartyProfileCompactChrome
        model={chromeModel}
        onBack={onBack}
        onAvatarPress={
          isIntegrated ? undefined : () => void handleOfflineLogoPress()
        }
        avatarUploading={logoUploading}
      />

      <View style={[styles.tabBar, mobile.tabBarCompact]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={mobile.tabScrollCompact}
          contentContainerStyle={mobile.tabScrollContentCompact}
        >
          {TABS.map((t) => {
            const active = isTabActive(t.id);
            return (
              <Pressable
                key={t.id}
                style={[styles.tabBtn, mobile.tabBtnCompact, active && styles.tabBtnActive]}
                onPress={() => setTab(t.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.tabText, mobile.tabTextCompact, active && styles.tabTextActive]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {panel}
    </ScrollView>
  );

  return (
    <>
      {compact ? compactScroll : desktopLayout}
      <EditClientModal
        visible={editOpen}
        client={client}
        onClose={() => setEditOpen(false)}
        onSave={async (patch) => {
          await updateClient(orgId, clientId, patch);
          setEditOpen(false);
          await queryClient.invalidateQueries({
            queryKey: queryKeys.clients.all(orgId),
          });
          await queryClient.invalidateQueries({
            queryKey: queryKeys.invoicing.draftClientsRoot,
          });
          onRefresh?.();
        }}
        onSyncLatest={isIntegrated && client.linked_organization_id ? async () => {
          const { error, profile } = await getLinkedOrgProfile(client.linked_organization_id!);
          if (error || !profile) return undefined;
          const patch: Parameters<typeof updateClient>[2] = {
            organization_name: profile.organizationName || undefined,
            contact_person: profile.contactPerson || undefined,
            phone: profile.phone || undefined,
            email: profile.email || undefined,
          };
          if (profile.gstin && !client.gstin) patch.gstin = profile.gstin;
          if (profile.address && !client.address) patch.address = profile.address;
          await updateClient(orgId, clientId, patch);
          onRefresh?.();
          return {
            companyName: profile.organizationName,
            contactPerson: profile.contactPerson,
            phone: profile.phone,
            email: profile.email,
            gstin: profile.gstin ?? undefined,
            address: profile.address ?? undefined,
          };
        } : undefined}
      />
    </>
  );
}

const ac = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 540,
    backgroundColor: Theme.surface,
  },
  header: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.networkHubListCardBorder,
    gap: 10,
    backgroundColor: Theme.cardWhite,
  },
  backBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    backgroundColor: Theme.cardWhite,
    alignItems: "center",
    justifyContent: "center",
  },
  backBtnPlaceholder: { width: 0 },
  headerAvatarHit: {
    position: "relative",
  },
  headerCameraBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: Theme.primary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: Theme.cardWhite,
  },
  headerIdentity: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headerEyebrow: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.9,
    color: Theme.textMuted,
  },
  headerTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
    letterSpacing: -0.2,
    textTransform: "uppercase",
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 4,
  },
  pill: {
    height: 16,
    paddingHorizontal: 6,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  pillText: {
    fontSize: 9,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
  headerStats: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerStatTile: {
    width: 48,
    height: 36,
    borderRadius: 6,
    backgroundColor: Theme.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  headerStatLabel: {
    fontSize: 8,
    fontWeight: "700",
    letterSpacing: 0.5,
    color: Theme.textMuted,
    marginBottom: 0,
  },
  headerStatValue: {
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    fontVariant: ["tabular-nums"],
  },
  editBtn: {
    minHeight: 32,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 6,
    backgroundColor: Theme.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  editBtnText: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.3,
    color: Theme.buttonDarkText,
  },
  bodyRow: {
    flex: 1,
    flexDirection: "row",
    minHeight: 0,
  },
  sideNav: {
    width: 200,
    flexShrink: 0,
    paddingTop: 12,
    paddingBottom: 20,
    paddingHorizontal: 12,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: Theme.networkHubListCardBorder,
    backgroundColor: Theme.cardWhite,
    gap: 4,
  },
  sideNavEyebrow: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: Theme.textMuted,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 4,
  },
  sideNavItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 36,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  sideNavItemActive: {
    backgroundColor: Theme.fiscalTabActiveBg,
  },
  sideNavAccent: {
    width: 2,
    alignSelf: "stretch",
    borderRadius: 1,
    backgroundColor: "transparent",
  },
  sideNavAccentActive: {
    backgroundColor: Theme.primary,
  },
  sideNavText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: "500",
    color: Theme.textSecondary,
  },
  sideNavTextActive: {
    color: Theme.textPrimaryDark,
    fontWeight: "600",
  },
  bodyScroll: {
    flex: 1,
    minWidth: 0,
    backgroundColor: Theme.surfaceLight,
  },
  bodyContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 8,
  },
});
