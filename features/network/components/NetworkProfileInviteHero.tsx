/**
 * Invitation-style profile hero — decorative cover, centered avatar, meta chips.
 */
import { PartyAvatar } from "@/components/PartyAvatar";
import { PartyEntityAvatarGlow } from "@/components/PartyEntityAvatarGlow";
import Theme from "@/constants/Theme";
import { OrgVerificationBadges } from "@/features/network/components/OrgVerificationBadges";
import { NetworkProfileAvatarRating } from "@/features/network/components/desktop/NetworkDesktopSalesStars";
import { networkProfileInviteStyles as s } from "@/features/network/components/networkProfileInvite.styles";
import { publicProfileInviteCompact as compactS } from "@/features/party/components/publicProfileMobile.styles";
import {
  resolveOrgVerificationState,
  type OrgVerificationState,
} from "@/features/network/utils/orgVerification.util";
import {
  partyAccentFromConnectionRole,
  type PartyRoleLabel,
} from "@/lib/partyEntityAccent";
import type { PartyEntityType } from "@/lib/partyAvatarDisplay";
import { Camera, MapPin, Phone, Verified } from "lucide-react-native";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

export type NetworkProfileInviteHeroProps = {
  name: string;
  subtitle: string;
  roleLabel: PartyRoleLabel;
  linkLabel: string;
  linkLive?: boolean;
  ratingDisplay: string;
  ratingEmpty?: boolean;
  entityType: PartyEntityType;
  avatarUrl?: string | null;
  avatarSeed?: string | null;
  showVerified?: boolean;
  /** Explicit KYC state for Verified / Not verified tags. */
  verificationState?: OrgVerificationState;
  /** When false, hide verification tags (e.g. some driver views). Default true. */
  showVerificationTags?: boolean;
  metaChips?: { label: string }[];
  phone?: string | null;
  onPressPhone?: () => void;
  /** Offline parties: tap avatar to update logo. */
  onAvatarPress?: () => void;
  avatarUploading?: boolean;
  avatarSize?: number;
  style?: StyleProp<ViewStyle>;
  footer?: ReactNode;
  /** Narrow phones — tighter cover, type, and stat band. */
  compact?: boolean;
  /** Sits in the cover row with the role badge and platform pill. */
  headerLeading?: ReactNode;
};

function roleToEntityType(role: PartyRoleLabel): PartyEntityType {
  if (role === "DRIVER") return "driver";
  if (role === "SUPPLIER") return "supplier";
  if (role === "VEHICLE") return "vehicle";
  return "client";
}

