import Theme from "@/constants/Theme";
import { StyleSheet, type TextStyle, type ViewStyle } from "react-native";

/**
 * Shared type/card language for party customer profile tabs.
 * Clean uppercase hero titles and readable field labels (no italic micro-type).
 */
export const partyPageChrome = {
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  } satisfies TextStyle,
  hint: {
    fontSize: 12,
    fontWeight: "400",
    color: Theme.textSecondary,
    lineHeight: 17,
  } satisfies TextStyle,
  value: {
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
    letterSpacing: -0.1,
  } satisfies TextStyle,
  name: {
    fontSize: 13,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
    letterSpacing: -0.1,
  } satisfies TextStyle,
  label: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.textMuted,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  } satisfies TextStyle,
  empty: {
    fontSize: 12,
    fontWeight: "400",
    color: Theme.textMuted,
  } satisfies TextStyle,
  card: {
    backgroundColor: Theme.screenBackground,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
  } satisfies ViewStyle,
  ghostBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    minHeight: 32,
    paddingHorizontal: 12,
    paddingVertical: 0,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    backgroundColor: Theme.cardWhite,
  } satisfies ViewStyle,
  ghostBtnText: {
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textSecondary,
    letterSpacing: 0.2,
  } satisfies TextStyle,
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: Theme.screenBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    alignItems: "center",
    justifyContent: "center",
  } satisfies ViewStyle,
  pill: {
    minHeight: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: Theme.screenBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    justifyContent: "center",
  } satisfies ViewStyle,
  pillText: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
    letterSpacing: 0.2,
  } satisfies TextStyle,
} as const;
