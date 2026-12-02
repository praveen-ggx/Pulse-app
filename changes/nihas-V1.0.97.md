# nihas-V1.0.97

- Round started from V1 f47c4c655.

## Driver step-back no longer crashes the Journey log
- Prod bug: 249ace5ea (28 Nov) calls `journeyKeyForDriverFlowStep` but never defined it, so any trip with a driver "stepped back to" note threw a ReferenceError while building the Journey log (2 such trips on prod, live in the gogopulse.com bundle).
- Added the mapping (accepted → Driver accepted, pickup, lr → Loading, transit → In transit, reached → Drop-off, completed → Delivered); an unknown step is skipped instead of crashing.
- Trip activity log now shows each driver step-back as "stepped back a stage" (Driver update) — the same commit added the imports and the test but not the code.
