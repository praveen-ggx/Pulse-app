# sneha/V1.0.22

## What

Invoice-only work, split out of `sneha/V1.0.21`. Driver / PulsePilot / Play Store work is kept on `sneha/driver-backup`.

- Invoice Book trip list shows and searches the real operational Trip ID (e.g. `…GOGTRIP001`); full ID readable in the Trip/LR column; LR No shows the number only.
- Invoice Book layout: 50/50 trip table | preview, ~42/58 split with A4 paper scaled to the pane, Trips/Drafts/Issued tabs in the left pane, horizontal-scroll compact trip table so POD is reachable, denser toolbar, creation stepper and filter chips.
- Trip rows / PDF: no raw `trips.notes` audit lines, no vehicle subtitle; search/date/completion filters clear on client switch.
- Finance book pages (Receivables, Ledger, Credits, Reconciliation, Reports, Client Details): full-width work pane when preview is closed; Receivable KPI cards, aging segment, Filter sheet; Reports overview and aging table; Client Details chrome and profile typography; compact action chips.
- Manual invoice: left-pane invoice and due dates sync with the preview and open a calendar picker; payment terms sync both ways; Net 90 chip; Custom payment terms (days field, e.g. Net 21).
- Manual invoice actions: Preview opens the PDF preview; Save/Convert persist even when tax is incomplete; Convert lands on Drafts with the new draft selected; Drafts issue/save manual drafts via manual persist; HSN gates Issue only.
- Drafts: manual drafts hydrate line items into the paper; trip drafts restore reserved trips and persist `line_items`; Issue from Drafts no longer forces the 5% GSTIN gate on zero-tax drafts; `draftId` only passed when it holds the selected trips.
- Tax Invoice paper: HSN/SAC under each item; `ea` unit hidden unless it is a real unit; RCM toggle with `TAX PAYABLE ON REVERSE CHARGE-YES` (Notes) and `RCM INVOICE` (Terms); RCM / Notes / Terms editable; invoice detail popup has one Done button.
- Consignor / Consignee columns on the paper and PDF preview; editable on drafts; persisted to `line_items`; resolved for saved/issued rebuilds.
- Create-invoice page (`/invoicing-execute/create`): top-nav offset so **← Pending Billing** is visible; **← Back** on the draft paper.
- Preview (`/invoicing/pdf-preview`): Consignor/Consignee shown; stashed draft kept in `sessionStorage` so refresh does not show "No trips selected"; empty-state **Go back** goes to Invoice Book; badge reads Preview, not Issued.
- Invoice date on the paper is editable (calendar / native picker). Picking a day updates the manual left-pane date and the due date; the chosen date is saved on draft save and used when issuing.
- Invoice number on the paper is editable with `Next:` suggestion and duplicate-number warning (blocks issuing a duplicate and offers one-tap next available number); custom numbers persist on drafts and are preserved on issue.
- Extra line items (`+ Add line item` with Description, Qty, Rate) and inline editable **Qty** in the trip invoice table, wired into `additionalCharges` so totals, Preview, Draft save, and Issue stay in sync without affecting Manual Invoice.
- Moved **Consignor** and **Consignee** out of the line-items table into a single, aligned 2-column header row under Bill to / Invoice date, freeing horizontal space in the items table while keeping both editable and persisted.
- Made **Terms & conditions** directly editable inline on the invoice paper so users can add client-specific terms alongside `RCM INVOICE`.
- Made **Item description** directly editable in the trip invoice table (with the LR/detail line kept underneath), so custom description layouts requested by clients can be typed in and persist into Preview, Draft save, and Issue. Manual Invoice flow is unchanged.
- Changed the default tax rate for new Manual Invoice lines and the manual draft fallback from 18% to 0%, so users fill in tax details as required.
- Tax Invoice preview: zoom **−** / **%** / **+** controls (50%–200%) and touchpad pinch-to-zoom (Ctrl/⌘ + wheel) on the paper; zoom only scales the preview, not the page layout.
- Invoice Book **Trips** tab always refetches billable trips on open/focus (`staleTime: 0`, refetch on mount/focus), so updated trip details show instead of a 5-minute-old cache. Issued invoices stay frozen.
- Tax Invoice paper: **Bill to** client name and details are editable inline on drafts (read-only on issued invoices). Edits are local to the paper for now; they are not yet persisted to the invoice record.
- Manual Invoice line items: typing an SKU no longer copies into Item description when Description is empty; the SKU stays in its own field and the description falls back to `Line item`.
- Manual Invoice line items: the HSN/SAC field is now typeable and has an explicit **HSN | SAC** toggle per line. The chosen code type is stored on the line (`code_type`) and shown on the invoice as `HSN <code>` or `SAC <code>`, so each item carries its own code.
- Bill to edits now persist (correction to the bullet above): the edited client name and details flow into Preview, Download PDF, saved drafts (`client_name` + `client_snapshot`, reloaded from Drafts), issued invoices, and revisions.
- Qty is draft-only (correction to the Qty bullets above): on issued invoices, including Revise, Qty is read-only, and a revision saves no amount columns (subtotal, GST, total). An issued invoice's amount is final; a wrong amount is corrected with a credit note. Issue also checks that each freight line amount equals Qty × Rate (within 0.02) and fails with "Refresh and try again" otherwise.
- Revise on issued invoices locks Bill to (name, GSTIN, address) along with Qty, Rate, Amount, add/remove line items, GST/RCM/HSN, and invoice number/date; only Notes, Terms, Payment terms, Item description, and Consignor/Consignee stay editable. `saveIssuedInvoiceRevision` does not write `client_snapshot` or amount columns.
- Added a **Download** button next to **Revise** on issued invoices. It generates a clean A4 PDF (via the existing finance document output: Save as PDF on web, share sheet on native). Trips, Drafts, and Manual flows are unchanged.

