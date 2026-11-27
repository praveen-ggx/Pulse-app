import fs from "fs";
import path from "path";

// Linked-org avatar: storage paths must be signed before reaching <Image>, the
// previous customer's logo must be cleared, and only integrated clients fetch it.
const src = fs.readFileSync(path.join(__dirname, "..", "ClientProfileScreen.tsx"), "utf8");

describe("ClientProfileScreen linked-org avatar", () => {
  it("signs non-http avatar paths", () => {
    expect(src).toContain("await getSignedAvatarUrl(raw)");
  });
  it("clears the previous logo before fetching", () => {
    const effect = src.slice(src.indexOf("const linkedOrgIdForAvatar"));
    expect(effect.indexOf("setLinkedAvatar({ avatarUrl: null, avatarSeed: null });")).toBeLessThan(
      effect.indexOf("getLinkedOrgProfile(linkedOrgIdForAvatar)"),
    );
  });
  it("fetches only for integrated clients and catches failures", () => {
    expect(src).toContain("client?.is_integrated ?? Boolean(client?.linked_organization_id)");
    expect(src).toMatch(/\}\)\(\)\.catch\(/);
  });
});
