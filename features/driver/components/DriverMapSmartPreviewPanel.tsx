/**
 * Bottom smart preview on the driver full / half map — pickup distance, corridor,
 * and Route / Navigate actions so the driver can preview the trip without leaving map.
 */
import Theme from "@/constants/Theme";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { MapPinned, Navigation, Route } from "lucide-react-native";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

export type DriverMapSmartPreviewColors = {
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  emerald: string;
  emeraldMuted: string;
};

type Props = {
  colors: DriverMapSmartPreviewColors;
  bottomInset?: number;
  /** Idle GPS map (no active assignment). */
  idle?: boolean;
  locationLabel?: string | null;
  isOnline?: boolean;
  pickupLabel?: string | null;
  dropLabel?: string | null;
  /** Live distance to pickup (or current guidance target). */
  pickupDistanceDisplay?: string | null;
  /** Corridor distance pickup → drop. */
  tripDistanceDisplay?: string | null;
  etaDisplay?: string | null;
  targetLabel?: string | null;
  onViewRoute?: () => void;
  onNavigate?: () => void;
};

export function DriverMapSmartPreviewPanel({
  colors,
  bottomInset = 16,
  idle = false,
  locationLabel,
  isOnline = false,
  pickupLabel,
  dropLabel,
  pickupDistanceDisplay,
  tripDistanceDisplay,
  etaDisplay,
  targetLabel,
  onViewRoute,
  onNavigate,
}: Props) {
  if (idle) {
    return (
      <View
        pointerEvents="box-none"
        style={[styles.shell, { bottom: bottomInset }]}
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.idleRow}>
            <View
              style={[
                styles.iconWell,
                { backgroundColor: colors.emeraldMuted },
              ]}
            >
              <MapPinned size={16} color={colors.emerald} strokeWidth={2.4} />
            </View>
            <View style={styles.copy}>
              <Text style={[styles.eyebrow, { color: colors.emerald }]}>
                {isOnline ? "LIVE · ONLINE" : "MAP PREVIEW"}
              </Text>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                {locationLabel?.trim() || "Your current area"}
              </Text>
              <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={2}>
                {isOnline
                  ? "Waiting for an assignment — pickup distance and route appear here."
                  : "Go online to preview pickup distance and the trip route."}
              </Text>
            </View>
          </View>
        </View>
      </View>
    );
  }

  const toLabel = targetLabel?.trim() || "pickup";
  const dist = pickupDistanceDisplay?.trim() || "—";
  const corridor = tripDistanceDisplay?.trim() || null;
  const eta = etaDisplay?.trim() || null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.shell, { bottom: bottomInset }]}
    >
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.topRow}>
          <View
            style={[
              styles.iconWell,
              { backgroundColor: colors.emeraldMuted },
            ]}
          >
            <Navigation size={15} color={colors.emerald} strokeWidth={2.5} />
          </View>
          <View style={styles.copy}>
            <Text style={[styles.eyebrow, { color: colors.emerald }]}>
              TO {toLabel.toUpperCase()}
            </Text>
            <Text style={[styles.distance, { color: colors.text }]} numberOfLines={1}>
              {dist}
              {eta ? (
                <Text style={[styles.etaInline, { color: colors.textMuted }]}>
                  {` · ETA ${eta}`}
                </Text>
              ) : null}
            </Text>
            {corridor ? (
              <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
                Trip corridor {corridor}
              </Text>
            ) : null}
          </View>
        </View>

        {(pickupLabel || dropLabel) ? (
          <View style={[styles.routeStrip, { borderTopColor: colors.border }]}>
            <View style={styles.stopRow}>
              <View style={[styles.dot, { backgroundColor: Theme.driverEmerald }]} />
              <Text style={[styles.stopText, { color: colors.text }]} numberOfLines={1}>
                {pickupLabel?.trim() || "Pickup"}
              </Text>
            </View>
            <View style={[styles.rail, { backgroundColor: colors.border }]} />
            <View style={styles.stopRow}>
              <View style={[styles.dot, { backgroundColor: Theme.driverGold }]} />
              <Text style={[styles.stopText, { color: colors.text }]} numberOfLines={1}>
                {dropLabel?.trim() || "Drop"}
              </Text>
            </View>
          </View>
        ) : null}

        {(onViewRoute || onNavigate) ? (
          <View style={styles.actions}>
            {onViewRoute ? (
              <Pressable
                onPress={onViewRoute}
                accessibilityRole="button"
                accessibilityLabel="View route on map"
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.actionPrimary,
                  {
                    backgroundColor: colors.emerald,
                    opacity: pressed ? 0.9 : 1,
                  },
                ]}
              >
                <Route size={14} color={Theme.buttonDarkText} strokeWidth={2.5} />
                <Text style={styles.actionPrimaryText}>Route</Text>
              </Pressable>
            ) : null}
            {onNavigate ? (
              <Pressable
                onPress={onNavigate}
                accessibilityRole="button"
                accessibilityLabel="Navigate to pickup"
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.actionGhost,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.emeraldMuted,
                    opacity: pressed ? 0.9 : 1,
                  },
                ]}
              >
                <FontAwesome name="location-arrow" size={12} color={colors.emerald} />
                <Text style={[styles.actionGhostText, { color: colors.emerald }]}>
                  Navigate
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: "absolute",
    left: 14,
    right: 14,
    zIndex: 55,
    elevation: 12,
  },
  card: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 10,
    ...Platform.select({
      ios: {
        shadowColor: "#0f172a",
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.14,
        shadowRadius: 18,
      },
      android: { elevation: 10 },
      default: {},
    }),
  },
  idleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconWell: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  distance: {
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  etaInline: {
    fontSize: 13,
    fontWeight: "700",
  },
  meta: {
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 16,
  },
  routeStrip: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    gap: 4,
  },
  stopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rail: {
    width: 2,
    height: 8,
    marginLeft: 3,
    borderRadius: 1,
  },
  stopText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: "700",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 12,
  },
  actionPrimary: {},
  actionPrimaryText: {
    fontSize: 14,
    fontWeight: "800",
    color: Theme.buttonDarkText,
  },
  actionGhost: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionGhostText: {
    fontSize: 14,
    fontWeight: "800",
  },
});
