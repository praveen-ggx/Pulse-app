import fs from "fs";
import path from "path";

/**
 * MilestoneHowToModal caps ticks at 8; lit ticks must be scaled to the target,
 * not compared to the raw done count (target 50, done 8 used to light all 8).
 */
const src = fs.readFileSync(
  path.join(__dirname, "..", "MilestoneHowToModal.tsx"),
  "utf8",
);

function litTicks(target: number, done: number) {
  const ticks = Math.max(1, Math.min(target, 8));
  return target > 0 ? Math.min(ticks, Math.floor((Math.max(0, done) / target) * ticks)) : 0;
}

describe("MilestoneHowToModal tick scaling", () => {
  it("lights ticks from the scaled count, not the raw done count", () => {
    expect(src).toContain("const on = i < litTicks;");
    expect(src).not.toContain("const on = i < done;");
    expect(src).toContain(
      "target > 0 ? Math.min(ticks, Math.floor((Math.max(0, done) / target) * ticks)) : 0;",
    );
  });

  it.each([
    [50, 8, 1],
    [50, 3, 0],
    [50, 50, 8],
    [5, 3, 3],
    [8, 8, 8],
    [0, 0, 0],
  ])("target %i, done %i lights %i", (target, done, lit) => {
    expect(litTicks(target, done)).toBe(lit);
  });
});
