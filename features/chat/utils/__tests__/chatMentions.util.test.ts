import {
  applyMentionSelection,
  collectMentionedIds,
  findActiveMentionQuery,
  hasBroadcastMention,
  rankMentionCandidates,
  resolveCandidateHandle,
  splitMentionSegments,
  toMentionHandle,
  type ChatMentionCandidate,
} from "../chatMentions.util";

const people: ChatMentionCandidate[] = [
  { id: "u1", trigger: "@", label: "Ismail Khan" },
  { id: "u2", trigger: "@", label: "Ravi Kumar", inThread: true },
  { id: "u3", trigger: "@", label: "Ravi Shankar" },
  { id: "u4", trigger: "@", label: "Satham Hussain", inThread: true, lastActiveAt: Date.now() },
  { id: "@channel", trigger: "@", label: "channel", broadcast: true },
];

describe("findActiveMentionQuery", () => {
  it("detects a query at the caret", () => {
    expect(findActiveMentionQuery("hey @isma")).toEqual({
      trigger: "@",
      query: "isma",
      start: 4,
      end: 9,
    });
  });

  it("detects a bare trigger", () => {
    expect(findActiveMentionQuery("@")?.query).toBe("");
  });

  it("ignores emails and closed mentions", () => {
    expect(findActiveMentionQuery("mail a@b.com")).toBeNull();
    expect(findActiveMentionQuery("@Ismail ")).toBeNull();
  });

  it("uses the caret, not the end of text", () => {
    const text = "@rav please check";
    expect(findActiveMentionQuery(text, 4)?.query).toBe("rav");
  });

  it("supports # tags", () => {
    expect(findActiveMentionQuery("see #TRP0")?.trigger).toBe("#");
  });
});

describe("handles", () => {
  it("builds dotted handles", () => {
    expect(toMentionHandle("Ravi  Kumar")).toBe("Ravi.Kumar");
    expect(toMentionHandle("O'Neil (Ops)")).toBe("ONeil.Ops");
  });

  it("uses first name when unique, full name on clash", () => {
    expect(resolveCandidateHandle(people[0]!, people)).toBe("Ismail");
    expect(resolveCandidateHandle(people[1]!, people)).toBe("Ravi.Kumar");
  });
});

describe("rankMentionCandidates", () => {
  it("prefers first-name prefix matches", () => {
    const ranked = rankMentionCandidates(people, { trigger: "@", query: "isma" });
    expect(ranked[0]?.id).toBe("u1");
  });

  it("boosts thread participants among equal matches", () => {
    const ranked = rankMentionCandidates(people, { trigger: "@", query: "ravi" });
    expect(ranked.map((c) => c.id)).toEqual(["u2", "u3"]);
  });

  it("matches initials", () => {
    const ranked = rankMentionCandidates(people, { trigger: "@", query: "sh" });
    expect(ranked.map((c) => c.id)).toContain("u4");
  });

  it("surfaces recent speakers for an empty query", () => {
    const ranked = rankMentionCandidates(people, { trigger: "@", query: "" });
    expect(ranked[0]?.id).toBe("u4");
  });

  it("filters by trigger", () => {
    expect(rankMentionCandidates(people, { trigger: "#", query: "" })).toEqual([]);
  });
});

describe("applyMentionSelection", () => {
  it("replaces the query and adds a trailing space", () => {
    const active = findActiveMentionQuery("hi @isma")!;
    expect(applyMentionSelection("hi @isma", active, "Ismail")).toEqual({
      text: "hi @Ismail ",
      caret: 11,
    });
  });

  it("keeps text after the caret", () => {
    const active = findActiveMentionQuery("@rav check", 4)!;
    expect(applyMentionSelection("@rav check", active, "Ravi.Kumar").text).toBe(
      "@Ravi.Kumar check",
    );
  });
});

describe("rendering + collection", () => {
  it("splits mention segments and trims trailing dots", () => {
    expect(splitMentionSegments("ping @Ravi.Kumar. and #TRP037")).toEqual([
      { text: "ping " },
      { text: "@Ravi.Kumar", mention: "@" },
      { text: ". and " },
      { text: "#TRP037", mention: "#" },
    ]);
  });

  it("does not treat emails as mentions", () => {
    expect(splitMentionSegments("a@b.com")).toEqual([{ text: "a@b.com" }]);
  });

  it("collects mentioned user ids", () => {
    expect(collectMentionedIds("@Ismail and @Ravi.Kumar pls", people).sort()).toEqual([
      "u1",
      "u2",
    ]);
  });

  it("detects broadcasts", () => {
    expect(hasBroadcastMention("@channel heads up")).toBe(true);
    expect(hasBroadcastMention("channel")).toBe(false);
  });
});
