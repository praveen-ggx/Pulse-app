/**
 * Business / shipper chat action — ping the driver's latest / live location.
 * Compact Pulse chrome, aligned with the composer rail.
 */
import Theme from "@/constants/Theme";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import type { ChatPingPhase } from "@/features/chat/hooks/useChatPingDriverLocation";
import { MapPinOff, Radar, WifiOff } from "lucide-react-native";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

export type ChatPingLocationActionProps = {
  onPress: () => void;
  isPinging: boolean;
  pingTimedOut: boolean;
  lastCityLabel?: string | null;
  pingPhase?: ChatPingPhase;
  driverOnline?: boolean | null;
  disabled?: boolean;
};

function phaseCopy(
  phase: ChatPingPhase,
  lastCityLabel?: string | null,
): {
  kicker: string;
  label: string;
  hint: string | null;
  tone: "default" | "busy" | "offline" | "warn" | "gps";
} {
  switch (phase) {
    case "pinging_online":
      return {
        kicker: "Live",
        label: "Pinging",
        hint: "Waiting for a fix",
        tone: "busy",
      };
    case "pinging_offline":
      return {
        kicker: "Queued",
        label: "Ping sent",
        hint: "Driver is offline",
        tone: "offline",
      };
    case "gps_needed":
      return {
        kicker: "GPS",
        label: "Ask to enable",
        hint: "Location is off",
        tone: "gps",
      };
    case "timed_out_offline":
      return {
        kicker: "Offline",
        label: "Request sent",
        hint: "Will update when they come online",
        tone: "offline",
      };
    case "timed_out":
      return {
        kicker: "Retry",
        label: "No live fix",
        hint: "Tap to ping again",
        tone: "warn",
      };
    case "idle":
    default:
      return {
        kicker: "Location",
        label: "Ping",
        hint: lastCityLabel ? lastCityLabel : "Ask the driver for a live pin",
        tone: "default",
      };
  }
}

export function ChatPingLocationAction({
  onPress,
  isPinging,
  pingTimedOut,
  lastCityLabel,
  pingPhase,
  driverOnline = null,
  disabled = false,
}: ChatPingLocationActionProps) {
  const phase: ChatPingPhase =
    pingPhase ??
    (isPinging ? "pinging_online" : pingTimedOut ? "timed_out" : "idle");
  const { kicker, label, hint, tone } = phaseCopy(phase, lastCityLabel);
  const live = driverOnline === true && tone === "default";

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        style={[
          styles.chip,
          tone === "busy" && styles.chipBusy,
          tone === "offline" && styles.chipMuted,
          tone === "warn" && styles.chipWarn,
          tone === "gps" && styles.chipWarn,
          disabled && styles.chipDisabled,
        ]}
        onPress={onPress}
        disabled={disabled || isPinging}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`${label}${hint ? `. ${hint}` : ""}`}
      >
        <View style={styles.iconWell}>
          {tone === "busy" ? (
            <ActivityIndicator
              size="small"
              color={Theme.brandBlueInk}
              style={{ transform: [{ scale: 0.62 }] }}
            />
          ) : tone === "offline" ? (
            <WifiOff size={11} color={Theme.textMutedDemo} strokeWidth={2.2} />
          ) : tone === "gps" ? (
            <MapPinOff size={11} color={Theme.warning} strokeWidth={2.2} />
          ) : (
            <Radar
              size={11}
              color={tone === "warn" ? Theme.warning : Theme.brandBlueInk}
              strokeWidth={2.2}
            />
          )}
        </View>
        <View style={styles.copy}>
          <View style={styles.titleRow}>
            <Text style={styles.kicker} numberOfLines={1}>
              {kicker}
            </Text>
            {live ? <View style={styles.liveDot} /> : null}
            <Text
              style={[
                styles.label,
                tone === "offline" && styles.labelMuted,
                (tone === "warn" || tone === "gps") && styles.labelWarn,
              ]}
              numberOfLines={1}
            >
              {label}
            </Text>
          </View>
          {hint ? (
            <Text style={styles.hint} numberOfLines={1}>
              {hint}
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 0,
    backgroundColor: Theme.screenBackground,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    gap: 8,
    minHeight: 36,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.brandBlueMist,
  },
  chipBusy: {
    backgroundColor: Theme.brandBlueSoft,
    borderColor: Theme.brandBlueRing,
  },
  chipMuted: {
    backgroundColor: Theme.surfaceForm,
    borderColor: Theme.borderLight,
  },
  chipWarn: {
    backgroundColor: Theme.warningMuted,
    borderColor: Theme.borderLight,
  },
  chipDisabled: {
    opacity: 0.45,
  },
  iconWell: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.screenBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  kicker: {
    ...partyPageChrome.label,
    color: Theme.textMutedDemo,
  },
  liveDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: Theme.positive,
  },
  label: {
    ...partyPageChrome.name,
    flexShrink: 1,
  },
  labelMuted: {
    color: Theme.textMutedDemo,
    fontStyle: "italic",
  },
  labelWarn: {
    color: Theme.warning,
  },
  hint: {
    ...partyPageChrome.hint,
  },
});
