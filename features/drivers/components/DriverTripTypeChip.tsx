import { Theme } from "@/constants/Theme";
import {
  driverTripCardTypeLabel,
  resolveDriverTripCardType,
  type DriverTripCardType,
  type DriverTripLike,
} from "@/features/drivers/domain/driverTripDimensions";
import { StyleSheet, Text, View } from "react-native";

type Props = {
  type?: DriverTripCardType;
  trip?: DriverTripLike | null;
  isFleetDispatched?: boolean;
};

export function DriverTripTypeChip({ type, trip, isFleetDispatched = false }: Props) {
  const resolved = type ?? (trip ? resolveDriverTripCardType(trip, isFleetDispatched) : null);
  if (!resolved) return null;
  const label = driverTripCardTypeLabel(resolved);
  return (
    <View
      style={[styles.chip, styles[resolved]]}
      accessibilityRole="text"
      accessibilityLabel={`Trip type ${label}`}
    >
      <Text style={[styles.text, styles[`${resolved}Text`]]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: "center",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 118,
  },
  text: {
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.45,
    textTransform: "uppercase",
  },
  self: {
    backgroundColor: "rgba(251,191,36,0.16)",
    borderColor: "rgba(245,158,11,0.35)",
  },
  selfText: {
    color: Theme.warning,
  },
  offline: {
    backgroundColor: Theme.surface,
    borderColor: Theme.surfaceBorder,
  },
  offlineText: {
    color: Theme.primary,
  },
  fleet: {
    backgroundColor: Theme.driverEmeraldMuted,
    borderColor: Theme.driverEmeraldBorder,
  },
  fleetText: {
    color: Theme.driverEmeraldDark,
  },
  marketplace: {
    backgroundColor: Theme.brandBlueWash,
    borderColor: Theme.brandBlueRing,
  },
  marketplaceText: {
    color: Theme.primary,
  },
});
