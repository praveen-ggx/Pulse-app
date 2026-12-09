# nihas-V1.0.111

- Round started from V1 378a45a9d.

## E-LR: remove client rate, add more invoices / e-way bills, print org logo (Asik, Slack 8 Dec)
- Client rate: the E-LR no longer takes the trip's client price. The Freight field is gone from the form, and Freight/Basis are no longer printed on the preview or PDF. Older receipts that stored freight no longer show it when re-opened. Their saved PDF files are unchanged.
- Invoices and e-way bills: "+ Add invoice" and "+ Add e-way bill" in the E-LR form (up to 10 each). Each added invoice needs a type, number and date, and each added e-way bill needs 12 digits. Duplicates are flagged. All of them print on the preview and PDF. A single-invoice E-LR looks the same as before.
- Logo: the issuing organisation's workspace logo prints at the top of the E-LR (preview and saved PDF). If there is no logo, or it can't be downloaded within 8 s, the E-LR is still made without one.
- No migration. The E-LR snapshot JSON only gains optional fields, so old receipts still read.

## E-LR: e-way bill belongs to each document (Nihas review, 8 Dec)
- Before: e-way bills were a separate list, not tied to an invoice.
- Now: every document block (type, number, date) has its own optional e-way bill field. The separate E-way bills section is gone, and the button is "+ Add document". The E-LR labels e-way bills by document number ("E-way bill 2" = Document 2). Duplicate e-way bills across documents are flagged.

## E-LR: several e-way bills per document (Nihas review, 8 Dec)
- Each document now has "+ Add e-way bill" (up to 10 per document). The first e-way box stays optional. Any box added after it must hold 12 digits or be removed. Duplicates across the whole E-LR are flagged.
- The E-LR prints one line per document listing its e-way bills ("E-way bills 2: 222…, 333…").

## E-LR form: smaller add buttons (Nihas review, 8 Dec)
- "+ Add e-way bill" is now a small text link inside each document. "+ Add document" is a compact pill. Both keep a larger invisible tap area for mobile.
- Preview E-LR: open the preview immediately (do not wait on the logo), and show an alert when trip identity blocks preview instead of a silent no-op.
