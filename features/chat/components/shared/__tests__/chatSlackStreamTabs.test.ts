import {
  defaultChatStreamTab,
  getVisibleSlackStreamTabs,
  isTripStreamTab,
  normalizeChatStreamTab,
} from "../chatSlackStreamTabs";

describe("chatSlackStreamTabs", () => {
  it("shows all three scopes when every access flag is on", () => {
    const ids = getVisibleSlackStreamTabs({
      teamEnabled: true,
      tripsEnabled: true,
      networkEnabled: true,
    }).map((t) => t.id);
    expect(ids).toEqual(["network", "trips", "team"]);
  });

  it("hides Team when teamEnabled is false (legacy boolean API)", () => {
    expect(getVisibleSlackStreamTabs(false).map((t) => t.id)).toEqual([
      "network",
      "trips",
    ]);
  });

  it("hides Trips / DM independently via access object", () => {
    expect(
      getVisibleSlackStreamTabs({
        teamEnabled: true,
        tripsEnabled: false,
        networkEnabled: true,
      }).map((t) => t.id),
    ).toEqual(["network", "team"]);
    expect(
      getVisibleSlackStreamTabs({
        teamEnabled: true,
        tripsEnabled: true,
        networkEnabled: false,
      }).map((t) => t.id),
    ).toEqual(["trips", "team"]);
  });

  it("normalizes legacy tab ids onto an allowed scope", () => {
    expect(normalizeChatStreamTab("indent")).toBe("trips");
    expect(normalizeChatStreamTab("integrated")).toBe("trips");
    expect(normalizeChatStreamTab("dm")).toBe("network");
    expect(normalizeChatStreamTab("team", { teamEnabled: false })).toBe("trips");
    expect(normalizeChatStreamTab("team", { teamEnabled: true })).toBe("team");
    expect(
      normalizeChatStreamTab("trips", {
        tripsEnabled: false,
        teamEnabled: true,
        networkEnabled: true,
      }),
    ).toBe("team");
  });

  it("picks a default tab preferring Trips → Team → DM", () => {
    expect(
      defaultChatStreamTab({
        tripsEnabled: false,
        teamEnabled: true,
        networkEnabled: true,
      }),
    ).toBe("team");
  });

  it("detects the trips stream tab", () => {
    expect(isTripStreamTab("trips")).toBe(true);
    expect(isTripStreamTab("network")).toBe(false);
    expect(isTripStreamTab("team")).toBe(false);
  });
});
