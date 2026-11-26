/**
 * Vehicle profile hub — party-aligned page chrome (client/supplier parity).
 * Tabs: Overview · Documents · Performance · Drivers
 */
import Theme from "@/constants/Theme";
import Layout from "@/constants/Layout";
import { VehicleProfileDriversSection } from "@/features/vehicles/components/desktop/VehicleProfileDriversSection";
import { VehicleProfileOverviewPanel } from "@/features/vehicles/components/desktop/VehicleProfileOverviewPanel";
import { VehicleProfilePerformanceSection } from "@/features/vehicles/components/desktop/VehicleProfilePerformanceSection";
import { VehicleDocumentsSection } from "@/features/vehicles/components/VehicleDocumentsSection";
import type { MissionRow } from "@/features/vehicles/components/analytics/analyticsUtils";
import type { VehicleRow } from "@/features/vehicles/services/vehicles.service";
import type { VehicleDocuments } from "@/features/vehicles/utils/vehicleDocuments.util";
import { formatIndianVehicleNumber } from "@/lib/format";
import { useLayoutInsets } from "@/lib/layoutInsets";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

export type VehicleProfileTab =
  | "OVERVIEW"
  | "DOCUMENTS"
  | "PERFORMANCE"
  | "DRIVERS";

const TABS: { id: VehicleProfileTab; label: string }[] = [
  { id: "OVERVIEW", label: "Overview" },
  { id: "DOCUMENTS", label: "Documents" },
  { id: "PERFORMANCE", label: "Performance" },
  { id: "DRIVERS", label: "Drivers" },
];

type Props = {
  vehicle: VehicleRow;
  tripCount: number;
  onBack?: () => void;
  organizationId?: string | null;
  canEditDocuments?: boolean;
  onDocumentsUpdated?: (docs: VehicleDocuments) => void;
  /** page = full route chrome; sheet = modal from vehicle detail */
  presentation?: "page" | "sheet";
  initialTab?: VehicleProfileTab;
  missionRows?: MissionRow[];
  analyticsLoading?: boolean;
};

function normalizeTab(raw?: string | null): VehicleProfileTab {
  const key = (raw ?? "").trim().toUpperCase();
  if (key === "DOCUMENTS" || key === "DOCS") return "DOCUMENTS";
  if (key === "PERFORMANCE" || key === "PNL" || key === "FINANCE") return "PERFORMANCE";
  if (key === "DRIVERS" || key === "DRIVER") return "DRIVERS";
  if (key === "OVERVIEW" || key === "DETAILS") return "OVERVIEW";
  return "OVERVIEW";
}

