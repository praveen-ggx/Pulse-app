/**
 * Floating unread chip for inbound chat — same idea as the driver “Later” FAB.
 * Mild bob + glow; tap jumps to the newest received thread.
 */
import Theme from "@/constants/Theme";
import Layout from "@/constants/Layout";
import { MessageCircle } from "lucide-react-native";
import { memo, useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = {
  count: number;
  title: string;
  preview?: string | null;
  onPress: () => void;
  /** Extra lift above the tab bar / composer. */
  bottomExtra?: number;
};

export const ChatIncomingUnreadFab = memo(function ChatIncomingUnreadFab({
  count,
  title,
  preview,
  onPress,
  bottomExtra = 0,
}: Props) {
  const insets = useSafeAreaInsets();
  const bob = useSharedValue(0);
  const glow = useSharedValue(0.5);
  const pop = useSharedValue(0);
  const ping = useSharedValue(0);

  useEffect(() => {
    pop.value = withSpring(1, { damping: 14, stiffness: 280, mass: 0.7 });
    ping.value = 0;
    ping.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) });
    bob.value = withRepeat(
      withSequence(
        withTiming(-6, { duration: 860, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 860, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    glow.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.quad) }),
        withDelay(
          80,
          withTiming(0.42, { duration: 1000, easing: Easing.inOut(Easing.quad) }),
        ),
      ),
      -1,
      false,
    );
  }, [bob, count, glow, ping, pop]);

  const shellStyle = useAnimatedStyle(() => ({
    opacity: pop.value,
    transform: [{ translateY: bob.value }, { scale: 0.88 + pop.value * 0.12 }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: glow.value * 0.5,
    transform: [{ scale: 1 + glow.value * 0.16 }],
  }));

  const pingStyle = useAnimatedStyle(() => ({
    opacity: (1 - ping.value) * 0.45,
    transform: [{ scale: 1 + ping.value * 0.7 }],
  }));

  if (count <= 0) return null;

  const countLabel = count > 9 ? "9+" : String(count);

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.host,
        {
          bottom:
            Math.max(insets.bottom, 8) +
            (Layout.tabBarHeight ?? 56) +
            12 +
            bottomExtra,
          right: Layout.screenPaddingHorizontal ?? 16,
        },
      ]}
    >
      <Animated.View style={shellStyle}>
        <Animated.View pointerEvents="none" style={[styles.ping, pingStyle]} />
        <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} />
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`${countLabel} unread messages. Open ${title}`}
          style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        >
          <View style={styles.iconWell}>
            <MessageCircle size={18} color={Theme.textOnPrimary} strokeWidth={2.6} />
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{countLabel}</Text>
            </View>
          </View>
          <View style={styles.copy}>
            <Text style={styles.kicker} numberOfLines={1}>
              New message
            </Text>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            {preview ? (
              <Text style={styles.preview} numberOfLines={1}>
                {preview}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  host: {
    position: "absolute",
    zIndex: 1180,
    elevation: 22,
  },
  ping: {
    position: "absolute",
    top: -10,
    left: -10,
    right: -10,
    bottom: -10,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: Theme.primary,
    backgroundColor: Theme.brandBlueWash,
  },
  ring: {
    position: "absolute",
    top: -5,
    left: -5,
    right: -5,
    bottom: -5,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: Theme.primaryLight,
    backgroundColor: Theme.brandBlueWashSubtle,
  },
  fab: {
    minWidth: 156,
    maxWidth: 240,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 22,
    backgroundColor: Theme.analyticsHeroBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.primaryLight,
    shadowColor: Theme.analyticsHeroBg,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 14,
  },
  fabPressed: {
    opacity: 0.94,
    transform: [{ scale: 0.98 }],
  },
  iconWell: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.primary,
    flexShrink: 0,
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.negative,
    borderWidth: 1.5,
    borderColor: Theme.analyticsHeroBg,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: Theme.textOnPrimary,
    lineHeight: 11,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  kicker: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.45,
    textTransform: "uppercase",
    color: Theme.primaryLight,
  },
  title: {
    fontSize: 13,
    fontWeight: "700",
    color: Theme.textOnPrimary,
    letterSpacing: -0.2,
  },
  preview: {
    fontSize: 11,
    fontWeight: "500",
    color: Theme.analyticsHeroSubtitle,
  },
});
