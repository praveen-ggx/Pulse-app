import { useQuery } from "@tanstack/react-query";
import { getLinkedOrgProfile } from "@/features/clients/services/clients.service";
import { getSignedAvatarUrl } from "@/lib/avatarUpload";
import { queryKeys } from "@/lib/queryKeys";

export type LinkedOrgAvatar = { avatarUrl: string | null; avatarSeed: string | null };

/**
 * Avatar of a client's linked (integrated) organisation.
 * get_connection_partner_display returns COALESCE(logo_url, profiles.avatar_url) as avatarUrl,
 * which can be a storage path: non-http values are signed (as ClientDetailScreen does) so an
 * unsigned path never reaches <Image>. Keyed per linked org, so one customer's logo never
 * shows for another. Signed URLs live 1h; staleTime stays well under that.
 */
export async function fetchLinkedOrgAvatar(linkedOrgId: string): Promise<LinkedOrgAvatar> {
  const { error, profile } = await getLinkedOrgProfile(linkedOrgId);
  if (error) throw error;
  const raw = (profile?.avatarUrl ?? "").trim();
  const avatarUrl = !raw ? null : /^https?:\/\//i.test(raw) ? raw : await getSignedAvatarUrl(raw);
  return {
    avatarUrl: avatarUrl || null,
    avatarSeed: (profile?.avatarSeed ?? "").trim() || null,
  };
}

export function useLinkedOrgAvatarQuery(linkedOrgId: string | null) {
  return useQuery({
    queryKey: queryKeys.clients.linkedOrgAvatar(linkedOrgId ?? ""),
    queryFn: () => fetchLinkedOrgAvatar(linkedOrgId as string),
    enabled: Boolean(linkedOrgId),
    staleTime: 10 * 60_000,
    retry: 1,
  });
}
