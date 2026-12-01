# What
- Driver wallet: Earnings | Fleet | Transactions; Direct balance P&L; expense on trip rows; receipt Log/Capture in front.
- Trip type chips, self-managed receipt gate, yield-as-sales, and related driver book UI.
- Chat, profiles, vehicles, assignment, and three additive migrations (indie self workspace, stale active-trip ignore, busy only when working).

# Why
Ship the driver Direct book expense/P&L flow and Fleet as a main wallet tab on production Netlify.

# Areas
- features/drivers, features/driver, components/ledger
- chat, clients, vehicles, trips assignment
- supabase/migrations (20261126174340, 20261126180946, 20271127001130)

# Migrations
- 20261126174340_ensure_indie_self_workspace.sql
- 20261126180946_driver_phone_active_trip_ignore_stale.sql
- 20271127001130_driver_busy_only_when_actively_working.sql

# Tested
- Wallet Direct/Fleet/Earnings tab switch and expense row (clicked through locally).
- Not a full CI pass before this commit.
