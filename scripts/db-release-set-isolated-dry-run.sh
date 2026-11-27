#!/usr/bin/env bash
# Isolated, fail-closed dry-run for a named release set.
#
# Does NOT source refuse_prod_link and does NOT read or write
# supabase/.temp/project-ref. Production apply still goes through
# db-push-set.sh + MIGRATION_APPLY_CONFIRM after an explicit GO.
#
# Usage:
#   SUPABASE_DB_URL='postgresql://…' \
#     npm run db:release-set-isolated-dry-run -- \
#       <set-name> --project-ref <supabase-project-ref>
#
# Never executes migration SQL. Never restores a CLI link.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# shellcheck source=lib/migration-release-set.sh
source "$ROOT/scripts/lib/migration-release-set.sh"

usage() {
  echo "Usage: npm run db:release-set-isolated-dry-run -- <set-name> --project-ref <ref>" >&2
  exit 2
}

set_name=""
project_ref=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --project-ref)
      shift
      [[ $# -gt 0 ]] || usage
      project_ref="$1"
      ;;
    -h|--help) usage ;;
    --*) echo "Unknown flag: $1" >&2; usage ;;
    *)
      if [[ -n "$set_name" ]]; then
        echo "Unexpected argument: $1" >&2
        usage
      fi
      set_name="$1"
      ;;
  esac
  shift
done

[[ -n "$set_name" && -n "$project_ref" ]] || usage
if [[ ! "$set_name" =~ ^[A-Za-z0-9._-]+$ ]] || [[ "$set_name" == "FROZEN" ]]; then
  echo "ERROR: invalid release set name: $set_name" >&2
  exit 2
fi
if [[ ! "$project_ref" =~ ^[a-z]{20}$ ]]; then
  echo "ERROR: --project-ref must be a 20-letter Supabase project ref." >&2
  exit 2
fi
if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "ERROR: SUPABASE_DB_URL is required. This command never uses --linked." >&2
  exit 2
fi

python3 - "$project_ref" <<'PY'
import os, sys, urllib.parse
ref = sys.argv[1]
raw = os.environ.get("SUPABASE_DB_URL", "")
if not raw:
    print("ERROR: empty SUPABASE_DB_URL", file=sys.stderr)
    sys.exit(2)
parsed = urllib.parse.urlparse(raw)
host = (parsed.hostname or "").lower()
user = urllib.parse.unquote(parsed.username or "")
query = urllib.parse.parse_qs(parsed.query)
ok = (
    host == f"db.{ref}.supabase.co"
    or host.endswith(f".{ref}.supabase.co")
    or user.endswith(f".{ref}")
    or user == ref
    or ref in (query.get("project", []) + query.get("options", []))
)
if not ok:
    print(
        "ERROR: SUPABASE_DB_URL host/user does not match --project-ref "
        f"(host={host!r}).",
        file=sys.stderr,
    )
    sys.exit(1)
print(f"target project-ref {ref} matches SUPABASE_DB_URL host {host}")
PY

SETS="$ROOT/supabase/release-sets"
allowlist="$SETS/${set_name}.versions"
frozen="$SETS/FROZEN.versions"
[[ -f "$allowlist" ]] || { echo "ERROR: missing $allowlist" >&2; exit 1; }
[[ -f "$frozen" ]] || { echo "ERROR: missing $frozen" >&2; exit 1; }

echo "── Manifest checksums ──"
python3 - "$ROOT" "$allowlist" <<'PY'
import hashlib, re, sys
from pathlib import Path
root = Path(sys.argv[1])
allow = Path(sys.argv[2])
mig = root / "supabase" / "migrations"
lines = allow.read_text().splitlines()
versions = []
pins = {}
for i, raw in enumerate(lines):
    line = raw.strip()
    if not line or line.startswith("#"):
        continue
    if not re.fullmatch(r"\d{14}", line):
        print(f"ERROR: invalid version {line!r}", file=sys.stderr)
        sys.exit(1)
    versions.append(line)
    prev = lines[i - 1].strip() if i else ""
    m = re.fullmatch(r"# sha256 ([0-9a-f]{64}) {2}(\S+\.sql)", prev)
    if not m:
        print(f"ERROR: version {line} is missing a sha256 pin", file=sys.stderr)
        sys.exit(1)
    pins[line] = (m.group(1), m.group(2))
if len(versions) != len(set(versions)):
    print("ERROR: duplicate versions in manifest", file=sys.stderr)
    sys.exit(1)
