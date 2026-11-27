/**
 * Identity-card image for mobile client/supplier profiles.
 *
 * Directory lists use `get_*_with_profiles` (org logo → owner avatar).
 * Management bundles serialize the raw `clients` / `suppliers` row, so
 * `avatar_url` is usually null for integrated parties. Prefer the directory
 * row for the same party id; never reuse another party's URL.
 */
export function resolvePartyIdentityImageUrl(input: {
  partyId: string;
  directoryRow?: { id: string; avatar_url?: string | null } | null;
  bundleAvatarUrl?: string | null;
}): string | null {
  const partyId = input.partyId.trim();
  if (!partyId) return null;

  const directory = input.directoryRow;
  if (directory && directory.id === partyId) {
    const fromDirectory = (directory.avatar_url ?? "").trim();
    if (fromDirectory) return fromDirectory;
  }

  const fromBundle = (input.bundleAvatarUrl ?? "").trim();
  return fromBundle || null;
}

export function resolvePartyIdentityAvatarSeed(input: {
  partyId: string;
  directoryRow?: { id: string; avatar_seed?: string | null } | null;
  bundleAvatarSeed?: string | null;
}): string | null {
  const partyId = input.partyId.trim();
  if (!partyId) return null;

  const directory = input.directoryRow;
  if (directory && directory.id === partyId) {
    const fromDirectory = (directory.avatar_seed ?? "").trim();
    if (fromDirectory) return fromDirectory;
  }

  const fromBundle = (input.bundleAvatarSeed ?? "").trim();
  return fromBundle || null;
}
