import Theme from "@/constants/Theme";
import { ROUTES } from "@/lib/routes";
import type { DriverCaptureLane } from "@/features/drivers/utils/driverCapturePayment.util";
import { type Href, useRouter } from "expo-router";
import { Banknote } from "lucide-react-native";
import { Pressable, StyleSheet, Text } from "react-native";

type Props = {
  tripId: string;
  due: number;
  lane?: DriverCaptureLane;
  partyName?: string;
  mode?: string;
  reference?: string;
  compact?: boolean;
  /** Stretch to fill a row (wallet earnings actions). */
  block?: boolean;
  disabled?: boolean;
  label?: string;
  /** Open capture even when due is 0 (offline trip — add revenue). */
  allowZeroDue?: boolean;
  /** e.g. stopPropagation / close preview before navigating. */
  onPressBeforeNavigate?: () => void;
};

export function DriverCapturePaymentButton({
  tripId,
  due,
  lane,
  partyName,
  mode,
  reference,
  compact,
  block,
  disabled,
  label = "Capture payment",
  allowZeroDue = false,
  onPressBeforeNavigate,
}: Props) {
  const router = useRouter();
  if (!tripId) return null;
  if (due <= 0 && !allowZeroDue) return null;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.btn,
        compact && styles.btnCompact,
        block && styles.btnBlock,
        disabled && styles.btnDisabled,
        !disabled && pressed ? styles.btnPressed : null,
      ]}
      onPress={(event) => {
        event?.stopPropagation?.();
        onPressBeforeNavigate?.();
        router.push(
          ROUTES.driverCapturePayment({
            tripId,
            due,
            lane,
            partyName,
            mode,
            reference,
          }) as Href,
        );
      }}
      disabled={disabled}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Banknote
        size={compact ? 10 : 11}
        color={Theme.buttonDarkText}
        strokeWidth={2.4}
      />
      <Text
        style={[styles.text, compact && styles.textCompact]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    height: 24,
    minHeight: 24,
    minWidth: 0,
    paddingHorizontal: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Theme.actionBtnInk,
    backgroundColor: Theme.actionBtnInk,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    flexShrink: 0,
    gap: 4,
  },
  btnCompact: {
    height: 22,
    minHeight: 22,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  btnBlock: {
    flex: 1,
    alignSelf: "stretch",
    minWidth: 0,
  },
  btnPressed: {
    opacity: 0.88,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  text: {
    fontSize: 9,
    fontWeight: "500",
    color: Theme.buttonDarkText,
  },
  textCompact: {
    fontSize: 9,
    fontWeight: "500",
  },
});
