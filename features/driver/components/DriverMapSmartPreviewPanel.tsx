/**
 * Bottom smart preview on the driver full / half map — distance, ETA, stop
 * corridor, and Route / Navigate. Single focused card (no duplicate top overlays).
 */
import Theme from "@/constants/Theme";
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

function compactPlace(raw: string | null | undefined): string {
  const t = (raw ?? "").trim();
  if (!t) return "—";
  const parts = t.split("•").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return parts.slice(0, 2).join(" · ");
  const comma = t.indexOf(",");
  return comma > 24 ? t.slice(0, comma).trim() : t;
}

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

  const toLabel = (targetLabel?.trim() || "pickup").toUpperCase();
  const dist = pickupDistanceDisplay?.trim() || "—";
  const corridor = tripDistanceDisplay?.trim() || null;
  const eta = etaDisplay?.trim() || null;
  const pickup = compactPlace(pickupLabel);
  const drop = compactPlace(dropLabel);
  const showStops = Boolean(pickupLabel || dropLabel);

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
        {/* Hero metrics */}
        <View style={styles.hero}>
          <View style={styles.heroLeft}>
            <View style={styles.heroEyebrowRow}>
              <View
                style={[
                  styles.liveDot,
                  { backgroundColor: colors.emerald },
                ]}
              />
              <Text style={[styles.eyebrow, { color: colors.emerald }]}>
                TO {toLabel}
              </Text>
            </View>
            <Text style={[styles.distance, { color: colors.text }]} numberOfLines={1}>
              {dist}
            </Text>
          </View>
          <View style={styles.metricCol}>
            {eta ? (
              <View
                style={[
                  styles.metricPill,
                  { backgroundColor: colors.emeraldMuted },
                ]}
              >
                <Text style={[styles.metricPillLabel, { color: colors.emerald }]}>
                  ETA
                </Text>
                <Text style={[styles.metricPillValue, { color: colors.text }]} numberOfLines={1}>
                  {eta}
                </Text>
              </View>
            ) : null}
            {corridor ? (
              <View
                style={[
                  styles.metricPill,
                  { backgroundColor: Theme.driverJobTagMuted },
                ]}
              >
                <Text
                  style={[styles.metricPillLabel, { color: colors.textMuted }]}
                >
                  CORRIDOR
                </Text>
                <Text style={[styles.metricPillValue, { color: colors.text }]} numberOfLines={1}>
                  {corridor}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Compact corridor timeline */}
        {showStops ? (
          <View style={[styles.routeStrip, { borderTopColor: colors.border }]}>
            <View style={styles.stopRow}>
              <View style={styles.railCol}>
                <View
                  style={[styles.dot, { backgroundColor: Theme.driverEmerald }]}
                />
                <View
                  style={[styles.rail, { backgroundColor: colors.border }]}
                />
              </View>
              <View style={styles.stopCopy}>
                <Text
                  style={[styles.stopKind, { color: Theme.driverEmerald }]}
                >
                  PICKUP
                </Text>
                <Text
                  style={[styles.stopText, { color: colors.text }]}
                  numberOfLines={1}
                >
                  {pickup}
                </Text>
              </View>
            </View>
            <View style={styles.stopRow}>
              <View style={styles.railCol}>
                <View
                  style={[styles.dot, { backgroundColor: Theme.driverGold }]}
                />
              </View>
              <View style={styles.stopCopy}>
                <Text style={[styles.stopKind, { color: Theme.driverGold }]}>
                  DROP
                </Text>
                <Text
                  style={[styles.stopText, { color: colors.text }]}
                  numberOfLines={1}
                >
                  {drop}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* Actions — Navigate is primary */}
        {onViewRoute || onNavigate ? (
          <View style={styles.actions}>
            {onViewRoute ? (
              <Pressable
                onPress={onViewRoute}
                accessibilityRole="button"
                accessibilityLabel="Fit route on map"
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.actionGhost,
                  {
                    borderColor: colors.border,
                    backgroundColor: Theme.surface,
                    opacity: pressed ? 0.88 : 1,
                  },
                ]}
              >
                <Route size={14} color={colors.emerald} strokeWidth={2.5} />
                <Text style={[styles.actionGhostText, { color: colors.text }]}>
                  Fit route
                </Text>
              </Pressable>
            ) : null}
            {onNavigate ? (
              <Pressable
                onPress={onNavigate}
                accessibilityRole="button"
                accessibilityLabel="Navigate to target"
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.actionPrimary,
                  {
                    backgroundColor: colors.emerald,
                    opacity: pressed ? 0.9 : 1,
                    flex: onViewRoute ? 1.35 : 1,
                  },
                ]}
              >
                <Navigation
                  size={14}
                  color={Theme.buttonDarkText}
                  strokeWidth={2.5}
                />
                <Text style={styles.actionPrimaryText}>Navigate</Text>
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
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 12,
    ...Platform.select({
      ios: {
        shadowColor: "#0f172a",
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.16,
        shadowRadius: 22,
      },
      android: { elevation: 12 },
      default: {},
    }),
  },
  idleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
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
  hero: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  heroLeft: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  heroEyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.55,
  },
  title: {
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  distance: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.8,
    lineHeight: 32,
  },
  meta: {
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 16,
  },
  metricCol: {
    alignItems: "stretch",
    gap: 6,
    flexShrink: 0,
    minWidth: 108,
    maxWidth: 132,
  },
  metricPill: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 1,
  },
  metricPillLabel: {
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  metricPillValue: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  routeStrip: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    gap: 2,
  },
  stopRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 10,
    minHeight: 36,
  },
  railCol: {
    width: 12,
    alignItems: "center",
    paddingTop: 4,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: Theme.surface,
  },
  rail: {
    width: 2,
    flex: 1,
    minHeight: 14,
    marginTop: 2,
    borderRadius: 1,
  },
  stopCopy: {
    flex: 1,
    minWidth: 0,
    paddingBottom: 6,
    gap: 1,
  },
  stopKind: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.55,
  },
  stopText: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: -0.15,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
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
