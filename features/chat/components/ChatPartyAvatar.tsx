import { Avatar } from "@/components/Avatar";
import type { AvatarParty } from "@/lib/avatarContext";
import type { ResolvedPartyAvatarIdentity } from "@/lib/entityIdentity";

export type ChatPartyAvatarProps = {
  identity: ResolvedPartyAvatarIdentity;
  size: number;
  /** Current viewer's own message — shows personal photo per dual-identity rules. */
  isOwnUser?: boolean;
  userAvatarUrl?: string | null;
  userAvatarSeed?: string | null;
  userOrgLogoUrl?: string | null;
  userOrgOwnerAvatarSeed?: string | null;
  userName?: string;
};

/**
 * Chat avatar — routes through the global Avatar system.
 *
 * Own user  → personal context (own photo; dual-identity rule: chat = personal, not org logo).
 * Driver    → driver photo / initials.
 * Client/Supplier with org branding → org logo / initials.
 * Client/Supplier without org branding → personal photo / initials.
 */
export function ChatPartyAvatar({
  identity,
  size,
  isOwnUser = false,
  userAvatarUrl,
  userAvatarSeed,
  userOrgLogoUrl,
  userOrgOwnerAvatarSeed,
  userName,
}: ChatPartyAvatarProps) {
  let party: AvatarParty;

  if (isOwnUser) {
    // Prefer explicit viewer props; fall back to the row identity so Team chat
    // (and any caller that only builds `identity`) still shows the real profile.
    const ownUrl =
      (userAvatarUrl ?? "").trim() || (identity.avatarUrl ?? "").trim() || null;
    const ownSeed =
      (userAvatarSeed ?? "").trim() || (identity.avatarSeed ?? "").trim() || null;
    party = {
      type: "user",
      name: userName ?? identity.displayName,
      avatarUrl: ownUrl,
      avatarSeed: ownSeed,
      orgLogoUrl: userOrgLogoUrl ?? null,
      orgOwnerAvatarSeed: userOrgOwnerAvatarSeed ?? null,
    };
    // personal context: chat always shows own photo, not org logo
    return <Avatar party={party} context="personal" size={size} shape="circle" />;
  }

  if (identity.entityType === "driver") {
    party = {
      type: "driver",
      name: identity.displayName,
      avatarUrl: identity.avatarUrl ?? null,
      avatarSeed: identity.avatarSeed ?? null,
    };
    return <Avatar party={party} size={size} shape="circle" />;
  }

  // Client or supplier — prefer org logo if available
  const hasOrgBranding = Boolean(
    (identity.organizationImageUrl ?? "").trim() ||
      (identity.organizationAvatarSeed ?? "").trim(),
  );

  if (hasOrgBranding) {
    party = {
      type: "organization",
      name: identity.displayName,
      logoUrl: identity.organizationImageUrl ?? null,
      ownerAvatarSeed: identity.organizationAvatarSeed ?? null,
    };
    return <Avatar party={party} size={size} shape="circle" />;
  }

  // No org branding — treat as user with personal photo
  party = {
    type: "user",
    name: identity.displayName,
    avatarUrl: identity.avatarUrl ?? null,
    avatarSeed: identity.avatarSeed ?? null,
  };
  return <Avatar party={party} context="personal" size={size} shape="circle" />;
}
