import { fetchGoalsHubIndex } from "@/features/network/services/networkGoalsHubs.service";
import { STALE } from "@/lib/queryClient";
import { queryKeys } from "@/lib/queryKeys";
import { useQuery } from "@tanstack/react-query";

/** Client hubs + indent→hub map for Network Goals achieved-by-hub. */
export function useGoalsHubIndexQuery(orgId: string | null) {
  return useQuery({
    queryKey: queryKeys.networkGoalsHubIndex(orgId ?? ""),
    queryFn: async () => {
      const res = await fetchGoalsHubIndex(orgId as string);
      if (res.error) throw res.error;
      return res.index;
    },
    enabled: !!orgId,
    staleTime: STALE.frequent,
  });
}
