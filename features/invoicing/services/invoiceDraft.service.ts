/**
 * Persist invoice drafts on public.invoices (status=draft).
 * Does not allocate INV/ serials. Drafts reserve trip_ids until cancelled or issued.
 */
import { getSupabaseBaseUrl, supabase } from "@/lib/supabase";
import { refuseProductionInvoiceWrite } from "@/features/invoicing/utils/invoiceProductionWriteGuard.util";
import { draftInvoiceNumber } from "@/features/invoicing/utils/invoiceLifecycle.util";
import {
  alreadyInvoicedGuidance,
  planDraftSave,
  type GuardInvoice,
} from "@/features/invoicing/utils/invoiceDuplicateGuard.util";

function guardInvoiceWrite(): void {
  refuseProductionInvoiceWrite(getSupabaseBaseUrl());
}

function toAppError(e: unknown): Error {
  return e instanceof Error ? e : new Error(String(e));
}

/** YYYY-MM-DD only. Anything else falls back to today. */
function validDraftDay(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

export async function saveInvoiceDraft(args: {
  orgId: string;
  clientId: string;
  clientName: string | null;
  tripIds: string[];
  subtotal: number;
  gstRate: number;
  sgstAmount: number;
  cgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  notes?: string | null;
  paymentTerms?: string | null;
  createdBy?: string | null;
  /** Invoice date picked on the paper (YYYY-MM-DD). Defaults to today when missing. */
  invoiceDate?: string | null;
  /** Frozen once inserted. Later sequence edits do not update this row. */
  invoiceNumber?: string | null;
  lineItems?: import("@/features/invoicing/services/invoiceDocumentSnapshot.service").InvoiceLineSnapshot[] | null;
  clientSnapshot?: Record<string, unknown> | null;
}): Promise<{ error: Error | null; draftId?: string; draftNumber?: string }> {
  try {
    guardInvoiceWrite();
    if (args.tripIds.length === 0) {
      throw new Error("Select at least one eligible trip to save a draft.");
    }
    const requested = args.invoiceNumber?.trim() ?? "";
    const invoiceNumber =
      requested.length > 0 && !/^draft$/i.test(requested)
        ? requested
        : draftInvoiceNumber();
    const invoiceDate = validDraftDay(args.invoiceDate) ?? new Date().toISOString().slice(0, 10);
    const { data, error } = await supabase()
      .from("invoices")
      .insert({
        org_id: args.orgId,
        invoice_number: invoiceNumber,
        financial_year: "DRAFT",
        client_id: args.clientId,
        client_name: args.clientName,
        ...(args.clientSnapshot ? { client_snapshot: args.clientSnapshot } : {}),
        invoice_date: invoiceDate,
        trip_ids: args.tripIds,
        invoice_source: "trip",
        subtotal: args.subtotal,
        gst_rate: args.gstRate,
        sgst_amount: args.sgstAmount,
        cgst_amount: args.cgstAmount,
        igst_amount: args.igstAmount,
        total_amount: args.totalAmount,
        notes: args.notes ?? null,
        payment_terms: args.paymentTerms ?? null,
        line_items: args.lineItems ?? null,
        status: "draft",
        pdf_storage_path: null,
        created_by: args.createdBy ?? null,
      })
      .select("id, invoice_number")
      .maybeSingle();
    if (error) throw toAppError(error);
    return {
      error: null,
      draftId: data?.id ? String(data.id) : undefined,
      draftNumber: data?.invoice_number
        ? String(data.invoice_number)
        : invoiceNumber,
    };
  } catch (e) {
    return { error: toAppError(e) };
  }
}

function invoiceRows(data: unknown): GuardInvoice[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((row) => {
    const record = row as { id?: unknown; invoice_number?: unknown; trip_ids?: unknown };
    const id = typeof record.id === "string" ? record.id : "";
    if (!id) return [];
    const tripIds = Array.isArray(record.trip_ids)
      ? record.trip_ids.filter((tripId): tripId is string => typeof tripId === "string" && tripId.length > 0)
      : [];
    return [{
      id,
      invoiceNumber: typeof record.invoice_number === "string" ? record.invoice_number : "",
      tripIds,
    }];
  });
}

/** Insert a draft, or update the draft that already holds these trips. */
export async function saveInvoiceDraftOnce(
  args: Parameters<typeof saveInvoiceDraft>[0] & { activeDraftId?: string | null },
): Promise<{ error: Error | null; draftId?: string; draftNumber?: string; reused?: boolean }> {
  try {
    guardInvoiceWrite();
    const { data, error } = await supabase()
      .from("invoices")
      .select("id, invoice_number, trip_ids, status")
      .eq("org_id", args.orgId)
      .in("status", ["draft", "sent", "paid"]);
    if (error) throw toAppError(error);
    const rows = Array.isArray(data) ? data : [];
    const issued = invoiceRows(rows.filter((row) => (row as { status?: unknown }).status !== "draft"));
    const guidance = alreadyInvoicedGuidance({ tripIds: args.tripIds, invoices: issued });
    if (guidance) return { error: new Error(guidance) };
    const plan = planDraftSave({
      tripIds: args.tripIds,
      drafts: invoiceRows(rows.filter((row) => (row as { status?: unknown }).status === "draft")),
      activeDraftId: args.activeDraftId,
    });
    if (plan.action === "blocked") return { error: new Error(plan.message) };
    if (plan.action === "update") {
      const updated = await updateInvoiceDraft({
        orgId: args.orgId,
        draftId: plan.draftId,
        clientId: args.clientId,
        clientName: args.clientName,
        tripIds: args.tripIds,
        subtotal: args.subtotal,
        gstRate: args.gstRate,
        sgstAmount: args.sgstAmount,
        cgstAmount: args.cgstAmount,
        igstAmount: args.igstAmount,
        totalAmount: args.totalAmount,
        notes: args.notes,
        paymentTerms: args.paymentTerms,
        invoiceDate: validDraftDay(args.invoiceDate) ?? undefined,
        invoiceNumber:
          args.invoiceNumber && args.invoiceNumber.trim() && !/^draft$/i.test(args.invoiceNumber.trim())
            ? args.invoiceNumber.trim()
            : undefined,
        lineItems: args.lineItems ?? null,
        clientSnapshot: args.clientSnapshot ?? undefined,
        invoiceSource: "trip",
      });
      if (updated.error) return { error: updated.error };
      return {
        error: null,
        draftId: plan.draftId,
        draftNumber: plan.invoiceNumber,
        reused: true,
      };
    }
    const saved = await saveInvoiceDraft(args);
    return { ...saved, reused: false };
  } catch (e) {
    return { error: toAppError(e) };
  }
}

export type InvoiceDraftSaveSnapshot = {
  notes: string;
  paymentTerms: string;
  gstRate: number;
  subtotal: number;
  sgst: number;
  cgst: number;
  igst: number;
  totalAmount: number;
  tripIds: string[];
  invoiceNumber?: string;
  /** Invoice date picked on the paper (YYYY-MM-DD). Saved to the draft row. */
  invoiceDate?: string;
  /** Persisted so Drafts preview still shows lines when live trips are filtered out. */
  lineItems?: import("@/features/invoicing/services/invoiceDocumentSnapshot.service").InvoiceLineSnapshot[];
  /** Edited Bill to client name and snapshot from the invoice paper. */
  clientName?: string;
  clientSnapshot?: Record<string, unknown>;
};

export async function updateInvoiceDraft(args: {
  orgId: string;
  draftId: string;
  clientId?: string | null;
  clientName?: string | null;
  invoiceDate?: string | null;
  invoiceNumber?: string | null;
  dueDate?: string | null;
  paymentTerms?: string | null;
  notes?: string | null;
  tripIds?: string[];
  subtotal?: number;
  gstRate?: number;
  sgstAmount?: number;
  cgstAmount?: number;
  igstAmount?: number;
  totalAmount?: number;
  lineItems?: import("@/features/invoicing/services/invoiceDocumentSnapshot.service").InvoiceLineSnapshot[] | null;
  clientSnapshot?: Record<string, unknown> | null;
  invoiceSource?: string | null;
}): Promise<{ error: Error | null }> {
  try {
    guardInvoiceWrite();
    const patch: Record<string, unknown> = {};
    if (args.clientId !== undefined) patch.client_id = args.clientId;
    if (args.clientName !== undefined) patch.client_name = args.clientName;
    if (args.invoiceDate !== undefined) patch.invoice_date = args.invoiceDate;
    if (args.invoiceNumber !== undefined && args.invoiceNumber) {
      patch.invoice_number = args.invoiceNumber;
    }
    if (args.dueDate !== undefined) patch.due_date = args.dueDate;
    if (args.paymentTerms !== undefined) patch.payment_terms = args.paymentTerms;
    if (args.notes !== undefined) patch.notes = args.notes;
    if (args.tripIds !== undefined) patch.trip_ids = args.tripIds;
    if (args.subtotal !== undefined) patch.subtotal = args.subtotal;
    if (args.gstRate !== undefined) patch.gst_rate = args.gstRate;
    if (args.sgstAmount !== undefined) patch.sgst_amount = args.sgstAmount;
    if (args.cgstAmount !== undefined) patch.cgst_amount = args.cgstAmount;
    if (args.igstAmount !== undefined) patch.igst_amount = args.igstAmount;
    if (args.totalAmount !== undefined) patch.total_amount = args.totalAmount;
    if (args.lineItems !== undefined) patch.line_items = args.lineItems;
    if (args.clientSnapshot !== undefined) patch.client_snapshot = args.clientSnapshot;
    if (args.invoiceSource !== undefined) patch.invoice_source = args.invoiceSource;
    if (Object.keys(patch).length === 0) return { error: null };
    const { data, error } = await supabase()
      .from("invoices")
      .update(patch as never)
      .eq("org_id", args.orgId)
      .eq("id", args.draftId)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();
    if (error) throw toAppError(error);
    if (!data?.id) {
      throw new Error(
        "Draft was not updated. It may have been issued or cancelled — open Drafts and try again.",
      );
    }
    return { error: null };
  } catch (e) {
    return { error: toAppError(e) };
  }
}

export async function discardInvoiceDraft(
  orgId: string,
  draftId: string,
): Promise<{ error: Error | null }> {
  try {
    const { error } = await supabase()
      .from("invoices")
      .update({ status: "cancelled" })
      .eq("org_id", orgId)
      .eq("id", draftId)
      .eq("status", "draft");
    if (error) throw toAppError(error);
    return { error: null };
  } catch (e) {
    return { error: toAppError(e) };
  }
}
