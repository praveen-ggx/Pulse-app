/**
 * Driver profile hub — Counterparty-style chrome; existing Overview / Compliance / Finance content.
 */
import Theme from "@/constants/Theme";
import Layout from "@/constants/Layout";
import {
  clientProfileStyles as cpStyles,
  hubStyles as styles,
} from "@/features/clients/components/desktop/clientProfileHub.styles";
import { DriverProfileOverviewPanel } from "@/features/drivers/components/desktop/DriverProfileOverviewPanel";
import type { DriverRow } from "@/features/drivers/services/drivers.service";
import { profileHubLayoutStyles as mobile } from "@/features/party/components/profileHubLayout.styles";
import {
  PartyProfileCompactChrome,
  publicEntityToChromeModel,
} from "@/features/party/components/PartyProfileCompactChrome";
import { useProfileHubCompact } from "@/features/party/hooks/useProfileHubCompact";
import { driverToPublicEntity } from "@/features/public-profile/mappers";
import { useLayoutInsets } from "@/lib/layoutInsets";
import { Wallet } from "lucide-react-native";
import { useMemo, useState } from "react";
import { PartyProfilePhoneTabBar } from "@/features/party/components/PartyProfilePhoneTabBar";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";

type DriverProfileTab = "overview" | "compliance" | "finance";

/** Phone labels match the customer / supplier page tabs ("Finance", not "Finance · Statement"). */
const PHONE_TABS: { id: DriverProfileTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "compliance", label: "Compliance" },
  { id: "finance", label: "Finance" },
];

const TABS: { id: DriverProfileTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "compliance", label: "Compliance" },
  { id: "finance", label: "Finance · Statement" },
];

type Props = {
  driver: DriverRow;
  tripCount: number;
  vehicleLabel: string | null;
  ratingCount: number;
  tenureCount: number;
  onBack?: () => void;
};

export function DriverProfileHub({
  driver,
  tripCount,
  vehicleLabel,
  ratingCount: _ratingCount,
  tenureCount: _tenureCount,
  onBack,
}: Props) {
  const router = useRouter();
  const compact = useProfileHubCompact();
  const layoutInsets = useLayoutInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isWide = windowWidth >= 720;
  const pagePad = isWide
    ? Math.max(24, Math.min(40, Math.round(windowWidth * 0.028)))
    : Layout.screenPaddingHorizontal;
  const [tab, setTab] = useState<DriverProfileTab>("overview");
  const chromeModel = useMemo(() => {
    const model = publicEntityToChromeModel(driverToPublicEntity(driver));
    model.avatarUrl = driver.avatar_url ?? null;
    model.avatarSeed = driver.avatar_seed ?? model.avatarSeed;
    if (vehicleLabel?.trim()) model.subtitle = vehicleLabel.trim();
    model.ratingEmpty = true;
    model.ratingDisplay = "—";
    // No "Verified partner" next to a NOT VERIFIED badge.
    if (!model.showVerified) model.metaChips = [];
    return model;
  }, [driver, vehicleLabel]);

  const panel =
    tab === "overview" ? (
      <DriverProfileOverviewPanel
        driver={driver}
        tripCount={tripCount}
        vehicleLabel={vehicleLabel}
      />
    ) : tab === "compliance" ? (
      <View style={[styles.card, compact && mobile.cardCompact]}>
        <Text style={[styles.cardTitle, compact && mobile.cardTitleCompact]}>Compliance</Text>
        <Text style={[styles.aboutBody, compact && mobile.aboutBodyCompact]}>
          Licence: {driver.license_number?.trim() || "Not on file"}
          {"\n"}Emergency: {driver.emergency_name?.trim() || "—"} ·{" "}
          {driver.emergency_contact?.trim() || "—"}
        </Text>
      </View>
    ) : (
      <View style={[styles.card, compact && mobile.cardCompact]}>
        <Text style={[styles.cardTitle, compact && mobile.cardTitleCompact]}>
          Finance · Statement
        </Text>
        <Text style={[styles.aboutBody, compact && mobile.aboutBodyCompact]}>
          Open the driver ledger for payable balance, salary requests, and trip settlements.
        </Text>
        <Pressable
          style={[
            cpStyles.quickActionBtn,
            cpStyles.quickActionBtnPrimary,
            { alignSelf: "flex-start", marginTop: 10 },
          ]}
          onPress={() =>
            router.push(`/driver/${driver.id}` as Parameters<typeof router.push>[0])
          }
        >
          <Wallet size={12} color={Theme.buttonDarkText} />
          <Text style={[cpStyles.quickActionText, cpStyles.quickActionTextPrimary]}>
            Open ledger
          </Text>
        </Pressable>
      </View>
    );

  const tabs = TABS.map((t) => {
    const active = tab === t.id;
    return (
      <Pressable
        key={t.id}
        style={[hub.navItem, active && hub.navItemActive]}
        onPress={() => setTab(t.id)}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
      >
        {isWide ? (
          <View style={[hub.navAccent, active && hub.navAccentActive]} />
        ) : null}
        <Text style={[hub.navText, active && hub.navTextActive]} numberOfLines={1}>
          {t.label}
        </Text>
      </Pressable>
    );
  });

  return (
    <View style={hub.root}>
      <PartyProfileCompactChrome
        model={chromeModel}
        onBack={onBack}
        horizontalInset={pagePad}
      />
      <View style={[hub.body, isWide && hub.bodyWide, { paddingHorizontal: pagePad }]}>
        {isWide ? (
          <View style={hub.rail}>
            <Text style={hub.eyebrow}>Explore</Text>
            {tabs}
          </View>
        ) : (
          <PartyProfilePhoneTabBar tabs={PHONE_TABS} active={tab} onChange={setTab} />
        )}
        <ScrollView
          style={hub.main}
          contentContainerStyle={[
            compact && mobile.scrollContentCompact,
            { paddingBottom: layoutInsets.scrollBottomPadding(compact ? 16 : 24) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {panel}
        </ScrollView>
      </View>
    </View>
  );
}

const hub = StyleSheet.create({
  root: { flex: 1, backgroundColor: Theme.screenBackground },
  body: { flex: 1, minHeight: 0, gap: 12, paddingTop: 12 },
  bodyWide: { flexDirection: "row" },
  rail: {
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
  eyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    color: Theme.textMuted,
    paddingHorizontal: 10,
    marginBottom: 8,
  },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 40,
    paddingVertical: 8,
    paddingRight: 10,
    borderRadius: 12,
  },
  navItemActive: {
    backgroundColor: Theme.fiscalTabActiveBg,
  },
  navAccent: {
    width: 3,
    alignSelf: "stretch",
    borderRadius: 2,
    backgroundColor: "transparent",
  },
  navAccentActive: {
    backgroundColor: Theme.analyticsHeroBg,
  },
  navText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textRouteCard,
  },
  navTextActive: {
    color: Theme.analyticsHeroBg,
    fontWeight: "800",
  },
  main: { flex: 1, minWidth: 0 },
});
