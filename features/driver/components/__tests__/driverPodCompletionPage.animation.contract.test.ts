import fs from "fs";
import path from "path";

// The entrance animation plays once per open; canComplete only drives the upload pulse
// (the progress bar was removed in the 28 Nov driver UI alignment).
const src = fs.readFileSync(path.join(__dirname, "..", "DriverPodCompletionPage.tsx"), "utf8");

describe("DriverPodCompletionPage animations", () => {
  it("entrance effect does not depend on canComplete", () => {
    const entrance = src.slice(src.indexOf("enterProgress.value = withTiming(1"));
    const deps = entrance.slice(0, entrance.indexOf("]);") + 3);
    expect(deps).toContain("}, [visible, enterProgress, pulse, stepPulse]);");
    expect(deps).not.toContain("canComplete");
  });
  it("upload pulse has its own effect keyed on canComplete", () => {
    expect(src).toContain("}, [visible, canComplete, pulse, stepPulse]);");
  });
});
