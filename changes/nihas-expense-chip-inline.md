# nihas expense chip select crash

- Fixed the Expense page crash on gogopulse (Fuel, Other Expense and Toll entry): `DriverExpenseChipSelect` used its `inline` prop (added in the 06:08 driver-UI commit) without reading it from its props, so every render threw `ReferenceError: inline is not defined`. The component now reads `inline` (default false) and defines the `disabled` style it already referenced.
- Added a render test (default, inline, tap-to-pick, disabled): fails with the ReferenceError on prod code, passes with the fix.
