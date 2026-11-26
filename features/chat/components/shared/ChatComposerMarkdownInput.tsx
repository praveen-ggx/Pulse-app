import { Theme } from "@/constants/Theme";
import type { ChatPendingFormat } from "@/features/chat/utils/chatMessageMarkdown.util";
import {
  getComposerMarkdownPreviewSource,
  shouldShowComposerMarkdownPreview,
} from "@/features/chat/utils/chatMessageMarkdown.util";
import {
  renderChatComposerPendingPreview,
  renderChatComposerPreview,
} from "@/features/chat/utils/chatInlineMarkdown.util";
import React, { useCallback, useMemo } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
} from "react-native";

const TRANSPARENT_INPUT: TextStyle =
  Platform.OS === "web"
    ? ({
        color: "transparent",
        WebkitTextFillColor: "transparent",
      } as TextStyle)
    : { color: "transparent" };

// `caretColor` is a web-only prop RN Web forwards to the input; not present in RN TextInput types.
const CARET_PROP: Record<string, unknown> = { caretColor: Theme.primary };

type ChatComposerMarkdownInputProps = {
  value: string;
  onChangeText: (text: string) => void;
  style?: StyleProp<TextStyle>;
  pendingFormat?: ChatPendingFormat;
  /** Web: Enter sends; Shift+Enter inserts a newline. */
  submitOnEnter?: boolean;
  onSubmit?: () => void;
  /**
   * Called first for every key (web / hardware keyboard). Return true to
   * consume it — e.g. Enter / arrows while the mention menu is open.
   */
  interceptKey?: (key: string) => boolean;
} & Omit<TextInputProps, "value" | "onChangeText" | "style">;

export const ChatComposerMarkdownInput = React.forwardRef<
  TextInput,
  ChatComposerMarkdownInputProps
>(function ChatComposerMarkdownInput(
  {
    value,
    onChangeText,
    style,
    pendingFormat = {},
    placeholderTextColor,
    submitOnEnter = false,
    onSubmit,
    onKeyPress,
    interceptKey,
    ...rest
  },
  ref,
) {
  const flatStyle = StyleSheet.flatten(style) ?? {};
  const showPreview = shouldShowComposerMarkdownPreview(value, pendingFormat);

  const previewSource = useMemo(
    () => getComposerMarkdownPreviewSource(value, pendingFormat),
    [value, pendingFormat],
  );

  const hasLiteralMarkers = /\*\*|_|`/.test(value);
  const previewNodes = useMemo(() => {
    if (!showPreview) return null;
    if (!hasLiteralMarkers && (pendingFormat.bold || pendingFormat.italic || pendingFormat.code)) {
      return renderChatComposerPendingPreview(value, pendingFormat);
    }
    return renderChatComposerPreview(previewSource);
  }, [showPreview, hasLiteralMarkers, pendingFormat, value, previewSource]);

  const handleKeyPress = useCallback(
    (e: Parameters<NonNullable<TextInputProps["onKeyPress"]>>[0]) => {
      // Enter-to-send and mention keys are handled in the web onKeyDown below
      // (fires earlier and is reliably cancellable). Native users tap instead.
      onKeyPress?.(e);
    },
    [onKeyPress],
  );

  const webKeyProps =
    Platform.OS === "web" && ((submitOnEnter && onSubmit) || interceptKey)
      ? ({
          onKeyDown: (e: {
            key: string;
            shiftKey: boolean;
            isComposing?: boolean;
            preventDefault: () => void;
          }) => {
            if (e.isComposing) return;
            if (interceptKey?.(e.key)) {
              e.preventDefault();
              return;
            }
            if (submitOnEnter && onSubmit && e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSubmit();
            }
          },
        } as Record<string, unknown>)
      : null;

  return (
    <View style={styles.wrap}>
      {previewNodes ? (
        <Text
          style={[flatStyle, styles.previewLayer]}
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          {previewNodes}
        </Text>
      ) : null}
      <TextInput
        ref={ref}
        {...rest}
        {...(webKeyProps as object)}
        value={value}
        onChangeText={onChangeText}
        onKeyPress={handleKeyPress}
        style={[flatStyle, showPreview && styles.inputLayer, showPreview && TRANSPARENT_INPUT]}
        placeholderTextColor={placeholderTextColor}
        // caretColor is a web-only CSS prop RN Web forwards via TextInput; not in RN types.
        {...(CARET_PROP as object)}
        selectionColor={Theme.brandBlueWash}
        underlineColorAndroid="transparent"
      />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    minWidth: 0,
    width: "100%",
    position: "relative",
    // Top-left typing — never vertically/horizontally center short drafts.
    justifyContent: "flex-start",
    alignSelf: "stretch",
  },
  previewLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 0,
    textAlign: "left",
  },
  inputLayer: {
    position: "relative",
    zIndex: 1,
    backgroundColor: "transparent",
  },
});
