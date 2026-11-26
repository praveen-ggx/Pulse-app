import { estimateEtaSecondsFromMeters } from "../tripStageEta";

describe("estimateEtaSecondsFromMeters", () => {
  it("returns null for invalid meters", () => {
    expect(estimateEtaSecondsFromMeters(null)).toBeNull();
    expect(estimateEtaSecondsFromMeters(-1)).toBeNull();
  });

  it("estimates city approach speed under 25 km", () => {
    // 11 km @ 22 km/h ≈ 30 min
    const seconds = estimateEtaSecondsFromMeters(11_000);
    expect(seconds).toBeGreaterThanOrEqual(25 * 60);
    expect(seconds).toBeLessThanOrEqual(35 * 60);
  });

  it("uses faster speed for longer corridors", () => {
    const short = estimateEtaSecondsFromMeters(10_000)!;
    const long = estimateEtaSecondsFromMeters(100_000)!;
    // 100 km should not take 10× the short-leg minutes at the same speed.
    expect(long / short).toBeLessThan(9);
  });
});
