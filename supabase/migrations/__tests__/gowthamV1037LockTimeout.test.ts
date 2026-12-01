import fs from "fs";
import path from "path";

/** Release review 2026-11-26-b: V1.0.37 migrations must give up on locks after 5 s. */
const FILES = [
  "20271127101550_dco_approve_before_leaving_fleet.sql",
  "20271127101554_dco_block_new_fleet_while_awaiting_exit.sql",
  "20271127101557_driver_expense_reminder_notify.sql",
];

describe("V1.0.37 migrations — lock timeout", () => {
  it.each(FILES)("%s sets a 5 s lock_timeout before its first statement", (name) => {
    const sql = fs.readFileSync(path.join(__dirname, "..", name), "utf8");
    expect(sql).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    const firstStatement = sql
      .split("\n")
      .find((line) => line.trim() !== "" && !line.trim().startsWith("--"));
    expect(firstStatement).toBe("SET LOCAL lock_timeout = '5s';");
  });
});
