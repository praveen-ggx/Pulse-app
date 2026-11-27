/**
 * Dock Chat mark — a two-layer bubble. Idle is a cheap bob; the 3D yaw
 * only runs when Chat is selected or has unread, so the rest of the dock
 * stays on the UI thread without a perpetual rotateY.
 */
import { memo, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { MessageSquare } from "lucide-react-native";

import Theme from "@/constants/Theme";

const YAW = { duration: 2400, easing: Easing.inOut(Easing.sin) } as const;
const BOB = { duration: 1800, easing: Easing.inOut(Easing.quad) } as const;
const BEAT = { duration: 420, easing: Easing.out(Easing.quad) } as const;

export const PulseChatDockIcon = memo(function PulseChatDockIcon({
  active,
  size,
  unread,
}: {
  active: boolean;
  size: number;
  unread: boolean;
}) {
  const live = active || unread;
  const yaw = useSharedValue(0.5);
  const bob = useSharedValue(0);
  const beat = useSharedValue(1);

  useEffect(() => {
    bob.value = withRepeat(withTiming(1, BOB), -1, true);
    return () => cancelAnimation(bob);
  }, [bob]);

  useEffect(() => {
    if (live) {
      yaw.value = withRepeat(withTiming(1, YAW), -1, true);
    } else {
      cancelAnimation(yaw);
      yaw.value = withTiming(0.5, { duration: 180 });
    }
    return () => cancelAnimation(yaw);
  }, [live, yaw]);

  useEffect(() => {
    if (unread) {
      beat.value = withRepeat(
        withSequence(withTiming(1.12, BEAT), withTiming(1, BEAT)),
        -1,
        false,
      );
    } else {
      beat.value = withTiming(1, { duration: 160 });
    }
    return () => cancelAnimation(beat);
  }, [beat, unread]);

  const backStyle = useAnimatedStyle(() => ({
    opacity: interpolate(yaw.value, [0, 0.5, 1], [0.22, 0.3, 0.22]),
    transform: [
      { perspective: 420 },
      { rotateY: `${interpolate(yaw.value, [0, 1], [10, -10])}deg` },
      { translateX: 2 },
      { translateY: 2 },
      { scale: 0.88 },
    ],
  }));

  const frontStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: 420 },
      { rotateY: `${interpolate(yaw.value, [0, 1], [-14, 14])}deg` },
      { rotateX: `${interpolate(yaw.value, [0, 1], [5, -5])}deg` },
      { translateY: interpolate(bob.value, [0, 1], [-1.6, 1.2]) },
      { scale: beat.value },
    ],
  }));

  const ink = active ? Theme.brandBlueInk : Theme.driverDockIcon;
  const fill = active ? "rgba(77,54,54,0.22)" : "rgba(255,255,255,0.10)";
  const shadow = active ? Theme.brandBlueInk : "#0a0a0a";

  return (
    <View style={[styles.stage, { width: size + 10, height: size + 8 }]}>
      <Animated.View style={[styles.layer, backStyle]} pointerEvents="none">
        <MessageSquare size={size} color={shadow} fill={shadow} strokeWidth={2.4} />
      </Animated.View>
      <Animated.View style={[styles.layer, frontStyle]}>
        <MessageSquare size={size} color={ink} fill={fill} strokeWidth={2.25} />
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  stage: {
    alignItems: "center",
    justifyContent: "center",
  },
  layer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
});
