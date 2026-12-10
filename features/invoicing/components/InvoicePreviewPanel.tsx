import {
  PulseInvoiceDocument,
  type PulseInvoiceWidget,
} from "@/features/invoicing/components/PulseInvoiceDocument";
import { useInvoiceDraftClientsQuery } from "@/features/invoicing/hooks/useInvoiceDraftClients";
import { useInvoiceStyleEditor } from "@/features/invoicing/hooks/useInvoiceStyleEditor";
import {
  invoiceOnlyCharges,
  invoiceTripAdjustedAmount,
  mergeInvoiceChargesWithTripCnDn,
} from "@/features/invoicing/services/invoiceCnDn.service";
import type {
  AdditionalCharge,
  InvoicePayload,
  InvoicingTripView,
} from "@/features/invoicing/services/invoicing.service";
import type { InvoiceIssuerIdentity } from "@/features/invoicing/services/invoiceIssuerIdentity.service";
import {
  buildInvoiceDraftModel,
  displayInvoicePreviewDate,
  formatInvoicePreviewDate,
  indicativeDueDateFromPreview,
  freightLineDetail,
  presentInvoiceTax,
  uniqueTripClientIds,
  uniqueTripClientNames,
  type InvoiceDraftModel,
} from "@/features/invoicing/services/invoicePreviewModel.service";
import { ProvisionAdjustmentModal } from "@/features/trips/components/trip-detail/adjustment/ProvisionAdjustmentModal";
import {
  addTripAdjustment,
  updateTripAdjustment,
  type TripAdjustment,
} from "@/features/trips/services/tripAdjustments";
import {
  adjustmentsForTripId,
  useInvalidateTripFinanceAdjustments,
  useTripFinanceAdjustmentsMap,
} from "@/lib/queries/useTripFinanceAdjustmentsQuery";
import Layout from "@/constants/Layout";
import Theme from "@/constants/Theme";
import type { IssuedInvoicePresentation } from "@/features/invoicing/utils/savedInvoicePreview.util";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useInvoiceNumberPlan } from "@/features/invoicing/hooks/useInvoiceNumberPlan";
import { checkInvoiceNumberAvailability } from "@/features/invoicing/services/invoiceNumbering.service";
import { downloadFinancePdf } from "@/features/invoicing/utils/financeDocumentOutput.util";
import { useInvoiceWorkspaceBilling } from "@/features/invoicing/hooks/useInvoiceWorkspaceBilling";
import { invoiceLinesForNoteSplit } from "@/features/invoicing/services/invoiceCnDn.service";
import {
  invoicePreviewCanSaveDraft,
  resolveInvoicePaperDate,
  resolveInvoicePreviewItemSource,
} from "@/features/invoicing/utils/financeInvoicePreview.util";
import { stashManualInvoicePreview } from "@/features/invoicing/utils/manualInvoicePreviewBridge.util";
import { resolveInvoiceLineParties } from "@/features/invoicing/utils/invoiceLineParties.util";
import {
  applyInvoiceLineQtyEdits,
  invoiceLineEditId,
} from "@/features/invoicing/utils/invoiceLineQty.util";
import { PAYMENT_TERM_PRESETS } from "@/features/invoicing/utils/paymentTermDays.util";
import type { InvoiceDraftSaveSnapshot } from "@/features/invoicing/services/invoiceDraft.service";
import type { IssuedInvoiceListRow } from "@/features/invoicing/services/invoiceList.service";

export interface InvoicePreviewPanelProps {
  onClose?: () => void;
  onPreview: (params: Record<string, string>) => void; // Changed from onFinalize to onPreview
  /** Parent execute screen owns persist. Preview route stays mutation-free. */
  onIssue?: (args: { internalIds: string[]; payload: InvoicePayload }) => void;
  isFinalizing: boolean; // This will now represent the state of PDF generation/navigation
  isIssuing?: boolean;
  activeClient: string | null;
  clientId?: string | null;
  selectedTrips: InvoicingTripView[];
  isStandalone?: boolean;
  issuer: InvoiceIssuerIdentity | null;
  workspaceOrgId?: string | null;
  previewExpanded?: boolean;
  onToggleExpand?: () => void;
  onEditClient?: (clientId: string) => void;
  /** UI gate only — does not change executeInvoiceCreation. */
  invoiceBuildBlockedReason?: string | null;
  /** UI gate only — Issue still revalidates policy in executeInvoiceCreation. */
  invoiceIssueBlockedReason?: string | null;
  density?: "default" | "compact";
  onSaveDraft?: (snapshot?: InvoiceDraftSaveSnapshot) => void;
  /** Manual compose: mirrors the paper Invoice date into the left-pane date field. */
  onInvoiceDateChange?: (isoDate: string) => void;
  /** Same draft record as save. The screen opens the Drafts list after it succeeds. */
  onConvertToInvoice?: (snapshot?: InvoiceDraftSaveSnapshot) => void;
  /** Pending trips convert to a draft first. A draft uses Issue Invoice. */
  convertFirst?: boolean;
  /**
   * When true with convertFirst, Convert issues the invoice (manual compose)
   * instead of only saving a draft for later issue from Drafts.
   */
  convertIssues?: boolean;
  saveDraftLabel?: string;
  readOnly?: boolean;
  /** Canonical draft from Manual Invoice — same InvoiceDraftModel as trip preview. */
  externalDraft?: InvoiceDraftModel | null;
  /**
   * When the left pane owns payment terms (manual compose), preview chip/meta edits
   * must write back here so Terms, due date, and the Payment terms field stay one value.
   */
  onPaymentTermsChange?: (terms: string) => void;
  /**
   * Manual compose can mark RCM from the left form. Keep style details in sync
   * so Notes / Terms print reverse-charge marks on the Tax Invoice paper.
   */
  preferReverseCharge?: boolean;
  onPreferReverseChargeChange?: (value: boolean) => void;
  /** Number already stored on this invoice. Sequence edits never replace it. */
  assignedInvoiceNumber?: string | null;
  onIssueExternal?: () => void;
  insights?: readonly PulseInvoiceWidget[];
  /** Stored format for an issued invoice. Preview does not follow the live template. */
  issuedLock?: IssuedInvoicePresentation | null;
  onSaveRevision?: (input: {
    reason: string;
    notes: string;
    paymentTerms: string;
    document: NonNullable<InvoicePayload["document"]>;
  }) => Promise<boolean>;
  /** Issued invoice on the right. Capture uses the same receipt as Accounts Receivable. */
  payableInvoice?: IssuedInvoiceListRow | null;
  payableTrips?: readonly InvoicingTripView[];
  onPaymentRecorded?: () => void;
}

const PAYMENT_TERMS_OPTIONS = [...PAYMENT_TERM_PRESETS];

