import Theme from "@/constants/Theme";
import type { InvoiceLineSnapshot } from "@/features/invoicing/services/invoiceDocumentSnapshot.service";
import {
  buildManualInvoiceLines,
  emptyManualInvoiceLine,
  type ManualInvoiceLineDraft,
} from "@/features/invoicing/utils/manualInvoice.util";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useEffect, useState } from "react";
import { Calendar } from "react-native-calendars";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

export function FinanceManualInvoicePanel({
  clientName,
  invoiceDate,
  dueDate,
  poReference,
  paymentTerms,
  placeOfSupply,
  lines,
  onBack,
  onInvoiceDate,
  onDueDate,
  onPoReference,
  onPaymentTerms,
  onLines,
  onLinesBuilt,
  rcmInvoice = false,
  onRcmInvoice,
}: {
  clientName: string;
  invoiceDate: string;
  dueDate: string;
  poReference: string;
  paymentTerms: string;
  placeOfSupply: string;
  lines: ManualInvoiceLineDraft[];
  onBack?: () => void;
  onInvoiceDate: (v: string) => void;
  onDueDate: (v: string) => void;
  onPoReference: (v: string) => void;
  onPaymentTerms: (v: string) => void;
  onLines: (next: ManualInvoiceLineDraft[]) => void;
  onLinesBuilt: (lines: InvoiceLineSnapshot[]) => void;
  /** Reverse-charge (RCM) invoice — prints notes + RCM INVOICE on the paper. */
  rcmInvoice?: boolean;
  onRcmInvoice?: (value: boolean) => void;
}) {
  useEffect(() => {
    onLinesBuilt(buildManualInvoiceLines(lines));
  }, [lines, onLinesBuilt]);

  const patch = (id: string, part: Partial<ManualInvoiceLineDraft>) => {
    onLines(lines.map((row) => (row.id === id ? { ...row, ...part } : row)));
  };

  const subtotal = lines.reduce((sum, line) => sum + lineAmount(line), 0);

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        {onBack ? (
          <Pressable
            style={styles.back}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back to trips"
            hitSlop={8}
          >
            <Text style={styles.backText}>← Trips</Text>
          </Pressable>
        ) : (
          <View />
        )}
        <Text style={styles.topTitle}>Manual invoice</Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.sheet}>
          <Text style={styles.kicker}>Bill to</Text>
          <Text style={styles.client}>{clientName}</Text>
          <Text style={styles.hint}>
            Name, GSTIN, and billing address come from the client record.
          </Text>

          <View style={styles.grid}>
            <View style={styles.gridCell}>
              <DateField label="Invoice date" value={invoiceDate} onChange={onInvoiceDate} />
            </View>
            <View style={styles.gridCell}>
              <DateField label="Due date" value={dueDate} onChange={onDueDate} />
            </View>
            <View style={styles.gridCell}>
              <Field label="PO / Reference" value={poReference} onChange={onPoReference} placeholder="PO / Reference" />
            </View>
            <View style={styles.gridCell}>
              <Field label="Payment terms" value={paymentTerms} onChange={onPaymentTerms} />
            </View>
          </View>

          <View style={styles.supply}>
            <Text style={styles.supplyLabel}>Place of supply</Text>
            <Text style={styles.supplyValue}>{placeOfSupply || "Not set"}</Text>
          </View>

          {onRcmInvoice ? (
            <View style={styles.rcmBlock}>
              <Pressable
                style={[styles.rcmToggle, rcmInvoice && styles.rcmToggleOn]}
                onPress={() => onRcmInvoice(!rcmInvoice)}
                accessibilityRole="button"
                accessibilityLabel="RCM invoice"
                accessibilityState={{ selected: rcmInvoice }}
              >
                <View style={[styles.rcmDot, rcmInvoice && styles.rcmDotOn]} />
                <Text style={[styles.rcmToggleText, rcmInvoice && styles.rcmToggleTextOn]}>
                  RCM invoice
                </Text>
              </Pressable>
              <Text style={styles.rcmCaption}>
                {rcmInvoice
                  ? "Prints reverse-charge note + RCM INVOICE on the tax invoice"
                  : "Mark when GST is payable by the recipient"}
              </Text>
            </View>
          ) : null}

          <View style={styles.sectionRow}>
            <Text style={styles.section}>Line items</Text>
            <Text style={styles.sectionMeta}>{lines.length}</Text>
          </View>

          {lines.map((line, index) => {
            const amount = lineAmount(line);
            return (
              <View key={line.id} style={styles.card}>
                <View style={styles.cardHead}>
                  <Text style={styles.lineNo}>Line {index + 1}</Text>
                  <Text style={styles.lineAmount}>{formatInr(amount)}</Text>
                </View>
                <Field label="Description" value={line.description} onChange={(description) => patch(line.id, { description })} placeholder="What was supplied" />
                <View style={styles.row}>
                  <View style={styles.flex}>
                    <Field label="SKU" value={line.sku} onChange={(sku) => patch(line.id, { sku })} placeholder="SKU" />
                  </View>
                  <View style={styles.flex}>
                    <View style={styles.field}>
                      <View style={styles.codeLabelRow}>
                        <Text style={styles.label}>Code</Text>
                        <View style={styles.codeTypeToggle}>
                          {(["HSN", "SAC"] as const).map((kind) => {
                            const active =
                              (line.codeType ?? (line.hsnSac.startsWith("99") ? "SAC" : "HSN")) === kind;
                            return (
                              <Pressable
                                key={kind}
                                style={[styles.codeTypePill, active && styles.codeTypePillOn]}
                                onPress={() => patch(line.id, { codeType: kind })}
                                accessibilityRole="button"
                                accessibilityState={{ selected: active }}
                                accessibilityLabel={`Use ${kind} code`}
                              >
                                <Text style={[styles.codeTypeText, active && styles.codeTypeTextOn]}>
                                  {kind}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                      <TextInput
                        style={styles.input}
                        value={line.hsnSac}
                        onChangeText={(raw) => {
                          const upper = raw.toUpperCase();
                          const nextCodeType = upper.includes("SAC")
                            ? "SAC"
                            : upper.includes("HSN")
                              ? "HSN"
                              : line.codeType;
                          const digits = raw.replace(/\D/g, "").slice(0, 8);
                          patch(line.id, {
                            hsnSac: digits,
                            ...(nextCodeType ? { codeType: nextCodeType } : {}),
                          });
                        }}
                        placeholder={
                          (line.codeType ?? (line.hsnSac.startsWith("99") ? "SAC" : "HSN")) === "SAC"
                            ? "e.g. 996511"
                            : "e.g. 8471"
                        }
                        placeholderTextColor={Theme.textMuted}
                        keyboardType="default"
                        accessibilityLabel="HSN or SAC code"
                      />
                      {line.hsnSac.length > 0 &&
                      (line.hsnSac.length < 4 || line.hsnSac.length > 8) ? (
                        <Text style={styles.fieldHint}>Enter 4–8 digits</Text>
                      ) : null}
                    </View>
                  </View>
                </View>
                <View style={styles.row}>
                  <View style={styles.flex}>
                    <Field label="Qty" value={line.qty} onChange={(qty) => patch(line.id, { qty })} keyboard="decimal-pad" />
                  </View>
                  <View style={styles.flex}>
                    <Field label="Rate" value={line.rate} onChange={(rate) => patch(line.id, { rate })} keyboard="decimal-pad" placeholder="0.00" />
                  </View>
                </View>
                <View style={styles.row}>
                  <View style={styles.flex}>
                    <Field
                      label="Discount"
                      value={line.discount}
                      onChange={(discount) => patch(line.id, { discount })}
                      keyboard="decimal-pad"
                    />
                  </View>
                  <View style={styles.flex}>
                    <Field
                      label="Tax rate %"
                      value={line.taxRate}
                      onChange={(taxRate) => patch(line.id, { taxRate })}
                      keyboard="decimal-pad"
                    />
                  </View>
                </View>
                {lines.length > 1 ? (
                  <Pressable
                    style={styles.removeBtn}
                    onPress={() => onLines(lines.filter((row) => row.id !== line.id))}
                    accessibilityRole="button"
                    accessibilityLabel="Remove line"
                  >
                    <Text style={styles.remove}>Remove line</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}

          <Pressable
            style={styles.add}
            onPress={() => onLines([...lines, emptyManualInvoiceLine()])}
            accessibilityRole="button"
            accessibilityLabel="Add line"
          >
            <Text style={styles.addText}>+ Add line</Text>
          </Pressable>

          <View style={styles.totalBar}>
            <Text style={styles.totalLabel}>Subtotal</Text>
            <Text style={styles.totalValue}>{formatInr(subtotal)}</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function lineAmount(line: ManualInvoiceLineDraft): number {
  const qty = Number(line.qty);
  const rate = Number(line.rate);
  const discount = Number(line.discount || 0);
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate < 0) return 0;
  return Math.max(0, qty * rate - (Number.isFinite(discount) ? discount : 0));
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function Field({
  label,
  value,
  onChange,
  keyboard,
  placeholder,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  keyboard?: "number-pad" | "decimal-pad";
  placeholder?: string;
  hint?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder ?? label}
        placeholderTextColor={Theme.textMuted}
        keyboardType={keyboard}
        accessibilityLabel={label}
      />
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function formatDateDisplay(iso: string): string {
  if (!isIsoDate(iso)) return iso || "YYYY-MM-DD";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function dateFromIso(iso: string): Date {
  if (!isIsoDate(iso)) return new Date();
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
}

function isoFromDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const iso = isIsoDate(value) ? value : "";
  const close = () => setOpen(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        style={styles.dateInput}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, open date picker`}
      >
        <Text style={[styles.dateInputText, !iso && styles.dateInputPlaceholder]} numberOfLines={1}>
          {formatDateDisplay(iso)}
        </Text>
        <FontAwesome name="calendar" size={12} color={Theme.textMuted} />
      </Pressable>

      {Platform.OS === "web" ? (
        <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
          <View style={styles.datePickerBackdrop}>
            <Pressable style={StyleSheet.absoluteFillObject} onPress={close} accessibilityLabel="Close date picker" />
            <View style={styles.datePickerPopover}>
              <Text style={styles.datePickerTitle}>{label}</Text>
              <Calendar
                current={iso || undefined}
                onDayPress={(day: { dateString: string }) => {
                  onChange(day.dateString);
                  close();
                }}
                markedDates={
                  iso
                    ? {
                        [iso]: {
                          selected: true,
                          selectedColor: Theme.primary,
                          selectedTextColor: Theme.textOnPrimary,
                        },
                      }
                    : undefined
                }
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
                  textDayFontWeight: "500",
                  textMonthFontWeight: "700",
                  textDayHeaderFontWeight: "600",
                }}
              />
            </View>
          </View>
        </Modal>
      ) : null}

      {open && Platform.OS === "android" ? (
        <DateTimePicker
          value={dateFromIso(iso)}
          mode="date"
          display="default"
          onChange={(event, date) => {
            setOpen(false);
            if (event.type === "set" && date) onChange(isoFromDate(date));
          }}
        />
      ) : null}

      {Platform.OS === "ios" ? (
        <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
          <Pressable style={styles.datePickerSheetBackdrop} onPress={close}>
            <View style={styles.datePickerSheet}>
              <View style={styles.datePickerSheetHeader}>
                <Text style={styles.datePickerTitle}>{label}</Text>
                <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Done">
                  <Text style={styles.datePickerDone}>Done</Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={dateFromIso(iso)}
                mode="date"
                display="spinner"
                onChange={(_, date) => {
                  if (date) onChange(isoFromDate(date));
                }}
              />
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Theme.screenBackground },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
    backgroundColor: Theme.cardWhite,
  },
  back: {
    minHeight: 44,
    justifyContent: "center",
    paddingRight: 8,
  },
  backText: { fontSize: 13, fontWeight: "500", color: Theme.primary },
  topTitle: { fontSize: 13, fontWeight: "500", color: Theme.textPrimaryDark },
  scroll: { flex: 1 },
  content: { padding: 12, paddingBottom: 28 },
  sheet: {
    backgroundColor: Theme.cardWhite,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    padding: 14,
  },
  kicker: { fontSize: 11, fontWeight: "400", color: Theme.textMuted },
  client: { marginTop: 2, fontSize: 18, fontWeight: "500", color: Theme.textPrimaryDark },
  hint: { marginTop: 4, fontSize: 12, fontWeight: "400", color: Theme.textSecondary, lineHeight: 16 },
  grid: { marginTop: 14, flexDirection: "row", flexWrap: "wrap", gap: 10 },
  gridCell: { flexGrow: 1, flexBasis: 180, minWidth: 140 },
  supply: {
    marginTop: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: Theme.surface,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  supplyLabel: { fontSize: 12, fontWeight: "400", color: Theme.textMuted },
  supplyValue: { fontSize: 12, fontWeight: "500", color: Theme.textPrimaryDark },
  rcmBlock: {
    marginTop: 10,
    gap: 4,
  },
  rcmToggle: {
    alignSelf: "flex-start",
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    backgroundColor: Theme.cardWhite,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  rcmToggleOn: {
    borderColor: Theme.primary,
    backgroundColor: Theme.surface,
  },
  rcmDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Theme.border,
  },
  rcmDotOn: {
    backgroundColor: Theme.primary,
  },
  rcmToggleText: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.2,
    color: Theme.textSecondary,
    textTransform: "uppercase",
  },
  rcmToggleTextOn: {
    color: Theme.primary,
  },
  rcmCaption: {
    fontSize: 11,
    fontWeight: "400",
    color: Theme.textMuted,
  },
  sectionRow: {
    marginTop: 16,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  section: { fontSize: 13, fontWeight: "500", color: Theme.primary },
  sectionMeta: { fontSize: 12, fontWeight: "400", color: Theme.textMuted },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    backgroundColor: Theme.surface,
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  lineNo: { fontSize: 12, fontWeight: "500", color: Theme.textPrimaryDark },
  lineAmount: { fontSize: 13, fontWeight: "500", color: Theme.primary },
  field: { marginBottom: 8 },
  label: { fontSize: 11, fontWeight: "400", color: Theme.textMuted, marginBottom: 4 },
  fieldHint: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: "400",
    color: Theme.warning ?? Theme.textMuted,
  },
  codeLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    marginBottom: 4,
  },
  codeTypeToggle: { flexDirection: "row", alignItems: "center", gap: 4 },
  codeTypePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    backgroundColor: Theme.cardWhite,
  },
  codeTypePillOn: {
    backgroundColor: Theme.primary,
    borderColor: Theme.primary,
  },
  codeTypeText: { fontSize: 10, fontWeight: "600", color: Theme.textMuted },
  codeTypeTextOn: { color: Theme.textOnPrimary },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    minHeight: 40,
    color: Theme.textPrimaryDark,
    fontSize: 13,
    fontWeight: "400",
    backgroundColor: Theme.cardWhite,
  },
  dateInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    minHeight: 40,
    backgroundColor: Theme.cardWhite,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  dateInputText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: "400",
    color: Theme.textPrimaryDark,
  },
  dateInputPlaceholder: { color: Theme.textMuted },
  datePickerBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  datePickerPopover: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: Theme.cardWhite,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
  },
  datePickerTitle: {
    fontSize: 13,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    marginBottom: 8,
  },
  datePickerSheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "flex-end",
  },
  datePickerSheet: {
    backgroundColor: Theme.cardWhite,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
  },
  datePickerSheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  datePickerDone: { fontSize: 14, fontWeight: "600", color: Theme.primary },
  row: { flexDirection: "row", gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  add: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
  },
  addText: { color: Theme.primary, fontWeight: "500", fontSize: 13 },
  removeBtn: { alignSelf: "flex-start", minHeight: 36, justifyContent: "center" },
  remove: { color: Theme.destructive, fontSize: 12, fontWeight: "500" },
  totalBar: {
    marginTop: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: Theme.surface,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  totalLabel: { fontSize: 12, fontWeight: "500", color: Theme.textSecondary },
  totalValue: { fontSize: 15, fontWeight: "500", color: Theme.primary },
});
