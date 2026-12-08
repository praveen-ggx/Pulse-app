# nihas-V1.0.109

- Round started from V1 1173be465.

## Log Debit: delete a logged charge (Dinesh mail "Enhancement Requests – Debit Control", 3 Dec, point 1)
- Before: a logged charge could only be edited. Removing one meant Edit → Clear → Save debit, which was easy to miss.
- Now: each charge on the POD Verification debit card has a Delete button. It confirms, then saves straight away through the same save path as Edit. Deleting the last charge leaves the POD as "No debit".
- No migration, no new write path.
