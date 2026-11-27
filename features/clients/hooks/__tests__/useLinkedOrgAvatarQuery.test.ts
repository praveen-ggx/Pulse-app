const mockGetLinkedOrgProfile = jest.fn();
const mockGetSignedAvatarUrl = jest.fn();
jest.mock("@/features/clients/services/clients.service", () => ({
  getLinkedOrgProfile: (...a: unknown[]) => mockGetLinkedOrgProfile(...a),
}));
jest.mock("@/lib/avatarUpload", () => ({
  getSignedAvatarUrl: (...a: unknown[]) => mockGetSignedAvatarUrl(...a),
}));

import { fetchLinkedOrgAvatar } from "@/features/clients/hooks/useLinkedOrgAvatarQuery";
import { queryKeys } from "@/lib/queryKeys";

beforeEach(() => jest.clearAllMocks());

describe("fetchLinkedOrgAvatar", () => {
  it("keeps http URLs as-is", async () => {
    mockGetLinkedOrgProfile.mockResolvedValue({ error: null, profile: { avatarUrl: "https://x/logo.png", avatarSeed: "s" } });
    await expect(fetchLinkedOrgAvatar("org-1")).resolves.toEqual({ avatarUrl: "https://x/logo.png", avatarSeed: "s" });
    expect(mockGetSignedAvatarUrl).not.toHaveBeenCalled();
  });

  it("signs a storage path instead of passing it to <Image>", async () => {
    mockGetLinkedOrgProfile.mockResolvedValue({ error: null, profile: { avatarUrl: "uid/avatar.jpg" } });
    mockGetSignedAvatarUrl.mockResolvedValue("https://signed/avatar.jpg");
    await expect(fetchLinkedOrgAvatar("org-1")).resolves.toEqual({ avatarUrl: "https://signed/avatar.jpg", avatarSeed: null });
    expect(mockGetSignedAvatarUrl).toHaveBeenCalledWith("uid/avatar.jpg");
  });

  it("throws on a lookup error so the query errors (screen falls back) rather than caching 'no logo'", async () => {
    mockGetLinkedOrgProfile.mockResolvedValue({ error: new Error("rpc down"), profile: null });
    await expect(fetchLinkedOrgAvatar("org-1")).rejects.toThrow("rpc down");
  });

  it("is keyed per linked org", () => {
    expect(queryKeys.clients.linkedOrgAvatar("a")).not.toEqual(queryKeys.clients.linkedOrgAvatar("b"));
  });
});
