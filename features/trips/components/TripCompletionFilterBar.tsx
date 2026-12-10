import Layout from "@/constants/Layout";
import Theme from "@/constants/Theme";
import type { TripCompletionListFilter } from "@/features/trips/services/tripDocumentLrPod.service";
import { Pressable, StyleSheet, Text, View } from "react-native";

const OPTIONS: {
  id: TripCompletionListFilter;
  label: string;
  compactLabel: string;
}[] = [
  { id: "all", label: "All", compactLabel: "All" },
  { id: "completed", label: "Completed", compactLabel: "Done" },
  { id: "not_completed", label: "Not completed", compactLabel: "Open" },
];

export function TripCompletionFilterBar({
  value,
  onChange,
  completedCount,
  notCompletedCount,
  compact = false,
}: {
  value: TripCompletionListFilter;
  onChange: (next: TripCompletionListFilter) => void;
  completedCount: number;
  notCompletedCount: number;
  /** Denser chips so a sibling search field keeps readable width. */
  compact?: boolean;
}) {
  const countFor = (id: TripCompletionListFilter): number | null => {
    if (id === "completed") return completedCount;
    if (id === "not_completed") return notCompletedCount;
    return completedCount + notCompletedCount;
  };

  return (
    <View
      style={[styles.row, compact && styles.rowCompact]}
      accessibilityRole="tablist"
      accessibilityLabel="Filter by trip completion"
    >
      {OPTIONS.map((opt) => {
        const active = value === opt.id;
        const count = countFor(opt.id);
        const label = compact ? opt.compactLabel : opt.label;
        return (
          <Pressable
            key={opt.id}
            onPress={() => onChange(opt.id)}
            style={[
              styles.chip,
              compact && styles.chipCompact,
              active && styles.chipOn,
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={
              count != null ? `${opt.label}, ${count}` : opt.label
            }
            hitSlop={Layout.touchTargetHitSlop}
          >
            <Text
              style={[
                styles.chipText,
                compact && styles.chipTextCompact,
                active && styles.chipTextOn,
              ]}
              numberOfLines={1}
            >
              {label}
            </Text>
            {count != null ? (
              <View
                style={[
                  styles.countPill,
                  compact && styles.countPillCompact,
                  active && styles.countPillOn,
                ]}
              >
                <Text
                  style={[
                    styles.count,
                    compact && styles.countCompact,
                    active && styles.countOn,
                  ]}
                >
                  {count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  rowCompact: {
    flexGrow: 0,
    flexShrink: 0,
    flexWrap: "nowrap",
    gap: 6,
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Theme.borderMedium,
    backgroundColor: Theme.cardWhite,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  chipCompact: {
    minHeight: 26,
    paddingHorizontal: 6,
    paddingVertical: 3,
    gap: 3,
  },
  chipOn: {
    backgroundColor: Theme.primary,
    borderColor: Theme.primary,
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textRouteCard,
  },
  chipTextCompact: {
    fontSize: 11,
    fontWeight: "600",
  },
  chipTextOn: {
    color: Theme.cardWhite,
  },
  countPill: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: Theme.surfaceGray,
    alignItems: "center",
  },
  countPillCompact: {
    minWidth: 18,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  countPillOn: {
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  count: {
    fontSize: 11,
    fontWeight: "700",
    color: Theme.textMuted,
    fontVariant: ["tabular-nums"],
  },
  countCompact: {
    fontSize: 10,
  },
  countOn: {
    color: Theme.cardWhite,
  },
});
