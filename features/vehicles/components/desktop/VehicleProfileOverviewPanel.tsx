/**
 * Vehicle profile — Overview: identity, basic details, document validity widgets.
 * Aligned with party profile chrome (brand blue, no décor blobs, equal columns).
 */
import Theme from "@/constants/Theme";
import { profileHubLayoutStyles as mobile } from "@/features/party/components/profileHubLayout.styles";
import { useProfileHubCompact } from "@/features/party/hooks/useProfileHubCompact";
import {
  computeDocExpiry,
  type DocExpiry,
} from "@/features/vehicles/components/analytics/analyticsUtils";
import { VehicleAvatar } from "@/features/vehicles/components/VehicleAvatar";
import type { VehicleRow } from "@/features/vehicles/services/vehicles.service";
import { formatIndianVehicleNumber } from "@/lib/format";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type Props = {
  vehicle: VehicleRow;
  tripCount: number;
  onOpenDocuments?: () => void;
  onOpenPerformance?: () => void;
  onOpenDrivers?: () => void;
};

function HighlightRow({
  label,
  value,
  last,
  compact,
}: {
  label: string;
  value: string;
  last?: boolean;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <View style={[local.kvStacked, last && local.kvLast]}>
        <Text style={local.kvLabel}>{label}</Text>
        <Text style={local.kvValueStacked} numberOfLines={3}>
          {value === "—" ? "Not set" : value}
        </Text>
      </View>
    );
  }
  return (
    <View style={[local.kvRow, last && local.kvLast]}>
      <Text style={local.kvLabel}>{label}</Text>
      <Text style={local.kvValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function statusColor(status: DocExpiry["status"]): string {
  switch (status) {
    case "valid":
      return Theme.positive;
    case "expiringSoon":
      return Theme.accentGold;
    case "expired":
      return Theme.destructive;
    default:
      return Theme.textMuted;
  }
}

function statusLabel(status: DocExpiry["status"]): string {
  switch (status) {
    case "valid":
      return "Valid";
    case "expiringSoon":
      return "Expiring";
    case "expired":
      return "Expired";
    default:
      return "Missing";
  }
}

export function VehicleProfileOverviewPanel({
  vehicle,
  tripCount,
  onOpenDocuments,
  onOpenPerformance,
  onOpenDrivers,
}: Props) {
  const compact = useProfileHubCompact();
  const rowProps = { compact };
  const plate =
    formatIndianVehicleNumber(vehicle.vehicle_number) ||
    vehicle.vehicle_number ||
    "Vehicle";
  const docs = useMemo(() => computeDocExpiry(vehicle), [vehicle]);
  const renewals = docs.filter(
    (d) => d.status === "expired" || d.status === "expiringSoon" || d.status === "missing",
  ).length;

  return (
    <View style={[local.wrap, compact && mobile.detailsBodyCompact]}>
      <View style={local.identityCard}>
        <View style={local.identityTop}>
          <VehicleAvatar
            vehicleId={vehicle.id}
            vehicleNumber={vehicle.vehicle_number}
            avatarUrl={vehicle.avatar_url}
            avatarSeed={vehicle.avatar_seed}
            size={compact ? 52 : 56}
          />
          <View style={local.identityCopy}>
            <Text style={local.identityEyebrow}>Fleet vehicle</Text>
            <Text style={local.identityName} numberOfLines={1}>
              {plate}
            </Text>
            <Text style={local.identityMeta} numberOfLines={2}>
              {[vehicle.vehicle_type, vehicle.vehicle_body_type, vehicle.capacity]
                .filter(Boolean)
                .join(" · ") || "Specs not set"}
            </Text>
            <View style={local.badgeRow}>
              <View style={local.badge}>
                <Text style={local.badgeText}>
                  {(vehicle.status ?? "active").toUpperCase()}
                </Text>
              </View>
              <View style={[local.badge, local.badgeMuted]}>
                <Text style={local.badgeTextMuted}>
                  {vehicle.type === "owned" ? "Owned fleet" : "Partner / adhoc"}
                </Text>
              </View>
            </View>
          </View>
        </View>

        <View style={local.quickRow}>
          <Pressable style={local.quickChip} onPress={onOpenDocuments}>
            <FontAwesome name="file-text-o" size={11} color={Theme.buttonPrimaryText} />
            <Text style={local.quickChipText}>
              Docs {renewals > 0 ? `· ${renewals} due` : "· OK"}
            </Text>
          </Pressable>
          <Pressable style={local.quickChip} onPress={onOpenPerformance}>
            <FontAwesome name="line-chart" size={11} color={Theme.buttonPrimaryText} />
            <Text style={local.quickChipText}>{tripCount} trips · P/L</Text>
          </Pressable>
          <Pressable style={local.quickChip} onPress={onOpenDrivers}>
            <FontAwesome name="user" size={11} color={Theme.buttonPrimaryText} />
            <Text style={local.quickChipText}>Drivers</Text>
          </Pressable>
        </View>
      </View>

      <View style={local.section}>
        <Text style={local.sectionTitle}>Document validity</Text>
        <Text style={local.sectionHint}>
          Tap Documents to attach or renew RC, insurance, fitness, and PUC
        </Text>
        <View style={local.validityRow}>
          {docs.map((doc) => (
            <Pressable
              key={doc.key}
              onPress={onOpenDocuments}
              style={local.validityCard}
            >
              <Text style={[local.validityStatus, { color: statusColor(doc.status) }]}>
                {statusLabel(doc.status)}
              </Text>
              <Text style={local.validityLabel}>{doc.label}</Text>
              <Text style={local.validityMeta}>
                {doc.expiryDate
                  ? doc.daysRemaining != null && doc.daysRemaining < 0
                    ? `${Math.abs(doc.daysRemaining)}d overdue`
                    : doc.daysRemaining != null
                      ? `${doc.daysRemaining}d left`
                      : doc.expiryDate
                  : "Not on file"}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[local.splitRow, compact && local.splitStack]}>
        <View style={[local.colCard, compact && local.colCardFull]}>
          <Text style={local.cardTitle}>Vehicle details</Text>
          <HighlightRow label="Registration" value={plate} {...rowProps} />
          <HighlightRow label="Type" value={vehicle.vehicle_type ?? "—"} {...rowProps} />
          <HighlightRow label="Body" value={vehicle.vehicle_body_type ?? "—"} {...rowProps} />
          <HighlightRow label="Capacity" value={vehicle.capacity ?? "—"} {...rowProps} />
          <HighlightRow label="Axle" value={vehicle.vehicle_axle ?? "—"} {...rowProps} />
          <HighlightRow
            label="Status"
            value={(vehicle.status ?? "active").toUpperCase()}
            last
            {...rowProps}
          />
        </View>
        <View style={[local.colCard, compact && local.colCardFull]}>
          <Text style={local.cardTitle}>Specifications</Text>
          <HighlightRow label="Brand" value={vehicle.vehicle_brand ?? "—"} {...rowProps} />
          <HighlightRow label="Model" value={vehicle.vehicle_model ?? "—"} {...rowProps} />
          <HighlightRow label="Size" value={vehicle.vehicle_size ?? "—"} {...rowProps} />
          <HighlightRow
            label="Ownership"
            value={vehicle.type === "owned" ? "Organization fleet" : "Partner / adhoc"}
            {...rowProps}
          />
          <HighlightRow
            label="Utilization"
            value={
              tripCount > 0
                ? `${tripCount} trips on this registration`
                : "No trips logged yet"
            }
            last
            {...rowProps}
          />
        </View>
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  wrap: { width: "100%", gap: 14 },
  identityCard: {
    backgroundColor: Theme.cardWhite,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
    gap: 12,
  },
  identityTop: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  identityCopy: { flex: 1, minWidth: 0, gap: 3 },
  identityEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    color: Theme.textRouteCard,
  },
  identityName: {
    fontSize: 18,
    fontWeight: "800",
    color: Theme.brandBlueInk,
    letterSpacing: -0.2,
  },
  identityMeta: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textSecondary,
  },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: Theme.positiveMuted,
    borderWidth: 1,
    borderColor: "rgba(21, 128, 61, 0.28)",
  },
  badgeMuted: {
    backgroundColor: Theme.brandBlueMist,
    borderColor: Theme.brandBlue,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: Theme.positive,
    letterSpacing: 0.4,
  },
  badgeTextMuted: {
    fontSize: 9,
    fontWeight: "700",
    color: Theme.brandBlueInk,
    letterSpacing: 0.3,
  },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quickChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 34,
    borderRadius: Theme.buttonPrimaryRadius,
    backgroundColor: Theme.brandBlue,
    borderWidth: Theme.buttonPrimaryBorderWidth,
    borderColor: Theme.buttonPrimaryBorder,
  },
  quickChipText: {
    fontSize: 11,
    fontWeight: "800",
    color: Theme.buttonPrimaryText,
  },
  section: { gap: 8 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: Theme.brandBlueInk,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  sectionHint: { fontSize: 12, fontWeight: "600", color: Theme.textMuted },
  validityRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  validityCard: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 120,
    backgroundColor: Theme.cardWhite,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 3,
  },
  validityStatus: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  validityLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: Theme.brandBlueInk,
  },
  validityMeta: {
    fontSize: 10,
    fontWeight: "600",
    color: Theme.textMuted,
  },
  splitRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 12,
    width: "100%",
  },
  splitStack: {
    flexDirection: "column",
  },
  colCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.brandBlue,
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  colCardFull: {
    width: "100%",
    flex: undefined,
  },
  cardTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: Theme.brandBlueInk,
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  kvRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.brandBlue,
  },
  kvStacked: {
    gap: 2,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.brandBlue,
  },
  kvLast: {
    borderBottomWidth: 0,
    paddingBottom: 2,
  },
  kvLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.textMuted,
    flexShrink: 0,
    minWidth: 88,
  },
  kvValue: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: "700",
    color: Theme.brandBlueInk,
    textAlign: "right",
  },
  kvValueStacked: {
    fontSize: 13,
    fontWeight: "700",
    color: Theme.brandBlueInk,
  },
});
