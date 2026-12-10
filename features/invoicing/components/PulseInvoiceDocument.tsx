import Theme from "@/constants/Theme";
import type { InvoiceStyleEditor } from "@/features/invoicing/hooks/useInvoiceStyleEditor";
import type { InvoiceBillingField, InvoiceWorkspaceBilling } from "@/features/invoicing/hooks/useInvoiceWorkspaceBilling";
import type { InvoiceShareDraft } from "@/features/invoicing/utils/invoiceShare.util";
import {
  displayInvoicePreviewDate,
  indicativeDueDateFromPreview,
  parsePaymentTermDays,
} from "@/features/invoicing/services/invoicePreviewModel.service";
import {
  CUSTOM_PAYMENT_TERM_LABEL,
  formatNetPaymentTerm,
  isCustomPaymentTerm,
  isPresetPaymentTerm,
} from "@/features/invoicing/utils/paymentTermDays.util";
import {
  EMPTY_INVOICE_STYLE_DETAILS,
  isInvoiceStyleAccent,
  isInvoiceStyleFormat,
  resolveInvoiceStyleLogo,
  type InvoiceStyleAccent,
  type InvoiceStyleDetails,
  type InvoiceStyleFormat,
} from "@/features/invoicing/services/invoiceStyleTemplate.service";
import {
  composeRcmNotes,
  composeRcmTerms,
  stripRcmNotes,
  stripRcmTerms,
} from "@/features/invoicing/utils/invoiceRcmPrint.util";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Calendar } from "react-native-calendars";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

export type PulseInvoiceLine = {
  id: string;
  description: string;
  detail: string;
  consignor?: string;
  consignee?: string;
  qty: string;
  rate: string;
  amount: string;
  actionLabel?: string;
};

export type PulseInvoiceTotal = {
  key: string;
  label: string;
  value: string;
};

export type PulseInvoiceWidget = {
  label: string;
  value: string;
};

const TEMPLATES: { id: InvoiceStyleFormat; name: string; hint: string }[] = [
  { id: "classic", name: "Classic", hint: "Paper invoice" },
  { id: "band", name: "Band", hint: "Colour header" },
  { id: "ledger", name: "Ledger", hint: "Ruled columns" },
  { id: "studio", name: "Studio", hint: "Open balance" },
  { id: "rule", name: "Rule", hint: "Top colour rule" },
  { id: "folio", name: "Folio", hint: "Large title" },
  { id: "statement", name: "Statement", hint: "Rail and columns" },
  { id: "minimal", name: "Minimal", hint: "Footer balance" },
];

function organizationReady(billing: InvoiceWorkspaceBilling | null | undefined): boolean {
  if (!billing) return false;
  return [billing.gstin, billing.cin, billing.pan, billing.address, billing.city].some((value) => value.trim().length > 0);
}

