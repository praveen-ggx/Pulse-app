import { escapeIlikeExactMatch } from "../invoiceNumberSearch.util";

/** Mirrors how Postgres LIKE/ILIKE reads a pattern (backslash is the escape char). */
function likeMatches(pattern: string, value: string): boolean {
  let re = "^";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!;
    if (ch === "\\" && i + 1 < pattern.length) {
      re += pattern[++i]!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    } else if (ch === "%") {
      re += ".*";
    } else if (ch === "_") {
      re += ".";
    } else {
      re += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`${re}$`, "i").test(value);
}

describe("escapeIlikeExactMatch (duplicate invoice-number check)", () => {
  it("matches the exact number", () => {
    expect(likeMatches(escapeIlikeExactMatch("INV/2026/0001"), "INV/2026/0001")).toBe(true);
  });

  it("does not treat _ as a single-character wildcard", () => {
    const pattern = escapeIlikeExactMatch("INV_01");
    expect(likeMatches(pattern, "INV_01")).toBe(true);
    expect(likeMatches(pattern, "INVX01")).toBe(false);
  });

  it("does not treat % as a multi-character wildcard", () => {
    const pattern = escapeIlikeExactMatch("INV%");
    expect(likeMatches(pattern, "INV%")).toBe(true);
    expect(likeMatches(pattern, "INV/2026/0001")).toBe(false);
  });

  it("escapes backslashes so they match literally", () => {
    const pattern = escapeIlikeExactMatch("A\\B");
    expect(likeMatches(pattern, "A\\B")).toBe(true);
    expect(likeMatches(pattern, "AB")).toBe(false);
  });
});
