import type { InvoiceDraftModel } from "@/features/invoicing/services/invoicePreviewModel.service";

/**
 * Frontend-only handoff for Manual Invoice → /invoicing/pdf-preview.
 * Route params cannot carry the full draft model; the panel stashes it before navigate.
 */
let pendingManualPreview: InvoiceDraftModel | null = null;

export function stashManualInvoicePreview(model: InvoiceDraftModel): void {
  pendingManualPreview = model;
}

export function peekManualInvoicePreview(): InvoiceDraftModel | null {
  return pendingManualPreview;
}

export function clearManualInvoicePreview(): void {
  pendingManualPreview = null;
}
