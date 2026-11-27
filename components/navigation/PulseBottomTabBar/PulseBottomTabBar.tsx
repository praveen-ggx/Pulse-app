/**
 * Mobile bottom navigation — Driver-dock silhouette (charcoal capsule) with
 * Pulse gold active chips. Two trays: Home / Cash / Trips, and
 * Comply / Marketplace / Chat. Each slot follows desktop member access.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  DollarSign,
  Home,
  ShieldCheck,
  Signpost,
  Store,
  type LucideIcon,
} from 'lucide-react-native';

import type { DemoTabId, DemoTabVisibility } from '@/components/demo/DemoTabBar';
import Theme from '@/constants/Theme';
import { pe } from '@/lib/platformViewStyle.util';
import { preloadPulseLoadsRoute, preloadTabScreen } from '@/lib/preloadRoutes';
import type { PreloadableTab } from '@/lib/preloadRoutes';

import { TAB_NAV_TIMING_MS } from '@/lib/mobileTabNav/constants';
import { PULSE_BOTTOM_TAB_DOCK, pulseTabBarBodyHeight } from './dockMetrics';
import { PulseChatDockIcon } from './PulseChatDockIcon';
import { PulseBottomTabSlot } from './PulseBottomTabSlot';

type ClusterKey = 'network' | 'finance' | 'trips';
type SatelliteId = 'compliance' | 'loadCenter' | 'chat';

function isClusterKey(key: string): key is ClusterKey {
  return key === 'network' || key === 'finance' || key === 'trips';
}

export type PulseBottomTabBarProps = {
  activeTab: DemoTabId;
  /** Per-domain tab visibility (functional member roles). Omitted → all visible. */
  visibility?: DemoTabVisibility;
  isChatRoute: boolean;
  /** Any chat entry surface (`team.chat` / `tripops.chat` / `sales.chat`). */
  showChat?: boolean;
  isCompactMobile: boolean;
  footerPadBottom: number;
  messageUnreadCount: number;
  pendingInvites: number;
  activeLoadCount: number;
  onTabChange: (tab: DemoTabId) => void;
  onOpenChat: () => void;
  /** Finger-down: prefetch chat chunks + bootstrap before navigation. */
  onOpenChatWarm?: () => void;
  onCollapseNetworkDock: () => void;
  onWarmTab?: (tab: DemoTabId) => void;
};

type DockTab = {
  id: ClusterKey;
  label: string;
  Icon: LucideIcon;
  badgeCount?: number;
  fillWhenActive?: boolean;
};

type SatelliteTab = {
  id: SatelliteId;
  label: string;
  /** Spoken name when the dock label is shortened to fit. */
  accessibilityLabel?: string;
  badgeCount?: number;
};

const HIGHLIGHT_INSET = 3;
/** Same-tray chip slide — short timing, no spring lag. */
const SLIDE = { duration: 72, easing: Easing.out(Easing.cubic) } as const;
/** Opacity only used for same-tray edge cases; cross-tray is always instant. */
const FADE = { duration: TAB_NAV_TIMING_MS, easing: Easing.out(Easing.quad) } as const;

