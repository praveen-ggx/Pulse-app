# Driver self-reported trip hotfix — gate report

Recorded against Git HEAD `2f73c98149060dfa8f679b84f1d8d08bc6a0403c` on
`hotfix/driver-offline-self-tips` (PR #159 → `V1.0.1`).

Production SQL was **not** applied. PR was **not** merged.

## Git

| Item | Value |
|---|---|
| Branch | `hotfix/driver-offline-self-tips` |
| HEAD / remote / PR head | `2f73c98149060dfa8f679b84f1d8d08bc6a0403c` |
| PR base | `79af7653a8a0c42087d73aead64674fb243f17d5` (`V1.0.1`) |
| Ancestors | `d4107c615`, `65fdd50dc`, `2f73c9814` |
| PR | OPEN, MERGEABLE, mergeStateStatus CLEAN |
| Reviews | none |
| Uncommitted | avatar/WIP files only, excluded from this branch |

## Checksums (git blobs at HEAD)

```
a1fcbdf73cd372e61e5cc274ac3b0ab4fb528504fc05ef7fe6f907d90a590439  20261126174340_ensure_indie_self_workspace.sql
424eb35f12320e5f03fad9cf0f536c108b326004432cf6b912e9637ec9e42cc6  20261126180946_driver_phone_active_trip_ignore_stale.sql
b2823f09bfe19caddb858144b1b4e3706f6d0fcba09a08e7cc6fddf7059a9f1c  20271127001130_driver_busy_only_when_actively_working.sql
```

Manifest versions (exactly three): `20261126174340`, `20261126180946`, `20271127001130`.

## Gate matrix

| Gate | Status | Evidence |
|---|---|---|
| A Assignment safety | **PASS** | Production `assign_aggregate_trip_driver` length 8867, one signature. `20271127001130` replaces only the three busy helpers. Production busy helpers still old (487 / 828 / 1283). No `ensure_indie_self_workspace` on Production. History versions of the set: none. |
| B Isolated Preprod | **BLOCKED** | Shared Preprod `xbisiveavvbifbzyfhgy` has `20261126174649` only. No Supabase development branches. Isolated apply of `80946`/`01130` not run. Shared Preprod left unchanged. |
| C Application CI | **PASS** (review still empty) | GitHub Actions `45887500215` on `2f73c9814`. Typecheck 346 ≤ 347. Jest 6792 passed / 4 skipped. Architecture lint/cycles/lib-cap/nav/v2 isolation SUCCESS. Netlify preview SUCCESS. |
| D Release-set integrity | **PASS** | Pinning Jest 4/4. Checksum mutation failed as required (`expected 000…` vs `a1fcbdf7…`). Manifest restored; working-tree diff empty. |
| E Production dry-run | **BLOCKED** | `SUPABASE_DB_URL` not provisioned. Script refuses `--linked` and refuses host/ref mismatch (`db.aaaaaaaaaaaaaaaaaaaa.supabase.co` vs `nafxpivddesgsrthmosv`). No apply path. `refuse_prod_link` unchanged. `.temp/project-ref` still absent (quarantine). |
| F Production apply | **NOT STARTED** | No `GO apply driver-self-reported-trip-hotfix-d4107c615` |
| G Merge + Netlify | **NOT STARTED** | No `GO merge PR #159 and deploy Netlify Production` |

## Preprod provenance (read-only, not an apply)

| Version | Shared Preprod history |
|---|---|
| `20261126174649` | present (`ensure_indie_self_workspace`) |
| `20261126174340` | absent |
| `20261126180946` | absent |
| `20271127001130` | absent |

Preprod objects already look like the intended busy/workspace end state (assign 8870; busy 957 / 1298 / 1733; indie RPCs present). That is **not** recorded application of this release set.

Local repo has no `20261126174649` file. Do not apply `74649` on Production.

## Isolated dry-run script checks

- Missing `SUPABASE_DB_URL` → exit, never `--linked`.
- URL host not matching `--project-ref` → exit, redacts URL.
- Dry-run uses `db push --include-all --dry-run --skip-vault --yes` then **always exits 0**. No `MIGRATION_APPLY_CONFIRM` apply path.
- Does not source `refuse_prod_link`, does not write `supabase/.temp`.

## CI

- Typecheck: current **346**, baseline **347** (run `45887500215` job `140141760232`).
- Jest: **6792 passed**, 4 skipped, 959 suites (job `140141760409`).
- Architecture: all SUCCESS (same run).
- Netlify preview: `https://deploy-preview-159--pulse-gx.netlify.app` deploy `6b088f38a734b5f891ab0b92`.

## Blockers to request

1. Isolated database or authorised Supabase branch for Gate B (do not use shared Preprod).
2. Production `SUPABASE_DB_URL` for project `nafxpivddesgsrthmosv` only, injected as an env var (never pasted in chat), for Gate E.

Until B and E pass, do **not** issue either Production GO phrase.