export function NetworkProfileInviteHero({
  name,
  subtitle,
  roleLabel,
  linkLabel,
  linkLive = false,
  ratingDisplay,
  ratingEmpty = false,
  entityType,
  avatarUrl,
  avatarSeed,
  showVerified = false,
  verificationState: verificationStateProp,
  showVerificationTags = true,
  metaChips,
  phone,
  onPressPhone,
  onAvatarPress,
  avatarUploading = false,
  avatarSize = 96,
  style,
  footer,
  compact = false,
  headerLeading,
}: NetworkProfileInviteHeroProps) {
  const accent = partyAccentFromConnectionRole(roleLabel);
  const resolvedEntity = entityType ?? roleToEntityType(roleLabel);
  const resolvedAvatarSize = compact ? Math.min(avatarSize, 88) : Math.max(avatarSize, 96);
  const verificationState: OrgVerificationState =
    verificationStateProp ??
    resolveOrgVerificationState({ is_kyc_verified: showVerified });
  const isKycVerified = verificationState === "verified";
  const chips =
    metaChips ??
    (subtitle.trim().length > 0
      ? [{ label: subtitle }]
      : []);
  const parsedRating = Number(String(ratingDisplay).replace(/[^\d.]/g, ""));
  const ratingValue =
    ratingEmpty || !Number.isFinite(parsedRating) ? null : parsedRating;

  return (
    <View style={{ width: "100%", alignItems: "center" }}>
    <View style={[s.card, compact && compactS.card, style]}>
      <View style={[s.inviteCover, compact && compactS.inviteCover]}>
        <View style={s.coverOrbLarge} />
        <View style={s.coverOrbSmall} />
        <View style={s.coverPlane} />
        <View style={s.cardHeader}>
          <View style={s.cardHeaderLead}>
            {headerLeading}
            <View style={s.roleBadge}>
              <Text
                style={[s.roleBadgeText, compact && compactS.roleBadgeText]}
                numberOfLines={1}
              >
                ROLE {roleLabel}
              </Text>
            </View>
          </View>
          <View style={[s.statusPill, linkLive && s.statusPillLive]}>
            <Text style={[s.statusPillText, compact && compactS.statusPillText]}>
              {linkLabel}
            </Text>
          </View>
        </View>
      </View>

      <View style={[s.inviteBody, compact && compactS.inviteBody]}>
        <View style={[s.avatarLift, compact && compactS.avatarLift]}>
          <View style={{ position: "relative", alignItems: "center" }}>
            <Pressable
              onPress={onAvatarPress}
              disabled={!onAvatarPress || avatarUploading}
              accessibilityRole={onAvatarPress ? "button" : undefined}
              accessibilityLabel={
                onAvatarPress ? `Update ${name} logo` : undefined
              }
              style={({ pressed }) => [
                pressed && onAvatarPress ? { opacity: 0.9 } : null,
              ]}
            >
              <PartyEntityAvatarGlow accent={accent} size={resolvedAvatarSize}>
                <PartyAvatar
                  name={name}
                  avatarUrl={avatarUrl}
                  avatarSeed={avatarSeed}
                  entityType={resolvedEntity}
                  size={resolvedAvatarSize}
                  borderStyle={{ borderWidth: 0 }}
                  style={{ borderWidth: 0 }}
                />
              </PartyEntityAvatarGlow>
              {onAvatarPress ? (
                <View style={s.avatarCameraBadge} pointerEvents="none">
                  {avatarUploading ? (
                    <ActivityIndicator size="small" color={Theme.textOnPrimary} />
                  ) : (
                    <Camera
                      size={compact ? 10 : 11}
                      color={Theme.textOnPrimary}
                      strokeWidth={2.4}
                    />
                  )}
                </View>
              ) : null}
            </Pressable>
            {isKycVerified ? (
              <View style={s.verifiedDot} pointerEvents="none">
                <Verified size={10} color={Theme.textOnPrimary} strokeWidth={2.6} />
              </View>
            ) : null}
          </View>
          <NetworkProfileAvatarRating
            rating={ratingValue}
            size={compact ? 10 : 11}
            compact={compact}
          />
        </View>

        <View style={s.innerText}>
          <Text style={[s.name, compact && compactS.name]} numberOfLines={1}>
            {name.toUpperCase()}
          </Text>
          {subtitle ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "100%" }}>
              <MapPin size={compact ? 8 : 9} color={Theme.textMutedDemo} strokeWidth={2} />
              <Text style={[s.subtitle, compact && compactS.subtitle]} numberOfLines={2}>
                {subtitle}
              </Text>
            </View>
          ) : null}
          {chips.length > 0 ? (
            <View style={s.metaRow}>
              {chips.map((chip) => (
                <View key={chip.label} style={s.metaChip}>
                  <Text style={[s.metaChipText, compact && compactS.metaChipText]} numberOfLines={1}>
                    {chip.label}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </View>

      {phone ? (
        <Pressable
          onPress={onPressPhone}
          disabled={!onPressPhone}
          style={({ pressed }) => [
            s.innerBand,
            s.innerBandPhone,
            pressed && onPressPhone && { opacity: 0.9 },
          ]}
          accessibilityRole={onPressPhone ? "button" : undefined}
          accessibilityLabel={onPressPhone ? `Call ${phone}` : undefined}
        >
          <View style={s.phoneBandIcon}>
            <Phone size={14} color={Theme.primary} strokeWidth={2.2} />
          </View>
          <View style={s.phoneBandCol}>
            <Text style={s.phoneBandLabel}>PHONE</Text>
            <Text style={[s.phoneBandValue, compact && compactS.phoneBandValue]} numberOfLines={1}>
              {phone}
            </Text>
          </View>
        </Pressable>
      ) : null}
      {footer}
    </View>
    {showVerificationTags ? (
      <OrgVerificationBadges
        state={verificationState}
        compact={compact}
        style={{ marginTop: 8 }}
      />
    ) : null}
    </View>
  );
}

export type NetworkProfileInviteStatsProps = {
  items: { label: string; value: string; live?: boolean }[];
  style?: StyleProp<ViewStyle>;
};

export function NetworkProfileInviteStats({
  items,
  style,
  compact = false,
}: NetworkProfileInviteStatsProps & { compact?: boolean }) {
  return (
    <View style={[s.statsBand, compact && compactS.statsBand, style]}>
      {items.map((item, idx) => (
        <View key={item.label} style={{ flex: 1, flexDirection: "row", minWidth: 0 }}>
          {idx > 0 ? <View style={s.statCellDivider} /> : null}
          <View style={[s.statCell, compact && compactS.statCell]}>
            <Text style={[s.statLabel, compact && compactS.statLabel]} numberOfLines={1}>
              {item.label}
            </Text>
            <Text
              style={[s.statValue, compact && compactS.statValue, item.live && s.statValueLive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {item.value}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}
