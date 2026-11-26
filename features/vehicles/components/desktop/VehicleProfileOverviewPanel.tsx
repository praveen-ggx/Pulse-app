/**
 * Vehicle profile — Overview: identity, basic details, document validity widgets.
 */
import Theme from "@/constants/Theme";
import { hubStyles as styles } from "@/features/clients/components/desktop/clientProfileHub.styles";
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
      <View style={[mobile.kvRowStacked, last && styles.kvRowLast]}>
        <Text style={mobile.kvLabelStacked}>{label}</Text>
        <Text style={mobile.kvValueStacked} numberOfLines={3}>
          {value === "—" ? "Not set" : value}
        </Text>
      </View>
    );
  }
  return (
    <View style={[styles.kvRow, last && styles.kvRowLast]}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={styles.kvValue} numberOfLines={2}>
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
    <View style={[styles.detailsBody, compact && mobile.detailsBodyCompact, local.wrap]}>
      <View style={local.identityCard}>
        <View style={local.identityBlob} />
        <View style={local.identityTop}>
          <VehicleAvatar
            vehicleId={vehicle.id}
            vehicleNumber={vehicle.vehicle_number}
            avatarUrl={vehicle.avatar_url}
            avatarSeed={vehicle.avatar_seed}
            size={compact ? 64 : 72}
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
            <FontAwesome name="file-text-o" size={12} color={Theme.textPrimaryDark} />
            <Text style={local.quickChipText}>
              Docs {renewals > 0 ? `· ${renewals} due` : "· OK"}
            </Text>
          </Pressable>
          <Pressable style={local.quickChip} onPress={onOpenPerformance}>
            <FontAwesome name="line-chart" size={12} color={Theme.textPrimaryDark} />
            <Text style={local.quickChipText}>{tripCount} trips · P/L</Text>
          </Pressable>
          <Pressable style={local.quickChip} onPress={onOpenDrivers}>
            <FontAwesome name="user" size={12} color={Theme.textPrimaryDark} />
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
              style={[
                local.validityCard,
                {
                  borderTopColor: statusColor(doc.status),
                },
              ]}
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

      <View style={[styles.splitRow, compact && mobile.splitColumn]}>
        <View style={[styles.sidebar, compact && mobile.sidebarFull]}>
          <View style={[styles.card, compact && mobile.cardCompact, local.detailsCard]}>
            <Text style={[styles.cardTitle, compact && mobile.cardTitleCompact]}>
              Vehicle details
            </Text>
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
        </View>
        <View style={[styles.mainCol, compact && mobile.mainColFull]}>
          <View style={[styles.card, compact && mobile.cardCompact, local.detailsCard]}>
            <Text style={[styles.cardTitle, compact && mobile.cardTitleCompact]}>
              Specifications
            </Text>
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
    </View>
  );
}

const local = StyleSheet.create({
  wrap: { gap: 14 },
  identityCard: {
    backgroundColor: Theme.cardWhite,
    borderRadius: 24,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
    overflow: "hidden",
    gap: 14,
  },
  identityBlob: {
    position: "absolute",
    top: -40,
    right: -40,
    width: 120,
    height: 120,
    borderBottomLeftRadius: 120,
    backgroundColor: Theme.accentGoldMuted,
    opacity: 0.55,
  },
  identityTop: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  identityCopy: { flex: 1, minWidth: 0, gap: 4 },
  identityEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    color: Theme.textMuted,
  },
  identityName: {
    fontSize: 22,
    fontWeight: "900",
    fontStyle: "italic",
    color: Theme.textPrimaryDark,
    textTransform: "uppercase",
    letterSpacing: -0.4,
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
    backgroundColor: Theme.accentGoldMuted,
    borderWidth: 1,
    borderColor: Theme.accentGoldBorder,
  },
  badgeMuted: {
    backgroundColor: Theme.screenBackground,
    borderColor: Theme.surfaceBorder,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
    letterSpacing: 0.4,
  },
  badgeTextMuted: {
    fontSize: 9,
    fontWeight: "700",
    color: Theme.textMuted,
    letterSpacing: 0.3,
  },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quickChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: 999,
    backgroundColor: Theme.accentGold,
    borderWidth: 1,
    borderColor: Theme.accentGoldBorder,
  },
  quickChipText: {
    fontSize: 11,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
  },
  section: { gap: 8 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: Theme.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  sectionHint: { fontSize: 12, fontWeight: "600", color: Theme.textSecondary },
  validityRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  validityCard: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 110,
    backgroundColor: Theme.cardWhite,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
    borderTopWidth: 3,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 2,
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
    color: Theme.textPrimaryDark,
  },
  validityMeta: {
    fontSize: 10,
    fontWeight: "600",
    color: Theme.textMuted,
  },
  detailsCard: {
    borderRadius: 12,
    borderColor: Theme.surfaceBorder,
  },
});
