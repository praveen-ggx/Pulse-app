import fs from "fs";
import path from "path";

// Linked-org avatar: fetched through a TanStack Query hook keyed per linked org (no stale
// logo across customers), storage paths signed before reaching <Image>, integrated only.
const screen = fs.readFileSync(path.join(__dirname, "..", "ClientProfileScreen.tsx"), "utf8");

describe("ClientProfileScreen linked-org avatar", () => {
  it("uses the keyed query hook, not a raw effect", () => {
    expect(screen).toContain("useLinkedOrgAvatarQuery(linkedOrgIdForAvatar)");
    expect(screen).not.toMatch(/useEffect\(/);
    expect(screen).not.toContain("getLinkedOrgProfile(");
  });
  it("fetches only for integrated clients", () => {
    expect(screen).toContain("client?.is_integrated ?? Boolean(client?.linked_organization_id)");
  });
});
