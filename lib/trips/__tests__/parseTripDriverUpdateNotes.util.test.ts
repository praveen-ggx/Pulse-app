import {
  isDriverStageRevokeUpdate,
  parseTripDriverUpdateNotes,
} from "@/lib/trips/parseTripDriverUpdateNotes.util";

describe("parseTripDriverUpdateNotes", () => {
  it("parses newest-first UPDATE lines including stepped-back copy", () => {
    const notes = [
      "[BISIM|in_transit|2026-11-28T00:00:00.000Z||||Staff|in_progress||]",
      "[UPDATE|transit|2026-11-28T05:01:00.000Z|Vasanth stepped back to En route — wrong gate]",
      "[UPDATE|pickup|2026-11-28T05:02:00.000Z|Loading complete]",
    ].join("\n");
    const rows = parseTripDriverUpdateNotes(notes);
    expect(rows.map((row) => row.message)).toEqual([
      "Loading complete",
      "Vasanth stepped back to En route — wrong gate",
    ]);
    expect(isDriverStageRevokeUpdate(rows[0]!.message)).toBe(false);
    expect(isDriverStageRevokeUpdate(rows[1]!.message)).toBe(true);
  });
});
