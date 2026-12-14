/** ‹ Dec '26 › month selector used by Goals (table header + target modal). */
import { METRONIC } from "@/features/network/components/desktop/networkDesktopHub.styles";
import {
  monthLabelFromKey,
  shiftMonthKey,
} from "@/features/network/services/networkGoalsStorage.service";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";

type Props = {
  value: string;
  onChange: (monthKey: string) => void;
  label?: string;
  /** Optional bounds (inclusive). */
  min?: string;
  max?: string;
  accessibilityName?: string;
};

export function NetworkDesktopGoalMonthStepper({
  value,
  onChange,
  label,
  min,
  max,
  accessibilityName = "month",
}: Props) {
  const prev = shiftMonthKey(value, -1);
  const next = shiftMonthKey(value, 1);
  const prevDisabled = min != null && prev < min;
  const nextDisabled = max != null && next > max;
  return (
    <View style={s.wrap}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <View style={s.row}>
        <Pressable
          onPress={() => onChange(prev)}
          disabled={prevDisabled}
          style={[s.btn, prevDisabled && s.btnOff]}
          accessibilityRole="button"
          accessibilityLabel={`Previous ${accessibilityName}`}
          hitSlop={6}
        >
          <ChevronLeft size={16} color={METRONIC.text} />
        </Pressable>
        <Text style={s.value}>{monthLabelFromKey(value)}</Text>
        <Pressable
          onPress={() => onChange(next)}
          disabled={nextDisabled}
          style={[s.btn, nextDisabled && s.btnOff]}
          accessibilityRole="button"
          accessibilityLabel={`Next ${accessibilityName}`}
          hitSlop={6}
        >
          <ChevronRight size={16} color={METRONIC.text} />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 4 },
  label: { fontSize: 11, fontWeight: "600", color: METRONIC.subtle, textTransform: "uppercase" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: METRONIC.border,
    borderRadius: 8,
    backgroundColor: METRONIC.heroBg,
    alignSelf: "flex-start",
  },
  btn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  btnOff: { opacity: 0.3 },
  value: { minWidth: 72, textAlign: "center", fontSize: 14, fontWeight: "700", color: METRONIC.text },
});