## Why

Keep the invoice work reviewable on its own branch so it can be handed off and merged without the driver app changes.

## Areas

- `features/invoicing/**`, `app/invoicing/pdf-preview.tsx`
- `components/InvoicePdf.types.ts`, `components/InvoicePdf.web.tsx`
- `features/trips/components/TripCompletionFilterBar.tsx` (Invoice Book toolbar)
- `features/clients/components/desktop/*`, `features/party/components/*`, `features/network/components/desktop/networkDesktopHub.styles.ts` (Client Details chrome used by `InvoiceClientDetailsPanel`)

## Migrations

None.

## Tested

- Invoicing unit tests (`npx jest features/invoicing app/invoicing`): 70 suites, 472 tests passing.
- Full `npx jest --ci --silent`: 992 suites passed (1 skipped), 7010 tests passed (4 skipped), 0 failed.
- `npm run test:navigation-policy`: 69 tests passing.
- Qty on the invoice paper is editable on drafts. Qty × rate sets the line amount; tax and total are recomputed from the lines, and the draft and issue save those totals. Issue accepts a Qty change because freight is checked against each trip's rate, and each amount must equal Qty × Rate (within 0.02).
- New tests: "Revise on an issued invoice can't change Qty or the total" (`invoiceRevisionAmounts.service.test.ts`) and "fails issue when a freight line amount does not equal Qty × Rate" (`invoiceLineQty.util.test.ts`).
- Duplicate invoice-number check matches the exact number (`%` and `_` are escaped).
- Bill to name and details edited on the invoice paper now flow into Preview, Download PDF, saved drafts (`client_name` + `client_snapshot`), issued invoices, and revisions.
- `npx jest features/invoicing`: 73 suites, 488 tests passing.
- `ci-baseline` lint 96/96, cycles 98/98, lib-files 178/178 (no regression).
- `ci-baseline typecheck`: 320 vs baseline 338 (no regression, 18 fewer errors). `.github/ci-baseline.json` not changed in this PR.
- `git diff --check nihas/V1..HEAD`: clean.
- Branch is 0 behind `nihas/V1` (no rebase needed at handoff).
- Not clicked through end to end.
