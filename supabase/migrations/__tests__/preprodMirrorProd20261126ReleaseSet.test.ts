import crypto from "crypto";
import fs from "fs";
import path from "path";

const migrations = path.join(__dirname, "..");
const setFile = path.join(migrations, "../release-sets/preprod-mirror-prod-20261126.versions");
const FILES = [
  "20271126101500_membership_checks_once_per_query.sql",
  "20271126104500_trips_search_skips_unmatchable_documents.sql",
  "20271126223045_trip_chat_preserve_human_preview_on_system_log.sql",
];
// Chat V2 is on preprod under 20261125* versions; re-applying these would duplicate it.
const EXCLUDED_CHAT_V2 = [
  "20271126104530_chat_v2_phase_b_rls_hardening.sql",
  "20271126210000_team_chat_channel_management.sql",
  "20271126221530_sync_trip_conversation_driver_on_reassign.sql",
  "20271126224500_chat_v2_phase_b_conversation_acl_followup.sql",
  "20271126231500_trip_driver_reassign_null_and_live_acl.sql",
  "20271126232000_chat_conversations_immutable_allow_legacy_fk.sql",
  "20271126235045_chat_v2_channel_update_acl_and_archive.sql",
  "20271126235530_ensure_direct_chat_requires_auth_user.sql",
];

describe("preprod-mirror-prod-20261126 release set", () => {
  const lines = fs.readFileSync(setFile, "utf8").split("\n").map((l) => l.trim());
  const versions = lines.filter((l) => l !== "" && !l.startsWith("#"));

  it("lists exactly the three migrations in order, never a 000000 time", () => {
    expect(versions).toEqual(FILES.map((f) => f.split("_")[0]));
    versions.forEach((v) => expect(v.endsWith("000000")).toBe(false));
  });

  it("does not re-apply Chat V2", () => {
    EXCLUDED_CHAT_V2.forEach((f) => expect(versions).not.toContain(f.split("_")[0]));
  });

  it("pins every migration file by SHA-256", () => {
    const pins = lines
      .map((l) => /^# sha256 ([0-9a-f]{64}) {2}(\S+\.sql)$/.exec(l))
      .filter((m): m is RegExpExecArray => m !== null);
    expect(pins.map((m) => m[2])).toEqual(FILES);
    pins.forEach((m) => {
      const actual = crypto.createHash("sha256").update(fs.readFileSync(path.join(migrations, m[2]!))).digest("hex");
      expect(actual).toBe(m[1]);
    });
  });
});
