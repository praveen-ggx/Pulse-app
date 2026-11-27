import FontAwesome from "@expo/vector-icons/FontAwesome";
import React from "react";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import type { SeenByAnchor } from "@/features/chat/components/shared/ChatSeenByPopover";
import { CHAT_TEXT_MUTED, CHAT_TICK_READ } from "@/features/chat/chatTheme";
import type { MessageDeliveryStatus } from "../types/chat.types";

export interface MessageTickProps {
  /** When undefined, outgoing bubble shows no tick rail (e.g. non-chat types). */
  status?: MessageDeliveryStatus;
  /** Smaller footprint inside dense meta rows. */
  compact?: boolean;
  /** Opens seen-by for sent / delivered / read ticks. */
  onPress?: (anchor?: SeenByAnchor) => void;
}

/**
 * Metronic-style delivery ticks for outgoing chat rows.
 */
export function MessageTick({ status, compact, onPress }: MessageTickProps) {
  const size = compact ? 8 : 9;
  const gap = compact ? 0 : 1;

  let inner: React.ReactNode;
  let label = "Sent";

  if (status === "failed") {
    inner = (
      <View style={styles.wrap} accessibilityLabel="Failed to send">
        <FontAwesome name="exclamation-circle" size={size + 1} color="#DC2626" />
      </View>
    );
    label = "Failed to send";
  } else if (!status || status === "sending") {
    inner = (
      <View style={styles.wrap} accessibilityLabel="Sending">
        <FontAwesome name="clock-o" size={size} color={CHAT_TEXT_MUTED} />
      </View>
    );
    label = "Sending";
  } else if (status === "sent") {
    inner = (
      <Text
        style={[styles.tick, { fontSize: size + 1, color: CHAT_TEXT_MUTED }]}
        accessibilityLabel="Sent"
      >
        ✓
      </Text>
    );
    label = "Sent — who has seen this";
  } else if (status === "delivered") {
    inner = (
      <Text
        style={[
          styles.tick,
          { fontSize: size + 1, color: CHAT_TEXT_MUTED, letterSpacing: gap },
        ]}
        accessibilityLabel="Delivered"
      >
        ✓✓
      </Text>
    );
    label = "Delivered — who has seen this";
  } else {
    inner = (
      <Text
        style={[
          styles.tick,
          { fontSize: size + 1, color: CHAT_TICK_READ, letterSpacing: gap },
        ]}
        accessibilityLabel="Read"
      >
        ✓✓
      </Text>
    );
    label = "Seen — who has seen this";
  }

  if (!onPress || status === "failed" || status === "sending" || !status) {
    return <>{inner}</>;
  }

  const handlePress = (event: GestureResponderEvent) => {
    const node = event.currentTarget as unknown as {
      measureInWindow?: (
        cb: (x: number, y: number, width: number, height: number) => void,
      ) => void;
    };
    if (typeof node.measureInWindow === "function") {
      node.measureInWindow((x, y, width, height) => {
        onPress?.({ x, y, width, height });
      });
      return;
    }
    onPress?.({
      x: event.nativeEvent.pageX,
      y: event.nativeEvent.pageY,
      width: 20,
      height: 16,
    });
  };

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {inner}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginLeft: 3,
    justifyContent: "center",
    alignItems: "center",
  },
  tick: {
    marginLeft: 3,
    fontWeight: "700",
  },
});
