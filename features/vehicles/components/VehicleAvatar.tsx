import FontAwesome from "@expo/vector-icons/FontAwesome";
import { memo, useEffect, useState } from "react";
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import Theme from "@/constants/Theme";
import { getUser2DAvatarUriForSeed } from "@/constants/UserAvatars";
import { getSignedAvatarUrl } from "@/lib/avatarUpload";
import {
  partyAvatarBackgroundColor,
  partyAvatarInitialsTextColor,
  partyInitialsFromName,
} from "@/lib/partyAvatarDisplay";
import { formatIndianVehicleNumber } from "@/lib/format";
import { useFailedImageUriGuard } from "@/hooks/useFailedImageUriGuard";

export type VehicleAvatarProps = {
  vehicleId: string;
  vehicleNumber: string;
  avatarUrl?: string | null;
  avatarSeed?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
  /** When no photo resolves: plate tail (lists) or compact truck glyph (trip tiles). */
  fallback?: "plate" | "icon";
};

function vehiclePlateShortLabel(vehicleNumber: string): string {
  const norm = (vehicleNumber ?? "").replace(/\s/g, "");
  if (norm.length >= 4) return norm.slice(-4).toUpperCase();
  return partyInitialsFromName(formatIndianVehicleNumber(vehicleNumber) || vehicleNumber);
}

export const VehicleAvatar = memo(function VehicleAvatar({
  vehicleId,
  vehicleNumber,
  avatarUrl,
  avatarSeed,
  size = 32,
  style,
  fallback = "plate",
}: VehicleAvatarProps) {
  const displayNumber =
    formatIndianVehicleNumber(vehicleNumber) || vehicleNumber.trim() || "Vehicle";
  const seed = (avatarSeed ?? "").trim();
  const radius = Math.round(size * 0.28);
  const [resolvedUri, setResolvedUri] = useState<string | null>(null);
  const { failed: imageFailed, onError: onImageError } =
    useFailedImageUriGuard(resolvedUri);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const raw = (avatarUrl ?? "").trim();
      if (raw) {
        if (/^https?:\/\//i.test(raw)) {
          if (!cancelled) setResolvedUri(raw);
          return;
        }
        const signed = await getSignedAvatarUrl(raw);
        if (!cancelled) setResolvedUri(signed);
        return;
      }
      if (seed) {
        if (!cancelled) setResolvedUri(getUser2DAvatarUriForSeed(seed));
        return;
      }
      if (!cancelled) setResolvedUri(null);
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [avatarUrl, seed]);

  if (resolvedUri && !imageFailed) {
    return (
      <View style={[{ width: size, height: size }, style]}>
        <Image
          source={{ uri: resolvedUri }}
          style={{
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: Theme.surface,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: Theme.borderLight,
          }}
          resizeMode="cover"
          onError={onImageError}
          accessibilityIgnoresInvertColors
        />
      </View>
    );
  }

  const bg = partyAvatarBackgroundColor(vehicleId);
  const ink = partyAvatarInitialsTextColor(bg);
  return (
    <View
      style={[
        styles.plate,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: bg,
        },
        style,
      ]}
      accessibilityLabel={displayNumber}
    >
      {fallback === "icon" ? (
        <FontAwesome
          name="truck"
          size={Math.max(12, Math.round(size * 0.42))}
          color={ink}
        />
      ) : (
        <Text
          style={[
            styles.plateText,
            {
              fontSize: Math.max(8, Math.round(size * 0.28)),
              color: ink,
            },
          ]}
          numberOfLines={1}
        >
          {vehiclePlateShortLabel(displayNumber)}
        </Text>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  plate: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  plateText: {
    fontWeight: "800",
    letterSpacing: 0.3,
    fontVariant: ["tabular-nums"],
  },
});
