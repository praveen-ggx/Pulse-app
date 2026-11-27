import {
  canUnsendOutgoing,
  peerReadSummary,
  resolvePlatformOutgoingDeliveryStatus,
  formatReceiptTime,
  overlayCursorIdentities,
  receiptHeadline,
  viewersForOutgoingMessage,
} from "@/features/chat/utils/platformDeliveryStatus.util";

describe("peerReadSummary", () => {
  it("ignores self and empty cursors", () => {
    expect(
      peerReadSummary(
        [
          { userId: "me", lastReadAt: "2026-11-28T10:00:00.000Z" },
          { userId: "peer", lastReadAt: null },
        ],
        "me",
      ),
    ).toEqual({ minReadAt: null, peerHasOpened: false });
  });

  it("uses the slowest peer in a channel", () => {
    expect(
      peerReadSummary(
        [
          { userId: "a", lastReadAt: "2026-11-28T12:00:00.000Z" },
          { userId: "b", lastReadAt: "2026-11-28T09:00:00.000Z" },
          { userId: "me", lastReadAt: "2026-11-28T13:00:00.000Z" },
        ],
        "me",
      ),
    ).toEqual({
      minReadAt: "2026-11-28T09:00:00.000Z",
      peerHasOpened: true,
    });
  });
});

describe("resolvePlatformOutgoingDeliveryStatus", () => {
  const createdAt = "2026-11-28T10:00:00.000Z";

  it("clocks optimistic sends", () => {
    expect(
      resolvePlatformOutgoingDeliveryStatus({
        messageId: "optimistic-1",
        createdAt,
        minPeerReadAt: null,
        peerHasOpened: false,
      }),
    ).toBe("sending");
  });

  it("fails before tick heuristics", () => {
    expect(
      resolvePlatformOutgoingDeliveryStatus({
        messageId: "optimistic-1",
        createdAt,
        failed: true,
        minPeerReadAt: createdAt,
        peerHasOpened: true,
      }),
    ).toBe("failed");
  });

  it("single-ticks until a peer opens the thread", () => {
    expect(
      resolvePlatformOutgoingDeliveryStatus({
        messageId: "m1",
        createdAt,
        minPeerReadAt: null,
        peerHasOpened: false,
      }),
    ).toBe("sent");
  });

  it("double-ticks grey once a peer has opened but not past this message", () => {
    expect(
      resolvePlatformOutgoingDeliveryStatus({
        messageId: "m1",
        createdAt,
        minPeerReadAt: "2026-11-28T09:00:00.000Z",
        peerHasOpened: true,
      }),
    ).toBe("delivered");
  });

  it("double-ticks blue when the slowest peer has read past created_at", () => {
    expect(
      resolvePlatformOutgoingDeliveryStatus({
        messageId: "m1",
        createdAt,
        minPeerReadAt: "2026-11-28T10:00:01.000Z",
        peerHasOpened: true,
      }),
    ).toBe("read");
  });
});

describe("canUnsendOutgoing", () => {
  it("allows unsend until the message is seen", () => {
    expect(canUnsendOutgoing("sending")).toBe(true);
    expect(canUnsendOutgoing("sent")).toBe(true);
    expect(canUnsendOutgoing("delivered")).toBe(true);
    expect(canUnsendOutgoing("failed")).toBe(true);
    expect(canUnsendOutgoing(undefined)).toBe(true);
  });

  it("blocks unsend after seen", () => {
    expect(canUnsendOutgoing("read")).toBe(false);
  });
});

describe("viewersForOutgoingMessage", () => {
  it("splits seen vs waiting by last_read_at", () => {
    const { seen, waiting } = viewersForOutgoingMessage({
      createdAt: "2026-11-28T10:00:00.000Z",
      selfUserId: "me",
      cursors: [
        { userId: "me", lastReadAt: "2026-11-28T12:00:00.000Z", name: "Me" },
        {
          userId: "a",
          lastReadAt: "2026-11-28T11:00:00.000Z",
          name: "Asha",
        },
        { userId: "b", lastReadAt: "2026-11-28T09:00:00.000Z", name: "Bala" },
      ],
    });
    expect(seen.map((p) => p.name)).toEqual(["Asha"]);
    expect(waiting.map((p) => p.name)).toEqual(["Bala"]);
  });

  it("overlays roster name and avatar onto placeholder cursors", () => {
    const next = overlayCursorIdentities(
      [
        {
          userId: "a",
          lastReadAt: null,
          name: "Member",
          avatarUrl: null,
          avatarSeed: null,
        },
      ],
      [
        {
          userId: "a",
          name: "Sneha",
          avatarUrl: "https://cdn.example/sneha.png",
          avatarSeed: "sneha-seed",
        },
      ],
    );
    expect(next[0]?.name).toBe("Sneha");
    expect(next[0]?.avatarUrl).toBe("https://cdn.example/sneha.png");
    expect(next[0]?.avatarSeed).toBe("sneha-seed");
  });

  it("writes a receipt headline", () => {
    expect(receiptHeadline([], [{ userId: "a", name: "Praveen R", avatarUrl: null, avatarSeed: null, seenAt: null }])).toBe(
      "Waiting on Praveen R",
    );
    expect(
      receiptHeadline(
        [{ userId: "a", name: "Asha", avatarUrl: null, avatarSeed: null, seenAt: "x" }],
        [{ userId: "b", name: "Bala", avatarUrl: null, avatarSeed: null, seenAt: null }],
      ),
    ).toBe("Seen by 1 · 1 unread");
  });

  it("formats receipt time", () => {
    const now = Date.parse("2026-11-28T12:00:00.000Z");
    expect(formatReceiptTime(null, now)).toBe("Unread");
    expect(formatReceiptTime("2026-11-28T11:59:30.000Z", now)).toBe("Just now");
    expect(formatReceiptTime("2026-11-28T11:40:00.000Z", now)).toBe("20 min ago");
  });
});
