# vasanth V1.0.19

## What
- Invoice digital-POD lookup (`fetchDigitalPodTripIdsForInvoice`) uses `get_trip_documents_lr_pod_batch` when available, then keeps only `document_type === "pod"`. Missing RPC or non-UUID ids still use the existing throwing REST `trip_documents` fallback. Hub counts and Compliance list/bulk reads are unchanged.

## Why
- Raw `trip_documents` list reads are expensive under RLS. This is one correctness-preserving caller: invoice eligibility only needs hard `pod` rows. It does not claim to fix connection saturation (`53300`) or the wide Compliance/Hub queries.

## Areas
- `features/invoicing/services/invoicing.service.ts`
- `features/trips/services/tripDocumentLrPod.service.ts`
- `features/invoicing/services/__tests__/invoicingDigitalPodRpc.service.test.ts`

## Migrations
- none

## Tested
- Isolated worktree Jest (2 suites, 9 passed): RPC keeps only `pod`; `soft_pod` / `pod_soft` / `lr` / `eway_bill` ignored; empty RPC adds no REST call; missing RPC falls back to `eq document_type pod` and still throws REST errors; 81 UUIDs use two RPC chunks; existing 39/40/41 REST chunk tests still pass. Not clicked through. This does not measure `53300` connection saturation.
