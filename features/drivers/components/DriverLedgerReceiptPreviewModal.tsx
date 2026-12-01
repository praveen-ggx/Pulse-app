/**
 * Driver ledger receipt as a centered popup (same overlay as business Finance).
 * Keeps the transaction list intact — do not expand rows inline.
 */
import {
  LedgerEntryReceiptCard,
  type LedgerEntryReceiptCardProps,
} from "@/components/ledger/LedgerEntryReceiptCard";
import { LEDGER_RECEIPT } from "@/components/ledger/ledgerEntryReceiptPalette";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";

export type DriverLedgerReceiptPreview = Omit<
  LedgerEntryReceiptCardProps,
  | "style"
  | "desktop"
  | "primaryAction"
  | "secondaryAction"
  | "dismissAction"
> & {
  secondaryAction?: LedgerEntryReceiptCardProps["secondaryAction"];
  primaryAction?: LedgerEntryReceiptCardProps["primaryAction"];
};

export function DriverLedgerReceiptPreviewModal({
  visible,
  receipt,
  onClose,
}: {
  visible: boolean;
  receipt: DriverLedgerReceiptPreview | null;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const isDesktop = Platform.OS === "web" && width >= 768;

  if (!visible || !receipt) return null;

  const wrapAction = (
    action: { label: string; onPress: () => void } | undefined,
  ): { label: string; onPress: () => void } | undefined => {
    if (!action) return undefined;
    return {
      label: action.label,
      onPress: () => {
        onClose();
        requestAnimationFrame(() => {
          action.onPress();
        });
      },
    };
  };

  const primaryAction = wrapAction(receipt.primaryAction);
  const secondaryAction = wrapAction(receipt.secondaryAction);
  const tripAction = wrapAction(receipt.tripAction);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      presentationStyle="overFullScreen"
    >
      <View
        style={[styles.overlay, Platform.OS === "web" ? styles.overlayWeb : null]}
        pointerEvents="box-none"
      >
        <Pressable
          style={styles.overlayDismiss}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close receipt"
        />
        <View
          style={[styles.cardShell, { maxHeight: Math.min(height - 48, 640) }]}
          pointerEvents="box-none"
        >
          <ScrollView
            bounces={false}
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.cardScroll}
          >
            <LedgerEntryReceiptCard
              desktop={isDesktop}
              statusLabel={receipt.statusLabel}
              tags={receipt.tags}
              title={receipt.title}
              amount={receipt.amount}
              isIn={receipt.isIn}
              partyAvatar={receipt.partyAvatar}
              financeSnapshot={receipt.financeSnapshot}
              details={receipt.details}
              heroAnimation={receipt.heroAnimation}
              compactActions
              dismissAction={{ label: "Close", onPress: onClose }}
              tripAction={tripAction}
              secondaryAction={secondaryAction}
              primaryAction={primaryAction}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: LEDGER_RECEIPT.overlay,
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  overlayWeb: {
    position: "fixed" as unknown as "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100000,
    elevation: 100000,
  },
  overlayDismiss: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
  cardShell: {
    width: "100%",
    maxWidth: 380,
    alignSelf: "center",
    overflow: "visible",
    borderRadius: 16,
    zIndex: 2,
    elevation: 12,
  },
  cardScroll: {
    flexGrow: 0,
  },
});