export function VehicleProfileHub({
  vehicle,
  tripCount,
  onBack,
  organizationId,
  canEditDocuments = false,
  onDocumentsUpdated,
  presentation = "page",
  initialTab,
  missionRows = [],
  analyticsLoading = false,
}: Props) {
  const layoutInsets = useLayoutInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isPage = presentation === "page";
  const isWide = windowWidth >= 720;
  const [tab, setTab] = useState<VehicleProfileTab>(() => normalizeTab(initialTab));

  const pagePad = isPage
    ? isWide
      ? Math.max(24, Math.min(32, Math.round(windowWidth * 0.02)))
      : Layout.screenPaddingHorizontal
    : 16;
  const pageMaxWidth = isPage && isWide ? undefined : isPage ? 720 : 960;
  const pageFrameStyle = useMemo(
    () =>
      ({
        paddingHorizontal: pagePad,
        width: "100%" as const,
        ...(pageMaxWidth != null
          ? { maxWidth: pageMaxWidth, alignSelf: "center" as const }
          : null),
      }) as const,
    [pagePad, pageMaxWidth],
  );

  const plate =
    formatIndianVehicleNumber(vehicle.vehicle_number) ||
    vehicle.vehicle_number ||
    "Vehicle";
  const vehicleLabel = plate;

  const panel =
    tab === "OVERVIEW" ? (
      <VehicleProfileOverviewPanel
        vehicle={vehicle}
        tripCount={tripCount}
        onOpenDocuments={() => setTab("DOCUMENTS")}
        onOpenPerformance={() => setTab("PERFORMANCE")}
        onOpenDrivers={() => setTab("DRIVERS")}
      />
    ) : tab === "DOCUMENTS" ? (
      <View style={hub.panelGap}>
        <View style={hub.headingBlock}>
          <Text style={hub.heading}>Documents & validity</Text>
          <Text style={hub.hint}>
            Attach RC, insurance, fitness, PUC and keep expiry dates current
          </Text>
        </View>
        {organizationId && canEditDocuments && onDocumentsUpdated ? (
          <VehicleDocumentsSection
            organizationId={organizationId}
            vehicleId={vehicle.id}
            documents={vehicle.documents}
            onDocumentsUpdated={onDocumentsUpdated}
          />
        ) : (
          <View style={hub.readOnlyCard}>
            <Text style={hub.readOnlyTitle}>Compliance documents</Text>
            <Text style={hub.readOnlyBody}>
              RC: {vehicle.documents?.rc?.expiryDate ?? "—"}
              {"\n"}Insurance: {vehicle.documents?.insurance?.expiryDate ?? "—"}
              {"\n"}Fitness: {vehicle.documents?.fitness?.expiryDate ?? "—"}
              {"\n"}PUC: {vehicle.documents?.pollution?.expiryDate ?? "—"}
            </Text>
            {!canEditDocuments ? (
              <Text style={hub.readOnlyHint}>
                You don’t have permission to upload vehicle documents.
              </Text>
            ) : null}
          </View>
        )}
      </View>
    ) : tab === "PERFORMANCE" ? (
      <VehicleProfilePerformanceSection
        missionRows={missionRows}
        loading={analyticsLoading}
        vehicleLabel={vehicleLabel}
      />
    ) : (
      <VehicleProfileDriversSection
        missionRows={missionRows}
        loading={analyticsLoading}
        vehicleLabel={vehicleLabel}
      />
    );

  const renderTabChip = (t: (typeof TABS)[number], variant: "page" | "side" | "sheet") => {
    const active = tab === t.id;
    if (variant === "side") {
      return (
        <Pressable
          key={t.id}
          style={(state) => [
            hub.sideNavItem,
            active && hub.sideNavItemActive,
            !active &&
              (state.pressed || Boolean((state as { hovered?: boolean }).hovered)) &&
              hub.sideNavItemHover,
          ]}
          onPress={() => setTab(t.id)}
          accessibilityRole="tab"
          accessibilityState={{ selected: active }}
        >
          <Text style={[hub.sideNavText, active && hub.sideNavTextActive]}>{t.label}</Text>
        </Pressable>
      );
    }
    if (variant === "page") {
      return (
        <Pressable
          key={t.id}
          style={(state) => [
            hub.tabChipPage,
            active && hub.tabChipPageActive,
            !active &&
              (state.pressed || Boolean((state as { hovered?: boolean }).hovered)) &&
              hub.tabChipHover,
          ]}
          onPress={() => setTab(t.id)}
          accessibilityRole="tab"
          accessibilityState={{ selected: active }}
        >
          <Text
            style={[hub.tabChipPageText, active && hub.tabChipPageTextActive]}
            numberOfLines={1}
          >
            {t.label}
          </Text>
        </Pressable>
      );
    }
    return (
      <Pressable
        key={t.id}
        style={[hub.tabChip, active && hub.tabChipActive]}
        onPress={() => setTab(t.id)}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
      >
        <Text style={[hub.tabChipText, active && hub.tabChipTextActive]}>{t.label}</Text>
      </Pressable>
    );
  };

  return (
    <View style={[hub.root, isPage && hub.rootPage]}>
      <View style={[hub.stickyHeader, isPage && hub.stickyHeaderPage]}>
        <View
          style={[
            hub.stickyInner,
            isPage && pageFrameStyle,
            isPage && { paddingVertical: isWide ? 6 : 8 },
          ]}
        >
          <View style={hub.stickyLeft}>
            {onBack ? (
              <Pressable
                onPress={onBack}
                style={[hub.iconBtn, isPage && hub.iconBtnPage]}
                hitSlop={12}
                accessibilityLabel="Back"
              >
                <FontAwesome
                  name="chevron-left"
                  size={isPage ? 16 : 22}
                  color={Theme.textPrimaryDark}
                />
              </Pressable>
            ) : null}
            {isPage ? (
              <View style={hub.headerIdentity}>
                <Text style={hub.headerEyebrow}>Vehicle Profile</Text>
                <Text style={hub.headerName} numberOfLines={1}>
                  {plate}
                </Text>
              </View>
            ) : (
              <Text style={hub.stickyTitle} numberOfLines={1}>
                Vehicle Profile
              </Text>
            )}
          </View>
          {!isPage ? (
            <View style={hub.badge}>
              <Text style={hub.badgeText}>VEHICLE</Text>
            </View>
          ) : null}
        </View>
      </View>

      {!(isPage && isWide) ? (
        <View style={[hub.tabBar, isPage && hub.tabBarPage, isPage && pageFrameStyle]}>
          {isPage ? (
            <View style={hub.exploreShell}>
              <Text style={hub.exploreEyebrow}>Explore</Text>
              <ScrollView
                horizontal
                nestedScrollEnabled
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={hub.tabScrollContent}
                keyboardShouldPersistTaps="handled"
              >
                {TABS.map((t) => renderTabChip(t, "page"))}
              </ScrollView>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={hub.tabScrollContent}
            >
              {TABS.map((t) => renderTabChip(t, "sheet"))}
            </ScrollView>
          )}
        </View>
      ) : null}

      <View
        style={[
          hub.bodyRow,
          !(isPage && isWide) && hub.bodyRowStack,
          isPage && pageFrameStyle,
          isPage && isWide && hub.bodyRowWide,
        ]}
      >
        {isPage && isWide ? (
          <View style={hub.sideNav}>
            <Text style={hub.sideNavEyebrow}>Explore</Text>
            {TABS.map((t) => renderTabChip(t, "side"))}
          </View>
        ) : null}

        <ScrollView
          style={hub.scroll}
          contentContainerStyle={[
            hub.scrollContent,
            isPage && isWide && hub.scrollBesideNav,
            {
              paddingBottom: layoutInsets.scrollBottomPadding(isWide ? 28 : 20),
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[hub.panelShell, isPage && hub.panelShellPage]}>{panel}</View>
        </ScrollView>
      </View>
    </View>
  );
}

const hub = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.surface,
  },
  rootPage: {
    backgroundColor: Theme.screenBackground,
  },
  stickyHeader: {
    backgroundColor: Theme.cardWhite,
    borderBottomWidth: 1,
    borderBottomColor: Theme.surfaceBorder,
    ...Platform.select({
      ios: {
        shadowColor: Theme.shadow,
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 6,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  stickyHeaderPage: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stickyInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    gap: 10,
  },
  stickyLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  stickyTitle: {
    fontSize: 16,
    fontWeight: "900",
    fontStyle: "italic",
    color: Theme.textPrimaryDark,
    textTransform: "uppercase",
    letterSpacing: -0.6,
    flexShrink: 1,
  },
  headerIdentity: { flexShrink: 1, minWidth: 120, justifyContent: "center", gap: 2 },
  headerEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: Theme.textMuted,
  },
  headerName: {
    fontSize: 18,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
    letterSpacing: -0.3,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: Theme.surfaceGray,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnPage: {
    width: 36,
    height: 36,
    borderRadius: 12,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Theme.surfaceGray,
    borderWidth: 1,
    borderColor: Theme.borderMedium,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: Theme.textMuted,
    letterSpacing: 0.5,
  },
  tabBar: {
    backgroundColor: Theme.cardWhite,
    borderBottomWidth: 1,
    borderBottomColor: Theme.borderInput,
    paddingTop: 8,
    paddingBottom: 8,
  },
  tabBarPage: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.surfaceBorder,
    paddingTop: 8,
    paddingBottom: 10,
  },
  exploreShell: { width: "100%", gap: 8 },
  exploreEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    color: Theme.textMuted,
    paddingHorizontal: 2,
  },
  tabScrollContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  tabChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Theme.borderInput,
    backgroundColor: Theme.surfaceGray,
    minHeight: 30,
    justifyContent: "center",
  },
  tabChipActive: {
    backgroundColor: Theme.textPrimaryDark,
    borderColor: Theme.textPrimaryDark,
  },
  tabChipText: {
    fontSize: 9,
    fontWeight: "700",
    color: Theme.textRouteCard,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  tabChipTextActive: { color: Theme.textOnPrimary },
  tabChipPage: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
    backgroundColor: Theme.cardWhite,
    minHeight: 34,
    justifyContent: "center",
  },
  tabChipPageActive: {
    backgroundColor: Theme.accentGold,
    borderColor: Theme.accentGoldBorder,
  },
  tabChipHover: {
    backgroundColor: Theme.accentGoldMuted,
    borderColor: Theme.accentGoldBorder,
  },
  tabChipPageText: {
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textRouteCard,
  },
  tabChipPageTextActive: {
    color: Theme.textPrimaryDark,
    fontWeight: "800",
  },
  bodyRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "stretch",
    minHeight: 0,
  },
  bodyRowStack: { flexDirection: "column" },
  bodyRowWide: { gap: 0 },
  sideNav: {
    width: 196,
    flexShrink: 0,
    paddingTop: 16,
    paddingBottom: 24,
    paddingHorizontal: 10,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: Theme.surfaceBorder,
    backgroundColor: Theme.cardWhite,
    gap: 4,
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
    minHeight: 42,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "transparent",
  },
  sideNavItemHover: {
    backgroundColor: Theme.accentGoldMuted,
    borderColor: Theme.accentGoldBorder,
  },
  sideNavItemActive: {
    backgroundColor: Theme.accentGold,
    borderColor: Theme.accentGoldBorder,
  },
  sideNavText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textRouteCard,
  },
  sideNavTextActive: {
    color: Theme.textPrimaryDark,
    fontWeight: "800",
  },
  scroll: { flex: 1 },
  scrollContent: {
    paddingTop: 16,
    paddingBottom: 24,
    width: "100%",
  },
  scrollBesideNav: {
    paddingLeft: 20,
    paddingRight: 4,
    maxWidth: "100%",
    flexGrow: 1,
  },
  panelShell: { width: "100%" },
  panelShellPage: {
    backgroundColor: Theme.cardWhite,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
    padding: 16,
  },
  panelGap: { gap: 12 },
  headingBlock: { gap: 4 },
  heading: {
    fontSize: 11,
    fontWeight: "800",
    color: Theme.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  hint: { fontSize: 13, fontWeight: "600", color: Theme.textSecondary },
  readOnlyCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
    backgroundColor: Theme.screenBackground,
    padding: 14,
    gap: 8,
  },
  readOnlyTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
  },
  readOnlyBody: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textSecondary,
    lineHeight: 20,
  },
  readOnlyHint: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.textMuted,
  },
});
