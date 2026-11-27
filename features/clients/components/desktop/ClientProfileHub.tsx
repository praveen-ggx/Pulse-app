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
              size={44}
            />
            {!isIntegrated ? (
              <View style={ac.headerCameraBadge} pointerEvents="none">
                {logoUploading ? (
                  <ActivityIndicator size="small" color={Theme.textOnPrimary} />
                ) : (
                  <Camera size={9} color={Theme.textOnPrimary} strokeWidth={2.4} />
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
    backgroundColor: Theme.surface,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.surfaceBorder,
    gap: 14,
    backgroundColor: Theme.cardWhite,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 16,
    backgroundColor: Theme.surfaceGray,
    alignItems: "center",
    justifyContent: "center",
  },
  backBtnPlaceholder: { width: 40 },
  headerAvatarHit: {
    position: "relative",
  },
  headerCameraBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Theme.primary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: Theme.cardWhite,
  },
  headerIdentity: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minWidth: 0,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  headerEyebrow: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.2,
    color: Theme.textMuted,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "900",
    fontStyle: "italic",
    color: Theme.textPrimaryDark,
    letterSpacing: -0.6,
    textTransform: "uppercase",
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flexShrink: 0,
  },
  headerStats: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerStatTile: {
    minWidth: 52,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: Theme.surface,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
    alignItems: "center",
  },
  headerStatLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: Theme.textMuted,
    marginBottom: 2,
  },
  headerStatValue: {
    fontSize: 15,
    fontWeight: "900",
    fontStyle: "italic",
    color: Theme.textPrimaryDark,
  },
  editBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: Theme.textPrimaryDark,
  },
  editBtnText: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
    color: Theme.buttonDarkText,
  },
  bodyRow: {
    flex: 1,
    flexDirection: "row",
    minHeight: 0,
  },
  sideNav: {
    width: 196,
    flexShrink: 0,
    paddingTop: 16,
    paddingBottom: 24,
    paddingHorizontal: 10,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: Theme.surfaceBorder,
    backgroundColor: Theme.cardWhite,
    gap: 3,
  },
  sideNavEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    color: Theme.textMuted,
    paddingHorizontal: 10,
    marginBottom: 8,
  },
  sideNavItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 40,
    paddingVertical: 8,
    paddingRight: 10,
    borderRadius: 12,
  },
  sideNavItemActive: {
    backgroundColor: Theme.fiscalTabActiveBg,
  },
  sideNavAccent: {
    width: 3,
    alignSelf: "stretch",
    borderRadius: 2,
    backgroundColor: "transparent",
  },
  sideNavAccentActive: {
    backgroundColor: Theme.analyticsHeroBg,
  },
  sideNavText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textRouteCard,
  },
  sideNavTextActive: {
    color: Theme.analyticsHeroBg,
    fontWeight: "800",
  },
  bodyScroll: {
    flex: 1,
    backgroundColor: Theme.surface,
  },
  bodyContent: {
    paddingHorizontal: 0,
    paddingTop: 0,
  },
});
