/**
 * Guard: the app must not write trip_workflow_events directly.
 *
 * Writes go through server functions (upsert_trip_workflow_event,
 * record_trip_workflow_event, and the other SECURITY DEFINER RPCs). Direct
 * browser writes were the cause of the repeated 23505 duplicate-key errors and
 * of POD draft saves that reported "saved" without saving (prod, Nov–Dec 2026),
 * because RLS hides or blocks the existing row from the browser.
 *
 * ALLOWED lists the legacy fallbacks that only run while those functions are not
 * deployed. Phase 2 removes them and the browser's INSERT/UPDATE rights; then
 * ALLOWED becomes empty. Do not add entries to it.
 */
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..", "..");
const SCAN_DIRS = ["app", "features", "lib", "components", "contexts"];
const ALLOWED: Record<string, number> = {
  "features/debit-control/services/debitControlPod.service.ts": 3,
  "features/trips/services/tripWorkflow.service.ts": 1,
};

function sourceFiles(dir: string): string[] {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "__tests__") continue;
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(rel));
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(rel);
  }
  return out;
}

function directWrites(source: string): number {
  let count = 0;
  const re = /\.from\(\s*["'`]trip_workflow_events["'`]\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    // The query builder call that follows .from(...), up to the next statement end.
    const tail = source.slice(match.index + match[0].length, match.index + match[0].length + 200);
    const chain = tail.split(/;|\n\s*\n/)[0] ?? "";
    if (/^\s*\.(insert|update|upsert|delete)\(/.test(chain)) count += 1;
  }
  return count;
}

describe("trip_workflow_events write guard", () => {
  const found: Record<string, number> = {};
  for (const dir of SCAN_DIRS) {
    for (const file of sourceFiles(dir)) {
      const n = directWrites(fs.readFileSync(path.join(ROOT, file), "utf8"));
      if (n > 0) found[file.split(path.sep).join("/")] = n;
    }
  }

  it("finds no direct writes outside the legacy fallbacks", () => {
    expect(found).toEqual(ALLOWED);
  });

  it("detects a direct write", () => {
    expect(directWrites(`supabase().from("trip_workflow_events").insert({})`)).toBe(1);
    expect(directWrites(`supabase()\n  .from('trip_workflow_events')\n  .update({ a: 1 })`)).toBe(1);
    expect(directWrites(`supabase().from("trip_workflow_events").select("id")`)).toBe(0);
  });
});
