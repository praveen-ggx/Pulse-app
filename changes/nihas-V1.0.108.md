# nihas-V1.0.108

- Round started from V1 9ec194584.

## Compliance cards: supplier shows "Unassigned" in Compliance Hold / Declined by finance (Amilthan, 7 Dec)
- Seen on gogopulse.com → Compliance Verification → Declined by finance (TRP003337, TRP003275): supplier read "UNASSIGNED" though both trips have a supplier on prod.
- Cause: supplier names were fetched only for the tab's main list; these sub-tabs list trips outside it, so the card fell back to "Unassigned".
- Fix: fetch names for the trips the sub-tab actually shows too. Display only — no data, payment or workflow change.
