import { CenteredLoadingView } from "@/components/CenteredLoadingView";
import { ContentErrorState } from "@/components/ContentErrorState";
import Theme from "@/constants/Theme";
import { useOrganization } from "@/contexts/OrganizationContext";
import { getVehicleTripCount } from "@/features/trips/services/trips.service";
import {
  VehicleProfileHub,
  type VehicleProfileTab,
} from "@/features/vehicles/components/desktop/VehicleProfileHub";
import { useVehicleAnalyticsData } from "@/features/vehicles/hooks/useVehicleAnalyticsData";
import { getVehicleById } from "@/features/vehicles/services/vehicles.service";
import type { VehicleRow } from "@/features/vehicles/services/vehicles.service";
import type { VehicleDocuments } from "@/features/vehicles/utils/vehicleDocuments.util";
import { useMemberAccess } from "@/lib/useMemberAccess";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = {
  vehicleId: string;
  onBack: () => void;
};

function parseTab(raw: unknown): VehicleProfileTab | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || !value.trim()) return undefined;
  const key = value.trim().toUpperCase();
  if (key === "DOCUMENTS" || key === "DOCS") return "DOCUMENTS";
  if (key === "PERFORMANCE" || key === "PNL" || key === "FINANCE") return "PERFORMANCE";
  if (key === "DRIVERS" || key === "DRIVER") return "DRIVERS";
  if (key === "OVERVIEW" || key === "DETAILS") return "OVERVIEW";
  return undefined;
}

export function VehicleProfileScreen({ vehicleId, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const { currentOrganization } = useOrganization();
  const orgId = currentOrganization?.id ?? null;
  const { can: canSurface } = useMemberAccess();
  const canEditDocuments = canSurface("fleet.vehicles.documents");
  const params = useLocalSearchParams<{ tab?: string | string[] }>();
  const initialTab = useMemo(() => parseTab(params.tab), [params.tab]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [vehicle, setVehicle] = useState<VehicleRow | null>(null);
  const [tripCount, setTripCount] = useState(0);

  const analytics = useVehicleAnalyticsData(vehicleId);

  const load = useCallback(async () => {
    if (!orgId || !vehicleId) return;
    setLoading(true);
    setError(null);
    try {
      const [vehicleRes, tripCountRes] = await Promise.all([
        getVehicleById(orgId, vehicleId),
        getVehicleTripCount(orgId, vehicleId),
      ]);
      if (vehicleRes.error || !vehicleRes.vehicle) {
        throw vehicleRes.error ?? new Error("Vehicle not found");
      }
      setVehicle(vehicleRes.vehicle);
      setTripCount(tripCountRes.count);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load vehicle");
    } finally {
      setLoading(false);
    }
  }, [orgId, vehicleId]);

  useEffect(() => {
    void load();
  }, [load]);

  const onDocumentsUpdated = useCallback((docs: VehicleDocuments) => {
    setVehicle((v) => (v ? { ...v, documents: docs } : null));
  }, []);

  if (!orgId || loading) return <CenteredLoadingView />;
  if (error || !vehicle) {
    return (
      <ContentErrorState
        variant="generic"
        message={error ?? "Vehicle not found"}
        onRetry={() => void load()}
      />
    );
  }

  const missionRows = analytics.missionRows.map((row) => ({
    trip: row.trip,
    sales: row.sales,
    expense: row.expense,
    profit: row.profit,
    margin: row.margin,
    expenseLines: row.expenseLines,
  }));

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: Theme.screenBackground,
        paddingTop: insets.top,
      }}
    >
      <VehicleProfileHub
        vehicle={vehicle}
        tripCount={Math.max(tripCount, analytics.vehicleTrips.length)}
        onBack={onBack}
        organizationId={orgId}
        canEditDocuments={canEditDocuments}
        onDocumentsUpdated={onDocumentsUpdated}
        presentation="page"
        initialTab={initialTab}
        missionRows={missionRows}
        analyticsLoading={analytics.loading}
      />
    </View>
  );
}
