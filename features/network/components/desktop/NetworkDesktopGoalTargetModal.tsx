/**
 * Set a monthly target for a client (or one of its hub groups) over a month
 * range: pick From → To, enter one monthly amount, it applies to every month.
 */
import Theme from "@/constants/Theme";
import { NetworkDesktopGoalMonthStepper } from "@/features/network/components/desktop/NetworkDesktopGoalMonthStepper";
import { METRONIC } from "@/features/network/components/desktop/networkDesktopHub.styles";
import {
  monthKeysBetween,
  monthLabelFromKey,
  shiftMonthKey,
} from "@/features/network/services/networkGoalsStorage.service";
import { formatINRChip } from "@/lib/format";
import { X } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

export type GoalTargetModalSubject = {
  clientId: string;
  /** null = the client's own target (used when it has no group targets). */
  groupId: string | null;
  title: string;
  subtitle: string;
};

type Props = {
  subject: GoalTargetModalSubject | null;
  /** Month the screen is on; the range starts here. */
  anchorMonthKey: string;
  /** Current monthly target for a month (for the preview list). */
  currentTargetFor: (monthKey: string) => number;
  saving: boolean;
  onClose: () => void;
  /** amount null = clear targets in the range. */
  onSave: (monthKeys: string[], monthlyRevenue: number | null) => Promise<void>;
};

const PRESETS: Array<{ id: string; label: string; months: number }> = [
  { id: "1", label: "This month", months: 1 },
  { id: "3", label: "3 months", months: 3 },
  { id: "6", label: "6 months", months: 6 },
  { id: "12", label: "12 months", months: 12 },
];