for version in versions:
    sha, name = pins[version]
    if not name.startswith(f"{version}_"):
        print(f"ERROR: pin file {name} does not match version {version}", file=sys.stderr)
        sys.exit(1)
    path = mig / name
    if not path.is_file():
        print(f"ERROR: missing {path}", file=sys.stderr)
        sys.exit(1)
    actual = hashlib.sha256(path.read_bytes()).hexdigest()
    if actual != sha:
        print(f"ERROR: checksum mismatch {name}: expected {sha} got {actual}", file=sys.stderr)
        sys.exit(1)
    print(f"ok {version} {sha} {name}")
print(f"manifest versions: {', '.join(versions)}")
PY
echo

resolve_supabase_bin() {
  local bin=""
  if [[ -n "${SUPABASE_CLI:-}" ]]; then
    bin="$SUPABASE_CLI"
  else
    bin="$(command -v supabase || true)"
  fi
  if [[ -z "$bin" || ! -x "$bin" ]]; then
    echo "ERROR: supabase CLI not found. Set SUPABASE_CLI to an absolute executable." >&2
    exit 1
  fi
  python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$bin"
}

SUPABASE_BIN="$(resolve_supabase_bin)"
echo "── Supabase CLI ──"
echo "bin $SUPABASE_BIN"
"$SUPABASE_BIN" --version | head -n 1
echo "connection: explicit database URL (no CLI link, no .temp write)"
echo

echo "── Migration list (canonical tree, --db-url) ──"
list_out="$(run_migration_list "$SUPABASE_BIN" 2>&1)" || {
  printf '%s\n' "$list_out" | redact_db_url >&2
  echo "ERROR: could not list migrations." >&2
  exit 1
}
printf '%s\n' "$list_out" | redact_db_url
echo

work="$(mktemp -d "${TMPDIR:-/tmp}/pulse-isolated-dry-run.XXXXXX")"
cleanup() { rm -rf "$work"; }
trap cleanup EXIT

printf '%s\n' "$list_out" >"$work/list.txt"
apply_root="$work/apply-root"
build_release_snapshot "$ROOT" "$work/list.txt" "$allowlist" "$frozen" "$apply_root"

echo "── Snapshot Local-only files ──"
cat "$apply_root/snapshot-local-only.txt"
echo

echo "── Snapshot migration list ──"
snap_list="$(
  cd "$apply_root" || exit 1
  run_migration_list "$SUPABASE_BIN" 2>&1
)" || {
  printf '%s\n' "$snap_list" | redact_db_url >&2
  echo "ERROR: could not list migrations for the snapshot." >&2
  exit 1
}
printf '%s\n' "$snap_list" | redact_db_url
echo

parse_migration_list "$work/snap_remote" "$work/snap_local_only" <<<"$snap_list"
sort -o "$work/snap_local_only" "$work/snap_local_only"
read_version_file "$allowlist" | sort >"$work/allow_sorted"
if ! cmp -s "$work/allow_sorted" "$work/snap_local_only"; then
  echo "ERROR: snapshot Local-only versions do not match $set_name" >&2
  echo "expected:" >&2
  cat "$work/allow_sorted" >&2
  echo "snapshot list:" >&2
  cat "$work/snap_local_only" >&2
  exit 1
fi

echo "Snapshot linked Local-only versions match $set_name."
echo

echo "── Dry-run (no SQL applied) ──"
dry_out="$(
  cd "$apply_root" || exit 1
  run_db_push "$SUPABASE_BIN" --include-all --dry-run --skip-vault --yes 2>&1
)" || dry_rc=$?
dry_rc="${dry_rc:-0}"
printf '%s\n' "$dry_out" | redact_db_url
echo

while IFS= read -r ver; do
  [[ -n "$ver" ]] || continue
  if printf '%s\n' "$dry_out" | grep -q "$ver"; then
    echo "ERROR: dry-run output mentions excluded version $ver" >&2
    exit 1
  fi
done < <(read_version_file "$frozen")

while IFS= read -r ver; do
  [[ -n "$ver" ]] || continue
  if ! printf '%s\n' "$dry_out" | grep -q "$ver"; then
    echo "ERROR: dry-run output does not mention allowlisted version $ver" >&2
    exit 1
  fi
done < <(read_version_file "$allowlist")

if [[ "$dry_rc" -ne 0 ]]; then
  echo "ERROR: dry-run failed (exit $dry_rc)." >&2
  exit "$dry_rc"
fi

echo "Isolated dry-run only. No migration was applied. refuse_prod_link is unchanged."
exit 0