function tapDock() {
  if (Platform.OS === 'web') return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** Active chip — liquid gold mirror (specular rim + soft inner glow). */
function GoldFill() {
  return (
    <View style={styles.mirror} pointerEvents="none">
      <LinearGradient
        colors={[Theme.loadGetTabBg, Theme.accentGold, Theme.accentGoldPressed]}
        locations={[0, 0.45, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[Theme.driverDockChipSpecular, "transparent"]}
        locations={[0, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.55 }}
        style={styles.mirrorSheen}
      />
      <View style={styles.mirrorSpecular} />
      <View style={styles.mirrorRim} />
    </View>
  );
}

function DockIcon({
  Icon,
  active,
  size,
  fill,
}: {
  Icon: LucideIcon;
  active: boolean;
  size: number;
  fill?: boolean;
}) {
  return (
    <Icon
      size={size}
      color={active ? Theme.brandBlueInk : Theme.driverDockIcon}
      fill={fill && active ? Theme.brandBlueInk : 'transparent'}
      strokeWidth={active ? 2.05 : 1.75}
    />
  );
}

function DockPill({ children, style }: { children: ReactNode; style?: object }) {
  return (
    <View style={[styles.pill, style]}>
      <LinearGradient
        colors={[
          Theme.driverDockGlassTop,
          Theme.driverDockGlassMid,
          Theme.driverDockGlassBottom,
        ]}
        locations={[0, 0.48, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.pillGlass}
        pointerEvents="none"
      />
      <View style={styles.pillRim} pointerEvents="none" />
      <View style={styles.pillInner}>{children}</View>
    </View>
  );
}

function ClusterTrack({
  tabs,
  selectedKey,
  slotWidth,
  highlightStyle,
  compact,
  iconSize,
  onLayout,
  onPress,
}: {
  tabs: DockTab[];
  selectedKey: string;
  slotWidth: number;
  highlightStyle: object;
  compact: boolean;
  iconSize: number;
  onLayout: (event: LayoutChangeEvent) => void;
  onPress: (tab: DockTab) => { onPressIn: () => void; onPress: () => void };
}) {
  return (
    <View style={styles.track} onLayout={onLayout} collapsable={false}>
      {slotWidth > 0 ? (
        <Animated.View
          style={[
            styles.highlight,
            { width: Math.max(slotWidth - HIGHLIGHT_INSET * 2, 0) },
            highlightStyle,
            pe('none'),
          ]}
        >
          <GoldFill />
        </Animated.View>
      ) : null}
      {tabs.map((tab) => {
        const active = selectedKey === tab.id;
        const press = onPress(tab);
        return (
          <PulseBottomTabSlot
            key={tab.id}
            label={tab.label}
            active={active}
            badgeCount={tab.badgeCount}
            compact={compact}
            onPressIn={press.onPressIn}
            onPress={press.onPress}
            icon={
              <DockIcon
                Icon={tab.Icon}
                active={active}
                size={iconSize}
                fill={tab.fillWhenActive}
              />
            }
          />
        );
      })}
    </View>
  );
}

function PulseBottomTabBarInner({
  activeTab,
  visibility,
  isChatRoute,
  showChat = true,
  isCompactMobile,
  footerPadBottom,
  messageUnreadCount,
  pendingInvites,
  activeLoadCount,
  onTabChange,
  onOpenChat,
  onOpenChatWarm,
  onCollapseNetworkDock,
  onWarmTab,
}: PulseBottomTabBarProps) {
  const iconSize = PULSE_BOTTOM_TAB_DOCK.dockIconSize;

  const tabs = useMemo(
    () =>
      [
        (visibility?.network ?? true) && {
          id: 'network' as const,
          label: 'Home',
          Icon: Home,
          badgeCount: pendingInvites,
          fillWhenActive: true,
        },
        (visibility?.finance ?? true) && {
          id: 'finance' as const,
          label: 'Cash',
          Icon: DollarSign,
        },
        (visibility?.trips ?? true) && { id: 'trips' as const, label: 'Trips', Icon: Signpost },
      ].filter(Boolean) as DockTab[],
    [visibility?.network, visibility?.finance, visibility?.trips, pendingInvites],
  );

  const satelliteTabs = useMemo(
    () =>
      [
        (visibility?.compliance ?? true) && { id: 'compliance' as const, label: 'Comply' },
        (visibility?.loadCenter ?? true) && {
          id: 'loadCenter' as const,
          // Short dock label — full "Marketplace" overflows the gold chip onto the icon.
          label: 'Market',
          accessibilityLabel: 'Marketplace',
          badgeCount: activeLoadCount,
        },
        showChat && { id: 'chat' as const, label: 'Chat', badgeCount: messageUnreadCount },
      ].filter(Boolean) as SatelliteTab[],
    [
      visibility?.compliance,
      visibility?.loadCenter,
      showChat,
      activeLoadCount,
      messageUnreadCount,
    ],
  );

  const routeKey = isChatRoute ? 'chat' : activeTab;
  const selectedKey = routeKey;

  const [clusterWidth, setClusterWidth] = useState(0);
  const [satWidth, setSatWidth] = useState(0);
  const clusterSlot = tabs.length > 0 ? clusterWidth / tabs.length : 0;
  const satSlot = satelliteTabs.length > 0 ? satWidth / satelliteTabs.length : 0;

  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const satRef = useRef(satelliteTabs);
  satRef.current = satelliteTabs;
  const clusterSlotRef = useRef(clusterSlot);
  clusterSlotRef.current = clusterSlot;
  const satSlotRef = useRef(satSlot);
  satSlotRef.current = satSlot;

  const highlightX = useSharedValue(0);
  const highlightOpacity = useSharedValue(isClusterKey(routeKey) ? 1 : 0);
  const satX = useSharedValue(0);
  const satOpacity = useSharedValue(isClusterKey(routeKey) ? 0 : 1);
  const gestureOpened = useRef(false);
  const laidOut = useRef(false);
  const placedKey = useRef(routeKey);
  const placedCluster = useRef(0);
  const placedSat = useRef(0);

  const placeHighlight = useCallback(
    (key: string, animate: boolean) => {
      const prevKey = placedKey.current;
      placedKey.current = key;
      const clusterIndex = tabsRef.current.findIndex((tab) => tab.id === key);
      const satIndex = satRef.current.findIndex((tab) => tab.id === key);
      const prevInCluster = tabsRef.current.some((tab) => tab.id === prevKey);
      const prevInSat = satRef.current.some((tab) => tab.id === prevKey);
      const nextInCluster = clusterIndex >= 0;
      const nextInSat = satIndex >= 0;
      // Hopping trays must snap — fading across the gap feels laggy and misaligned.
      const crossTray =
        (prevInCluster && nextInSat) || (prevInSat && nextInCluster);
      const flow = animate && !crossTray && prevKey !== key;

      const clusterOn = nextInCluster ? 1 : 0;
      const satOn = nextInSat ? 1 : 0;
      highlightOpacity.value = flow ? withTiming(clusterOn, FADE) : clusterOn;
      satOpacity.value = flow ? withTiming(satOn, FADE) : satOn;

      const cSlot = clusterSlotRef.current;
      if (nextInCluster && cSlot > 0) {
        const target = clusterIndex * cSlot + HIGHLIGHT_INSET;
        highlightX.value = flow ? withTiming(target, SLIDE) : target;
      }
      const sSlot = satSlotRef.current;
      if (nextInSat && sSlot > 0) {
        const target = satIndex * sSlot + HIGHLIGHT_INSET;
        satX.value = flow ? withTiming(target, SLIDE) : target;
      }
    },
    [highlightOpacity, highlightX, satOpacity, satX],
  );

  useEffect(() => {
    const clusterChanged = placedCluster.current !== clusterSlot;
    const satChanged = placedSat.current !== satSlot;
    if (!clusterChanged && !satChanged && laidOut.current && placedKey.current === routeKey) {
      return;
    }
    const canFlow =
      laidOut.current && !clusterChanged && !satChanged && placedKey.current !== routeKey;
    placeHighlight(routeKey, canFlow);
    placedCluster.current = clusterSlot;
    placedSat.current = satSlot;
    laidOut.current = clusterSlot > 0 || satSlot > 0;
  }, [placeHighlight, routeKey, clusterSlot, satSlot]);

  const openFromPress = useCallback(
    (key: string, open: () => void) => {
      if (gestureOpened.current) return;
      gestureOpened.current = true;
      tapDock();
      placeHighlight(key, true);
      open();
    },
    [placeHighlight],
  );

  const clusterHighlightStyle = useAnimatedStyle(() => ({
    opacity: highlightOpacity.value,
    transform: [{ translateX: highlightX.value }],
  }));
  const satHighlightStyle = useAnimatedStyle(() => ({
    opacity: satOpacity.value,
    transform: [{ translateX: satX.value }],
  }));

  const switchTab = useCallback(
    (tab: DemoTabId) => {
      onCollapseNetworkDock();
      onTabChange(tab);
    },
    [onCollapseNetworkDock, onTabChange],
  );

  const warmTab = useCallback(
    (tab: DemoTabId) => {
      if (tab === 'loadCenter') {
        preloadPulseLoadsRoute();
      } else if (tab === 'finance' || tab === 'trips' || tab === 'network') {
        preloadTabScreen(tab as PreloadableTab);
      }
      onWarmTab?.(tab);
    },
    [onWarmTab],
  );

  const rowHeight = pulseTabBarBodyHeight(isCompactMobile);

  const mainPress = (tab: DockTab) => ({
    onPressIn: () => {
      warmTab(tab.id);
      openFromPress(tab.id, () => switchTab(tab.id));
    },
    onPress: () => {
      if (gestureOpened.current) {
        gestureOpened.current = false;
        return;
      }
      warmTab(tab.id);
      openFromPress(tab.id, () => switchTab(tab.id));
    },
  });

  const openSatellite = (tab: SatelliteTab) => {
    if (tab.id === 'chat') {
      onOpenChatWarm?.();
      onCollapseNetworkDock();
      onOpenChat();
      return;
    }
    warmTab(tab.id);
    switchTab(tab.id);
  };

  const satellitePress = (tab: SatelliteTab) => ({
    onPressIn: () => {
      openFromPress(tab.id, () => openSatellite(tab));
    },
    onPress: () => {
      if (gestureOpened.current) {
        gestureOpened.current = false;
        return;
      }
      openFromPress(tab.id, () => openSatellite(tab));
    },
  });

  return (
    <View style={[styles.footerWrap, { paddingBottom: footerPadBottom }, pe('box-none')]}>
      <View style={[styles.row, { height: rowHeight }, pe('box-none')]}>
        {tabs.length > 0 ? (
          <DockPill style={styles.mainPill}>
            <ClusterTrack
              tabs={tabs}
              selectedKey={selectedKey}
              slotWidth={clusterSlot}
              highlightStyle={clusterHighlightStyle}
              compact={isCompactMobile}
              iconSize={iconSize}
              onLayout={(event) => setClusterWidth(event.nativeEvent.layout.width)}
              onPress={mainPress}
            />
          </DockPill>
        ) : null}
        {satelliteTabs.length > 0 ? (
          <DockPill style={styles.satellitePill}>
            <View
              style={styles.track}
              onLayout={(event) => setSatWidth(event.nativeEvent.layout.width)}
            >
              {satSlot > 0 ? (
                <Animated.View
                  style={[
                    styles.highlight,
                    { width: Math.max(satSlot - HIGHLIGHT_INSET * 2, 0) },
                    satHighlightStyle,
                    pe('none'),
                  ]}
                >
                  <GoldFill />
                </Animated.View>
              ) : null}
              {satelliteTabs.map((tab) => {
                const active = selectedKey === tab.id;
                const press = satellitePress(tab);
                return (
                  <PulseBottomTabSlot
                    key={tab.id}
                    label={tab.label}
                    accessibilityLabel={tab.accessibilityLabel}
                    active={active}
                    badgeCount={tab.badgeCount}
                    compact={isCompactMobile}
                    onPressIn={press.onPressIn}
                    onPress={press.onPress}
                    icon={
                      tab.id === 'chat' ? (
                        <PulseChatDockIcon
                          active={active}
                          size={iconSize}
                          unread={(tab.badgeCount ?? 0) > 0 && !active}
                        />
                      ) : (
                        <DockIcon
                          Icon={tab.id === 'loadCenter' ? Store : ShieldCheck}
                          active={active}
                          size={iconSize}
                          fill={tab.id === 'compliance'}
                        />
                      )
                    }
                  />
                );
              })}
            </View>
          </DockPill>
        ) : null}
      </View>
    </View>
  );
}

function propsEqual(prev: PulseBottomTabBarProps, next: PulseBottomTabBarProps): boolean {
  return (
    prev.activeTab === next.activeTab &&
    prev.visibility?.finance === next.visibility?.finance &&
    prev.visibility?.trips === next.visibility?.trips &&
    prev.visibility?.network === next.visibility?.network &&
    prev.visibility?.loadCenter === next.visibility?.loadCenter &&
    prev.visibility?.compliance === next.visibility?.compliance &&
    prev.isChatRoute === next.isChatRoute &&
    prev.showChat === next.showChat &&
    prev.isCompactMobile === next.isCompactMobile &&
    prev.footerPadBottom === next.footerPadBottom &&
    prev.messageUnreadCount === next.messageUnreadCount &&
    prev.pendingInvites === next.pendingInvites &&
    prev.activeLoadCount === next.activeLoadCount &&
    prev.onTabChange === next.onTabChange &&
    prev.onOpenChat === next.onOpenChat &&
    prev.onOpenChatWarm === next.onOpenChatWarm &&
    prev.onCollapseNetworkDock === next.onCollapseNetworkDock &&
    prev.onWarmTab === next.onWarmTab
  );
}

export const PulseBottomTabBar = memo(PulseBottomTabBarInner, propsEqual);

const D = PULSE_BOTTOM_TAB_DOCK;

const webGlass: Record<string, string> | null =
  Platform.OS === 'web'
    ? {
        backdropFilter: 'saturate(180%) blur(22px)',
        WebkitBackdropFilter: 'saturate(180%) blur(22px)',
      }
    : null;

const styles = StyleSheet.create({
  footerWrap: {
    width: '100%',
    alignSelf: 'stretch',
    backgroundColor: 'transparent',
    paddingTop: D.shellPaddingTop,
    paddingHorizontal: D.dockHorizontalMargin,
  },
  row: {
    width: '100%',
    maxWidth: D.dockMaxWidth,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: D.dockSideGap,
  },
  pill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: Theme.driverDock,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.driverDockGlassBorder,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.34,
    shadowRadius: 24,
    elevation: 16,
    ...(webGlass ?? {}),
  },
  pillGlass: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
  },
  pillRim: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: StyleSheet.hairlineWidth * 2,
    borderRadius: 999,
    backgroundColor: Theme.driverDockGlassRim,
  },
  pillInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    padding: D.dockPillInset,
    minWidth: 0,
  },
  mainPill: {
    flex: 1,
    minWidth: 0,
  },
  satellitePill: {
    flex: 1.08,
    minWidth: 0,
    overflow: 'hidden',
  },
  track: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    position: 'relative',
    overflow: 'hidden',
  },
  highlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 999,
    overflow: 'hidden',
  },
  mirror: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    overflow: 'hidden',
  },
  mirrorSheen: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
  },
  mirrorSpecular: {
    position: 'absolute',
    top: 1,
    left: 12,
    right: 12,
    height: StyleSheet.hairlineWidth * 2,
    borderRadius: 999,
    backgroundColor: Theme.driverDockChipSpecular,
  },
  mirrorRim: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.driverDockChipRim,
  },
});
