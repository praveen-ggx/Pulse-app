# nihas-V1.0.94

- Round started from V1 4d01ebdec.

## Prod release set prod-2026-12-01
- New release set for the 10 migrations prod's code already calls (offline trip notes, the full 7-file marketplace lane-rate set, supplier and compliance keyset lists); they were behind the 404s in prod logs on 1 Dec.
- New migration 20271201060838 re-applies standing_lane_key (search_path hardening) and hub_tile_match (Unassigned excludes cancelled) so the set does not roll them back.
- Daily-sales and loading channel migrations held: their 8 AM job never runs and margin would be visible to every member.
- Checked: all 14 functions after the set match preprod on a schema-only copy of prod; prod dry-run lists exactly 11; pinning test 6/6.
- Release set file supabase/release-sets/prod-2026-12-01.versions and its pinning test added (apply only via db:push-set after owner GO).
- Preprod parity set preprod-2026-12-01-reassert (the reassert only; no-op on preprod).
