import { parseChatTripTagLine } from "@/features/chat/utils/chatTripTag.util";

describe("parseChatTripTagLine", () => {
  it("parses labelled trip with party and route", () => {
    const tag = parseChatTripTagLine(
      "#SAT812GOGTRIP002184 · Sunflag · Bhandara, Maharashtra → Tumakuru, Karnataka —",
    );
    expect(tag).toMatchObject({
      label: "SAT812GOGTRIP002184",
      party: "Sunflag",
      origin: "Bhandara, Maharashtra",
      destination: "Tumakuru, Karnataka",
      rest: "",
    });
  });

  it("keeps a note after the em dash", () => {
    const tag = parseChatTripTagLine("#TRP9 · Acme · A → B — check POD");
    expect(tag?.rest).toBe("check POD");
  });

  it("ignores channel hashes without trip-like ids", () => {
    expect(parseChatTripTagLine("#daily-sales hello")).toBeNull();
  });
});
