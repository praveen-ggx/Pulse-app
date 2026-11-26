/**
 * Client profile hero — Metronic hex layout (mirrors NetworkDesktopHubHero).
 */
import { PartyAvatar } from "@/components/PartyAvatar";
import Theme from "@/constants/Theme";
import type { ClientRow } from "@/features/clients/services/clients.service";
import { formatClientPhoneDisplay } from "@/features/clients/utils/clientManagement.util";
import {
  clientProfileStyles as cpStyles,
  hubStyles as styles,
  METRONIC,
} from "@/features/clients/components/desktop/clientProfileHub.styles";
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  Camera,
  Mail,
  MapPin,
  Phone,
} from "lucide-react-native";
import { Fragment } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

type Props = {
  client: ClientRow;
  locationLabel?: string | null;
  kycScore: number;
  stats?: { value: string; label: string }[];
  onBack?: () => void;
  /** Offline clients only — tap logo to upload. */
  onAvatarPress?: () => void;
  avatarUploading?: boolean;
};

function StatusPill({ label, tone }: { label: string; tone?: "green" | "muted" | "warn" }) {
  const bg =
    tone === "green" ? "#E8FFF3" : tone === "warn" ? "#FFF8DD" : "#F1F1F4";
  const text =
    tone === "green" ? "#50CD89" : tone === "warn" ? "#F6C000" : METRONIC.subtle;
  return (
    <View style={[styles.subscribedPill, { backgroundColor: bg }]}>
      <Text style={[styles.subscribedPillText, { color: text }]}>{label}</Text>
    </View>
  );
}

export function ClientProfileHubHero({
  client,
  locationLabel,
  kycScore,
  stats,
  onBack,
  onAvatarPress,
  avatarUploading = false,
}: Props) {
  const displayName = client.name?.trim() || "Client";
  const contactPerson = client.contact_person?.trim();
  const gstin = client.gstin?.trim();
  const pan = client.pan_number?.trim();
  const industry = (client as { industry?: string | null }).industry?.trim();
  const status = (client as { client_status?: string | null }).client_status ?? "customer";
  const inApp = Boolean(client.is_integrated ?? client.linked_organization_id);
  const canEditLogo = !inApp && Boolean(onAvatarPress);
  const phoneDisplay = formatClientPhoneDisplay(client.phone);
  const phoneLine = phoneDisplay !== "—" ? phoneDisplay : null;

  return (
    <View style={styles.hero}>
      <View style={styles.heroHexOverlay} />
      {onBack ? (
        <Pressable
          style={cpStyles.heroBackCorner}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={16} color={METRONIC.text} strokeWidth={2.2} />
          <Text style={cpStyles.heroBackText}>Back</Text>
        </Pressable>
      ) : null}
      <View style={styles.heroInner}>
        <View style={[styles.heroCenter, cpStyles.heroCompactCenter]}>
          <Pressable
            onPress={canEditLogo ? onAvatarPress : undefined}
            disabled={!canEditLogo || avatarUploading}
            accessibilityRole={canEditLogo ? "button" : undefined}
            accessibilityLabel={
              canEditLogo ? `Update ${displayName} logo` : undefined
            }
            style={({ pressed }) => [
              styles.heroAvatarRing,
              pressed && canEditLogo ? { opacity: 0.9 } : null,
            ]}
          >
            <PartyAvatar
              entityType="client"
              name={displayName}
              avatarUrl={client.avatar_url}
              avatarSeed={client.avatar_seed}
              size={88}
            />
            {inApp ? (
              <View style={cpStyles.heroVerifiedBadge}>
                <BadgeCheck size={16} color={Theme.cardWhite} strokeWidth={2.2} />
              </View>
            ) : canEditLogo ? (
              <View style={cpStyles.heroVerifiedBadge}>
                {avatarUploading ? (
                  <ActivityIndicator size="small" color={Theme.cardWhite} />
                ) : (
                  <Camera size={14} color={Theme.cardWhite} strokeWidth={2.2} />
                )}
              </View>
            ) : null}
          </Pressable>

          <View style={styles.heroNameRow}>
            <Text style={styles.heroName}>{displayName.toUpperCase()}</Text>
            {inApp ? (
              <BadgeCheck size={20} color={METRONIC.link} strokeWidth={2.2} />
            ) : null}
          </View>

          <View style={styles.heroMetaRow}>
            {industry ? (
              <View style={styles.heroMetaItem}>
                <Building2 size={14} color={METRONIC.subtle} strokeWidth={2} />
                <Text style={styles.heroMetaText}>{industry}</Text>
              </View>
            ) : null}
            {locationLabel ? (
              <View style={styles.heroMetaItem}>
                <MapPin size={14} color={METRONIC.subtle} strokeWidth={2} />
                <Text style={styles.heroMetaText}>{locationLabel}</Text>
              </View>
            ) : null}
            {client.email ? (
              <View style={styles.heroMetaItem}>
                <Mail size={14} color={METRONIC.subtle} strokeWidth={2} />
                <Text style={styles.heroMetaText} numberOfLines={1}>
                  {client.email}
                </Text>
              </View>
            ) : null}
          </View>

          {contactPerson ? (
            <Text style={cpStyles.heroSubline}>{contactPerson}</Text>
          ) : null}

          <View style={cpStyles.heroTagRow}>
            <StatusPill label="CLIENT" />
            <StatusPill
              label={inApp ? "INTEGRATED" : "NOT IN APP"}
              tone={inApp ? "green" : "muted"}
            />
            <StatusPill label={status.toUpperCase()} tone="warn" />
            <StatusPill label={`KYC ${kycScore}%`} tone={kycScore >= 80 ? "green" : "warn"} />
          </View>

          {(gstin || pan || phoneLine) ? (
            <View style={styles.heroMetaRow}>
              {gstin ? (
                <Text style={styles.heroMetaText}>GSTIN {gstin}</Text>
              ) : null}
              {pan ? (
                <Text style={styles.heroMetaText}>PAN {pan}</Text>
              ) : null}
              {phoneLine ? (
                <View style={styles.heroMetaItem}>
                  <Phone size={14} color={METRONIC.subtle} strokeWidth={2} />
                  <Text style={styles.heroMetaText}>{phoneLine}</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {stats && stats.length > 0 ? (
            <View style={cpStyles.heroStatsRow}>
              {stats.map((s, i) => (
                <Fragment key={s.label}>
                  {i > 0 ? <View style={cpStyles.heroStatDivider} /> : null}
                  <View style={cpStyles.heroStatItem}>
                    <Text style={cpStyles.heroStatValue}>{s.value}</Text>
                    <Text style={cpStyles.heroStatLabel}>{s.label}</Text>
                  </View>
                </Fragment>
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}
