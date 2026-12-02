# nihas-V1.0.95

- Round started from V1 806e53cc9.

## Admins can assign Ground Ops / Sourcing warehouses
- Member access: an org admin (not owner) could not tick warehouses — every chip was disabled with no visual cue, so clicks did nothing (seen 2 Dec on Yadagiri, Megha warehouses).
- Admins now get the warehouse picker and Save for Ground Ops / Sourcing members (not the owner, not themselves). Save writes warehouses only; role, toggles and Sourcing clients stay owner-only.
- No migration: `organization_member_warehouses` writes already allow owner / admin (`is_org_admin`, scoped to the target member's org).
