# nihas-V1.0.102

- Round started from V1 975464765.

## E-LR is generated only in the loading step
- Trip detail let E-LR be generated only from in-transit onward (loading / in_progress were treated as "too early"), and any status the check didn't list (e.g. pending_acceptance) unlocked it. A new E-LR now opens only while the trip is in_progress / loading, when Ground Ops upload the loading documents; before that it shows "available from loading", after it shows "only during loading". An existing E-LR stays viewable at every later stage. The generate service refuses a new E-LR outside loading too.
