/**
 * Desktop header shortcut. Marketplace and Invoice sit beside Chat, outside the nav group.
 * Both pills share one compact size. The open page is the ink pill with a gold icon.
 *
 * Interaction layer (web desktop):
 * - Hover lifts the pill, tints the border and gives the icon a small, per-icon
 *   gesture (truck rolls forward, document tilts) so the pill feels alive.
 * - An optional live `count` renders a badge with a soft pulse ring, so pending
 *   work (e.g. awarded loads waiting for a vehicle) is visible from any page.
 * - Motion respects the OS "reduce motion" setting.
 */
import { WEB_TOP_NAV_ICON } from "@/components/demo/webTopNavIcon.tokens";
import Theme from "@/constants/Theme";
import { FileText, Truck, type LucideIcon } from "lucide-react-native";
import { useEffect } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const MOTION = { duration: 220, easing: Easing.out(Easing.cubic) } as const;
const HOVER_MOTION = { duration: 180, easing: Easing.out(Easing.cubic) } as const;

type IconGesture = "roll" | "tilt";

type Props = {
  active: boolean;
  onPress: () => void;
  onPressIn?: () => void;
  /** Live count of items needing attention. Hidden when 0 / undefined. */
  count?: number;
  /** Screen-reader noun for `count`, e.g. "to deploy". */
  countLabel?: string;
};

type ShortcutProps = Props & {
  label: string;
  Icon: LucideIcon;
  gesture: IconGesture;
};

function formatCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

function WebHeaderShortcut({
  active,
  onPress,
  onPressIn,
  label,
  Icon,
  gesture,
  count = 0,
  countLabel,
}: ShortcutProps) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(active ? 1 : 0);
  const pressed = useSharedValue(0);
  const hover = useSharedValue(0);
  const pulse = useSharedValue(0);
  const hasCount = count > 0;

  useEffect(() => {
    progress.value = withTiming(active ? 1 : 0, MOTION);
  }, [active, progress]);

  useEffect(() => {
    if (!hasCount || reduceMotion) {
      pulse.value = 0;
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 0 }),
      ),
      -1,
      false,
    );
  }, [hasCount, reduceMotion, pulse]);

  const pillStyle = useAnimatedStyle(() => {
    const h = hover.value * (1 - progress.value);
    return {
      backgroundColor: interpolateColor(
        progress.value,
        [0, 1],
        [Theme.cardWhite, Theme.buttonDark],
      ),
      borderColor: interpolateColor(
        progress.value,
        [0, 1],
        [
          interpolateColor(h, [0, 1], [Theme.borderMedium, Theme.borderFocus]),
          Theme.buttonDark,
        ],
      ),
      transform: [
        { translateY: reduceMotion ? 0 : -hover.value * 1 },
        { scale: 1 - pressed.value * 0.03 },
      ],
    };
  });

  const titleStyle = useAnimatedStyle(() => ({
    color: interpolateColor(
      progress.value,
      [0, 1],
      [WEB_TOP_NAV_ICON.active, Theme.buttonDarkText],
    ),
  }));

  const wellStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [
        interpolateColor(hover.value, [0, 1], [Theme.brandBlueSoft, Theme.brandBlue]),
        interpolateColor(hover.value, [0, 1], [Theme.accentGold, Theme.accentGoldPressed]),
      ],
    ),
    transform: [{ scale: reduceMotion ? 1 : 1 + hover.value * 0.08 }],
  }));

  const iconStyle = useAnimatedStyle(() => {
    if (reduceMotion) return {};
    return gesture === "roll"
      ? { transform: [{ translateX: hover.value * 1.5 }] }
      : { transform: [{ rotate: `${-hover.value * 10}deg` }] };
  });

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.value, [0, 1], [0.55, 0]),
    transform: [{ scale: interpolate(pulse.value, [0, 1], [1, 1.9]) }],
  }));

  const iconColor = active ? Theme.brandBlueInk : WEB_TOP_NAV_ICON.muted;
  const a11yLabel =
    hasCount && countLabel ? `${label}, ${count} ${countLabel}` : label;

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        pressed.value = withTiming(1, { duration: 80 });
        onPressIn?.();
      }}
      onPressOut={() => {
        pressed.value = withTiming(0, { duration: 140 });
      }}
      onHoverIn={() => {
        hover.value = withTiming(1, HOVER_MOTION);
        // Hover is a strong intent signal on desktop — warm the route early.
        onPressIn?.();
      }}
      onHoverOut={() => {
        hover.value = withTiming(0, HOVER_MOTION);
      }}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected: active }}
      style={styles.hit}
    >
      <Animated.View style={[styles.pill, active && styles.pillActiveShadow, pillStyle]}>
        <Animated.View style={[styles.iconWell, wellStyle]}>
          <Animated.View style={iconStyle}>
            <Icon size={13} color={iconColor} strokeWidth={2.15} />
          </Animated.View>
        </Animated.View>
        <Animated.Text style={[styles.title, titleStyle]} numberOfLines={1}>
          {label}
        </Animated.Text>
        {hasCount ? (
          <View style={styles.badgeWrap} testID={`${label}-shortcut-count`}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.badgePulse,
                active ? styles.badgePulseOnDark : null,
                pulseStyle,
              ]}
            />
            <View style={[styles.badge, active ? styles.badgeOnDark : null]}>
              <Animated.Text
                style={[styles.badgeText, active ? styles.badgeTextOnDark : null]}
                numberOfLines={1}
              >
                {formatCount(count)}
              </Animated.Text>
            </View>
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

export function WebMarketplaceShortcut(props: Props) {
  return (
    <WebHeaderShortcut
      countLabel="to deploy"
      {...props}
      label="Marketplace"
      Icon={Truck}
      gesture="roll"
    />
  );
}

export function WebInvoiceShortcut(props: Props) {
  return <WebHeaderShortcut {...props} label="Invoice" Icon={FileText} gesture="tilt" />;
}

const styles = StyleSheet.create({
  hit: {
    flexShrink: 0,
    ...Platform.select({ web: { cursor: "pointer" as const } }),
  },
  pill: {
    height: 32,
    borderRadius: 999,
    borderWidth: 1,
    paddingLeft: 4,
    paddingRight: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  pillActiveShadow: Platform.select({
    web: { boxShadow: `0 4px 14px -6px ${Theme.buttonDark}` } as object,
    default: {},
  }) as object,
  iconWell: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 12.5,
    fontWeight: "600",
    letterSpacing: -0.1,
    lineHeight: 16,
    ...(Platform.OS === "web" ? { whiteSpace: "nowrap" as const } : null),
  },
  badgeWrap: {
    marginLeft: -1,
    marginRight: -4,
    alignItems: "center",
    justifyContent: "center",
  },
  badgePulse: {
    position: "absolute",
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Theme.teslaRed,
  },
  badgePulseOnDark: {
    backgroundColor: Theme.accentGold,
  },
  badge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: Theme.teslaRed,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeOnDark: {
    backgroundColor: Theme.accentGold,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: "700",
    lineHeight: 13,
    color: Theme.buttonDarkText,
    fontVariant: ["tabular-nums"],
  },
  badgeTextOnDark: {
    color: Theme.buttonDark,
  },
});