function parseAmount(text: string): number | null {
  const n = Number(text.replace(/[,\s₹]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function NetworkDesktopGoalTargetModal({
  subject,
  anchorMonthKey,
  currentTargetFor,
  saving,
  onClose,
  onSave,
}: Props) {
  const [fromKey, setFromKey] = useState(anchorMonthKey);
  const [toKey, setToKey] = useState(anchorMonthKey);
  const [amountText, setAmountText] = useState("");

  useEffect(() => {
    if (!subject) return;
    setFromKey(anchorMonthKey);
    setToKey(anchorMonthKey);
    const current = currentTargetFor(anchorMonthKey);
    setAmountText(current > 0 ? String(current) : "");
    // Reset only when a new subject opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject?.clientId, subject?.groupId, anchorMonthKey]);

  const monthKeys = useMemo(() => monthKeysBetween(fromKey, toKey), [fromKey, toKey]);
  const amount = parseAmount(amountText);
  const total = amount != null ? amount * monthKeys.length : 0;
  const canSave = !saving && amount != null && amount > 0 && monthKeys.length > 0;

  return (
    <Modal visible={subject != null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.overlay} onPress={onClose}>
        <Pressable style={s.card} onPress={() => {}}>
          <View style={s.header}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title} numberOfLines={1}>
                {subject?.title ?? "Set target"}
              </Text>
              <Text style={s.sub} numberOfLines={2}>
                {subject?.subtitle}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close" style={s.close}>
              <X size={18} color={METRONIC.muted} />
            </Pressable>
          </View>

          <Text style={s.section}>Period</Text>
          <View style={s.presetRow}>
            {PRESETS.map((p) => {
              const to = shiftMonthKey(fromKey, p.months - 1);
              const active = toKey === to;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setToKey(to)}
                  style={[s.preset, active && s.presetOn]}
                  accessibilityRole="button"
                >
                  <Text style={[s.presetText, active && s.presetTextOn]}>{p.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={s.rangeRow}>
            <NetworkDesktopGoalMonthStepper
              label="From"
              value={fromKey}
              onChange={(k) => {
                setFromKey(k);
                if (k > toKey) setToKey(k);
              }}
              accessibilityName="start month"
            />
            <NetworkDesktopGoalMonthStepper
              label="To"
              value={toKey}
              min={fromKey}
              max={shiftMonthKey(fromKey, 35)}
              onChange={setToKey}
              accessibilityName="end month"
            />
          </View>

          <Text style={s.section}>Monthly target (₹)</Text>
          <TextInput
            style={s.input}
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="numeric"
            placeholder="e.g. 2500000"
            placeholderTextColor={METRONIC.muted}
            accessibilityLabel="Monthly target in rupees"
          />
          <View style={s.totalBox}>
            <Text style={s.totalLine}>
              {amount != null && amount > 0 ? formatINRChip(amount) : "₹0"} / month ×{" "}
              {monthKeys.length} month{monthKeys.length === 1 ? "" : "s"}
            </Text>
            <Text style={s.totalValue}>Total {formatINRChip(total)}</Text>
          </View>

          <ScrollView style={s.preview} contentContainerStyle={{ gap: 2 }}>
            {monthKeys.map((key) => {
              const current = currentTargetFor(key);
              return (
                <View key={key} style={s.previewRow}>
                  <Text style={s.previewMonth}>{monthLabelFromKey(key)}</Text>
                  <Text style={s.previewNow}>
                    {current > 0 ? `now ${formatINRChip(current)}` : "no target yet"}
                  </Text>
                  <Text style={s.previewNew}>
                    {amount != null && amount > 0 ? formatINRChip(amount) : "—"}
                  </Text>
                </View>
              );
            })}
          </ScrollView>

          <View style={s.actions}>
            <Pressable
              style={s.clearBtn}
              disabled={saving}
              onPress={() => void onSave(monthKeys, null)}
              accessibilityRole="button"
            >
              <Text style={s.clearText}>Clear these months</Text>
            </Pressable>
            <Pressable
              style={[s.saveBtn, !canSave && s.saveBtnOff]}
              disabled={!canSave}
              onPress={() => void onSave(monthKeys, amount)}
              accessibilityRole="button"
            >
              <Text style={s.saveText}>{saving ? "Saving…" : "Save target"}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: Theme.overlayBackdrop,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    backgroundColor: METRONIC.heroBg,
    borderRadius: 16,
    padding: 20,
    width: "100%",
    maxWidth: 440,
    maxHeight: "90%",
    gap: 8,
  },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginTop: -10, marginRight: -10 },
  title: { fontSize: 16, fontWeight: "700", color: METRONIC.text },
  sub: { fontSize: 12, color: METRONIC.subtle, marginTop: 2 },
  section: { fontSize: 11, fontWeight: "700", color: METRONIC.subtle, textTransform: "uppercase", marginTop: 6 },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  preset: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: METRONIC.border,
    justifyContent: "center",
  },
  presetOn: { borderColor: METRONIC.link, backgroundColor: Theme.positiveMuted },
  presetText: { fontSize: 12, color: METRONIC.subtle, fontWeight: "600" },
  presetTextOn: { color: METRONIC.text },
  rangeRow: { flexDirection: "row", gap: 16, flexWrap: "wrap" },
  input: {
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: METRONIC.link,
    paddingHorizontal: 12,
    fontSize: 15,
    color: METRONIC.text,
  },
  totalBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: METRONIC.bodyBg,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  totalLine: { fontSize: 12, color: METRONIC.subtle },
  totalValue: { fontSize: 14, fontWeight: "700", color: METRONIC.text },
  preview: { maxHeight: 160 },
  previewRow: { flexDirection: "row", alignItems: "center", paddingVertical: 4, gap: 8 },
  previewMonth: { width: 64, fontSize: 12, fontWeight: "600", color: METRONIC.text },
  previewNow: { flex: 1, fontSize: 12, color: METRONIC.muted },
  previewNew: { fontSize: 12, fontWeight: "600", color: METRONIC.text },
  actions: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginTop: 6 },
  clearBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: METRONIC.border,
    justifyContent: "center",
  },
  clearText: { fontSize: 13, color: Theme.negative, fontWeight: "600" },
  saveBtn: {
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 8,
    backgroundColor: METRONIC.link,
    justifyContent: "center",
  },
  saveBtnOff: { opacity: 0.5 },
  saveText: { fontSize: 14, fontWeight: "700", color: Theme.buttonPrimaryText },
});