function OrganizationProfile({
  billing,
  logo,
  mark,
  accent,
  editing,
  onEdit,
  onPickLogo,
}: {
  billing: InvoiceWorkspaceBilling | null | undefined;
  logo: string | null;
  mark: string;
  accent: string;
  editing: boolean;
  onEdit: () => void;
  onPickLogo: () => void;
}) {
  const place = billing
    ? [billing.address, [billing.city, billing.state, billing.pincode].filter(Boolean).join(", ")]
        .filter(Boolean)
        .join("\n")
    : "";
  const changeBilling = (key: InvoiceBillingField, value: string) => {
    onEdit();
    billing?.onChange(key, value);
  };
  return (
    <View style={styles.section}>
      <View style={styles.orgCard}>
        <View style={styles.logoRow}>
          {logo ? (
            <Image source={{ uri: logo }} style={styles.logoPreview} />
          ) : (
            <View style={[styles.logoPreview, { backgroundColor: accent }]}>
              <Text style={styles.logoMark}>{mark}</Text>
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.choiceName}>{billing?.legalName || "Organization"}</Text>
            <Text style={styles.choiceHint}>Saved once for every invoice template</Text>
          </View>
          <Pressable onPress={onPickLogo} accessibilityRole="button" accessibilityLabel="Change company logo">
            <Text style={[styles.templateBtnText, { color: accent }]}>{logo ? "Logo" : "Add logo"}</Text>
          </Pressable>
        </View>
        {billing && !editing ? (
          <View style={styles.orgFacts}>
            {[
              ["GSTIN", billing.gstin],
              ["CIN", billing.cin],
              ["PAN", billing.pan],
              ["MSME", billing.msme],
            ]
              .filter(([, value]) => value.trim())
              .map(([label, value]) => (
                <Text key={label} style={styles.orgFact}>
                  {label} {value}
                </Text>
              ))}
            {place ? <Text style={styles.choiceHint}>{place}</Text> : null}
          </View>
        ) : null}
        {billing?.locked ? (
          <Text style={styles.choiceHint}>
            GSTIN, PAN, CIN, and the registered office are locked while verification is pending or complete.
          </Text>
        ) : null}
      </View>
      {billing && editing ? (
        <>
          <View style={styles.formGrid}>
            <View style={styles.formCell}>
              <Field label="GSTIN" value={billing.gstin} onChange={(value) => changeBilling("gstin", value)} editable={!billing.locked} />
            </View>
            <View style={styles.formCell}>
              <Field label="CIN" value={billing.cin} onChange={(value) => changeBilling("cin", value)} editable={!billing.locked} />
            </View>
            <View style={styles.formCell}>
              <Field label="PAN" value={billing.pan} onChange={(value) => changeBilling("pan", value)} editable={!billing.locked} />
            </View>
            <View style={styles.formCell}>
              <Field label="MSME" value={billing.msme} onChange={(value) => changeBilling("msme", value)} />
            </View>
          </View>
          <Field
            label="GST registered address"
            value={billing.address}
            onChange={(value) => changeBilling("address", value)}
            editable={!billing.locked}
          />
          <View style={styles.formGrid}>
            <View style={styles.formCell}>
              <Field label="City" value={billing.city} onChange={(value) => changeBilling("city", value)} editable={!billing.locked} />
            </View>
            <View style={styles.formCell}>
              <Field label="State" value={billing.state} onChange={(value) => changeBilling("state", value)} editable={!billing.locked} />
            </View>
            <View style={styles.formCell}>
              <Field label="Pincode" value={billing.pincode} onChange={(value) => changeBilling("pincode", value)} editable={!billing.locked} />
            </View>
          </View>
        </>
      ) : billing ? (
        <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel="Update organization details">
          <Text style={[styles.templateBtnText, { color: accent }]}>Update organization</Text>
        </Pressable>
      ) : (
        <Text style={styles.choiceHint}>Open a workspace to edit billing details.</Text>
      )}
    </View>
  );
}

const ACCENTS: { id: InvoiceStyleAccent; name: string; color: string }[] = [
  { id: "brown", name: "Brown", color: Theme.primary },
  { id: "navy", name: "Navy", color: Theme.buttonDark },
  { id: "forest", name: "Forest", color: Theme.success },
  { id: "indigo", name: "Indigo", color: Theme.analyticsHeroBg },
  { id: "slate", name: "Slate", color: Theme.invoiceSlate },
  { id: "blue", name: "Blue", color: Theme.invoiceBlue },
  { id: "teal", name: "Teal", color: Theme.invoiceTeal },
  { id: "plum", name: "Plum", color: Theme.invoicePlum },
];

type Props = {
  compact?: boolean;
  title?: string;
  invoiceNumber: string;
  /** When set (and not readOnly), tapping `# <invoiceNumber>` on the paper lets the team edit it. */
  onInvoiceNumberChange?: (next: string) => void;
  /** Shown when the edited invoice number is already used on another invoice in the org. */
  invoiceNumberConflict?: { usedNumber: string; suggestedNext: string } | null;
  invoiceDate: string;
  /** ISO date the due date is counted from. When set, the due date follows the term. */
  invoiceDateIso?: string;
  /** When set (and not readOnly), the Invoice date on the paper opens a picker and reports YYYY-MM-DD. */
  onInvoiceDateChange?: (isoDate: string) => void;
  dueDate: string;
  paymentTerms: string;
  paymentOptions?: readonly string[];
  onPaymentTerms?: (value: string) => void;
  issuerName: string;
  issuerDetail: string;
  logoUrl?: string | null;
  billToName: string;
  billToDetail: string;
  onBillToNameChange?: (name: string) => void;
  onBillToDetailChange?: (detail: string) => void;
  lines: PulseInvoiceLine[];
  notes: string;
  onNotes?: (value: string) => void;
  /** Inline edit Consignor / Consignee on freight (and other) lines before issue. */
  onLinePartiesChange?: (
    lineId: string,
    parties: { consignor: string; consignee: string },
  ) => void;
  /** Inline edit Qty directly in the table before issue. */
  onLineQtyChange?: (lineId: string, qty: string) => void;
  /** Inline edit Item description directly in the table on trip invoices (omitted on manual/issued). */
  onLineDescriptionChange?: (lineId: string, description: string) => void;
  readOnly?: boolean;
  totals: PulseInvoiceTotal[];
  notice?: string | null;
  totalValue: string;
  widgets?: readonly PulseInvoiceWidget[];
  onLineAction?: (id: string) => void;
  /** Inline extra line items (e.g. detention, loading, toll) on trip invoices. Omitted on manual/issued paper. */
  extraItems?: {
    items: Array<{ id: string; description: string; qty: string; rate: string }>;
    onAdd: () => void;
    onUpdate: (id: string, patch: { description?: string; qty?: string; rate?: string }) => void;
    onRemove: (id: string) => void;
  } | null;
  includeGst: boolean;
  onIncludeGst?: (value: boolean) => void;
  onPreview?: () => void;
  onSave?: () => void;
  /** Saves the working invoice as a draft. Sent invoices stay on the issue action. */
  onConvert?: () => void;
  onIssue?: () => void;
  onShareWhatsApp?: () => void;
  onShareMail?: () => void;
  share?: {
    draft: InvoiceShareDraft;
    email?: string | null;
    phone?: string | null;
    subject: string;
  } | null;
  issueDisabled?: boolean;
  saveLabel?: string;
  styleEditor?: InvoiceStyleEditor | null;
  billing?: InvoiceWorkspaceBilling | null;
  /** Issued copy. Format and accent stay on this snapshot until a revision starts. */
  presentationLock?: { format?: string | null; accent?: string | null } | null;
  frozenDetails?: InvoiceStyleDetails | null;
  settingsHidden?: boolean;
  /** Workspace shows settings in the body. The full-page preview keeps the popup. */
  settingsInline?: boolean;
  /** Full A4 pages. The invoice always previews as this document. */
  a4Pages?: boolean;
  numbering?: {
    prefix: string;
    start: string;
    sample: string;
    suggestedPrefix: string;
    busy: boolean;
    configured: boolean;
    editing: boolean;
    onPrefix: (value: string) => void;
    onStart: (value: string) => void;
    onEdit: () => void;
    onCancel: () => void;
    onSave: () => void;
  } | null;
  toolbarLabel?: string;
  leading?: ReactNode;
  onRevise?: () => void;
  /** Issued invoice PDF download action. */
  onDownload?: () => void;
  /** Sits on the right of the action row. Used for capture payment on an issued invoice. */
  footerEnd?: ReactNode;
  /** Keeps Manual Invoice form RCM toggle in sync when the paper chip is used. */
  onReverseChargeChange?: (value: boolean) => void;
};

const A4_PAGE_WIDTH = 794;
const A4_PAGE_HEIGHT = 1123;

function A4Frame({ scale, children }: { scale: number; children: ReactNode }) {
  if (Math.abs(scale - 1) < 0.001) return <>{children}</>;
  const width = A4_PAGE_WIDTH * scale;
  const height = A4_PAGE_HEIGHT * scale;
  return (
    <View style={{ width, height, overflow: "hidden", alignSelf: "center" }}>
      <View
        style={{
          width: A4_PAGE_WIDTH,
          height: A4_PAGE_HEIGHT,
          transform: [{ scale }],
          transformOrigin: "top left",
        }}
      >
        {children}
      </View>
    </View>
  );
}

function invoiceLineHeight(line: PulseInvoiceLine): number {
  const wraps = Math.max(1, Math.ceil(line.description.length / 48));
  const detail = line.detail ? Math.max(1, Math.ceil(line.detail.length / 56)) * 14 : 0;
  const party = Math.max(
    line.consignor ? Math.ceil(line.consignor.length / 18) : 1,
    line.consignee ? Math.ceil(line.consignee.length / 18) : 1,
  );
  const partyExtra = party > 1 ? (party - 1) * 14 : 0;
  return 20 + wraps * 16 + detail + partyExtra;
}

function printedBlockHeight(value: string): number {
  const text = value.trim();
  if (!text) return 0;
  return 28 + Math.ceil(text.length / 70) * 16;
}

function paginateInvoiceLines(
  lines: readonly PulseInvoiceLine[],
  space: { firstChrome: number; nextChrome: number; tail: number },
): PulseInvoiceLine[][] {
  if (lines.length === 0) return [[]];
  const pages: PulseInvoiceLine[][] = [];
  let page: PulseInvoiceLine[] = [];
  let budget = A4_PAGE_HEIGHT - space.firstChrome;
  for (const line of lines) {
    const height = invoiceLineHeight(line);
    if (page.length > 0 && height > budget) {
      pages.push(page);
      page = [];
      budget = A4_PAGE_HEIGHT - space.nextChrome;
    }
    page.push(line);
    budget -= height;
  }
  pages.push(page);
  if (budget < space.tail) pages.push([]);
  return pages;
}

export function PulseInvoiceDocument({
  compact = false,
  title = "Tax Invoice",
  invoiceNumber,
  onInvoiceNumberChange,
  invoiceNumberConflict = null,
  invoiceDate,
  invoiceDateIso,
  onInvoiceDateChange,
  dueDate,
  paymentTerms,
  paymentOptions = [],
  onPaymentTerms,
  issuerName,
  issuerDetail,
  logoUrl = null,
  billToName,
  billToDetail,
  onBillToNameChange,
  onBillToDetailChange,
  lines,
  notes,
  onNotes,
  onLinePartiesChange,
  onLineQtyChange,
  onLineDescriptionChange,
  readOnly = false,
  totals,
  notice,
  totalValue,
  widgets = [],
  onLineAction,
  extraItems = null,
  includeGst: _includeGst,
  onIncludeGst: _onIncludeGst,
  onPreview,
  onSave,
  onConvert,
  onIssue,
  issueDisabled = false,
  saveLabel = "Save as Draft",
  styleEditor = null,
  billing = null,
  presentationLock = null,
  frozenDetails = null,
  settingsHidden = false,
  settingsInline = false,
  a4Pages = true,
  numbering = null,
  toolbarLabel,
  leading,
  onRevise,
  onDownload,
  footerEnd = null,
  onReverseChargeChange,
}: Props) {
  const [localTemplate, setLocalTemplate] = useState<InvoiceStyleFormat>("classic");
  const [localAccentId, setLocalAccentId] = useState<InvoiceStyleAccent>("brown");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"template" | "organization">("template");
  const [templateEditor, setTemplateEditor] = useState(false);
  const [orgEditing, setOrgEditing] = useState(false);
  const [paperWidth, setPaperWidth] = useState(0);
  const [focus, setFocus] = useState<"bank" | "terms" | "signatory" | "notes" | "payment" | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [localDetails, setLocalDetails] = useState<InvoiceStyleDetails>(EMPTY_INVOICE_STYLE_DETAILS);
  const [notesDraft, setNotesDraft] = useState(notes);
  const [paymentDraft, setPaymentDraft] = useState(paymentTerms);
  const [customTermEditing, setCustomTermEditing] = useState(() =>
    isCustomPaymentTerm(paymentTerms),
  );
  const [customDaysDraft, setCustomDaysDraft] = useState(() => {
    const days = parsePaymentTermDays(paymentTerms);
    return days != null && days > 0 && !isPresetPaymentTerm(paymentTerms)
      ? String(days)
      : "21";
  });
  const [logoOverride, setLogoOverride] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const previewViewportRef = useRef<View | null>(null);
  const clampZoom = useCallback(
    (v: number) => Math.round(Math.min(2, Math.max(0.5, v)) * 100) / 100,
    [],
  );
  const zoomIn = useCallback(() => setZoom((z) => clampZoom(z + 0.15)), [clampZoom]);
  const zoomOut = useCallback(() => setZoom((z) => clampZoom(z - 0.15)), [clampZoom]);
  const resetZoom = useCallback(() => setZoom(1), []);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = previewViewportRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== "function") return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = -event.deltaY * 0.004;
      setZoom((z) => clampZoom(z + delta));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [clampZoom]);
  const [billToNameDraft, setBillToNameDraft] = useState(billToName);
  const [billToDetailDraft, setBillToDetailDraft] = useState(billToDetail);
  useEffect(() => {
    setBillToNameDraft(billToName);
    setBillToDetailDraft(billToDetail);
  }, [billToName, billToDetail]);
  const lockedTemplate =
    presentationLock?.format && isInvoiceStyleFormat(presentationLock.format)
      ? presentationLock.format
      : presentationLock
        ? "classic"
        : null;
  const lockedAccent =
    presentationLock?.accent && isInvoiceStyleAccent(presentationLock.accent)
      ? presentationLock.accent
      : presentationLock
        ? "brown"
        : null;
  const template = lockedTemplate ?? styleEditor?.format ?? localTemplate;
  const accentId = lockedAccent ?? styleEditor?.accent ?? localAccentId;
  const accent = ACCENTS.find((item) => item.id === accentId)?.color ?? Theme.primary;
  const logo = styleEditor ? styleEditor.displayLogo || logoUrl : logoOverride || logoUrl;
  const mark = (issuerName.trim()[0] || "P").toUpperCase();
  const invoiceStatus =
    toolbarLabel === "Revision"
      ? "Revision"
      : toolbarLabel === "Preview"
        ? "Preview"
        : readOnly
          ? "Issued"
          : "Draft";
  const statusTone =
    invoiceStatus === "Issued"
      ? Theme.success
      : invoiceStatus === "Revision"
        ? Theme.primary
        : invoiceStatus === "Preview"
          ? Theme.textSecondary
          : Theme.warning;
  const inkOnAccent = Theme.buttonDarkText;
  const filledHeader =
    template === "classic" || template === "band" || template === "folio" || template === "statement";
  const leftRail = template === "ledger" || template === "statement";
  const showHeaderBalance = template !== "minimal";
  const accentRule = template === "rule" || template === "folio";
  const details = frozenDetails ?? styleEditor?.details ?? localDetails;
  useEffect(() => {
    setNotesDraft(notes);
  }, [notes]);
  useEffect(() => {
    setPaymentDraft(paymentTerms);
    if (isCustomPaymentTerm(paymentTerms)) {
      setCustomTermEditing(true);
      const days = parsePaymentTermDays(paymentTerms);
      if (days != null && days > 0) setCustomDaysDraft(String(days));
    } else if (isPresetPaymentTerm(paymentTerms)) {
      setCustomTermEditing(false);
    }
  }, [paymentTerms]);

  const closeSettings = () => {
    setSettingsOpen(false);
    setTemplateEditor(false);
  };
  const saveAndClose = () => {
    void (async () => {
      if (settingsTab === "organization") {
        if (billing && (orgEditing || !organizationReady(billing))) {
          const saved = await billing.onSave();
          if (!saved) return;
          setOrgEditing(false);
        }
      } else if (styleEditor && templateEditor) {
        const saved = await styleEditor.onSave();
        if (!saved) return;
      }
      closeSettings();
    })();
  };
  const openFocus = (next: NonNullable<typeof focus>) => {
    if (settingsHidden) return;
    setFocus(next === "payment" ? "terms" : next);
    setDetailOpen(true);
  };
  const setDetail = useCallback(
    (key: keyof InvoiceStyleDetails, value: string | boolean) => {
      if (styleEditor) styleEditor.onDetail(key, value);
      else setLocalDetails((current) => ({ ...current, [key]: value }));
    },
    [styleEditor],
  );
  const changeNotes = useCallback(
    (value: string) => {
      setNotesDraft(value);
      onNotes?.(value);
    },
    [onNotes],
  );
  const changePayment = (value: string) => {
    setPaymentDraft(value);
    onPaymentTerms?.(value);
  };
  const selectPresetPayment = (value: string) => {
    setCustomTermEditing(false);
    changePayment(value);
  };
  const selectCustomPayment = () => {
    setCustomTermEditing(true);
    const parsed = Number.parseInt(customDaysDraft, 10);
    const days = Number.isFinite(parsed) && parsed > 0 ? parsed : 21;
    setCustomDaysDraft(String(days));
    changePayment(formatNetPaymentTerm(days));
  };
  const changeCustomDays = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 3);
    setCustomDaysDraft(digits);
    setCustomTermEditing(true);
    if (!digits) return;
    const days = Number.parseInt(digits, 10);
    if (!Number.isFinite(days) || days <= 0) return;
    changePayment(formatNetPaymentTerm(days));
  };
  const customPaymentSelected =
    customTermEditing || isCustomPaymentTerm(paymentDraft);
  const applyReverseCharge = (value: boolean) => {
    if (readOnly || settingsHidden) return;
    if (value && (!details.gstRate || details.gstRate === "0")) {
      setDetail("gstRate", "18");
    }
    setDetail("reverseCharge", value);
    onReverseChargeChange?.(value);
  };
  const toggleReverseCharge = () => {
    applyReverseCharge(!details.reverseCharge);
  };
  // Seed / clear editable Notes + Terms when RCM flips (including Manual form sync).
  const prevReverseCharge = useRef<boolean | null>(null);
  useEffect(() => {
    if (readOnly || settingsHidden) return;
    if (prevReverseCharge.current === details.reverseCharge) return;
    const turningOn = details.reverseCharge && prevReverseCharge.current !== true;
    const turningOff = !details.reverseCharge && prevReverseCharge.current === true;
    prevReverseCharge.current = details.reverseCharge;
    if (turningOn) {
      const nextTerms = composeRcmTerms(details.terms, true);
      if (nextTerms !== (details.terms ?? "").trim()) setDetail("terms", nextTerms);
      const nextNotes = composeRcmNotes(notesDraft, true);
      if (nextNotes !== notesDraft.trim()) changeNotes(nextNotes);
      return;
    }
    if (turningOff) {
      const strippedTerms = stripRcmTerms(details.terms);
      if (strippedTerms !== (details.terms ?? "").trim()) setDetail("terms", strippedTerms);
      const strippedNotes = stripRcmNotes(notesDraft);
      if (strippedNotes !== notesDraft.trim()) changeNotes(strippedNotes);
    }
    // setDetail / changeNotes are re-created each render; the prevReverseCharge guard above
    // keeps this a no-op unless the RCM flag actually flipped.
  }, [details.reverseCharge, details.terms, notesDraft, readOnly, settingsHidden, changeNotes, setDetail]);
  // Real stored text — user can edit via Terms / Notes editors.
  const printedNotes = notesDraft;
  const printedTerms = details.terms;
  // Prefer ISO so the paper Invoice date cannot drift from the due-date calculation.
  const paperInvoiceDate = invoiceDateIso
    ? displayInvoicePreviewDate(invoiceDateIso)
    : invoiceDate;
  const dueLabel = (() => {
    if (!invoiceDateIso) return dueDate;
    const next = indicativeDueDateFromPreview(invoiceDateIso, paymentDraft);
    return next ? displayInvoicePreviewDate(next) : dueDate;
  })();

  const invoiceConsignor =
    lines.find((line) => (line.consignor ?? "").trim().length > 0)?.consignor ?? "";
  const invoiceConsignee =
    lines.find((line) => (line.consignee ?? "").trim().length > 0)?.consignee ?? "";
  const canEditParties = !readOnly && onLinePartiesChange != null && lines.length > 0;
  const updateInvoiceParties = (next: { consignor: string; consignee: string }) => {
    if (!onLinePartiesChange) return;
    for (const line of lines) {
      onLinePartiesChange(line.id, next);
    }
  };

  const invoicePages = a4Pages
    ? paginateInvoiceLines(lines, {
    firstChrome:
      280 +
      (onPaymentTerms && paymentOptions.length > 0 ? 40 : 0) +
      (!readOnly && !settingsHidden ? 28 : 0),
    nextChrome: 88,
    tail:
      108 +
      printedBlockHeight(printedNotes) +
      printedBlockHeight(
        [details.bankName, details.accountNumber, details.ifsc, details.branch, details.upi]
          .filter(Boolean)
          .join("\n"),
      ) +
      printedBlockHeight(printedTerms) +
      (details.signatory.trim() || details.signatureUrl.trim() ? (details.signatureUrl.trim() ? 132 : 76) : 0),
  })
    : [lines];

  const attachSignature = async () => {
    if (styleEditor) {
      styleEditor.onPickSignature();
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    const uri = result.canceled ? null : result.assets[0]?.uri;
    if (uri) setDetail("signatureUrl", uri);
  };

  const pickLogo = async () => {
    if (styleEditor) {
      styleEditor.onPickLogo();
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    const uri = result.canceled ? null : result.assets[0]?.uri;
    if (uri) setLogoOverride(uri);
  };

  function SettingsBody({ inline = false, column = false }: { inline?: boolean; column?: boolean }) {
    const bankReady = [details.bankName, details.accountNumber, details.ifsc, details.branch, details.upi].some(
      (value) => value.trim().length > 0,
    );
    const showSave =
      column ||
      !inline ||
      templateEditor ||
      (settingsTab === "organization" && Boolean(billing) && (orgEditing || !organizationReady(billing)));
    return (
      <View style={column ? styles.previewSide : inline ? styles.sideCol : styles.modalCard} pointerEvents="auto">
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Invoice settings</Text>
              {inline && !column ? null : (
              <Pressable onPress={closeSettings} accessibilityRole="button" accessibilityLabel="Close settings">
                <Text style={styles.clearText}>Close</Text>
              </Pressable>
              )}
            </View>
            <View style={styles.modalTabs}>
              {(
                [
                  ["template", "Template"],
                  ["organization", "Organization"],
                ] as const
              ).map(([key, label]) => {
                const on = settingsTab === key;
                return (
                  <Pressable
                    key={key}
                    style={styles.modalTab}
                    onPress={() => setSettingsTab(key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.modalTabLabel, on && styles.modalTabLabelOn]}>{label}</Text>
                    {on ? <View style={[styles.modalTabLine, { backgroundColor: accent }]} /> : null}
                  </Pressable>
                );
              })}
            </View>
            <ScrollView style={styles.modalScroll} contentContainerStyle={column || inline ? styles.sideContent : styles.settings}>
          {settingsTab === "organization" ? (
            <>
            <OrganizationProfile
              billing={billing}
              logo={logo}
              mark={mark}
              accent={accent}
              editing={orgEditing || !organizationReady(billing)}
              onEdit={() => setOrgEditing(true)}
              onPickLogo={() => {
                void pickLogo();
              }}
            />
            {numbering ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Invoice sequence</Text>
                {numbering.configured && !numbering.editing ? (
                  <View style={styles.sequenceSummary}>
                    <View style={styles.templateCopy}>
                      <Text style={styles.choiceName}>{numbering.sample}</Text>
                      <Text style={styles.choiceHint}>Saved invoices keep this number.</Text>
                    </View>
                    <Pressable
                      style={styles.sequenceEdit}
                      onPress={numbering.onEdit}
                      accessibilityRole="button"
                      accessibilityLabel="Edit invoice sequence"
                      hitSlop={8}
                    >
                      <FontAwesome name="pencil" size={14} color={Theme.textPrimaryDark} />
                    </Pressable>
                  </View>
                ) : (
                  <>
                    <Text style={styles.choiceHint}>
                      {numbering.sample ? `Next invoice ${numbering.sample}. ` : ""}
                      A saved invoice keeps its number. Changing the sequence only affects invoices created after that.
                    </Text>
                    <Text style={styles.choiceName}>Prefix</Text>
                    <TextInput
                      value={numbering.prefix}
                      onChangeText={numbering.onPrefix}
                      autoCapitalize="characters"
                      placeholder={numbering.suggestedPrefix}
                      placeholderTextColor={Theme.textMuted}
                      style={styles.sequenceInput}
                      accessibilityLabel="Invoice prefix"
                    />
                    <Text style={styles.choiceName}>Start from</Text>
                    <TextInput
                      value={numbering.start}
                      onChangeText={numbering.onStart}
                      keyboardType="number-pad"
                      placeholder="1"
                      placeholderTextColor={Theme.textMuted}
                      style={styles.sequenceInput}
                      accessibilityLabel="Invoice sequence start"
                    />
                    <View style={styles.sequenceActions}>
                      {numbering.configured ? (
                        <Pressable
                          style={styles.templateBtn}
                          onPress={numbering.onCancel}
                          accessibilityRole="button"
                          accessibilityLabel="Cancel sequence edit"
                        >
                          <Text style={styles.templateBtnText}>Cancel</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        style={[styles.saveTemplateBtn, { backgroundColor: accent }]}
                        onPress={numbering.onSave}
                        disabled={numbering.busy}
                        accessibilityRole="button"
                        accessibilityLabel="Save invoice sequence"
                      >
                        <Text style={styles.templateBtnOn}>{numbering.busy ? "Saving…" : "Save sequence"}</Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </View>
            ) : null}
            </>
          ) : (
          <>
          {styleEditor && !templateEditor ? (
            <View style={styles.section}>
              <View style={styles.libraryHead}>
                <Text style={styles.sectionTitle}>Templates</Text>
                <Pressable
                  style={[styles.saveTemplateBtn, { backgroundColor: accent }]}
                  onPress={() => {
                    styleEditor.onBeginCreate();
                    setTemplateEditor(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Create template"
                >
                  <Text style={styles.templateBtnOn}>Create template</Text>
                </Pressable>
              </View>
              <Text style={styles.choiceHint}>
                {styleEditor.clientLabel
                  ? `Assigned templates preview on this invoice for ${styleEditor.clientLabel}.`
                  : "Select a template to preview it on the invoice."}
              </Text>
              <View style={[styles.libraryGrid, inline && styles.libraryGridStack]}>
                <View
                  style={[styles.templateCard, inline && styles.templateCardFull, !styleEditor.templates.some((item) => item.active) && { borderColor: accent }]}
                >
                  <Pressable
                    onPress={styleEditor.onUseDefault}
                    accessibilityRole="button"
                    accessibilityLabel="Preview workspace default"
                  >
                    <View style={[styles.templateSwatch, { backgroundColor: Theme.primary }]} />
                    <Text style={styles.choiceName}>Workspace default</Text>
                    <Text style={styles.choiceHint}>Classic · Brown</Text>
                  </Pressable>
                  <View style={styles.templateCardActions}>
                    <Pressable
                      onPress={() => {
                        styleEditor.onBeginCreate();
                        setTemplateEditor(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Edit workspace default"
                    >
                      <Text style={[styles.templateBtnText, { color: accent }]}>Edit</Text>
                    </Pressable>
                  </View>
                </View>
                {styleEditor.templates.map((item) => {
                  const swatch = ACCENTS.find((entry) => entry.id === item.accent)?.color ?? Theme.primary;
                  return (
                    <View
                      key={item.id}
                      style={[styles.templateCard, inline && styles.templateCardFull, item.active && { borderColor: swatch, borderWidth: 2 }]}
                    >
                      <Pressable
                        onPress={() => styleEditor.onUse(item.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Preview ${item.name}`}
                      >
                        <View style={[styles.templateSwatch, { backgroundColor: swatch }]}>
                          <View style={styles.templateLine} />
                          <View style={[styles.templateLine, styles.templateLineShort]} />
                        </View>
                        <Text style={styles.choiceName} numberOfLines={1}>
                          {item.name}
                          {item.assigned ? " · This client" : ""}
                        </Text>
                        <Text style={styles.choiceHint}>{item.detail}</Text>
                      </Pressable>
                      <View style={styles.templateCardActions}>
                        <Pressable
                          onPress={() => {
                            styleEditor.onUse(item.id);
                            setTemplateEditor(true);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Edit ${item.name}`}
                        >
                          <Text style={[styles.templateBtnText, { color: swatch }]}>Edit</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => styleEditor.onAssign(item.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Assign ${item.name}`}
                        >
                          <Text style={styles.templateBtnText}>Assign</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : (
          <>
          <View style={[styles.libraryHead, inline && styles.libraryHeadStack]}>
            {styleEditor ? (
              <Pressable
                onPress={() => {
                  styleEditor?.onLeaveCreate();
                  setTemplateEditor(false);
                }}
                accessibilityRole="button"
                accessibilityLabel="Back to templates"
              >
                <Text style={[styles.templateBtnText, { color: accent }]}>Templates</Text>
              </Pressable>
            ) : null}
            <Text style={styles.sectionTitle}>{styleEditor?.draftName.trim() ? "Edit template" : "New template"}</Text>
          </View>
          {styleEditor ? (
            <Field label="Template name" value={styleEditor.draftName} onChange={styleEditor.onDraftName} />
          ) : null}
          {billing ? (
            <View style={styles.orgStrip}>
              <Text style={styles.choiceName}>{billing.legalName || issuerName || "Organization"}</Text>
              <Text style={styles.choiceHint}>
                {[billing.gstin && `GSTIN ${billing.gstin}`, billing.city, billing.state]
                  .filter(Boolean)
                  .join(" · ") || "Workspace profile is used on every template"}
              </Text>
            </View>
          ) : null}
          {styleEditor ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Credit and debit notes</Text>
              <View style={styles.choiceRow}>
                {(
                  [
                    [false, "Net amount", "One rounded freight line"],
                    [true, "Split", "Freight, credit note, debit note"],
                  ] as const
                ).map(([value, label, hint]) => {
                  const on = styleEditor.details.splitNotes === value;
                  return (
                    <Pressable
                      key={label}
                      style={[styles.planCard, inline && styles.planCardFit, on && { borderColor: accent, backgroundColor: Theme.surface }]}
                      onPress={() => styleEditor.onDetail("splitNotes", value)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={styles.choiceName}>{label}</Text>
                      <Text style={styles.choiceHint}>{hint}</Text>
                      <View style={styles.sketch}>
                        <View style={[styles.sketchLine, { backgroundColor: accent, width: "100%" }]} />
                        {value ? (
                          <>
                            <View style={[styles.sketchLine, { backgroundColor: Theme.success, width: "72%" }]} />
                            <View style={[styles.sketchLine, { backgroundColor: Theme.teslaRed, width: "56%" }]} />
                          </>
                        ) : (
                          <View style={[styles.sketchLine, { backgroundColor: Theme.textMuted, width: "46%" }]} />
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
          <Text style={styles.sectionTitle}>Appearance</Text>
          <Text style={styles.settingsLabel}>Format</Text>
          <View style={styles.choiceRow}>
            {TEMPLATES.map((item) => {
              const on = item.id === template;
              return (
                <Pressable
                  key={item.id}
                  style={[styles.choice, inline && styles.choiceFit, on && { borderColor: accent, backgroundColor: Theme.surface }]}
                  onPress={() => (styleEditor ? styleEditor.onFormat(item.id) : setLocalTemplate(item.id))}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={styles.choiceName}>{item.name}</Text>
                  <Text style={styles.choiceHint}>{item.hint}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.settingsLabel}>Colour</Text>
          <View style={styles.swatchRow}>
            {ACCENTS.map((item) => {
              const on = item.id === accentId;
              return (
                <Pressable
                  key={item.id}
                  style={styles.swatchHit}
                  onPress={() => (styleEditor ? styleEditor.onAccent(item.id) : setLocalAccentId(item.id))}
                  accessibilityRole="button"
                  accessibilityLabel={item.name}
                  accessibilityState={{ selected: on }}
                >
                  <View style={[styles.swatch, { backgroundColor: item.color }, on && styles.swatchOn]} />
                  <Text style={styles.choiceHint}>{item.name}</Text>
                </Pressable>
              );
            })}
          </View>
          {_onIncludeGst || styleEditor ? (
            <GstPlan
              accent={accent}
              rate={details.gstRate}
              reverseCharge={details.reverseCharge}
              gstin={billing?.gstin}
              pan={billing?.pan}
              onRate={(rate) => setDetail("gstRate", rate)}
              onReverseCharge={(value) => applyReverseCharge(value)}
            />
          ) : null}
          <Text style={styles.sectionTitle}>On this invoice</Text>
          <View style={styles.detailGrid}>
            {(
              [
                ["bank", "Bank", bankReady ? details.bankName || "Account added" : "Where to pay", bankReady],
                ["terms", "Terms", paymentDraft || "When it is due", Boolean(paymentDraft || details.terms.trim())],
                ["signatory", "Signatory", details.signatory.trim() || (details.signatureUrl.trim() ? "Signature added" : "Who signs"), Boolean(details.signatory.trim() || details.signatureUrl.trim())],
                ["notes", "Notes", notesDraft.trim() ? "Note added" : "A line for the customer", Boolean(notesDraft.trim())],
              ] as const
            ).map(([key, label, status, ready]) => {
              const on = focus === key;
              return (
                <Pressable
                  key={key}
                  style={[styles.detailCard, on && { borderColor: accent, backgroundColor: Theme.surface }]}
                  onPress={() => {
                    setFocus(key);
                    setDetailOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${label}. ${status}`}
                >
                  <View style={styles.detailCardTop}>
                    <Text style={styles.choiceName}>{label}</Text>
                    {ready ? <View style={[styles.readyPip, { backgroundColor: accent }]} /> : null}
                  </View>
                  <Text style={styles.detailStatus} numberOfLines={1}>{status}</Text>
                </Pressable>
              );
            })}
          </View>
          </>
          )}
          </>
          )}
            </ScrollView>
            {showSave ? (
            <View style={styles.modalFoot}>
              <Pressable
                style={[styles.saveTemplateBtn, { backgroundColor: accent }, (styleEditor?.busy || billing?.busy) && styles.off]}
                onPress={() => {
                  if (inline) {
                    void (async () => {
                      if (settingsTab === "organization") {
                        if (billing && (orgEditing || !organizationReady(billing))) {
                          const saved = await billing.onSave();
                          if (saved) setOrgEditing(false);
                        }
                        return;
                      }
                      if (styleEditor && templateEditor) await styleEditor.onSave();
                    })();
                    return;
                  }
                  saveAndClose();
                }}
                disabled={styleEditor?.busy || billing?.busy}
                accessibilityRole="button"
                accessibilityLabel={inline ? "Save" : "Save and close"}
              >
                <Text style={styles.templateBtnOn}>
                  {styleEditor?.busy || billing?.busy
                    ? "Saving…"
                    : inline
                      ? "Save"
                      : (settingsTab === "template" && !templateEditor) ||
                          (settingsTab === "organization" && !orgEditing && organizationReady(billing))
                        ? "Close"
                        : "Save and close"}
                </Text>
              </Pressable>
            </View>
            ) : null}
      </View>
    );
  }

  const openSettings = () => {
    setSettingsTab("template");
    setTemplateEditor(false);
    setSettingsOpen(true);
  };
  const settingsUnderBack = a4Pages && !settingsHidden && !settingsInline;
  // Fit the A4 page inside the preview pane — never wider than measured width.
  const pageScale =
    a4Pages && paperWidth > 0
      ? Math.min(1, Math.max(0.55, paperWidth / A4_PAGE_WIDTH))
      : 1;

  return (
    <View style={styles.root}>
      <View>
      <View style={styles.toolbar}>
        {leading}
        <Text style={styles.toolbarTitle} numberOfLines={1}>
          {toolbarLabel ??
            (styleEditor?.assignedName ? `Template · ${styleEditor.assignedName}` : "Invoice style")}
        </Text>
        {a4Pages ? (
        <View style={styles.pageChip}>
          <Text style={styles.pageChipText}>
            {invoicePages.length} {invoicePages.length === 1 ? "page" : "pages"} · A4
          </Text>
        </View>
        ) : null}
        {widgets.length > 0 ? (
          <View style={styles.widgets}>
            {widgets.map((widget) => (
              <View key={widget.label} style={styles.widget}>
                <Text style={styles.widgetLabel} numberOfLines={1}>{widget.label}</Text>
                <Text style={styles.widgetValue} numberOfLines={1}>{widget.value}</Text>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <View style={styles.zoomGroup}>
          <Pressable
            style={[styles.zoomBtn, zoom <= 0.5 && styles.zoomBtnDisabled]}
            onPress={zoomOut}
            disabled={zoom <= 0.5}
            accessibilityRole="button"
            accessibilityLabel="Zoom out preview"
            hitSlop={4}
          >
            <Text style={styles.zoomBtnText}>−</Text>
          </Pressable>
          <Pressable
            style={styles.zoomPctBtn}
            onPress={resetZoom}
            accessibilityRole="button"
            accessibilityLabel="Reset preview zoom to 100%"
            hitSlop={4}
          >
            <Text style={styles.zoomPctText}>{Math.round(zoom * 100)}%</Text>
          </Pressable>
          <Pressable
            style={[styles.zoomBtn, zoom >= 2 && styles.zoomBtnDisabled]}
            onPress={zoomIn}
            disabled={zoom >= 2}
            accessibilityRole="button"
            accessibilityLabel="Zoom in preview"
            hitSlop={4}
          >
            <Text style={styles.zoomBtnText}>+</Text>
          </Pressable>
        </View>
        {settingsHidden ? null : settingsUnderBack ? (
          <Pressable
            style={[styles.settingsUnderBack, styles.settingsInRow, settingsOpen && { borderColor: Theme.primary }]}
            onPress={() => (settingsOpen ? closeSettings() : openSettings())}
            accessibilityRole="button"
            accessibilityLabel="Invoice settings"
            hitSlop={8}
          >
            <FontAwesome name="cog" size={15} color={Theme.textPrimaryDark} />
          </Pressable>
        ) : onPreview && !a4Pages ? (
          <Pressable
            style={styles.settingsIcon}
            onPress={onPreview}
            accessibilityRole="button"
            accessibilityLabel="Open invoice preview"
            hitSlop={8}
          >
            <FontAwesome name="cog" size={16} color={Theme.textPrimaryDark} />
          </Pressable>
        ) : settingsInline ? null : (
          <Pressable
            style={styles.settingsBtn}
            onPress={openSettings}
            accessibilityRole="button"
            accessibilityLabel="Invoice settings"
          >
            <Text style={styles.settingsText}>Settings</Text>
          </Pressable>
        )}
      </View>
      </View>

      {!settingsInline && !settingsHidden && !a4Pages ? (
      <Modal
        visible={settingsOpen}
        transparent
        animationType="fade"
        onRequestClose={closeSettings}
      >
        <View style={styles.modalBackdrop} pointerEvents="box-none">
          <SettingsBody inline={false} />
        </View>
      </Modal>
      ) : null}

      <View
        ref={previewViewportRef}
        style={[styles.work, (settingsInline || (a4Pages && settingsOpen)) && !settingsHidden && styles.workRow]}
      >
      {settingsInline && !settingsHidden ? <SettingsBody inline /> : null}
      {a4Pages && settingsOpen && !settingsHidden ? <SettingsBody column /> : null}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          compact && styles.contentCompact,
          settingsOpen && !a4Pages && styles.contentBesideSettings,
        ]}
        showsVerticalScrollIndicator={false}
        onLayout={(event) => {
          const next = event.nativeEvent.layout.width - (compact ? 16 : 32);
          if (next > 0 && Math.abs(next - paperWidth) > 1) setPaperWidth(next);
        }}
      >
        {invoicePages.map((pageLines, pageIndex) => {
          const lastPage = pageIndex === invoicePages.length - 1;
          const numberFrom = invoicePages.slice(0, pageIndex).reduce((sum, page) => sum + page.length, 0);
          const sheet = (
        <View style={[styles.sheet, a4Pages && styles.pageSheet, leftRail && pageIndex === 0 && { borderLeftWidth: 6, borderLeftColor: accent }, template === "rule" && pageIndex === 0 && { borderTopWidth: 6, borderTopColor: accent }]}>
          <View style={a4Pages ? styles.pageBody : undefined}>
          {a4Pages && pageIndex > 0 ? (
            <View style={styles.continued}>
              <View style={styles.continuedRow}>
                <View style={styles.continuedParty}>
                  <Logo logo={logo} mark={mark} accent={accent} />
                  <View style={styles.issuerCopy}>
                    <Text style={styles.issuerName} numberOfLines={1}>{issuerName}</Text>
                    <Text style={styles.muted} numberOfLines={1}>Continued from page {pageIndex}</Text>
                  </View>
                </View>
                <View style={styles.continuedMeta}>
                  <Text style={[styles.docTitle, { color: accent }]}>{title}</Text>
                  <Text style={styles.docNumber}># {invoiceNumber || "Draft"}</Text>
                </View>
              </View>
              <View style={styles.identityRule} />
            </View>
          ) : null}
          {pageIndex === 0 ? (
          <>
          {template === "band" ? (
            <View style={[styles.band, { backgroundColor: accent }]}>
              <Logo logo={logo} mark={mark} onDark />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.issuerName, { color: inkOnAccent }]}>{issuerName}</Text>
                <Text style={[styles.muted, { color: inkOnAccent }]}>{issuerDetail || "Issuer details"}</Text>
              </View>
              <View style={styles.headMeta}>
                <Text style={[styles.docTitle, { color: inkOnAccent }]}>{title}</Text>
                <View style={styles.numberRow}>
                  <InvoiceNumberField
                    value={invoiceNumber || "Draft"}
                    suggestedNext={numbering?.sample}
                    onChange={readOnly ? undefined : onInvoiceNumberChange}
                    onDark
                    inkOnAccent={inkOnAccent}
                  />
                  <View style={[styles.statusPill, { backgroundColor: Theme.cardWhite }]}>
                    <Text style={[styles.statusText, { color: statusTone }]}>{invoiceStatus}</Text>
                  </View>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.identity}>
              <View style={styles.identityRow}>
                <View style={styles.identityLeft}>
                  <View style={styles.issuer}>
                    <Logo logo={logo} mark={mark} accent={accent} />
                    <View style={styles.issuerCopy}>
                      <Text style={styles.issuerName}>{issuerName}</Text>
                      <Text style={styles.issuerDetail}>{issuerDetail || "Issuer details"}</Text>
                    </View>
                  </View>
                </View>
                <View style={styles.identityRight}>
                  <Text style={[styles.docTitle, (template === "studio" || template === "folio") && styles.docTitleStudio, { color: accent }]}>
                    {title}
                  </Text>
                  <View style={styles.numberRow}>
                    <InvoiceNumberField
                      value={invoiceNumber || "Draft"}
                      suggestedNext={numbering?.sample}
                      onChange={readOnly ? undefined : onInvoiceNumberChange}
                    />
                    <View style={[styles.statusPill, { backgroundColor: statusTone }]}>
                      <Text style={styles.statusText}>{invoiceStatus}</Text>
                    </View>
                  </View>
                  {invoiceNumberConflict ? (
                    <View style={styles.numberConflictBanner} accessibilityRole="alert">
                      <Text style={styles.numberConflictText}>
                        Invoice number "{invoiceNumberConflict.usedNumber}" is already used. Use{" "}
                        {invoiceNumberConflict.suggestedNext} next.
                      </Text>
                      {!readOnly && onInvoiceNumberChange ? (
                        <Pressable
                          style={styles.numberConflictBtn}
                          onPress={() => onInvoiceNumberChange(invoiceNumberConflict.suggestedNext)}
                          accessibilityRole="button"
                          accessibilityLabel={`Use ${invoiceNumberConflict.suggestedNext}`}
                        >
                          <Text style={styles.numberConflictBtnText}>
                            Use {invoiceNumberConflict.suggestedNext}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                  {showHeaderBalance ? (
                    <>
                      <Text style={styles.balanceLabel}>Balance due</Text>
                      <Text style={[styles.balanceValue, { color: accent }]}>{totalValue}</Text>
                    </>
                  ) : null}
                </View>
              </View>
              <View style={[styles.identityRule, accentRule && { height: 2, backgroundColor: accent }]} />
              <View style={styles.identityRow}>
                <View style={styles.identityLeft}>
                  <Text style={styles.partyLabel}>Bill to</Text>
                  {readOnly || (!onBillToNameChange && !onBillToDetailChange) ? (
                    <>
                      <Text style={styles.billName}>{billToNameDraft}</Text>
                      <Text style={styles.issuerDetail}>{billToDetailDraft || "Billing details stay on the client profile"}</Text>
                    </>
                  ) : (
                    <>
                      <TextInput
                        style={styles.billNameInput}
                        value={billToNameDraft}
                        onChangeText={(next) => {
                          setBillToNameDraft(next);
                          onBillToNameChange?.(next);
                        }}
                        placeholder="Client name"
                        placeholderTextColor={Theme.textMuted}
                        accessibilityLabel="Bill to client name"
                      />
                      <TextInput
                        style={styles.billDetailInput}
                        value={billToDetailDraft}
                        onChangeText={(next) => {
                          setBillToDetailDraft(next);
                          onBillToDetailChange?.(next);
                        }}
                        placeholder="Phone, address, GSTIN"
                        placeholderTextColor={Theme.textMuted}
                        multiline
                        accessibilityLabel="Bill to client details"
                      />
                    </>
                  )}
                </View>
                <View style={styles.identityRight}>
                  <InvoiceDateMeta value={paperInvoiceDate} isoValue={invoiceDateIso ?? null} onChange={readOnly ? undefined : onInvoiceDateChange} />
                  <Pressable onPress={() => openFocus("payment")} accessibilityRole="button" accessibilityLabel="Edit payment terms">
                    <Meta label="Terms" value={paymentDraft || "Add payment terms"} />
                  </Pressable>
                  <Meta label="Due date" value={dueLabel} />
                </View>
              </View>
            </View>
          )}

          {template === "band" ? (
          <View style={[styles.split, compact && styles.splitStack]}>
            <View style={styles.billCol}>
              <Text style={styles.partyLabel}>Bill to</Text>
              {readOnly || (!onBillToNameChange && !onBillToDetailChange) ? (
                <>
                  <Text style={styles.billName}>{billToNameDraft}</Text>
                  <Text style={styles.issuerDetail}>{billToDetailDraft || "Billing details stay on the client profile"}</Text>
                </>
              ) : (
                <>
                  <TextInput
                    style={styles.billNameInput}
                    value={billToNameDraft}
                    onChangeText={(next) => {
                      setBillToNameDraft(next);
                      onBillToNameChange?.(next);
                    }}
                    placeholder="Client name"
                    placeholderTextColor={Theme.textMuted}
                    accessibilityLabel="Bill to client name"
                  />
                  <TextInput
                    style={styles.billDetailInput}
                    value={billToDetailDraft}
                    onChangeText={(next) => {
                      setBillToDetailDraft(next);
                      onBillToDetailChange?.(next);
                    }}
                    placeholder="Phone, address, GSTIN"
                    placeholderTextColor={Theme.textMuted}
                    multiline
                    accessibilityLabel="Bill to client details"
                  />
                </>
              )}
            </View>
            <View style={styles.metaCol}>
              <InvoiceDateMeta value={paperInvoiceDate} isoValue={invoiceDateIso ?? null} onChange={readOnly ? undefined : onInvoiceDateChange} />
              <Pressable onPress={() => openFocus("payment")} accessibilityRole="button" accessibilityLabel="Edit payment terms">
                <Meta label="Terms" value={paymentDraft || "Add payment terms"} />
              </Pressable>
              <Meta label="Due date" value={dueLabel} />
            </View>
          </View>
          ) : null}

          {canEditParties || invoiceConsignor.trim().length > 0 || invoiceConsignee.trim().length > 0 ? (
            <View style={styles.partiesCard}>
              <View style={styles.partiesCol}>
                <Text style={styles.partyLabel}>Consignor</Text>
                <PartyField
                  label="Consignor"
                  value={invoiceConsignor}
                  editable={canEditParties}
                  onChange={(consignor) =>
                    updateInvoiceParties({ consignor, consignee: invoiceConsignee })
                  }
                />
              </View>
              <View style={styles.partiesDivider} />
              <View style={styles.partiesCol}>
                <Text style={styles.partyLabel}>Consignee</Text>
                <PartyField
                  label="Consignee"
                  value={invoiceConsignee}
                  editable={canEditParties}
                  onChange={(consignee) =>
                    updateInvoiceParties({ consignor: invoiceConsignor, consignee })
                  }
                />
              </View>
            </View>
          ) : null}

          {onPaymentTerms && paymentOptions.length > 0 ? (
            <View style={styles.chips}>
              {paymentOptions.map((option) => {
                const on = !customPaymentSelected && option === paymentDraft;
                return (
                  <Pressable
                    key={option}
                    style={[styles.chip, on && { backgroundColor: accent, borderColor: accent }]}
                    onPress={() => selectPresetPayment(option)}
                    disabled={readOnly}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && { color: inkOnAccent }]}>{option}</Text>
                  </Pressable>
                );
              })}
              <Pressable
                style={[
                  styles.chip,
                  customPaymentSelected && { backgroundColor: accent, borderColor: accent },
                ]}
                onPress={selectCustomPayment}
                disabled={readOnly}
                accessibilityRole="button"
                accessibilityLabel="Custom payment terms"
                accessibilityState={{ selected: customPaymentSelected }}
              >
                <Text
                  style={[
                    styles.chipText,
                    customPaymentSelected && { color: inkOnAccent },
                  ]}
                >
                  {CUSTOM_PAYMENT_TERM_LABEL}
                </Text>
              </Pressable>
              {customPaymentSelected ? (
                <View style={styles.customDaysRow}>
                  <Text style={styles.customDaysLabel}>Days</Text>
                  <TextInput
                    style={styles.customDaysInput}
                    value={customDaysDraft}
                    onChangeText={changeCustomDays}
                    keyboardType="number-pad"
                    editable={!readOnly}
                    placeholder="21"
                    placeholderTextColor={Theme.textMuted}
                    accessibilityLabel="Custom payment term days"
                  />
                </View>
              ) : null}
            </View>
          ) : null}
          {!readOnly && !settingsHidden ? (
            <View style={styles.rcmRow}>
              <Pressable
                style={[
                  styles.rcmChip,
                  details.reverseCharge && { backgroundColor: accent, borderColor: accent },
                ]}
                onPress={toggleReverseCharge}
                accessibilityRole="button"
                accessibilityLabel="RCM invoice"
                accessibilityState={{ selected: details.reverseCharge }}
              >
                <Text
                  style={[
                    styles.rcmChipText,
                    details.reverseCharge && { color: inkOnAccent },
                  ]}
                >
                  RCM invoice
                </Text>
              </Pressable>
              {details.reverseCharge ? (
                <Text style={styles.rcmHint}>Reverse charge — recipient pays GST</Text>
              ) : null}
            </View>
          ) : details.reverseCharge ? (
            <View style={styles.rcmRow}>
              <Text style={styles.rcmBadge}>RCM</Text>
            </View>
          ) : null}
          </>
          ) : null}

          {pageLines.length > 0 ? (
          <View style={[styles.tableHead, filledHeader ? { backgroundColor: accent } : styles.tableHeadPlain, !filledHeader && { borderBottomColor: accent }]}>
            <View style={styles.colNum}><Text style={[styles.th, !filledHeader && styles.thInk]}>#</Text></View>
            <View style={styles.colDesc}><Text style={[styles.th, !filledHeader && styles.thInk]}>Item description</Text></View>
            <View style={styles.colQty}><Text style={[styles.th, styles.thRight, !filledHeader && styles.thInk]}>Qty</Text></View>
            <View style={styles.colRate}><Text style={[styles.th, styles.thRight, !filledHeader && styles.thInk]}>Rate</Text></View>
            <View style={styles.colAmt}><Text style={[styles.th, styles.thRight, !filledHeader && styles.thInk]}>Amount</Text></View>
            {onLineAction ? <View style={styles.colAction} /> : null}
          </View>
          ) : pageIndex === 0 ? (
            <Text style={styles.empty}>
              Add line items or select trips for this client to fill the invoice.
            </Text>
          ) : null}
          {pageLines.map((line, index) => (
              <View key={`${line.id}-${numberFrom + index}`} style={[styles.tableRow, template === "statement" && index % 2 === 1 && { backgroundColor: Theme.surface }]}>
                <View style={styles.colNum}><Text style={styles.td}>{numberFrom + index + 1}</Text></View>
                <View style={styles.colDesc}>
                  {!readOnly && onLineDescriptionChange ? (
                    <TextInput
                      value={line.description}
                      onChangeText={(next) => onLineDescriptionChange(line.id, next)}
                      multiline
                      placeholder="Item description"
                      placeholderTextColor={Theme.textMuted}
                      style={styles.descInput}
                      accessibilityLabel="Item description"
                    />
                  ) : (
                    <Text style={styles.td}>{line.description}</Text>
                  )}
                  {line.detail ? <Text style={styles.detail}>{line.detail}</Text> : null}
                </View>
                <View style={styles.colQty}>
                  {!readOnly && onLineQtyChange ? (
                    <TextInput
                      value={line.qty}
                      onChangeText={(next) =>
                        onLineQtyChange(line.id, next.replace(/[^0-9.]/g, ""))
                      }
                      keyboardType="decimal-pad"
                      style={styles.qtyInput}
                      accessibilityLabel={`Quantity for ${line.description}`}
                    />
                  ) : (
                    <Text style={[styles.td, styles.tdRight]}>{line.qty}</Text>
                  )}
                </View>
                <View style={styles.colRate}><Text style={[styles.td, styles.tdRight]}>{line.rate}</Text></View>
                <View style={styles.colAmt}><Text style={[styles.td, styles.tdRight]}>{line.amount}</Text></View>
                {onLineAction ? (
                  line.actionLabel ? (
                    <Pressable
                      style={styles.colAction}
                      onPress={() => onLineAction(line.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${line.actionLabel} for ${line.description}`}
                    >
                      <Text style={[styles.actionText, { color: accent }]} numberOfLines={1}>{line.actionLabel}</Text>
                    </Pressable>
                  ) : (
                    <View style={styles.colAction} />
                  )
                ) : null}
              </View>
            ))}

          {lastPage ? (
          <>
          {extraItems && !readOnly ? (
            <View style={styles.extraItemsWrap}>
              {extraItems.items.map((item) => (
                <View key={item.id} style={styles.extraItemRow}>
                  <TextInput
                    value={item.description}
                    onChangeText={(description) => extraItems.onUpdate(item.id, { description })}
                    placeholder="Extra item description (e.g. Detention, Loading)"
                    placeholderTextColor={Theme.textMuted}
                    style={[styles.extraItemInput, styles.extraItemDesc]}
                    accessibilityLabel="Extra item description"
                  />
                  <TextInput
                    value={item.qty}
                    onChangeText={(qty) =>
                      extraItems.onUpdate(item.id, { qty: qty.replace(/[^0-9.]/g, "") })
                    }
                    placeholder="Qty"
                    placeholderTextColor={Theme.textMuted}
                    keyboardType="decimal-pad"
                    style={[styles.extraItemInput, styles.extraItemQty]}
                    accessibilityLabel="Extra item quantity"
                  />
                  <TextInput
                    value={item.rate}
                    onChangeText={(rate) =>
                      extraItems.onUpdate(item.id, { rate: rate.replace(/[^0-9.]/g, "") })
                    }
                    placeholder="Rate"
                    placeholderTextColor={Theme.textMuted}
                    keyboardType="decimal-pad"
                    style={[styles.extraItemInput, styles.extraItemAmt]}
                    accessibilityLabel="Extra item rate"
                  />
                  <Pressable
                    onPress={() => extraItems.onRemove(item.id)}
                    style={styles.extraItemRemove}
                    accessibilityRole="button"
                    accessibilityLabel="Remove extra item"
                    hitSlop={6}
                  >
                    <FontAwesome name="times" size={12} color={Theme.textMuted} />
                  </Pressable>
                </View>
              ))}
              <Pressable
                onPress={extraItems.onAdd}
                style={styles.addLineBtn}
                accessibilityRole="button"
                accessibilityLabel="Add extra line item"
              >
                <FontAwesome name="plus" size={11} color={accent} />
                <Text style={[styles.addLineBtnText, { color: accent }]}>Add line item</Text>
              </Pressable>
            </View>
          ) : null}
          <View style={[styles.totalsWrap, pageLines.length === 0 && styles.totalsWrapContinued]}>
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            {totals.map((row) => (
              <View key={row.key} style={styles.totalRow}>
                <Text style={styles.muted}>{row.label}</Text>
                <Text style={styles.td}>{row.value}</Text>
              </View>
            ))}
            <View style={[styles.balanceBar, (template === "studio" || template === "minimal") && { backgroundColor: accent }]}>
              <Text style={[styles.balanceBarLabel, (template === "studio" || template === "minimal") && { color: inkOnAccent }]}>Balance due</Text>
              <Text style={[styles.balanceBarValue, { color: template === "studio" || template === "minimal" ? inkOnAccent : accent }]}>{totalValue}</Text>
            </View>
          </View>

          <PrintedNote
            label="Notes"
            value={printedNotes}
            placeholder={readOnly || settingsHidden ? undefined : "Add a note"}
            onPress={readOnly || settingsHidden ? undefined : () => openFocus("notes")}
          />
          <PrintedNote
            label="Bank account"
            value={[details.bankName, details.accountNumber, details.ifsc, details.branch, details.upi]
              .filter(Boolean)
              .join("\n")}
            placeholder={readOnly || settingsHidden ? undefined : "Add bank details"}
            onPress={readOnly || settingsHidden ? undefined : () => openFocus("bank")}
          />
          {readOnly || settingsHidden ? (
            <PrintedNote
              label="Terms & conditions"
              value={printedTerms}
            />
          ) : (
            <View style={[styles.printBlock, styles.inlineTermsWrap]}>
              <Text style={styles.kickerFlat}>Terms & conditions</Text>
              <TextInput
                value={printedTerms}
                onChangeText={(value) => setDetail("terms", value)}
                multiline
                placeholder="Add terms & conditions (e.g. RCM INVOICE, payment & dispute terms…)"
                placeholderTextColor={Theme.textMuted}
                style={styles.inlineTermsInput}
                accessibilityLabel="Terms and conditions"
              />
            </View>
          )}
          {details.signatory.trim() || details.signatureUrl.trim() ? (
            <SignBlock
              issuerName={issuerName}
              name={details.signatory}
              signatureUrl={details.signatureUrl}
              accent={accent}
            />
          ) : null}
          </>
          ) : null}
          </View>
          {a4Pages ? (
          <Text style={styles.pageFoot}>Page {pageIndex + 1} of {invoicePages.length}</Text>
          ) : null}
        </View>
          );
          return (
            <A4Frame key={`page-${pageIndex}`} scale={a4Pages ? pageScale * zoom : zoom}>
              {sheet}
            </A4Frame>
          );
        })}
      </ScrollView>
      </View>

      {onPreview || onSave || onRevise || onDownload || onIssue || onConvert || footerEnd ? (
      <View style={styles.actions}>
        {onPreview ? (
          <Pressable style={styles.actionBtn} onPress={onPreview} accessibilityRole="button">
            <Text style={styles.secondaryText}>Preview</Text>
          </Pressable>
        ) : null}
        {onSave ? (
          <Pressable style={styles.actionBtn} onPress={onSave} accessibilityRole="button">
            <Text style={styles.secondaryText}>{saveLabel}</Text>
          </Pressable>
        ) : null}
        {onRevise ? (
          <Pressable style={styles.actionBtn} onPress={onRevise} accessibilityRole="button" accessibilityLabel="Revise invoice">
            <Text style={styles.secondaryText}>Revise</Text>
          </Pressable>
        ) : null}
        {onDownload ? (
          <Pressable
            style={[styles.actionBtn, styles.actionPrimary, { backgroundColor: accent }]}
            onPress={onDownload}
            accessibilityRole="button"
            accessibilityLabel="Download invoice PDF"
          >
            <Text style={styles.primaryText}>Download</Text>
          </Pressable>
        ) : null}
        {onConvert ? (
          <Pressable
            style={[styles.actionBtn, styles.actionPrimary, { backgroundColor: accent }]}
            onPress={onConvert}
            accessibilityRole="button"
            accessibilityLabel="Convert to invoice"
          >
            <Text style={styles.primaryText}>Convert to invoice</Text>
          </Pressable>
        ) : onIssue ? (
          <Pressable
            style={[styles.actionBtn, styles.actionPrimary, { backgroundColor: accent }, issueDisabled && styles.off]}
            onPress={onIssue}
            disabled={issueDisabled}
            accessibilityRole="button"
            accessibilityLabel="Issue Invoice"
          >
            <Text style={styles.primaryText}>Issue Invoice</Text>
          </Pressable>
        ) : null}
        {footerEnd ? <View style={styles.footerEnd}>{footerEnd}</View> : null}
      </View>
      ) : null}
      <InvoiceDetailPopup
        key={`${focus ?? "none"}-${detailOpen ? "open" : "shut"}`}
        open={detailOpen && focus != null && focus !== "payment"}
        focus={focus === "payment" ? "terms" : focus}
        accent={accent}
        issuerName={issuerName}
        paymentOptions={paymentOptions}
        bankName={details.bankName}
        accountNumber={details.accountNumber}
        ifsc={details.ifsc}
        branch={details.branch}
        upi={details.upi}
        terms={details.terms}
        signatory={details.signatory}
        signatureUrl={details.signatureUrl}
        notes={notesDraft}
        paymentTerms={paymentDraft}
        onBank={(key, value) => setDetail(key, value)}
        onTerms={(value) => setDetail("terms", value)}
        onSignatory={(value) => setDetail("signatory", value)}
        onAttachSignature={() => {
          void attachSignature();
        }}
        onClearSignature={() => setDetail("signatureUrl", "")}
        onNotes={changeNotes}
        onPayment={changePayment}
        invoiceDateIso={invoiceDateIso}
        onClose={() => setDetailOpen(false)}
      />
    </View>
  );
}

function SignBlock({
  issuerName,
  name,
  signatureUrl,
  accent,
  compact = false,
}: {
  issuerName: string;
  name: string;
  signatureUrl: string;
  accent: string;
  compact?: boolean;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const trimmed = signatureUrl.trim();
    if (!trimmed) {
      setSrc(null);
      return;
    }
    void resolveInvoiceStyleLogo(trimmed).then((next) => {
      if (!cancelled) setSrc(next);
    });
    return () => {
      cancelled = true;
    };
  }, [signatureUrl]);
  const signed = name.trim();
  return (
    <View style={compact ? [styles.detailPreview, styles.signPreview] : styles.signOff}>
      <Text style={compact ? styles.detailPreviewLabel : styles.kickerFlat}>
        For {issuerName.trim() || "the company"}
      </Text>
      {src ? (
        <Image
          source={{ uri: src }}
          style={styles.signImage}
          resizeMode="contain"
          accessibilityLabel="Authorised signature"
        />
      ) : (
        <View style={styles.signSpace} />
      )}
      <View style={[styles.signRule, { backgroundColor: signed || src ? accent : Theme.border }]} />
      {signed || compact ? (
        <Text style={compact ? styles.choiceName : styles.signName}>{signed || "Signatory name"}</Text>
      ) : null}
      <Text style={compact ? styles.detailStatus : styles.muted}>Authorised signatory</Text>
    </View>
  );
}

function InvoiceDetailPopup({
  open,
  focus,
  accent,
  issuerName,
  paymentOptions,
  bankName,
  accountNumber,
  ifsc,
  branch,
  upi,
  terms,
  signatory,
  signatureUrl,
  notes,
  paymentTerms,
  onBank,
  onTerms,
  onSignatory,
  onAttachSignature,
  onClearSignature,
  onNotes,
  onPayment,
  invoiceDateIso,
  onClose,
}: {
  open: boolean;
  focus: "bank" | "terms" | "signatory" | "notes" | null;
  accent: string;
  issuerName: string;
  paymentOptions: readonly string[];
  bankName: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
  upi: string;
  terms: string;
  signatory: string;
  signatureUrl: string;
  notes: string;
  paymentTerms: string;
  onBank: (key: "bankName" | "accountNumber" | "ifsc" | "branch" | "upi", value: string) => void;
  onTerms: (value: string) => void;
  onSignatory: (value: string) => void;
  onAttachSignature: () => void;
  onClearSignature: () => void;
  onNotes: (value: string) => void;
  onPayment: (value: string) => void;
  invoiceDateIso?: string;
  onClose: () => void;
}) {
  const tab = focus ?? "bank";
  const [bank, setBank] = useState({ bankName, accountNumber, ifsc, branch, upi });
  const [termText, setTermText] = useState(terms);
  const [pay, setPay] = useState(paymentTerms);
  const [customPay, setCustomPay] = useState(() => isCustomPaymentTerm(paymentTerms));
  const [customDays, setCustomDays] = useState(() => {
    const days = parsePaymentTermDays(paymentTerms);
    return days != null && days > 0 && !isPresetPaymentTerm(paymentTerms)
      ? String(days)
      : "21";
  });
  const previewDue = invoiceDateIso ? indicativeDueDateFromPreview(invoiceDateIso, pay) : null;
  const [name, setName] = useState(signatory);
  const [note, setNote] = useState(notes);
  const title = tab === "bank" ? "Bank account" : tab === "terms" ? "Terms" : tab === "signatory" ? "Signatory" : "Notes";
  const setBankField = (key: keyof typeof bank, value: string) => {
    setBank((current) => ({ ...current, [key]: value }));
    onBank(key, value);
  };
  const applyPay = (value: string) => {
    setPay(value);
    onPayment(value);
  };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.detailBackdrop}>
        <View style={styles.detailDialog}>
          <View style={styles.detailDialogHead}>
            <Text style={styles.modalTitle}>{title}</Text>
          </View>
          <ScrollView style={styles.detailDialogScroll} contentContainerStyle={styles.detailDialogBody} keyboardShouldPersistTaps="handled">
          {tab === "bank" ? (
            <>
              <Text style={styles.choiceHint}>
                Saved on the organization. A new template starts with this account already filled in.
              </Text>
              <View style={styles.formGrid}>
                <View style={styles.formCell}>
                  <Field label="Account name" placeholder="Name on the account" value={bank.bankName} onChange={(value) => setBankField("bankName", value)} />
                </View>
                <View style={styles.formCell}>
                  <Field label="Account number" placeholder="Account number" value={bank.accountNumber} onChange={(value) => setBankField("accountNumber", value)} autoCapitalize="none" />
                </View>
                <View style={styles.formCell}>
                  <Field label="IFSC" placeholder="HDFC0001234" value={bank.ifsc} onChange={(value) => setBankField("ifsc", value.toUpperCase())} autoCapitalize="characters" />
                </View>
                <View style={styles.formCell}>
                  <Field label="Branch" placeholder="Branch" value={bank.branch} onChange={(value) => setBankField("branch", value)} />
                </View>
              </View>
              <Field label="UPI" placeholder="name@bank" value={bank.upi} onChange={(value) => setBankField("upi", value)} autoCapitalize="none" />
              <View style={styles.detailPreview}>
                <Text style={styles.detailPreviewLabel}>Pay to</Text>
                <Text style={styles.choiceName}>{bank.bankName.trim() || "Account name"}</Text>
                <Text style={styles.detailStatus}>
                  {[
                    bank.accountNumber.trim() ? `A/c ${maskedAccount(bank.accountNumber)}` : "",
                    bank.ifsc.trim() ? `IFSC ${bank.ifsc.trim()}` : "",
                    bank.branch.trim(),
                    bank.upi.trim(),
                  ].filter(Boolean).join(" · ") || "Account number, IFSC, and UPI appear here."}
                </Text>
              </View>
            </>
          ) : null}
          {tab === "terms" ? (
            <>
              <Text style={styles.choiceHint}>
                {dueHint(pay)}
                {previewDue ? ` Due ${displayInvoicePreviewDate(previewDue)}.` : ""}
                {" "}Saved on the organization and filled in on the next template.
              </Text>
              <Field
                label="Term"
                placeholder="Net 60 or 45 days"
                value={pay}
                onChange={(value) => {
                  setCustomPay(isCustomPaymentTerm(value) || !isPresetPaymentTerm(value));
                  applyPay(value);
                }}
              />
              <View style={styles.payRow}>
                {paymentOptions.map((option) => {
                  const on = !customPay && option === pay;
                  return (
                    <Pressable
                      key={option}
                      style={[styles.payChip, on && { borderColor: accent, backgroundColor: accent }]}
                      onPress={() => {
                        setCustomPay(false);
                        applyPay(option);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[styles.choiceName, on && { color: Theme.buttonDarkText }]}>{option}</Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  style={[
                    styles.payChip,
                    customPay && { borderColor: accent, backgroundColor: accent },
                  ]}
                  onPress={() => {
                    setCustomPay(true);
                    const parsed = Number.parseInt(customDays, 10);
                    const days = Number.isFinite(parsed) && parsed > 0 ? parsed : 21;
                    setCustomDays(String(days));
                    applyPay(formatNetPaymentTerm(days));
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Custom payment terms"
                  accessibilityState={{ selected: customPay }}
                >
                  <Text style={[styles.choiceName, customPay && { color: Theme.buttonDarkText }]}>
                    {CUSTOM_PAYMENT_TERM_LABEL}
                  </Text>
                </Pressable>
              </View>
              {customPay ? (
                <Field
                  label="Custom days"
                  placeholder="e.g. 21"
                  value={customDays}
                  onChange={(value) => {
                    const digits = value.replace(/\D/g, "").slice(0, 3);
                    setCustomDays(digits);
                    setCustomPay(true);
                    if (!digits) return;
                    const days = Number.parseInt(digits, 10);
                    if (!Number.isFinite(days) || days <= 0) return;
                    applyPay(formatNetPaymentTerm(days));
                  }}
                />
              ) : null}
              <Field
                label="Conditions"
                placeholder="Late payment, detention, or other conditions"
                value={termText}
                onChange={(value) => {
                  setTermText(value);
                  onTerms(value);
                }}
                multiline
              />
            </>
          ) : null}
          {tab === "signatory" ? (
            <>
              <Text style={styles.choiceHint}>
                Saved on the organization. A new template starts with this name and signature already filled in.
              </Text>
              <Field
                label="Signatory"
                placeholder="Person who signs this invoice"
                value={name}
                onChange={(value) => {
                  setName(value);
                  onSignatory(value);
                }}
                autoCapitalize="words"
              />
              <View style={styles.templateActions}>
                <Pressable
                  style={styles.templateBtn}
                  onPress={onAttachSignature}
                  accessibilityRole="button"
                  accessibilityLabel={signatureUrl.trim() ? "Replace signature" : "Attach signature"}
                >
                  <Text style={styles.templateBtnText}>{signatureUrl.trim() ? "Replace signature" : "Attach signature"}</Text>
                </Pressable>
                {signatureUrl.trim() ? (
                  <Pressable
                    style={styles.templateBtn}
                    onPress={onClearSignature}
                    accessibilityRole="button"
                    accessibilityLabel="Remove signature"
                  >
                    <Text style={styles.templateBtnText}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
              <SignBlock
                compact
                issuerName={issuerName}
                name={name}
                signatureUrl={signatureUrl}
                accent={accent}
              />
            </>
          ) : null}
          {tab === "notes" ? (
            <>
              <Text style={styles.choiceHint}>A short note for this customer. It prints above the totals.</Text>
              <View style={styles.payRow}>
                {["PO number", "Thank you for your business"].map((idea) => (
                  <Pressable
                    key={idea}
                    style={styles.payChip}
                    onPress={() => {
                      if (note.includes(idea)) return;
                      const next = note.trim() ? `${note.trim()}\n${idea}` : idea;
                      setNote(next);
                      onNotes(next);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${idea}`}
                  >
                    <Text style={styles.choiceName}>{idea}</Text>
                  </Pressable>
                ))}
              </View>
              <Field
                label="Note"
                placeholder="PO number, delivery remark, or a thank-you"
                value={note}
                onChange={(value) => {
                  setNote(value);
                  onNotes(value);
                }}
                multiline
              />
            </>
          ) : null}
          </ScrollView>
          <Pressable
            style={[styles.saveTemplateBtn, { backgroundColor: accent, alignSelf: "flex-end" }]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Done editing invoice detail"
          >
            <Text style={styles.templateBtnOn}>Done</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function Logo({
  logo,
  mark,
  accent,
  onDark = false,
}: {
  logo: string | null;
  mark: string;
  accent?: string;
  onDark?: boolean;
}) {
  if (logo) {
    return <Image source={{ uri: logo }} style={styles.logo} accessibilityLabel="Company logo" />;
  }
  return (
    <View style={[styles.mark, { backgroundColor: onDark ? Theme.cardWhite : accent ?? Theme.primary }]}>
      <Text style={[styles.markText, { color: onDark ? Theme.primary : Theme.buttonDarkText }]}>{mark}</Text>
    </View>
  );
}

function GstPlan({
  accent,
  rate,
  reverseCharge,
  gstin,
  pan,
  onRate,
  onReverseCharge,
}: {
  accent: string;
  rate: InvoiceStyleDetails["gstRate"];
  reverseCharge: boolean;
  gstin?: string;
  pan?: string;
  onRate: (rate: InvoiceStyleDetails["gstRate"]) => void;
  onReverseCharge: (value: boolean) => void;
}) {
  const choices: { id: InvoiceStyleDetails["gstRate"]; label: string }[] = [
    { id: "0", label: "Off" },
    { id: "5", label: "5%" },
    { id: "12", label: "12%" },
    { id: "18", label: "18%" },
  ];
  const selected = rate === "" ? "0" : rate;
  const gstOn = selected !== "0";
  const identity = [gstin?.trim() ? `GSTIN ${gstin.trim()}` : "", pan?.trim() ? `PAN ${pan.trim()}` : ""]
    .filter(Boolean)
    .join(" · ");
  return (
    <View style={styles.gstPlan}>
      <Text style={styles.kickerFlat}>GST</Text>
      <View style={styles.gstChoices}>
        {choices.map((choice) => {
          const on = selected === choice.id;
          return (
            <Pressable
              key={choice.id}
              style={[styles.gstChoice, on && { backgroundColor: accent, borderColor: accent }]}
              onPress={() => {
                onRate(choice.id);
                if (choice.id === "0") onReverseCharge(false);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.choiceName, on && { color: Theme.buttonDarkText }]}>{choice.label}</Text>
            </Pressable>
          );
        })}
        <Pressable
          style={[styles.gstChoice, reverseCharge && { backgroundColor: accent, borderColor: accent }]}
          onPress={() => {
            if (reverseCharge) {
              onReverseCharge(false);
              return;
            }
            if (!gstOn) onRate("5");
            onReverseCharge(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Reverse charge"
          accessibilityState={{ selected: reverseCharge }}
        >
          <Text style={[styles.choiceName, reverseCharge && { color: Theme.buttonDarkText }]}>RCM</Text>
        </Pressable>
      </View>
      {reverseCharge ? (
        <Text style={styles.gstNote}>
          {identity
            ? `Client pays ${selected}% GST to the government on ${identity}.`
            : `Client pays ${selected}% GST to the government. Add GSTIN and PAN under Organization.`}
        </Text>
      ) : gstOn && !gstin?.trim() ? (
        <Text style={styles.gstNote}>
          {`The organization has no GSTIN. Add it before issuing a ${selected}% tax invoice.`}
        </Text>
      ) : !gstOn ? (
        <Text style={styles.gstNote}>No GST rate is selected, so this invoice is issued without tax.</Text>
      ) : null}
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  editable = true,
  autoCapitalize = "sentences",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  editable?: boolean;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
}) {
  return (
    <View>
      <Text style={styles.settingsLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        editable={editable}
        multiline={multiline}
        autoCapitalize={autoCapitalize}
        placeholder={placeholder ?? label}
        placeholderTextColor={Theme.textMuted}
        style={[
          styles.templateName,
          multiline && styles.fieldMultiline,
          !editable && styles.fieldLocked,
        ]}
        accessibilityLabel={label}
      />
    </View>
  );
}

function dueHint(term: string): string {
  const days = parsePaymentTermDays(term);
  if (days == null) return "Pick a preset, or Custom for any day count.";
  if (days === 0) return "Payable when the invoice is received.";
  return `Payable ${days} days after the invoice date.`;
}

function maskedAccount(account: string): string {
  const digits = account.replace(/\s+/g, "");
  if (digits.length <= 4) return digits;
  return `···· ${digits.slice(-4)}`;
}

function PartyField({
  label,
  value,
  editable,
  onChange,
}: {
  label: string;
  value: string;
  editable: boolean;
  onChange: (value: string) => void;
}) {
  if (!editable) {
    return (
      <Text style={styles.partyCell} numberOfLines={3}>
        {value.trim() ? value : "—"}
      </Text>
    );
  }
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={label}
      placeholderTextColor={Theme.textMuted}
      multiline
      style={styles.partyInput}
      accessibilityLabel={label}
    />
  );
}

function PrintedNote({
  label,
  value,
  onPress,
  placeholder,
}: {
  label: string;
  value: string;
  onPress?: () => void;
  placeholder?: string;
}) {
  const text = value.trim();
  if (!text && !onPress) return null;
  const body = (
    <View style={styles.printBlock}>
      <Text style={styles.kickerFlat}>{label}</Text>
      <Text style={[styles.muted, !text && styles.printPlaceholder]}>
        {text || placeholder || ""}
      </Text>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${label}`}
    >
      {body}
    </Pressable>
  );
}

function InvoiceNumberField({
  value,
  suggestedNext,
  onChange,
  onDark = false,
  inkOnAccent,
}: {
  value: string;
  suggestedNext?: string;
  onChange?: (next: string) => void;
  onDark?: boolean;
  inkOnAccent?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [editing, value]);

  if (!onChange) {
    return (
      <Text style={[styles.docNumber, onDark && inkOnAccent ? { color: inkOnAccent } : null]}>
        # {value || "Draft"}
      </Text>
    );
  }

  const commit = () => {
    const trimmed = draft.trim();
    setEditing(false);
    if (trimmed && trimmed !== value) {
      onChange(trimmed);
    } else {
      setDraft(value);
    }
  };

  if (editing) {
    return (
      <View style={styles.numberEditWrap}>
        <View style={styles.numberEditRow}>
          <Text style={[styles.docNumber, onDark && inkOnAccent ? { color: inkOnAccent } : null]}>#</Text>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onBlur={commit}
            onSubmitEditing={commit}
            autoFocus
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="done"
            style={styles.numberInput}
            accessibilityLabel="Invoice number"
            placeholder={suggestedNext || "INV/2026-27/00001"}
            placeholderTextColor={Theme.textMuted}
          />
        </View>
        {suggestedNext ? (
          <Text style={[styles.numberHint, onDark && inkOnAccent ? { color: inkOnAccent } : null]}>
            Next: {suggestedNext}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => {
        const isPlaceholder = !value || /^draft$/i.test(value);
        setDraft(isPlaceholder ? (suggestedNext ?? "") : value);
        setEditing(true);
      }}
      style={styles.numberPressable}
      accessibilityRole="button"
      accessibilityLabel="Edit invoice number"
      hitSlop={6}
    >
      <Text style={[styles.docNumber, onDark && inkOnAccent ? { color: inkOnAccent } : null]}>
        # {value || "Draft"}
      </Text>
      <FontAwesome
        name="pencil"
        size={10}
        color={onDark && inkOnAccent ? inkOnAccent : Theme.textMuted}
      />
    </Pressable>
  );
}

const ISO_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isoDayFromDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Invoice date on the paper. Tapping it opens a date picker (same pattern as
 * the left-pane date field). Read-only / issued paper keeps the plain row.
 */
function InvoiceDateMeta({
  value,
  isoValue,
  onChange,
}: {
  value: string;
  isoValue: string | null;
  onChange?: (isoDate: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!onChange) return <Meta label="Invoice date" value={value} />;
  const iso = isoValue && ISO_DAY_PATTERN.test(isoValue) ? isoValue : isoDayFromDate(new Date());
  const pickerDate = new Date(`${iso}T00:00:00`);
  const close = () => setOpen(false);
  const pick = (next: string) => {
    if (ISO_DAY_PATTERN.test(next)) onChange(next);
  };
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Edit invoice date"
      >
        <Meta label="Invoice date" value={value} />
      </Pressable>

      {Platform.OS === "web" ? (
        <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
          <View style={styles.dateBackdrop}>
            <Pressable style={StyleSheet.absoluteFillObject} onPress={close} accessibilityLabel="Close date picker" />
            <View style={styles.datePopover}>
              <Text style={styles.dateTitle}>Invoice date</Text>
              <Calendar
                current={iso}
                onDayPress={(day: { dateString: string }) => {
                  pick(day.dateString);
                  close();
                }}
                markedDates={{
                  [iso]: {
                    selected: true,
                    selectedColor: Theme.primary,
                    selectedTextColor: Theme.textOnPrimary,
                  },
                }}
                theme={{
                  backgroundColor: Theme.cardWhite,
                  calendarBackground: Theme.cardWhite,
                  textSectionTitleColor: Theme.textMuted,
                  monthTextColor: Theme.textPrimaryDark,
                  dayTextColor: Theme.textPrimaryDark,
                  todayTextColor: Theme.primary,
                  arrowColor: Theme.primary,
                  selectedDayBackgroundColor: Theme.primary,
                  selectedDayTextColor: Theme.textOnPrimary,
                }}
              />
            </View>
          </View>
        </Modal>
      ) : null}

      {open && Platform.OS === "android" ? (
        <DateTimePicker
          value={pickerDate}
          mode="date"
          display="default"
          onChange={(event, date) => {
            setOpen(false);
            if (event.type === "set" && date) pick(isoDayFromDate(date));
          }}
        />
      ) : null}

      {Platform.OS === "ios" ? (
        <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
          <Pressable style={styles.dateSheetBackdrop} onPress={close}>
            <View style={styles.dateSheet}>
              <View style={styles.dateSheetHeader}>
                <Text style={styles.dateTitle}>Invoice date</Text>
                <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Done">
                  <Text style={styles.dateDone}>Done</Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={pickerDate}
                mode="date"
                display="spinner"
                onChange={(_, date) => {
                  if (date) pick(isoDayFromDate(date));
                }}
              />
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metaRow}>
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={styles.metaValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: Theme.analyticsCanvas,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "nowrap",
    flexShrink: 0,
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
  },
  toolbarTitle: { fontSize: 11, fontWeight: "500", color: Theme.textSecondary, flexShrink: 1, maxWidth: 120 },
  pageChip: {
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    backgroundColor: Theme.cardWhite,
    alignItems: "center",
    justifyContent: "center",
  },
  pageChipText: { fontSize: 11, fontWeight: "500", color: Theme.textPrimaryDark },
  toolbarName: {
    flex: 1,
    minWidth: 120,
    minHeight: 32,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: "400",
    color: Theme.textPrimaryDark,
    backgroundColor: Theme.cardWhite,
  },
  saveTemplateBtn: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  settingsBtn: {
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    backgroundColor: Theme.cardWhite,
    alignItems: "center",
    justifyContent: "center",
  },
  settingsText: { fontSize: 11, fontWeight: "500", color: Theme.textPrimaryDark },
  zoomGroup: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Theme.cardWhite,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    borderRadius: 10,
    overflow: "hidden",
    height: 36,
  },
  zoomBtn: {
    width: 30,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomBtnDisabled: { opacity: 0.35 },
  zoomBtnText: {
    fontSize: 16,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    lineHeight: 18,
  },
  zoomPctBtn: {
    paddingHorizontal: 6,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  zoomPctText: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.textSecondary,
    minWidth: 34,
    textAlign: "center",
  },
  settingsIcon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  settingsUnderBack: {
    marginLeft: 12,
    marginTop: 2,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
  },
  settingsInRow: {
    marginLeft: 0,
    marginTop: 0,
    flexShrink: 0,
  },
  detailBackdrop: {
    flex: 1,
    backgroundColor: Theme.overlayBackdrop,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  detailDialog: {
    width: "100%",
    maxWidth: 520,
    maxHeight: "88%",
    backgroundColor: Theme.cardWhite,
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  detailDialogHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  detailDialogScroll: {
    flexGrow: 0,
  },
  detailDialogBody: {
    gap: 10,
    paddingBottom: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "transparent",
    alignItems: "flex-start",
    justifyContent: "center",
    paddingVertical: 16,
    paddingLeft: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 440,
    maxHeight: "92%",
    backgroundColor: Theme.cardWhite,
    borderRadius: 12,
    overflow: "hidden",
    ...Platform.select({
      web: { boxShadow: "0 16px 40px rgba(15, 23, 42, 0.18)" },
      default: { elevation: 8 },
    }),
  },
  modalHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  modalTitle: { fontSize: 16, fontWeight: "500", color: Theme.textPrimaryDark },
  clearText: { fontSize: 13, fontWeight: "500", color: Theme.primary },
  modalTabs: {
    flexDirection: "row",
    gap: 16,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.border,
  },
  modalTab: { minHeight: 36, justifyContent: "center" },
  modalTabLabel: { fontSize: 13, fontWeight: "400", color: Theme.textMuted },
  modalTabLabelOn: { fontWeight: "500", color: Theme.textPrimaryDark },
  modalTabLine: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2 },
  modalScroll: { flex: 1, minHeight: 0 },
  modalFoot: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.border,
  },
  logoRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logoPreview: {
    width: 48,
    height: 48,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  logoMark: { fontSize: 18, fontWeight: "500", color: Theme.buttonDarkText },
  settings: {
    marginHorizontal: 12,
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: Theme.cardWhite,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    gap: 8,
  },
  settingsLabel: { fontSize: 11, fontWeight: "400", color: Theme.textMuted },
  libraryHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  libraryHeadStack: { flexDirection: "column", alignItems: "flex-start", gap: 2 },
  libraryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  libraryGridStack: { flexDirection: "column" },
  templateCardFull: { width: "100%" },
  templateCard: {
    width: 168,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 10,
    padding: 8,
    gap: 4,
    backgroundColor: Theme.cardWhite,
  },
  templateSwatch: {
    height: 56,
    borderRadius: 6,
    padding: 8,
    justifyContent: "flex-end",
    gap: 4,
  },
  templateLine: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.85)", width: "80%" },
  templateLineShort: { width: "48%" },
  templateCardActions: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  section: { gap: 8, paddingTop: 4 },
  orgCard: {
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 12,
    padding: 12,
    backgroundColor: Theme.surface,
  },
  orgFacts: { gap: 4 },
  orgFact: { fontSize: 12, fontWeight: "500", color: Theme.textPrimaryDark },
  orgStrip: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: Theme.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
  },
  planCardFit: { flexBasis: "47%", minWidth: 0 },
  planCard: {
    flexGrow: 1,
    flexBasis: 140,
    minWidth: 140,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    padding: 10,
    gap: 4,
    backgroundColor: Theme.cardWhite,
  },
  sketch: { marginTop: 8, gap: 5 },
  sketchLine: { height: 6, borderRadius: 3 },
  sectionTitle: { fontSize: 13, fontWeight: "500", color: Theme.textPrimaryDark, marginTop: 4 },
  formGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  formCell: { flexGrow: 1, flexBasis: "46%", minWidth: 140 },
  shareRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: Theme.cardWhite,
  },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choiceFit: { flexBasis: "47%", minWidth: 0 },
  choice: {
    flexGrow: 1,
    flexBasis: 90,
    minWidth: 84,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    padding: 8,
    backgroundColor: Theme.cardWhite,
  },
  choiceName: { fontSize: 12, fontWeight: "500", color: Theme.textPrimaryDark },
  choiceHint: { marginTop: 2, fontSize: 10, fontWeight: "400", color: Theme.textMuted },
  detailGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  detailCard: {
    flexGrow: 1,
    flexBasis: "47%",
    minWidth: 0,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: Theme.cardWhite,
  },
  detailCardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  readyPip: { width: 6, height: 6, borderRadius: 3 },
  detailStatus: { marginTop: 2, fontSize: 10, fontWeight: "400", color: Theme.textMuted },
  detailPanel: { gap: 8 },
  detailPreview: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    backgroundColor: Theme.surface,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  detailPreviewLabel: { fontSize: 10, fontWeight: "400", color: Theme.textMuted },
  payRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  payChip: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  signPreview: { alignItems: "flex-end" },
  sequenceSummary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    backgroundColor: Theme.surface,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  sequenceEdit: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  sequenceActions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  signRule: { width: 168, height: 1, borderRadius: 1, alignSelf: "flex-end", marginTop: 2, marginBottom: 4 },
  signSpace: { height: 28, alignSelf: "flex-end" },
  sequenceInput: {
    marginTop: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: "400",
    color: Theme.textPrimaryDark,
    backgroundColor: Theme.cardWhite,
  },
  swatchRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  swatchHit: { width: 52, alignItems: "center", gap: 4 },
  swatch: { width: 22, height: 22, borderRadius: 11 },
  swatchOn: { borderWidth: 2, borderColor: Theme.textPrimaryDark },
  logoBtn: { minHeight: 36, justifyContent: "center" },
  templateName: {
    minHeight: 36,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: "400",
    color: Theme.textPrimaryDark,
    backgroundColor: Theme.cardWhite,
  },
  fieldLocked: {
    color: Theme.textSecondary,
    backgroundColor: Theme.surface,
  },
  templateActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  templateBtn: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
  },
  templateBtnOn: { fontSize: 12, fontWeight: "500", color: Theme.buttonDarkText },
  templateBtnText: { fontSize: 12, fontWeight: "500", color: Theme.textPrimaryDark },
  templateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  templateCopy: { flex: 1, minWidth: 0 },
  templateMini: { minHeight: 32, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  widgets: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  widget: {
    flex: 1,
    minWidth: 0,
    backgroundColor: Theme.cardWhite,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  widgetLabel: { fontSize: 9, fontWeight: "400", color: Theme.textMuted },
  widgetValue: { marginTop: 1, fontSize: 11, fontWeight: "500", color: Theme.textPrimaryDark },
  work: { flex: 1, minHeight: 0 },
  workRow: { flexDirection: "row", alignItems: "stretch" },
  previewSide: {
    width: 380,
    flexShrink: 0,
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: Theme.cardWhite,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: Theme.border,
  },
  sideCol: {
    width: 320,
    flexShrink: 0,
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: Theme.cardWhite,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: Theme.border,
  },
  sideContent: { padding: 16, gap: 12, paddingBottom: 28 },
  scroll: { flex: 1, minWidth: 0 },
  printBlock: { marginHorizontal: 16, marginTop: 12 },
  signOff: { marginTop: 28, marginHorizontal: 16, marginBottom: 20, alignItems: "flex-end", gap: 2 },
  signImage: { width: 168, height: 56, alignSelf: "flex-end" },
  signName: { marginTop: 2, fontSize: 13, fontWeight: "500", color: Theme.textPrimaryDark },
  content: { padding: 16, paddingBottom: 28, alignItems: "center", gap: 20 },
  contentCompact: { paddingVertical: 8, paddingHorizontal: 8, gap: 12 },
  contentBesideSettings: {
    alignItems: "flex-end",
    paddingLeft: 72,
    paddingRight: 20,
  },
  sheet: {
    width: "100%",
    maxWidth: 794,
    alignSelf: "center",
    backgroundColor: Theme.cardWhite,
    borderRadius: 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    overflow: "hidden",
  },
  pageSheet: {
    width: A4_PAGE_WIDTH,
    maxWidth: A4_PAGE_WIDTH,
    height: A4_PAGE_HEIGHT,
    flexDirection: "column",
  },
  pageBody: { flexGrow: 1, flexShrink: 1, minHeight: 0, overflow: "hidden", justifyContent: "flex-start" },
  pageFoot: {
    marginTop: "auto",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.border,
    textAlign: "right",
    fontSize: 10,
    fontWeight: "500",
    color: Theme.textMuted,
  },
  continued: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    gap: 12,
  },
  continuedRow: { flexDirection: "row", alignItems: "flex-start", gap: 16 },
  continuedParty: { flex: 1.15, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  continuedMeta: { flex: 0.85, minWidth: 0, maxWidth: "46%", alignItems: "flex-end", gap: 2 },
  band: { flexDirection: "row", gap: 12, alignItems: "flex-start", padding: 16 },
  sheetHead: { flexDirection: "row", gap: 16, alignItems: "flex-start", padding: 16, paddingBottom: 0 },
  identity: { paddingHorizontal: 20, paddingTop: 20, gap: 16 },
  identityRow: { flexDirection: "row", alignItems: "flex-start", gap: 16 },
  identityLeft: { flex: 1.15, minWidth: 0 },
  identityRight: { flex: 0.85, minWidth: 0, maxWidth: "46%", alignItems: "stretch", gap: 4 },
  identityRule: { height: StyleSheet.hairlineWidth, backgroundColor: Theme.border },
  issuer: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-start", gap: 12 },
  issuerCopy: { flex: 1, minWidth: 0, gap: 2 },
  logo: { width: 48, height: 48, borderRadius: 6, backgroundColor: Theme.surface },
  mark: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  markText: { fontSize: 18, fontWeight: "500" },
  issuerName: { fontSize: 14, fontWeight: "500", color: Theme.textPrimaryDark },
  issuerDetail: { fontSize: 12, lineHeight: 17, fontWeight: "400", color: Theme.textSecondary },
  headMeta: { alignItems: "flex-end", maxWidth: "46%" },
  docTitle: { fontSize: 18, fontWeight: "500", letterSpacing: 0.4, textAlign: "right" },
  docTitleStudio: { fontSize: 22 },
  docNumber: { fontSize: 12, fontWeight: "400", color: Theme.textMuted },
  numberPressable: { flexDirection: "row", alignItems: "center", gap: 5 },
  numberEditWrap: { alignItems: "flex-end", gap: 2 },
  numberEditRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  numberInput: {
    minWidth: 162,
    height: 26,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    color: Theme.textPrimaryDark,
    fontSize: 12,
    fontWeight: "600",
  },
  numberHint: { fontSize: 10, fontWeight: "500", color: Theme.textMuted },
  extraItemsWrap: { marginTop: 10, marginHorizontal: 16, gap: 6 },
  extraItemRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  extraItemInput: {
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    color: Theme.textPrimaryDark,
    fontSize: 12,
  },
  extraItemDesc: { flex: 1, minWidth: 0 },
  extraItemQty: { width: 58, textAlign: "right" },
  qtyInput: {
    width: "100%",
    maxWidth: 44,
    minWidth: 0,
    alignSelf: "flex-end",
    height: 26,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    color: Theme.textPrimaryDark,
    fontSize: 12,
    fontWeight: "500",
    textAlign: "right",
  },
  descInput: {
    width: "100%",
    minWidth: 0,
    minHeight: 26,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    color: Theme.textPrimaryDark,
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 17,
  },
  extraItemAmt: { width: 96, textAlign: "right" },
  extraItemRemove: {
    width: 26,
    height: 26,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  addLineBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: Theme.borderLight,
    backgroundColor: Theme.surface,
  },
  addLineBtnText: { fontSize: 12, fontWeight: "600" },
  partiesCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 16,
    marginHorizontal: 20,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Theme.borderLight,
  },
  partiesCol: { flex: 1, minWidth: 0, gap: 2 },
  partiesDivider: { width: 1, alignSelf: "stretch", backgroundColor: Theme.borderLight },
  inlineTermsWrap: { marginTop: 14, gap: 4 },
  inlineTermsInput: {
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
    color: Theme.textPrimaryDark,
    fontSize: 12,
    lineHeight: 18,
    textAlignVertical: "top",
  },
  numberConflictBanner: {
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Theme.error,
    backgroundColor: Theme.cardWhite,
    alignItems: "flex-end",
    gap: 6,
    maxWidth: 280,
  },
  numberConflictText: { fontSize: 11, fontWeight: "600", color: Theme.error, textAlign: "right" },
  numberConflictBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: Theme.primary,
  },
  numberConflictBtnText: { fontSize: 11, fontWeight: "700", color: Theme.textOnPrimary },
  numberRow: { marginTop: 2, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 },
  balanceLabel: { marginTop: 10, fontSize: 11, fontWeight: "400", color: Theme.textMuted, textAlign: "right" },
  balanceValue: { fontSize: 18, fontWeight: "500", textAlign: "right" },
  split: { marginTop: 16, paddingHorizontal: 20, flexDirection: "row", gap: 24 },
  splitStack: { flexDirection: "column" },
  billCol: { flex: 1, minWidth: 0 },
  metaCol: { flex: 0.85, minWidth: 0, maxWidth: "46%", gap: 4 },
  partyLabel: { fontSize: 11, fontWeight: "400", color: Theme.textMuted, marginBottom: 4 },
  kicker: { marginTop: 14, marginHorizontal: 16, marginBottom: 4, fontSize: 11, fontWeight: "400", color: Theme.textMuted },
  kickerFlat: { fontSize: 11, fontWeight: "400", color: Theme.textMuted, marginBottom: 4 },
  clickBlock: {
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 10,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    backgroundColor: Theme.surface,
  },
  fieldMultiline: { minHeight: 72, textAlignVertical: "top" },
  billName: { fontSize: 15, fontWeight: "500", color: Theme.textPrimaryDark, marginBottom: 2 },
  billNameInput: {
    fontSize: 15,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    paddingHorizontal: 0,
    paddingVertical: 1,
    marginBottom: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  billDetailInput: {
    fontSize: 12,
    color: Theme.textSecondary,
    lineHeight: 17,
    paddingHorizontal: 0,
    paddingVertical: 1,
    minHeight: 20,
    textAlignVertical: "top",
  },
  muted: { fontSize: 12, fontWeight: "400", color: Theme.textSecondary, lineHeight: 16 },
  printPlaceholder: { color: Theme.textMuted, fontStyle: "italic" },
  metaRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 20 },
  dateBackdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16, backgroundColor: Theme.overlayBackdrop },
  datePopover: { width: 340, maxWidth: "92%", backgroundColor: Theme.cardWhite, borderRadius: 12, padding: 12 },
  dateTitle: { fontSize: 13, fontWeight: "700", color: Theme.textPrimaryDark, marginBottom: 8 },
  dateSheetBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: Theme.overlayBackdrop },
  dateSheet: { backgroundColor: Theme.cardWhite, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: 24 },
  dateSheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12 },
  dateDone: { fontSize: 15, fontWeight: "700", color: Theme.primary },
  metaLabel: { fontSize: 12, fontWeight: "400", color: Theme.textMuted },
  metaValue: { flex: 1, textAlign: "right", fontSize: 12, fontWeight: "500", color: Theme.textPrimaryDark },
  chips: { marginTop: 12, paddingHorizontal: 16, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    minHeight: 28,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
  },
  chipText: { fontSize: 11, fontWeight: "400", color: Theme.textSecondary },
  customDaysRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 28,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    backgroundColor: Theme.cardWhite,
  },
  customDaysLabel: {
    fontSize: 11,
    fontWeight: "400",
    color: Theme.textMuted,
  },
  customDaysInput: {
    minWidth: 40,
    minHeight: 24,
    paddingVertical: 0,
    paddingHorizontal: 4,
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
  },
  rcmRow: {
    marginTop: 8,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  rcmChip: {
    minHeight: 24,
    paddingHorizontal: 8,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
  },
  rcmChipText: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 0.3,
    color: Theme.textSecondary,
    textTransform: "uppercase",
  },
  rcmHint: {
    fontSize: 10,
    fontWeight: "400",
    color: Theme.textMuted,
  },
  rcmBadge: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.6,
    color: Theme.textSecondary,
    textTransform: "uppercase",
  },
  tableHead: {
    marginTop: 16,
    marginHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 2,
  },
  tableHeadPlain: {
    backgroundColor: Theme.cardWhite,
    borderBottomWidth: 1,
    borderRadius: 0,
  },
  tableRow: {
    marginHorizontal: 16,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  th: { fontSize: 11, fontWeight: "500", color: Theme.buttonDarkText },
  thRight: { textAlign: "right", alignSelf: "stretch" },
  thInk: { color: Theme.textMuted },
  td: { fontSize: 12, lineHeight: 16, fontWeight: "400", color: Theme.textPrimaryDark },
  tdRight: { width: "100%", textAlign: "right", fontVariant: ["tabular-nums"] },
  detail: { marginTop: 2, fontSize: 11, lineHeight: 14, fontWeight: "400", color: Theme.textMuted },
  colNum: { width: 24 },
  colDesc: { flex: 1.15, minWidth: 0 },
  colParty: { flex: 0.85, minWidth: 72, maxWidth: 118 },
  colQty: { width: 40, alignItems: "flex-end" },
  colRate: { width: 76, alignItems: "flex-end" },
  colAmt: { width: 88, alignItems: "flex-end" },
  partyCell: {
    fontSize: 11,
    fontWeight: "400",
    lineHeight: 14,
    color: Theme.textPrimaryDark,
  },
  partyInput: {
    minHeight: 32,
    maxHeight: 56,
    margin: 0,
    paddingVertical: 2,
    paddingHorizontal: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 4,
    fontSize: 11,
    fontWeight: "400",
    lineHeight: 14,
    color: Theme.textPrimaryDark,
    backgroundColor: Theme.cardWhite,
  },
  colAction: { width: 64, alignItems: "flex-end", justifyContent: "center" },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusText: { fontSize: 11, fontWeight: "500", color: Theme.buttonDarkText },
  actionText: { fontSize: 11, fontWeight: "500" },
  empty: { paddingVertical: 18, paddingHorizontal: 24, fontSize: 12, fontWeight: "400", color: Theme.textSecondary },
  totalsWrap: { marginTop: 14, marginLeft: "auto", marginRight: 16, width: 230, maxWidth: "100%", gap: 6 },
  totalsWrapContinued: { marginTop: 8 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  notice: { fontSize: 11, fontWeight: "400", color: Theme.textSecondary, lineHeight: 15 },
  balanceBar: {
    marginTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    backgroundColor: Theme.surface,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  balanceBarLabel: { fontSize: 12, fontWeight: "500", color: Theme.textSecondary },
  balanceBarValue: { fontSize: 13, fontWeight: "500" },
  notes: {
    minHeight: 64,
    marginHorizontal: 16,
    marginBottom: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 4,
    padding: 10,
    fontSize: 12,
    fontWeight: "400",
    color: Theme.textPrimaryDark,
    backgroundColor: Theme.cardWhite,
    textAlignVertical: "top",
  },
  gstPlan: { marginHorizontal: 16, marginBottom: 14, gap: 8 },
  gstChoices: { flexDirection: "row", alignItems: "center", gap: 8 },
  gstChoice: {
    flex: 1,
    minHeight: 36,
    minWidth: 0,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
  },
  gstNote: { fontSize: 12, lineHeight: 16, fontWeight: "400", color: Theme.textSecondary },
  gstRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  box: {
    width: 16,
    height: 16,
    borderRadius: 3,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  tick: { color: Theme.buttonDarkText, fontSize: 10 },
  footerEnd: { marginLeft: "auto" },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    flexShrink: 0,
    gap: 8,
    padding: 12,
    marginTop: "auto",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
  },
  actionBtn: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
  },
  actionPrimary: { borderWidth: 0 },
  secondary: {
    flex: 1,
    minHeight: 36,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
  },
  secondaryText: { fontSize: 12, fontWeight: "500", color: Theme.textPrimaryDark },
  primary: { flex: 1, minHeight: 36, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  primaryText: { fontSize: 12, fontWeight: "500", color: Theme.buttonDarkText },
  off: { opacity: 0.45 },
});
