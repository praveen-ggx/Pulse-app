# Isolated app-only release — Driver Self-Reported Trip UI

Base: Production `V1.0.1` `79af7653a`. Source of files: certified hotfix `2f73c9814`.
No migrations. Independent of Gates B/E database release.

## What
Wallet / history / yield presentation for self-reported and Direct trips, trip-type
chips, receipt overlay, and owner-row fallback for tips without `driver_id`.

## Why
PR #159 mixes this UI with unverified busy-window SQL and unrelated chat/profile
work. This branch ships only independently safe client changes.

## Areas
Driver wallet, trip history, ledger receipts, `lib/routes` party-name query.

## Migrations
None.

## Tested
See follow-up verification in the release report.
