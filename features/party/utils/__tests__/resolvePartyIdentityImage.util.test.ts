import {
  resolvePartyIdentityAvatarSeed,
  resolvePartyIdentityImageUrl,
} from "../resolvePartyIdentityImage.util";

describe("resolvePartyIdentityImageUrl", () => {
  const clientId = "client-spacex";
  const supplierId = "supplier-gogovan";
  const orgLogo = "https://example.supabase.co/storage/v1/object/public/org-assets/org-logos/spacex.png";
  const gogoLogo = "https://example.supabase.co/storage/v1/object/sign/userprofiles/gogo-logo";

  it("uses the directory avatar_url for an integrated client", () => {
    expect(
      resolvePartyIdentityImageUrl({
        partyId: clientId,
        directoryRow: { id: clientId, avatar_url: orgLogo },
        bundleAvatarUrl: null,
      }),
    ).toBe(orgLogo);
  });

  it("uses the directory avatar_url for an integrated supplier", () => {
    expect(
      resolvePartyIdentityImageUrl({
        partyId: supplierId,
        directoryRow: { id: supplierId, avatar_url: gogoLogo },
        bundleAvatarUrl: "",
      }),
    ).toBe(gogoLogo);
  });

  it("falls back to the bundle column when the directory has no URL", () => {
    expect(
      resolvePartyIdentityImageUrl({
        partyId: clientId,
        directoryRow: { id: clientId, avatar_url: "  " },
        bundleAvatarUrl: "https://cdn.example/offline.png",
      }),
    ).toBe("https://cdn.example/offline.png");
  });

  it("returns null when neither source has a URL (initials fallback)", () => {
    expect(
      resolvePartyIdentityImageUrl({
        partyId: clientId,
        directoryRow: { id: clientId, avatar_url: null },
        bundleAvatarUrl: null,
      }),
    ).toBeNull();
  });

  it("does not show a previous party's logo when the directory row id differs", () => {
    expect(
      resolvePartyIdentityImageUrl({
        partyId: clientId,
        directoryRow: { id: "other-client", avatar_url: orgLogo },
        bundleAvatarUrl: null,
      }),
    ).toBeNull();
  });
});

describe("resolvePartyIdentityAvatarSeed", () => {
  it("uses the matching directory seed and ignores another party", () => {
    expect(
      resolvePartyIdentityAvatarSeed({
        partyId: "a",
        directoryRow: { id: "a", avatar_seed: "seed-a" },
        bundleAvatarSeed: "bundle",
      }),
    ).toBe("seed-a");
    expect(
      resolvePartyIdentityAvatarSeed({
        partyId: "a",
        directoryRow: { id: "b", avatar_seed: "seed-b" },
        bundleAvatarSeed: null,
      }),
    ).toBeNull();
  });
});
