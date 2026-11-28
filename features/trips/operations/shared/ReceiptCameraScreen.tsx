import Feather from "@expo/vector-icons/Feather";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  initialWindowMetrics,
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import Theme from "@/constants/Theme";
import {
  OdometerCameraPreview,
  type OdometerCameraHandle,
} from "@/features/trips/verification/components/OdometerCameraPreview";

const GUIDE = 28;

function FrameCorner({ edge }: { edge: "tl" | "tr" | "bl" | "br" }) {
  const top = edge === "tl" || edge === "tr";
  const left = edge === "tl" || edge === "bl";
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        width: GUIDE,
        height: GUIDE,
        top: top ? 0 : undefined,
        bottom: top ? undefined : 0,
        left: left ? 0 : undefined,
        right: left ? undefined : 0,
        borderColor: Theme.textOnPrimary,
        borderTopWidth: top ? 2 : 0,
        borderBottomWidth: top ? 0 : 2,
        borderLeftWidth: left ? 2 : 0,
        borderRightWidth: left ? 0 : 2,
      }}
    />
  );
}

type Props = {
  visible: boolean;
  onClose: () => void;
  onCaptured: (uri: string) => void;
  /** Called in the shutter tap when the live camera has no frame yet. */
  onUnavailable: () => void;
  /** Open the photo library from the camera chrome. */
  onPick?: () => void;
  hint?: string;
};

function ReceiptCameraBody({
  visible,
  onClose,
  onCaptured,
  onUnavailable,
  onPick,
  hint = "Fit the whole receipt in the frame",
}: Props) {
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<OdometerCameraHandle>(null);
  const [shooting, setShooting] = useState(false);

  const topPad = Math.max(insets.top, Platform.OS === "android" ? 28 : 12) + 8;
  const bottomPad = Math.max(insets.bottom, 16) + 12;

  const shoot = () => {
    if (shooting) return;
    const camera = cameraRef.current;
    if (!camera?.isReady()) {
      onClose();
      onUnavailable();
      return;
    }
    setShooting(true);
    void camera
      .capture()
      .then((uri) => {
        setShooting(false);
        if (uri) {
          onCaptured(uri);
          onClose();
          return;
        }
        onClose();
        setTimeout(onUnavailable, Platform.OS === "web" ? 0 : 280);
      })
      .catch(() => {
        setShooting(false);
        onClose();
        setTimeout(onUnavailable, Platform.OS === "web" ? 0 : 280);
      });
  };

  const pickFromLibrary = () => {
    if (shooting) return;
    onClose();
    onPick?.();
  };

  return (
    <View style={styles.screen}>
      <OdometerCameraPreview ref={cameraRef} enabled={visible} fit="cover" usePrimedStream />
      <View style={styles.scrim} pointerEvents="box-none">
        <View style={[styles.topBar, { paddingTop: topPad }]} pointerEvents="box-none">
          <Pressable
            style={styles.closeBtn}
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close camera"
          >
            <Feather name="x" size={18} color={Theme.textOnPrimary} />
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>

        <View
          style={[
            styles.frameGuide,
            { top: topPad + 52, bottom: bottomPad + 108 },
          ]}
          pointerEvents="none"
        >
          <FrameCorner edge="tl" />
          <FrameCorner edge="tr" />
          <FrameCorner edge="bl" />
          <FrameCorner edge="br" />
        </View>

        <View style={[styles.bottomBar, { paddingBottom: bottomPad }]}>
          <Text style={styles.hint}>{hint}</Text>
          <View style={styles.actionsRow}>
            {onPick ? (
              <Pressable
                style={styles.sideAction}
                onPress={pickFromLibrary}
                disabled={shooting}
                accessibilityRole="button"
                accessibilityLabel="Choose from library"
              >
                <Feather name="image" size={18} color={Theme.textOnPrimary} />
                <Text style={styles.sideActionText}>Library</Text>
              </Pressable>
            ) : (
              <View style={styles.sideAction} />
            )}
            <Pressable
              style={styles.shutter}
              onPress={shoot}
              disabled={shooting}
              accessibilityRole="button"
              accessibilityLabel="Click photo"
            >
              {shooting ? (
                <ActivityIndicator color={Theme.odometerViewfinder} />
              ) : (
                <View style={styles.shutterCore} />
              )}
            </Pressable>
            <View style={styles.sideAction} />
          </View>
        </View>
      </View>
    </View>
  );
}

/** Full-screen camera so a long receipt can be framed before the photo is taken. */
export function ReceiptCameraScreen({
  visible,
  onClose,
  onCaptured,
  onUnavailable,
  onPick,
  hint,
}: Props) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <ReceiptCameraBody
          visible={visible}
          onClose={onClose}
          onCaptured={onCaptured}
          onUnavailable={onUnavailable}
          onPick={onPick}
          hint={hint}
        />
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Theme.odometerViewfinder,
    overflow: "hidden",
    ...(Platform.OS === "web"
      ? {
          height: "100%" as unknown as number,
          maxHeight: "100dvh" as unknown as number,
          minHeight: 0,
        }
      : null),
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
  },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 6,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  closeBtn: {
    alignSelf: "flex-start",
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: Theme.driverOverlayHeavy,
  },
  closeText: {
    color: Theme.textOnPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  frameGuide: {
    position: "absolute",
    left: 28,
    right: 28,
  },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 6,
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  hint: {
    color: Theme.textOnPrimary,
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    maxWidth: 420,
  },
  sideAction: {
    minWidth: 64,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  sideActionText: {
    color: Theme.textOnPrimary,
    fontSize: 11,
    fontWeight: "700",
  },
  shutter: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: Theme.textOnPrimary,
    backgroundColor: Theme.driverOverlayHeavy,
  },
  shutterCore: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: Theme.textOnPrimary,
  },
});