export function InvoicePreviewPanel({
  onClose,
  onPreview,
  onIssue,
  isFinalizing,
  isIssuing = false,
  activeClient,
  clientId = null,
  selectedTrips,
  isStandalone: _isStandalone = false,
  issuer,
  workspaceOrgId = null,
  previewExpanded: _previewExpanded = false,
  onToggleExpand: _onToggleExpand,
  onEditClient: _onEditClient,
  invoiceBuildBlockedReason = null,
  invoiceIssueBlockedReason = null,
  density = "default",
  onSaveDraft,
  onInvoiceDateChange,
  onConvertToInvoice,
  convertFirst = false,
  convertIssues = false,
  saveDraftLabel = "Save as Draft",
  readOnly = false,
  externalDraft = null,
  onPaymentTermsChange,
  preferReverseCharge,
  onPreferReverseChargeChange,
  assignedInvoiceNumber = null,
  onIssueExternal,
  insights: _insights = [],
  issuedLock = null,
  onSaveRevision,
  payableInvoice: _payableInvoice = null,
  payableTrips: _payableTrips = [],
  onPaymentRecorded: _onPaymentRecorded,
}: InvoicePreviewPanelProps) {
  const [paymentTerms, setPaymentTermsState] = useState("Net 30");
  // Read the latest parent callback through a ref so the setter stays stable
  // (effects that list it as a dependency must not re-run on every parent render).
  const onPaymentTermsChangeRef = useRef(onPaymentTermsChange);
  onPaymentTermsChangeRef.current = onPaymentTermsChange;
  const setPaymentTerms = useCallback(
    (next: string | ((current: string) => string)) => {
      setPaymentTermsState((current) => {
        const value = typeof next === "function" ? next(current) : next;
        if (value !== current) onPaymentTermsChangeRef.current?.(value);
        return value;
      });
    },
    [],
  );
  const [notes, setNotes] = useState("");
  const [partyEdits, setPartyEdits] = useState<
    Record<string, { consignor: string; consignee: string }>
  >({});
  const [qtyEdits, setQtyEdits] = useState<Record<string, string>>({});
  const [descriptionEdits, setDescriptionEdits] = useState<Record<string, string>>({});
  const [billToNameEdit, setBillToNameEdit] = useState<string | null>(null);
  const [billToDetailEdit, setBillToDetailEdit] = useState<string | null>(null);
  const [revising, setRevising] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [reasonDraft, setReasonDraft] = useState("");
  const [reason, setReason] = useState("");
  const includeFuel = false;
  const fuelRate = 2.5;
  const [extraItemRows, setExtraItemRows] = useState<
    Array<{ id: string; description: string; qty: string; rate: string }>
  >([]);
  useEffect(() => {
    setExtraItemRows([]);
  }, [activeClient]);
  const additionalCharges = useMemo<AdditionalCharge[]>(
    () =>
      extraItemRows
        .map((row) => {
          const qty = Number(row.qty) > 0 ? Number(row.qty) : 1;
          const rate = Number(row.rate) || 0;
          const amount = Math.round(qty * rate * 100) / 100;
          return {
            id: row.id,
            description: row.description.trim() || "Extra charge",
            qty,
            rate,
            amount,
          };
        })
        .filter((row) => row.amount > 0),
    [extraItemRows],
  );
  const [previewDate, setPreviewDate] = useState(() =>
    formatInvoicePreviewDate(new Date()),
  );
  /** Date the user picked on the paper. Wins over a saved draft's date until that draft changes. */
  const [paperDateOverride, setPaperDateOverride] = useState<string | null>(null);
  /** Custom invoice number edited directly on the paper. */
  const [customInvoiceNumber, setCustomInvoiceNumber] = useState<string | null>(null);
  const [invoiceNumberConflict, setInvoiceNumberConflict] = useState<{
    usedNumber: string;
    suggestedNext: string;
  } | null>(null);
  const [cnDnTrip, setCnDnTrip] = useState<InvoicingTripView | null>(null);
  const [cnDnEdit, setCnDnEdit] = useState<TripAdjustment | null>(null);
  const selectedTripInternalIds = useMemo(
    () => selectedTrips.map((t) => t.internal_id).filter(Boolean),
    [selectedTrips],
  );
  const billingTrips = selectedTrips;

  const { record: tripAdjustmentsRecord } = useTripFinanceAdjustmentsMap(
    workspaceOrgId,
    selectedTripInternalIds,
  );
  const invalidateTripAdjustments = useInvalidateTripFinanceAdjustments();

  const clientIds = useMemo(
    () => uniqueTripClientIds(selectedTrips),
    [selectedTrips],
  );
  const clientNames = useMemo(
    () => uniqueTripClientNames(selectedTrips),
    [selectedTrips],
  );
  const { data: fetchedClients = [] } = useInvoiceDraftClientsQuery(
    workspaceOrgId,
    clientIds,
    clientNames,
  );

  const workspaceBilling = useInvoiceWorkspaceBilling(workspaceOrgId, issuer);
  const numberPlan = useInvoiceNumberPlan(
    workspaceOrgId,
    workspaceBilling.billing.legalName || issuer?.businessName,
  );
  const styleClientId = clientId ?? null;
  const styleEditor = useInvoiceStyleEditor({
    orgId: workspaceOrgId,
    clientId: styleClientId,
    clientName: activeClient,
  });
  const frozen = issuedLock != null && externalDraft?.document_kind === "issued";
  // Manual form → style details (paper RCM chip / printed marks).
  useEffect(() => {
    if (preferReverseCharge == null || readOnly || frozen) return;
    if (styleEditor.details.reverseCharge === preferReverseCharge) return;
    styleEditor.onDetail("reverseCharge", preferReverseCharge);
    if (preferReverseCharge && (!styleEditor.details.gstRate || styleEditor.details.gstRate === "0")) {
      styleEditor.onDetail("gstRate", "18");
    }
  }, [
    frozen,
    preferReverseCharge,
    readOnly,
    styleEditor,
    styleEditor.details.gstRate,
    styleEditor.details.reverseCharge,
    styleEditor.onDetail,
  ]);
  const revisingIssued = frozen && revising;
  const showSplit = frozen
    ? issuedLock?.details != null
      ? issuedLock.splitNotes
      : false
    : styleEditor.details.splitNotes !== false;
  const chosenGst = styleEditor.details.gstRate;
  const styleGstRate =
    chosenGst === "5" || chosenGst === "12" || chosenGst === "18" ? Number(chosenGst) : 0;
  // Saved drafts/issued carry their own tax. Don't let the style editor's default
  // 5% force a GSTIN gate when the draft itself is gst_off / zero-rated.
  const externalGstRate =
    externalDraft && Number.isFinite(externalDraft.tax.gst_rate)
      ? Number(externalDraft.tax.gst_rate)
      : null;
  const gstRate =
    externalDraft != null && externalGstRate != null ? externalGstRate : styleGstRate;
  const includeGst =
    externalDraft != null
      ? externalDraft.tax.snapshot.include_gst === true ||
        (externalDraft.tax.cgst_amount +
          externalDraft.tax.sgst_amount +
          externalDraft.tax.igst_amount >
          0)
      : styleGstRate > 0;
  // Mark can be set even when GST is currently N/A (missing GSTIN) so the paper
  // still prints RCM INVOICE / reverse-charge notes like ops invoices.
  const reverseChargeMarked = frozen
    ? issuedLock?.reverseCharge === true
    : styleEditor.details.reverseCharge === true;
  const reverseCharge = frozen
    ? reverseChargeMarked
    : !readOnly && includeGst && reverseChargeMarked;

  const invoiceConfig = useMemo(
    () => ({
      includeGst,
      gstRate,
      includeFuel,
      fuelRate,
      additionalCharges: mergeInvoiceChargesWithTripCnDn(
        additionalCharges,
        billingTrips,
        tripAdjustmentsRecord,
      ),
    }),
    [
      additionalCharges,
      billingTrips,
      fuelRate,
      gstRate,
      includeFuel,
      includeGst,
      tripAdjustmentsRecord,
    ],
  );

  const billingIssuer = useMemo(() => {
    if (!issuer) return null;
    const billing = workspaceBilling.billing;
    const gstin = billing.gstin.trim().toUpperCase();
    const state = billing.state.trim();
    const pan = billing.pan.trim().toUpperCase();
    return {
      ...issuer,
      gstin: gstin || null,
      state: state || null,
      pan: pan || issuer.pan,
      city: billing.city.trim() || issuer.city,
      pincode: billing.pincode.trim() || issuer.pincode,
    };
  }, [issuer, workspaceBilling.billing]);

  const baseDraft = useMemo(() => {
    if (externalDraft) return externalDraft;
    if (!billingIssuer || billingTrips.length === 0) return null;
    return buildInvoiceDraftModel({
      issuer: billingIssuer,
      trips: billingTrips,
      config: invoiceConfig,
      previewDate,
      paymentTerms,
      notes,
      fetchedClients,
      displayNameFallback: activeClient,
    });
  }, [
    activeClient,
    billingIssuer,
    billingTrips,
    fetchedClients,
    invoiceConfig,
    notes,
    paymentTerms,
    previewDate,
    externalDraft,
  ]);

  // Typed Qty flows into the lines, tax and total the paper, save and issue all use.
  // Qty is draft-only: an issued invoice (including Revise) always shows its saved amounts.
  const draft = useMemo(
    () => (baseDraft ? applyInvoiceLineQtyEdits(baseDraft, frozen ? {} : qtyEdits) : null),
    [baseDraft, frozen, qtyEdits],
  );

  useEffect(() => {
    if (!frozen || !externalDraft) return;
    setNotes(externalDraft.notes ?? "");
    setPaymentTerms(externalDraft.payment_terms || "Net 30");
    setRevising(false);
    setReason("");
    setReasonOpen(false);
  }, [
    frozen,
    externalDraft,
    externalDraft?.invoice_number_label,
    externalDraft?.notes,
    externalDraft?.payment_terms,
    setPaymentTerms,
  ]);

  // Keep the paper date in lockstep with the left-pane / draft date (manual compose).
  useEffect(() => {
    const raw = (externalDraft?.preview_date ?? "").trim();
    if (!raw) return;
    setPreviewDate((current) =>
      resolveInvoicePaperDate({
        draftPreviewDate: raw,
        panelPreviewDate: current,
      }),
    );
  }, [externalDraft?.preview_date]);

  useEffect(() => {
    setPaperDateOverride(null);
    setCustomInvoiceNumber(null);
    setInvoiceNumberConflict(null);
  }, [externalDraft?.preview_date, externalDraft?.invoice_number_label]);

  const handleInvoiceNumberChange = (next: string) => {
    const trimmed = next.trim();
    setCustomInvoiceNumber(trimmed || null);
    setInvoiceNumberConflict(null);
    if (!trimmed || !workspaceOrgId) return;
    const legalName =
      workspaceBilling.billing.legalName || draft?.issuer.businessName || issuer?.businessName;
    void checkInvoiceNumberAvailability({
      orgId: workspaceOrgId,
      invoiceNumber: trimmed,
      legalName,
    }).then((res) => {
      if (!res.available) {
        setInvoiceNumberConflict({
          usedNumber: trimmed,
          suggestedNext: res.suggestedNext,
        });
      }
    });
  };

  const handleInvoiceDateChange = (isoDate: string) => {
    setPaperDateOverride(isoDate);
    setPreviewDate(isoDate);
    onInvoiceDateChange?.(isoDate);
  };

  // Left-pane payment terms must drive the preview chips / due date for live drafts.
  useEffect(() => {
    if (frozen || !externalDraft) return;
    const terms = (externalDraft.payment_terms ?? "").trim();
    if (!terms) return;
    setPaymentTerms((current) => (current === terms ? current : terms));
  }, [frozen, externalDraft, externalDraft?.payment_terms, setPaymentTerms]);

  const taxView = draft ? presentInvoiceTax(draft.tax, reverseCharge) : null;
  const taxDisplay = taxView ? { rows: taxView.rows, warning: taxView.warning } : null;
  const payableAmount = taxView?.payable ?? 0;

  const cnDnBillingAmount = useMemo(() => {
    if (!cnDnTrip) return 0;
    const key = cnDnTrip.internal_id || cnDnTrip.id;
    const billed = billingTrips.find((t) => (t.internal_id || t.id) === key);
    return billed?.amount ?? cnDnTrip.amount ?? 0;
  }, [billingTrips, cnDnTrip]);

  const closeCnDnModal = useCallback(() => {
    setCnDnTrip(null);
    setCnDnEdit(null);
  }, []);

  const handleSaveTripCnDn = useCallback(
    async (params: {
      type: "revenue" | "cost";
      impact: "plus" | "minus";
      amount: number;
      reason: string;
    }) => {
      const tripId = cnDnTrip?.internal_id?.trim();
      const orgId = workspaceOrgId?.trim();
      if (!tripId || !orgId) {
        Alert.alert(
          "Credit / debit note",
          "This trip is not linked, so the note cannot be saved to finance.",
        );
        return;
      }
      await addTripAdjustment(
        tripId,
        {
          type: params.type,
          impact: params.impact,
          amount: params.amount,
          reason: params.reason,
        },
        { organizationId: orgId, missionKey: cnDnTrip?.id ?? null },
      );
      await invalidateTripAdjustments();
    },
    [cnDnTrip, invalidateTripAdjustments, workspaceOrgId],
  );

  const handleUpdateTripCnDn = useCallback(
    async (
      adjustmentId: string,
      params: {
        type: "revenue" | "cost";
        impact: "plus" | "minus";
        amount: number;
        reason: string;
      },
    ) => {
      const tripId = cnDnTrip?.internal_id?.trim();
      if (!tripId) return;
      await updateTripAdjustment(tripId, adjustmentId, {
        type: params.type,
        impact: params.impact,
        amount: params.amount,
        reason: params.reason,
      });
      await invalidateTripAdjustments();
    },
    [cnDnTrip, invalidateTripAdjustments],
  );

  const handleInitiatePreview = async () => {
    if (invoiceBuildBlockedReason) {
      Alert.alert("Preview", invoiceBuildBlockedReason);
      return;
    }
    if (selectedTrips.length === 0) {
      if (!externalDraft) {
        Alert.alert("Preview", "Select one or more trips to open the full invoice.");
        return;
      }
      if ((externalDraft.lines?.length ?? 0) === 0) {
        Alert.alert("Preview", "Add at least one line to preview the invoice.");
        return;
      }
      stashManualInvoicePreview({
        ...externalDraft,
        client: effectiveClient ?? externalDraft.client,
        payment_terms: paymentTerms || externalDraft.payment_terms,
        notes: notes || externalDraft.notes,
        lines:
          linesWithPartyEdits.length > 0 ? linesWithPartyEdits : externalDraft.lines,
      });
      onPreview({
        activeClient: activeClient || "",
        selectedTripIds: "[]",
        paymentTerms,
        notes,
        includeGst: includeGst.toString(),
        gstRate: gstRate.toString(),
        reverseCharge: reverseChargeMarked ? "true" : "false",
        includeFuel: includeFuel.toString(),
        fuelRate: fuelRate.toString(),
        additionalCharges: JSON.stringify(invoiceOnlyCharges(additionalCharges)),
        previewDate,
        showSplit: showSplit ? "true" : "false",
        previewMode: "manual",
      });
      return;
    }

    // Stash live draft (incl. consignor/consignee edits) so pdf-preview does not
    // rebuild from trips alone and drop typed party columns.
    if (draft) {
      stashManualInvoicePreview({
        ...draft,
        client: effectiveClient ?? draft.client,
        invoice_number_label: invoiceNumberLabel,
        payment_terms: paymentTerms || draft.payment_terms,
        notes: notes || draft.notes,
        lines: linesWithPartyEdits.length > 0 ? linesWithPartyEdits : draft.lines,
      });
    }
    const params = {
      activeClient: activeClient || "",
      selectedTripIds: JSON.stringify(
        selectedTrips.map((t) => t.internal_id || t.id),
      ),
      paymentTerms,
      notes,
      includeGst: includeGst.toString(),
      gstRate: gstRate.toString(),
      reverseCharge: reverseChargeMarked ? "true" : "false",
      includeFuel: includeFuel.toString(),
      fuelRate: fuelRate.toString(),
      additionalCharges: JSON.stringify(invoiceOnlyCharges(additionalCharges)),
      previewDate,
      showSplit: showSplit ? "true" : "false",
      previewMode: "manual",
    };
    onPreview(params);
  };

  const issuerGstNotApplicable =
    issuer?.gstNotApplicable === true ||
    draft?.tax.supply_type === "not_applicable" ||
    draft?.tax.supply_type === "gst_off";
  const chargingGst =
    includeGst &&
    gstRate > 0 &&
    !issuerGstNotApplicable &&
    (draft?.tax.gst_rate ?? gstRate) > 0;
  const missingOrgGstin =
    !frozen &&
    chargingGst &&
    workspaceBilling.billing.gstin.trim().length === 0;
  const missingOrgGstinNotice = missingOrgGstin
    ? `The organization has no GSTIN. Add it before issuing a ${gstRate}% tax invoice.`
    : null;
  const canIssueAction = Boolean(onIssue) || Boolean(externalDraft && onIssueExternal);
  const issueBlocked =
    !canIssueAction ||
    isIssuing ||
    isFinalizing ||
    (!externalDraft && selectedTrips.length === 0) ||
    (Boolean(externalDraft) && (externalDraft?.lines.length ?? 0) === 0) ||
    Boolean(invoiceBuildBlockedReason) ||
    Boolean(invoiceIssueBlockedReason) ||
    Boolean(missingOrgGstinNotice) ||
    Boolean(invoiceNumberConflict) ||
    !draft ||
    draft.tax.status === "blocked";

  const effectiveClient = draft
    ? {
        ...draft.client,
        legal_name:
          billToNameEdit != null && billToNameEdit.trim()
            ? billToNameEdit.trim()
            : draft.client.legal_name,
        display_name:
          billToNameEdit != null && billToNameEdit.trim()
            ? billToNameEdit.trim()
            : draft.client.display_name,
        billing_address:
          billToDetailEdit != null ? billToDetailEdit : draft.client.billing_address,
        ...(billToDetailEdit != null ? { phone: null, gstin: null } : {}),
      }
    : null;
  const savedClientSnapshot = draft
    ? {
        legal_name: effectiveClient?.legal_name ?? draft.client.legal_name,
        gstin: draft.client.gstin,
        billing_address:
          billToDetailEdit != null ? billToDetailEdit : draft.client.billing_address,
      }
    : undefined;

  const handleIssueInvoice = () => {
    if (issueBlocked || !draft) return;
    if (externalDraft && onIssueExternal) {
      onIssueExternal();
      return;
    }
    if (!onIssue) return;
    const internalIds = selectedTrips
      .map((t) => t.internal_id || t.id)
      .filter((id) => Boolean(id));
    if (internalIds.length === 0) return;
    const payload = {
      notes,
      paymentTerms,
      invoiceDate: invoiceDateIso,
      includeGst,
      gstRate,
      includeFuel,
      fuelRate,
      additionalCharges: invoiceOnlyCharges(additionalCharges),
      clientName: (billToNameEdit?.trim() || activeClient) ?? undefined,
      calculations: {
        subtotal: draft.tax.taxable_base,
        sgst: draft.tax.sgst_amount,
        cgst: draft.tax.cgst_amount,
        igst: draft.tax.igst_amount,
        totalAmount: draft.tax.total_amount,
      },
    };
    if (reverseCharge) payload.calculations.totalAmount = draft.tax.taxable_base;
    onIssue({
      internalIds,
      payload: {
        ...payload,
        document: {
          lines: linesWithPartyEdits.length > 0 ? linesWithPartyEdits : draft.lines,
          issuer: {
            legal_name: workspaceBilling.billing.legalName || draft.issuer.businessName,
            detail: workspaceBilling.issuerLines,
          },
          client: savedClientSnapshot ?? {
            legal_name: draft.client.legal_name,
            gstin: draft.client.gstin,
            billing_address: draft.client.billing_address,
          },
          tax: {
            presentation: {
              format: styleEditor.format,
              accent: styleEditor.accent,
              splitNotes: styleEditor.details.splitNotes !== false,
              reverseCharge: reverseChargeMarked,
              logoUrl: styleEditor.displayLogo,
              details: styleEditor.details,
            },
          },
        },
      },
    });
  };

  const previewItemSource = resolveInvoicePreviewItemSource({
    selectedTripCount: selectedTrips.length,
    draftLineCount: externalDraft?.lines.length ?? draft?.lines.length ?? 0,
  });
  const canSaveDraft = invoicePreviewCanSaveDraft({
    hasExternalDraft: externalDraft != null,
    selectedTripCount: selectedTrips.length,
  });
  const invoiceNumberLabel =
    customInvoiceNumber ||
    (previewItemSource === "draft-lines"
      ? externalDraft?.invoice_number_label || draft?.invoice_number_label || "Draft"
      : draft?.invoice_number_label || "Draft");
  const customerLabel =
    billToNameEdit != null
      ? billToNameEdit
      : draft?.client.legal_name ||
        draft?.client.display_name ||
        activeClient ||
        "Select a customer…";
  const invoiceDateIso = paperDateOverride ?? resolveInvoicePaperDate({
    draftPreviewDate: draft?.preview_date,
    panelPreviewDate: previewDate,
  });
  const dueDateLabel = (() => {
    if (frozen && draft?.indicative_due_date) return displayInvoicePreviewDate(draft.indicative_due_date);
    const next = indicativeDueDateFromPreview(invoiceDateIso, paymentTerms);
    return next ? displayInvoicePreviewDate(next) : "—";
  })();
  const invoiceDateLabel = displayInvoicePreviewDate(invoiceDateIso);

  const money = (value: number) =>
    `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const sourceLines = useMemo(
    () =>
      frozen && issuedLock?.details == null
        ? draft?.lines ?? []
        : invoiceLinesForNoteSplit(draft?.lines ?? [], showSplit),
    [frozen, issuedLock?.details, draft?.lines, showSplit],
  );
  const documentLineIds = useMemo(
    () => sourceLines.map((line, index) => invoiceLineEditId(line, index)),
    [sourceLines],
  );
  const documentLineKey = documentLineIds.join("|");
  useEffect(() => {
    setPartyEdits({});
    setQtyEdits({});
    setDescriptionEdits({});
    setBillToNameEdit(null);
    setBillToDetailEdit(null);
  }, [documentLineKey, draft?.client.client_id, draft?.preview_date]);
  const selectedTripKeySet = useMemo(() => {
    const keys = new Set<string>();
    for (const trip of selectedTrips) {
      if (trip.internal_id) keys.add(trip.internal_id);
      if (trip.id) keys.add(trip.id);
    }
    return keys;
  }, [selectedTrips]);
  const documentLines = sourceLines.map((line, index) => {
    const id = documentLineIds[index]!;
    const parties = draft
      ? resolveInvoiceLineParties(line, {
          client: draft.client,
          trips: draft.shipment.trips,
          shipmentPickup: draft.shipment.pickup,
          shipmentDelivery: draft.shipment.delivery,
        })
      : { consignor: "", consignee: "" };
    const edited = partyEdits[id];
    const canAdjustTripCnDn =
      !readOnly &&
      !frozen &&
      line.line_type === "freight" &&
      selectedTripKeySet.has(id);
    return {
      id,
      description: descriptionEdits[id] ?? line.description,
      detail: freightLineDetail(line, draft?.shipment.trips ?? []),
      consignor: edited?.consignor ?? parties.consignor,
      consignee: edited?.consignee ?? parties.consignee,
      // Show the typed text while editing so an empty field can be retyped.
      qty: qtyEdits[id] ?? String(line.qty),
      rate: money(line.rate),
      amount: money(line.taxable_value),
      actionLabel: canAdjustTripCnDn ? "CN/DN" : undefined,
    };
  });
  const hasTripCnDnAction = documentLines.some((line) => Boolean(line.actionLabel));
  const linesWithPartyEdits = useMemo(() => {
    if (!draft) return [];
    // Persist what the paper shows (resolved + typed edits), not only partyEdits keys.
    return draft.lines.map((line, index) => {
      const id = documentLineIds[index];
      const edited = id ? partyEdits[id] : undefined;
      const editedDesc = id ? descriptionEdits[id] : undefined;
      const description =
        editedDesc != null && editedDesc.trim().length > 0
          ? editedDesc.trim()
          : line.description;
      const resolved = resolveInvoiceLineParties(line, {
        client: draft.client,
        trips: draft.shipment.trips,
        shipmentPickup: draft.shipment.pickup,
        shipmentDelivery: draft.shipment.delivery,
      });
      const consignor = (edited?.consignor ?? resolved.consignor).trim() || null;
      const consignee = (edited?.consignee ?? resolved.consignee).trim() || null;
      if (
        (line.consignor ?? null) === consignor &&
        (line.consignee ?? null) === consignee &&
        line.description === description
      ) {
        return line;
      }
      return {
        ...line,
        description,
        consignor,
        consignee,
      };
    });
  }, [descriptionEdits, documentLineIds, draft, partyEdits]);
  const storedIssuerLines =
    issuedLock?.issuerLines.length
      ? issuedLock.issuerLines
      : draft
        ? [...draft.issuer.addressLines, draft.issuer.gstin ? `GSTIN ${draft.issuer.gstin}` : ""]
        : [];
  const issuerDetail = (
    frozen
      ? storedIssuerLines
      : workspaceBilling.issuerLines.length > 0
        ? workspaceBilling.issuerLines
        : storedIssuerLines
  )
    .filter(Boolean)
    .join("\n");
  const shareInput = draft
    ? {
        status: readOnly || frozen ? "issued" as const : "draft" as const,
        organization:
          frozen
            ? draft.issuer.businessName
            : workspaceBilling.billing.legalName || draft.issuer.businessName,
        gstin: frozen ? draft.issuer.gstin : workspaceBilling.billing.gstin,
        cin: frozen ? null : workspaceBilling.billing.cin,
        pan: frozen ? draft.issuer.pan : workspaceBilling.billing.pan,
        address:
          frozen
            ? storedIssuerLines.join(", ")
            : [
                workspaceBilling.billing.address,
                [workspaceBilling.billing.city, workspaceBilling.billing.state, workspaceBilling.billing.pincode]
                  .filter(Boolean)
                  .join(", "),
              ]
                .filter(Boolean)
                .join(", "),
        client: customerLabel,
        invoiceNumber: draft.invoice_number_label || "Draft",
        invoiceDate: invoiceDateLabel,
        dueDate: dueDateLabel,
        amount: money(payableAmount),
        tripCount: frozen ? draft.shipment.trip_count : selectedTrips.length || draft.shipment.trip_count,
      }
    : null;
  const shareSubject = `${readOnly || frozen ? "Invoice" : "Draft invoice"} from ${
    frozen
      ? draft?.issuer.businessName || "Pulse"
      : workspaceBilling.billing.legalName || issuer?.businessName || "Pulse"
  }`;
  const saveRevision = async () => {
    if (!onSaveRevision || !draft || !reason.trim()) return;
    const saved = await onSaveRevision({
      reason: reason.trim(),
      notes,
      paymentTerms,
      document: {
        // Amounts are final once issued: a revision never changes lines' amounts or the total.
        lines: linesWithPartyEdits.length > 0 ? linesWithPartyEdits : draft.lines,
        issuer: {
          legal_name: draft.issuer.businessName,
          detail: issuedLock?.issuerLines ?? [],
        },
        // Bill to is locked after issue: always keep the issued client snapshot.
        client: {
          legal_name: draft.client.legal_name,
          gstin: draft.client.gstin,
          billing_address: draft.client.billing_address,
        },
        tax: {
          presentation: {
            format: issuedLock?.format ?? null,
            accent: issuedLock?.accent ?? null,
            splitNotes: issuedLock?.splitNotes === true,
            reverseCharge: issuedLock?.reverseCharge === true,
            logoUrl: issuedLock?.logoUrl ?? null,
            details: issuedLock?.details ?? null,
          },
        },
      },
    });
    if (saved) {
      setRevising(false);
      setReason("");
    }
  };
  const paperLocked = frozen;
  const paperEditable = revisingIssued || (!readOnly && !paperLocked);
  const paperReadOnly = !paperEditable;
  const saveSnapshot = (): InvoiceDraftSaveSnapshot | undefined => {
    // Draft save must still work when tax is blocked (e.g. place of supply unset).
    // Issue stays gated by issueBlocked / invoiceIssueBlockedReason.
    if (!draft) return undefined;
    return {
      notes,
      paymentTerms,
      gstRate,
      invoiceDate: invoiceDateIso,
      subtotal: draft.tax.taxable_base,
      sgst: draft.tax.sgst_amount,
      cgst: draft.tax.cgst_amount,
      igst: draft.tax.igst_amount,
      totalAmount: reverseCharge ? draft.tax.taxable_base : draft.tax.total_amount,
      tripIds: selectedTrips.map((trip) => trip.internal_id).filter(Boolean),
      lineItems: linesWithPartyEdits.length > 0 ? linesWithPartyEdits : draft.lines,
      clientName: billToNameEdit?.trim() || undefined,
      clientSnapshot: savedClientSnapshot,
      // Persist custom edited invoice number (if non-conflicting), or existing DRAFT/ serial.
      invoiceNumber:
        customInvoiceNumber && !invoiceNumberConflict
          ? customInvoiceNumber
          : assignedInvoiceNumber &&
              assignedInvoiceNumber !== "Draft" &&
              assignedInvoiceNumber.startsWith("DRAFT/")
            ? assignedInvoiceNumber
            : undefined,
    };
  };
  const billToDetail =
    billToDetailEdit != null
      ? billToDetailEdit
      : draft
        ? [draft.client.billing_address, draft.client.gstin ? `GSTIN ${draft.client.gstin}` : "", draft.client.phone]
            .filter(Boolean)
            .join("\n")
        : "";

  const handleDownloadIssuedPdf = () => {
    if (!draft) return;
    const esc = (v: string) =>
      v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const issuerTitle =
      draft.issuer.businessName || issuer?.businessName || "Tax Invoice";
    const rowsHtml = documentLines
      .map(
        (line, idx) =>
          `<tr>
            <td>${idx + 1}</td>
            <td><strong>${esc(line.description)}</strong>${line.detail ? `<div class="sub">${esc(line.detail)}</div>` : ""}</td>
            <td class="num">${esc(line.qty)}</td>
            <td class="num">${esc(line.rate)}</td>
            <td class="num">${esc(line.amount)}</td>
          </tr>`,
      )
      .join("");
    const totalsHtml = (taxDisplay?.rows ?? [])
      .map(
        (row) =>
          `<tr><td class="lbl">${esc(row.label)}</td><td class="num">${esc(row.value)}</td></tr>`,
      )
      .join("");
    const consignor = documentLines.find((l) => l.consignor.trim())?.consignor ?? "";
    const consignee = documentLines.find((l) => l.consignee.trim())?.consignee ?? "";
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(invoiceNumberLabel)}</title>
      <style>
        body{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#111827;margin:28px;font-size:12px;}
        .head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #4A2C2A;padding-bottom:14px;margin-bottom:14px;}
        .issuer{font-size:16px;font-weight:700;margin-bottom:4px;}
        .muted{color:#6B7280;white-space:pre-line;line-height:1.45;}
        .title{font-size:20px;font-weight:700;color:#4A2C2A;text-align:right;}
        .meta{display:flex;justify-content:space-between;gap:20px;margin-bottom:14px;}
        .parties{display:flex;gap:20px;border-top:1px solid #E5E7EB;padding-top:10px;margin-bottom:14px;}
        .col{flex:1;}
        .kicker{font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#6B7280;margin-bottom:3px;}
        table{width:100%;border-collapse:collapse;margin-top:8px;}
        th{background:#4A2C2A;color:#fff;text-align:left;padding:8px;font-size:11px;}
        td{padding:8px;border-bottom:1px solid #E5E7EB;vertical-align:top;}
        .num{text-align:right;white-space:nowrap;}
        .sub{font-size:11px;color:#6B7280;margin-top:2px;}
        .totals{width:280px;margin-left:auto;margin-top:14px;}
        .totals td{border:none;padding:4px 6px;}
        .totals .lbl{color:#6B7280;}
        .bal td{background:#F3F4F6;font-weight:700;font-size:13px;padding:8px 6px;}
      </style></head><body>
      <div class="head">
        <div><div class="issuer">${esc(issuerTitle)}</div><div class="muted">${esc(issuerDetail)}</div></div>
        <div><div class="title">Tax Invoice</div><div class="muted" style="text-align:right"># ${esc(invoiceNumberLabel)}</div></div>
      </div>
      <div class="meta">
        <div class="col"><div class="kicker">Bill to</div><div style="font-weight:700;font-size:13px">${esc(customerLabel)}</div><div class="muted">${esc(billToDetail)}</div></div>
        <div class="col" style="max-width:220px">
          <div><span class="muted">Invoice date: </span><strong>${esc(invoiceDateLabel)}</strong></div>
          <div><span class="muted">Terms: </span><strong>${esc(paymentTerms || "—")}</strong></div>
          <div><span class="muted">Due date: </span><strong>${esc(dueDateLabel)}</strong></div>
        </div>
      </div>
      ${consignor || consignee ? `<div class="parties"><div class="col"><div class="kicker">Consignor</div><div>${esc(consignor || "—")}</div></div><div class="col"><div class="kicker">Consignee</div><div>${esc(consignee || "—")}</div></div></div>` : ""}
      <table><thead><tr><th>#</th><th>Item description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>${rowsHtml}</tbody></table>
      <table class="totals">${totalsHtml}<tr class="bal"><td>Balance due</td><td class="num">${esc(money(payableAmount))}</td></tr></table>
      ${notes.trim() ? `<div style="margin-top:16px"><div class="kicker">Notes</div><div class="muted">${esc(notes)}</div></div>` : ""}
      </body></html>`;
    void downloadFinancePdf(html, invoiceNumberLabel).catch((err) => {
      Alert.alert("Download", err instanceof Error ? err.message : "Could not download invoice PDF.");
    });
  };

  return (
    <>
      {revisingIssued ? (
        <View style={revisionStyles.editor}>
          <Text style={revisionStyles.kicker}>Revision · {reason}</Text>
          <TextInput
            value={paymentTerms}
            onChangeText={setPaymentTerms}
            placeholder="Payment terms"
            placeholderTextColor={Theme.textSecondary}
            style={revisionStyles.input}
            accessibilityLabel="Revised payment terms"
          />
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Notes"
            placeholderTextColor={Theme.textSecondary}
            style={[revisionStyles.input, revisionStyles.notes]}
            multiline
            accessibilityLabel="Revised notes"
          />
        </View>
      ) : null}
      <PulseInvoiceDocument
        a4Pages
        compact={density === "compact"}
        leading={
          onClose ? (
            <Pressable
              onPress={onClose}
              style={panelStyles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={Layout.touchTargetHitSlop}
            >
              <Text style={panelStyles.backText}>← Back</Text>
            </Pressable>
          ) : undefined
        }
        invoiceNumber={invoiceNumberLabel}
        onInvoiceNumberChange={paperLocked || readOnly ? undefined : handleInvoiceNumberChange}
        invoiceNumberConflict={paperLocked || readOnly ? null : invoiceNumberConflict}
        invoiceDate={invoiceDateLabel}
        invoiceDateIso={paperLocked ? undefined : invoiceDateIso}
        onInvoiceDateChange={paperLocked || readOnly ? undefined : handleInvoiceDateChange}
        dueDate={dueDateLabel}
        paymentTerms={paymentTerms}
        paymentOptions={PAYMENT_TERMS_OPTIONS}
        onPaymentTerms={paperLocked || readOnly ? undefined : setPaymentTerms}
        issuerName={
          paperLocked
            ? draft?.issuer.businessName || issuer?.businessName || "Your company"
            : workspaceBilling.billing.legalName || draft?.issuer.businessName || issuer?.businessName || "Your company"
        }
        issuerDetail={issuerDetail}
        billing={paperLocked ? null : workspaceBilling.billing}
        logoUrl={
          paperLocked
            ? issuedLock?.logoUrl ?? draft?.issuer.logoUrl ?? null
            : styleEditor.displayLogo ?? draft?.issuer.logoUrl ?? issuer?.logoUrl ?? null
        }
        styleEditor={paperLocked ? null : styleEditor}
        presentationLock={paperLocked ? { format: issuedLock?.format ?? null, accent: issuedLock?.accent ?? null } : null}
        frozenDetails={paperLocked ? issuedLock?.details ?? null : null}
        settingsHidden={paperLocked}
        settingsInline={false}
        onReverseChargeChange={
          paperLocked || readOnly ? undefined : onPreferReverseChargeChange
        }
        numbering={
          paperLocked
            ? null
            : {
                prefix: numberPlan.prefix,
                start: numberPlan.start,
                sample: numberPlan.sample,
                suggestedPrefix: numberPlan.suggestedPrefix,
                busy: numberPlan.busy,
                configured: numberPlan.configured,
                editing: numberPlan.editing,
                onPrefix: numberPlan.setPrefix,
                onStart: numberPlan.setStart,
                onEdit: numberPlan.beginEdit,
                onCancel: numberPlan.cancelEdit,
                onSave: () => {
                  void numberPlan.save();
                },
              }
        }
        toolbarLabel={paperLocked ? (revisingIssued ? "Revision" : "Issued invoice") : undefined}
        onRevise={
          paperLocked && onSaveRevision
            ? () => {
                setReasonDraft("");
                setReasonOpen(true);
              }
            : undefined
        }
        onDownload={paperLocked && draft ? handleDownloadIssuedPdf : undefined}
        billToName={customerLabel}
        billToDetail={billToDetail}
        onBillToNameChange={paperEditable && !frozen ? setBillToNameEdit : undefined}
        onBillToDetailChange={paperEditable && !frozen ? setBillToDetailEdit : undefined}
        lines={documentLines}
        notes={notes}
        onNotes={paperEditable ? setNotes : undefined}
        onLinePartiesChange={
          paperEditable
            ? (lineId, parties) => {
                setPartyEdits((prev) => ({ ...prev, [lineId]: parties }));
              }
            : undefined
        }
        onLineQtyChange={
          paperEditable && !frozen
            ? (lineId, qty) => {
                setQtyEdits((prev) => ({ ...prev, [lineId]: qty }));
              }
            : undefined
        }
        onLineDescriptionChange={
          paperEditable
            ? (lineId, description) => {
                setDescriptionEdits((prev) => ({ ...prev, [lineId]: description }));
              }
            : undefined
        }
        readOnly={paperReadOnly}
        totals={taxDisplay?.rows ?? []}
        notice={missingOrgGstinNotice ?? taxDisplay?.warning}
        totalValue={draft ? money(payableAmount) : "₹0.00"}
        widgets={[
          { label: "Balance due", value: draft ? money(payableAmount) : "₹0.00" },
          {
            label: "Trips",
            value: String(
              frozen
                ? draft?.shipment.trip_count ?? 0
                : selectedTrips.length || draft?.shipment.trip_count || 0,
            ),
          },
          { label: "Terms", value: paymentTerms || "—" },
        ]}
        onLineAction={
          readOnly || !hasTripCnDnAction
            ? undefined
            : (id) => {
                const trip = selectedTrips.find((item) => item.internal_id === id || item.id === id);
                if (!trip) return;
                setCnDnEdit(null);
                setCnDnTrip(trip);
              }
        }
        extraItems={
          paperLocked || readOnly || externalDraft
            ? null
            : {
                items: extraItemRows,
                onAdd: () =>
                  setExtraItemRows((prev) => [
                    ...prev,
                    { id: `extra-${Date.now()}-${prev.length + 1}`, description: "", qty: "1", rate: "" },
                  ]),
                onUpdate: (id, patch) =>
                  setExtraItemRows((prev) =>
                    prev.map((row) => (row.id === id ? { ...row, ...patch } : row)),
                  ),
                onRemove: (id) =>
                  setExtraItemRows((prev) => prev.filter((row) => row.id !== id)),
              }
        }
        includeGst={includeGst}
        onPreview={readOnly ? undefined : () => { void handleInitiatePreview(); }}
        onSave={
          revisingIssued
            ? () => {
                void saveRevision();
              }
            : onSaveDraft && canSaveDraft
              ? () => onSaveDraft(saveSnapshot())
              : undefined
        }
        onConvert={
          !convertFirst || readOnly || revisingIssued || !onConvertToInvoice || !canSaveDraft
            ? undefined
            : () => setConvertOpen(true)
        }
        share={
          shareInput
            ? {
                draft: shareInput,
                email: draft?.client.email,
                phone: draft?.client.phone,
                subject: shareSubject,
              }
            : null
        }
        onIssue={readOnly ? undefined : handleIssueInvoice}
        issueDisabled={issueBlocked}
        saveLabel={revisingIssued ? "Save revision" : saveDraftLabel}
      />
      <Modal visible={convertOpen} transparent animationType="fade" onRequestClose={() => setConvertOpen(false)}>
        <View style={revisionStyles.backdrop}>
          <View style={revisionStyles.card}>
            <Text style={revisionStyles.title}>Convert to invoice</Text>
            <Text style={revisionStyles.body}>
              {convertIssues
                ? "This will issue the invoice now. Make sure HSN/SAC and billing details are complete."
                : "Save this invoice as a draft. You can issue it from Drafts."}
            </Text>
            <View style={revisionStyles.row}>
              <Pressable
                style={revisionStyles.secondary}
                onPress={() => setConvertOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel convert"
              >
                <Text style={revisionStyles.secondaryText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={revisionStyles.primary}
                onPress={() => {
                  if (convertIssues) {
                    if (issueBlocked) {
                      Alert.alert(
                        "Convert to invoice",
                        invoiceIssueBlockedReason ||
                          missingOrgGstinNotice ||
                          (draft?.tax.status === "blocked"
                            ? "GST cannot be calculated yet. Set place of supply / client state."
                            : "Add valid lines and required tax details before issuing."),
                      );
                      return;
                    }
                    setConvertOpen(false);
                    if (externalDraft && onIssueExternal) {
                      onIssueExternal();
                      return;
                    }
                    onConvertToInvoice?.(saveSnapshot());
                    return;
                  }
                  const snapshot = saveSnapshot();
                  setConvertOpen(false);
                  onConvertToInvoice?.(snapshot);
                }}
                accessibilityRole="button"
                accessibilityLabel="Confirm convert to invoice"
              >
                <Text style={revisionStyles.primaryText}>
                  {convertIssues ? "Issue invoice" : "Convert"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={reasonOpen} transparent animationType="fade" onRequestClose={() => setReasonOpen(false)}>
        <View style={revisionStyles.backdrop}>
          <View style={revisionStyles.card}>
            <Text style={revisionStyles.title}>Revise invoice</Text>
            <Text style={revisionStyles.body}>
              The issued invoice stays as it was created. Enter a reason to change notes, payment terms, or the template.
            </Text>
            <TextInput
              value={reasonDraft}
              onChangeText={setReasonDraft}
              placeholder="Reason for revision"
              placeholderTextColor={Theme.textSecondary}
              style={revisionStyles.input}
              accessibilityLabel="Reason for revision"
            />
            <View style={revisionStyles.row}>
              <Pressable style={revisionStyles.secondary} onPress={() => setReasonOpen(false)} accessibilityRole="button">
                <Text style={revisionStyles.secondaryText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[revisionStyles.primary, reasonDraft.trim() ? null : revisionStyles.off]}
                disabled={!reasonDraft.trim()}
                onPress={() => {
                  setReason(reasonDraft.trim());
                  setReasonOpen(false);
                  setRevising(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Continue revision"
              >
                <Text style={revisionStyles.primaryText}>Continue</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <ProvisionAdjustmentModal
        visible={cnDnTrip != null}
        side="client"
        onClose={closeCnDnModal}
        onSave={handleSaveTripCnDn}
        onUpdate={handleUpdateTripCnDn}
        editTarget={cnDnEdit}
        tripCode={cnDnTrip?.id}
        partyLabel={activeClient}
        clientName={activeClient || cnDnTrip?.client || "Client"}
        supplierName={cnDnTrip?.supplier_name || "Supplier"}
        sales={cnDnBillingAmount}
        adjSales={invoiceTripAdjustedAmount(
          cnDnBillingAmount,
          cnDnTrip
            ? adjustmentsForTripId(tripAdjustmentsRecord, cnDnTrip.internal_id)
            : [],
        )}
        cost={0}
        adjCost={0}
        revenueSideDelta={
          cnDnTrip
            ? invoiceTripAdjustedAmount(
                cnDnBillingAmount,
                adjustmentsForTripId(tripAdjustmentsRecord, cnDnTrip.internal_id),
              ) - cnDnBillingAmount
            : 0
        }
        costSideDelta={0}
        adjustments={
          cnDnTrip
            ? adjustmentsForTripId(tripAdjustmentsRecord, cnDnTrip.internal_id)
            : []
        }
        lineMetaLabel={(adj) =>
          (adj.reason ?? "").trim() ||
          (adj.impact === "minus" ? "Credit note" : "Debit note")
        }
      />
    </>
  );
}

const panelStyles = StyleSheet.create({
  backBtn: {
    minHeight: 36,
    justifyContent: "center",
    paddingRight: 12,
  },
  backText: {
    fontSize: 14,
    fontWeight: "700",
    color: Theme.accentBrownDeep,
  },
});

const revisionStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Theme.overlayBackdrop,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  editor: {
    backgroundColor: Theme.cardWhite,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    marginBottom: 12,
  },
  kicker: { fontSize: 13, color: Theme.textSecondary },
  notes: { minHeight: 72, textAlignVertical: "top" },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: Theme.cardWhite,
    borderRadius: 12,
    padding: 20,
    gap: 12,
  },
  title: { fontSize: 18, color: Theme.textPrimary },
  body: { fontSize: 14, lineHeight: 20, color: Theme.textSecondary },
  input: {
    borderWidth: 1,
    borderColor: Theme.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: Theme.textPrimary,
  },
  row: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  secondary: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  secondaryText: { color: Theme.textPrimary, fontSize: 14 },
  primary: { backgroundColor: Theme.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  primaryText: { color: Theme.buttonDarkText, fontSize: 14 },
  off: { opacity: 0.4 },
});
