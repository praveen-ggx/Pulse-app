# nihas-V1.0.102

- Round started from V1 975464765.

## E-LR is generated only in the loading step
- Trip detail let E-LR be generated only from in-transit onward (loading / in_progress were treated as "too early"), and any status the check didn't list (e.g. pending_acceptance) unlocked it. A new E-LR now opens only while the trip is in_progress / loading, when Ground Ops upload the loading documents; before that it shows "available from loading", after it shows "only during loading". An existing E-LR stays viewable at every later stage. The generate service refuses a new E-LR outside loading too.

## Ground Ops slot file list hides Delete on locked documents
- Prod 3 Dec 08:57 IST: two `42501 Ground Ops cannot change this document: trip is in transit` errors. A Ground Ops user pressed Delete on TRP003535's LR from the slot file list on trip detail (2 × DELETE 403). That list offered Delete on every trip file without the Ground Ops lock; the main preview and vault cards already checked it. The list now hides Delete on a locked file and refuses it with "Document locked" if reached, using the same rule as the database (rejected files, own uploads within 15 min and trips back for resubmit stay open). Vehicle and driver files are unchanged.
