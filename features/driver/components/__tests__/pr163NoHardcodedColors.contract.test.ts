import fs from "fs";
import path from "path";

// #163 files must take colours from Theme (CLAUDE.md), not hex/rgba literals added by the PR.
const root = path.join(__dirname, "..", "..", "..", "..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

describe("#163 colours come from Theme", () => {
  it.each([
    ["features/driver/components/DriverPodCompletionPage.tsx", ["rgba(255,255,255,0.12)", "rgba(167,243,208", 'color="#fff"']],
    ["features/driver/components/MissionCardLayout.tsx", ["rgba(4,120,87,0.28)"]],
    ["features/experience/components/MilestoneHowToModal.tsx", [`backgroundColor: "rgba(16, 185, 129, 0.12)"`]],
  ])("%s has no literal colour from the PR", (file, literals) => {
    const src = read(file as string);
    for (const lit of literals as string[]) expect(src).not.toContain(lit);
  });
});
