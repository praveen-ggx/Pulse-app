import { CenteredLoadingView } from "@/components/CenteredLoadingView";
import Theme from "@/constants/Theme";
import { peekMountedDriverDetailTrip } from "@/features/driver/components/DriverTripHistoryDetailScreen";
import { getDriverOwnedTrip } from "@/features/driver/services/driverOwnedTrip.service";
import { DriverUnifiedExpenseEntryScreen } from "@/features/trips/operations/shared/DriverUnifiedExpenseEntryScreen";
import {
  parseDriverExpenseCategoryParam,
  parseDriverExpenseKindParam,
} from "@/features/trips/operations/shared/driverExpenseCategoryNav.util";
import { getAccessibleTripById, type TripRow } from "@/features/trips/services/trips.service";
import { ROUTES } from "@/lib/routes";
import { useSafeBack } from "@/lib/useSafeBack";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function readParam(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

export default function DriverTripExpenseRoute() {
  const params = useLocalSearchParams<{
    tripId?: string | string[];
    id?: string | string[];
    entryId?: string | string[];
    category?: string | string[];
    kind?: string | string[];
  }>();
  const tripId = readParam(params.tripId) || readParam(params.id);
  const leave = useSafeBack(ROUTES.driverWalletSelf());
  const entryId = readParam(params.entryId);
  const initialCategory = parseDriverExpenseCategoryParam(readParam(params.category));
  const initialKind = parseDriverExpenseKindParam(readParam(params.kind));
  const reusedParent = tripId ? peekMountedDriverDetailTrip(tripId) : null;
  const [trip, setTrip] = useState<TripRow | null>(reusedParent);
  const [loading, setLoading] = useState(!reusedParent);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const insets = useSafeAreaInsets();

  const loadTrip = useCallback(() => {
    let mounted = true;
    if (!tripId) {
      setLoading(false);
      setError("Trip not found.");
      setTrip(null);
      return () => {
        mounted = false;
      };
    }
    const parentTrip = peekMountedDriverDetailTrip(tripId);
    if (parentTrip) {
      setTrip(parentTrip);
      setError(null);
      setLoading(false);
      return () => {
        mounted = false;
      };
    }
    setLoading(true);
    setError(null);
    void (async () => {
      const owned = await getDriverOwnedTrip(tripId);
      if (!mounted) return;
      if (owned.trip) {
        setTrip(owned.trip);
        setError(null);
        setLoading(false);
        return;
      }
      const accessible = await getAccessibleTripById(tripId);
      if (!mounted) return;
      setTrip(accessible.trip ?? null);
      setError(
        accessible.error
          ? accessible.error.message
          : accessible.trip
            ? null
            : owned.error?.message ?? "Trip not found.",
      );
      setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [tripId]);

  useEffect(() => {
    return loadTrip();
  }, [loadTrip, reloadKey]);

  return useMemo(() => {
    if (loading) return <CenteredLoadingView message="Loading expense entry..." />;
    if (error || !trip) {
      return (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 24,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            backgroundColor: Theme.screenBackground,
            gap: 12,
          }}
        >
          <Text
            style={{
              fontSize: 16,
              fontWeight: "800",
              color: Theme.textBody,
              textAlign: "center",
            }}
          >
            Couldn’t open expense
          </Text>
          <Text
            style={{
              fontSize: 14,
              fontWeight: "500",
              color: Theme.textMuted,
              textAlign: "center",
              lineHeight: 20,
            }}
          >
            {error ?? "Trip not found"}
          </Text>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
            {tripId ? (
              <Pressable
                onPress={() => setReloadKey((k) => k + 1)}
                accessibilityRole="button"
                style={{
                  minHeight: 44,
                  paddingHorizontal: 16,
                  borderRadius: 12,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: Theme.primary,
                }}
              >
                <Text style={{ color: Theme.textOnDark, fontWeight: "700", fontSize: 14 }}>
                  Retry
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={leave}
              accessibilityRole="button"
              style={{
                minHeight: 44,
                paddingHorizontal: 16,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1,
                borderColor: Theme.borderMedium,
                backgroundColor: Theme.whiteMuted,
              }}
            >
              <Text style={{ color: Theme.textBody, fontWeight: "700", fontSize: 14 }}>
                Go back
              </Text>
            </Pressable>
          </View>
        </View>
      );
    }

    return (
      <DriverUnifiedExpenseEntryScreen
        trip={trip}
        entryId={entryId || null}
        initialKind={initialKind}
        initialOtherCategory={initialCategory}
      />
    );
  }, [
    entryId,
    error,
    initialCategory,
    initialKind,
    insets.bottom,
    insets.top,
    leave,
    loading,
    trip,
    tripId,
  ]);
}
