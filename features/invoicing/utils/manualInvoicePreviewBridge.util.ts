import type { InvoiceDraftModel } from "@/features/invoicing/services/invoicePreviewModel.service";

/**
 * Frontend-only handoff for Invoice → /invoicing/pdf-preview.
 * Route params cannot carry the full draft model (including typed consignor/consignee);
 * the panel stashes it in memory and (on web) sessionStorage so refresh/remount keeps it.
 */
const STORAGE_KEY = "pulse_pending_invoice_preview_v1";
let pendingManualPreview: InvoiceDraftModel | null = null;

function readSession(): InvoiceDraftModel | null {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as InvoiceDraftModel) : null;
  } catch {
    return null;
  }
}

export function stashManualInvoicePreview(model: InvoiceDraftModel): void {
  pendingManualPreview = model;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(model));
    }
  } catch {
    // Ignore quota / privacy mode errors — in-memory stash still works.
  }
}

export function peekManualInvoicePreview(): InvoiceDraftModel | null {
  return pendingManualPreview ?? readSession();
}

export function clearManualInvoicePreview(): void {
  pendingManualPreview = null;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}
