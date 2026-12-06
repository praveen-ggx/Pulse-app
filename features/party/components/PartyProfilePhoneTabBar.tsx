/**
 * Phone tab bar for party profile pages (driver, vehicle).
 *
 * Same look as the customer / supplier page tabs in
 * `CounterpartyProfileSystemCard` (slim underlined labels, horizontal swipe),
 * so every Workspace → party page matches on mobile. Styles mirror that card's
 * `viewTabScrollPage` / `viewTabChipPage*` / `viewTabChipTextPage*`.
 *
 * The scroller must not grow: a horizontal ScrollView stacked above the page's
 * vertical ScrollView otherwise splits the screen height with it on web, which
 * rendered the driver tabs as half-screen boxes.
 */
import Theme from "@/constants/Theme";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

export type PartyProfilePhoneTab<T extends string> = { id: T; label: string };

type Props<T extends string> = {
  tabs: readonly PartyProfilePhoneTab<T>[];
  active: T;
  onChange: (id: T) => void;
  horizontalInset?: number;
};

export function PartyProfilePhoneTabBar<T extends string>({
  tabs,
  active,
  onChange,
  horizontalInset = 0,
}: Props<T>) {
  return (
    <ScrollView
      horizontal
      nestedScrollEnabled
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingLeft: 2 + horizontalInset }]}
      keyboardShouldPersistTaps="handled"
    >
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <Pressable
            key={tab.id}
            style={(state) => [
              styles.chip,
              selected && styles.chipActive,
              !selected &&
                (state.pressed || Boolean((state as { hovered?: boolean }).hovered)) &&
                styles.chipHover,
            ]}
            onPress={() => onChange(tab.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <Text style={[styles.text, selected && styles.textActive]} numberOfLines={1}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    alignSelf: "stretch",
    flexGrow: 0,
    flexShrink: 0,
    width: "100%",
    minWidth: 0,
    maxWidth: "100%",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.surfaceBorder,
  },
  content: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    minHeight: 32,
    paddingRight: 20,
    flexGrow: 0,
  },
  chip: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "transparent",
    backgroundColor: "transparent",
    minHeight: 32,
    paddingHorizontal: 10,
    paddingVertical: 6,
    justifyContent: "center",
    flexShrink: 0,
  },
  chipActive: {
    borderBottomColor: Theme.textPrimaryDark,
  },
  chipHover: {
    backgroundColor: Theme.surface,
  },
  text: {
    fontSize: 9,
    fontWeight: "600",
    fontStyle: "italic",
    letterSpacing: 0.15,
    color: Theme.textMutedDemo,
  },
  textActive: {
    color: Theme.textPrimaryDark,
  },
});
