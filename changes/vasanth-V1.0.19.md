# vasanth V1.0.19

## What
- Invoice digital-POD lookup (`fetchDigitalPodTripIdsForInvoice`) uses `get_trip_documents_lr_pod_batch` when available, then keeps only `document_type === "pod"`. REST fallback is only for missing-function errors (`PGRST202` / `42883`). Permission, timeout, and `53300` propagate. Non-UUID preview ids stay on REST so a successful RPC cannot mark them as lacking POD. Hub counts and Compliance list/bulk reads are unchanged.

## Why
- Raw `trip_documents` list reads are expensive under RLS. This is one correctness-preserving caller: invoice eligibility only needs hard `pod` rows. It does not claim to fix connection saturation (`53300`) or the wide Compliance/Hub queries.

## Areas
- `features/invoicing/services/invoicing.service.ts`
- `features/trips/services/tripDocumentLrPod.service.ts`
- `features/invoicing/services/__tests__/invoicingDigitalPodRpc.service.test.ts`

## Migrations
- none

## Tested
- Isolated worktree Jest: missing RPC → REST; permission / timeout / `53300` → no REST; empty RPC → empty set; mixed UUID + legacy id still REST-checks the legacy id; invoice gate strings unchanged; existing chunk tests. Invoice UI smoke not clicked through. This does not measure `53300` connection saturation.
