/**
 * Payment-type glyphs — monoline marks, same language as payment mode.
 */
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { PaymentTypeLineIcon } from "@/components/ledger/paymentTypeLineIcons";

export type PaymentTypeLogoProps = {
  kind: string;
  size?: number;
  color?: string;
};

export const PaymentTypeStripGlyph = memo(function PaymentTypeStripGlyph({
  kind,
  size = 28,
  color,
}: PaymentTypeLogoProps) {
  return <PaymentTypeLineIcon kind={kind} size={Math.round(size * 0.92)} color={color} />;
});

export const PaymentTypeLogo = memo(function PaymentTypeLogo({
  kind,
  size = 32,
  color,
}: PaymentTypeLogoProps) {
  return (
    <View style={[styles.slot, { width: size, height: size }]}>
      <PaymentTypeLineIcon kind={kind} size={Math.round(size * 0.92)} color={color} />
    </View>
  );
});

const styles = StyleSheet.create({
  slot: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
});
