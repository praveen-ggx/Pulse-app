import { memo, useLayoutEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import Theme from '@/constants/Theme';
import {
  TAB_NAV_TIMING_MS,
  TAB_PRESS_SCALE_ACTIVE,
  TAB_PRESS_SCALE_REST,
  TAB_PRESS_TIMING_MS,
} from '@/lib/mobileTabNav/constants';
import { PULSE_BOTTOM_TAB_DOCK } from './dockMetrics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PulseBottomTabSlotProps = {
  label: string;
  accessibilityLabel?: string;
  active: boolean;
  onPress: () => void;
  onPressIn?: () => void;
  badgeCount?: number;
  compact?: boolean;
  icon: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Marketplace dock pill — ink on Pulse gold. */
  tone?: "dock" | "market";
};

/** One tab inside a dock pill. The active highlight is drawn by the bar. */
export const PulseBottomTabSlot = memo(function PulseBottomTabSlot({
  label,
  accessibilityLabel,
  active,
  onPress,
  onPressIn,
  badgeCount,
  compact,
  icon,
  style,
  tone = "dock",
}: PulseBottomTabSlotProps) {
  const pressSV = useSharedValue(TAB_PRESS_SCALE_REST);
  const activeSV = useSharedValue(active ? 1 : 0);

  useLayoutEffect(() => {
    activeSV.value = withTiming(active ? 1 : 0, { duration: TAB_NAV_TIMING_MS });
  }, [active, activeSV]);

  const contentStyle = useAnimatedStyle(() => ({
    transform: [
      // Keep icons locked to the chip — no float that reads as misalignment.
      { scale: pressSV.value * (1 + activeSV.value * 0.02) },
    ],
  }));

  const showBadge = (badgeCount ?? 0) > 0;

  return (
    <AnimatedPressable
      style={[styles.slot, style]}
      onPressIn={() => {
        pressSV.value = withTiming(TAB_PRESS_SCALE_ACTIVE, {
          duration: TAB_PRESS_TIMING_MS,
        });
        onPressIn?.();
      }}
      onPressOut={() => {
        pressSV.value = withTiming(TAB_PRESS_SCALE_REST, {
          duration: TAB_PRESS_TIMING_MS,
        });
      }}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <Animated.View style={[styles.content, contentStyle]}>
        <View style={styles.iconWrap}>
          {icon}
          {showBadge ? (
            <View style={[styles.badge, tone === "market" && styles.badgeMarket]}>
              <Text style={[styles.badgeText, tone === "market" && styles.badgeTextMarket]}>
                {(badgeCount ?? 0) > 9 ? '9+' : badgeCount}
              </Text>
            </View>
          ) : null}
        </View>
        <Text
          style={[
            styles.label,
            compact && styles.labelCompact,
            active && styles.labelActive,
            tone === "market" && styles.labelMarket,
            tone === "market" && active && styles.labelMarketActive,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
          ellipsizeMode="clip"
        >
          {label}
        </Text>
      </Animated.View>
    </AnimatedPressable>
  );
});

const styles = StyleSheet.create({
  slot: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
    paddingHorizontal: 2,
  },
  iconWrap: {
    position: 'relative',
    width: 28,
    height: PULSE_BOTTOM_TAB_DOCK.dockIconHeight,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    zIndex: 1,
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -5,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: Theme.accentGold,
    borderWidth: 1.5,
    borderColor: Theme.driverDock,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  badgeText: {
    fontSize: 8,
    fontWeight: '700',
    color: Theme.brandBlueInk,
    lineHeight: 10,
    textAlign: 'center',
  },
  label: {
    marginTop: PULSE_BOTTOM_TAB_DOCK.dockLabelGap,
    height: PULSE_BOTTOM_TAB_DOCK.labelLineHeight,
    fontSize: PULSE_BOTTOM_TAB_DOCK.labelFontSize,
    lineHeight: PULSE_BOTTOM_TAB_DOCK.labelLineHeight,
    fontWeight: '600',
    color: Theme.driverDockIcon,
    letterSpacing: 0,
    includeFontPadding: false,
    textAlign: 'center',
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
    zIndex: 1,
  },
  labelCompact: {
    height: PULSE_BOTTOM_TAB_DOCK.labelLineHeightCompact,
    fontSize: PULSE_BOTTOM_TAB_DOCK.labelFontSizeCompact,
    lineHeight: PULSE_BOTTOM_TAB_DOCK.labelLineHeightCompact,
  },
  labelActive: {
    color: Theme.brandBlueInk,
    fontWeight: '700',
  },
  badgeMarket: {
    top: -2,
    right: -6,
    backgroundColor: Theme.accentGold,
    borderColor: Theme.driverDock,
  },
  badgeTextMarket: {
    color: Theme.brandBlueInk,
  },
  labelMarket: {
    color: Theme.brandBlueInk,
    fontWeight: '600',
    letterSpacing: 0,
  },
  labelMarketActive: {
    color: Theme.brandBlueInk,
    fontWeight: '700',
  },
});
