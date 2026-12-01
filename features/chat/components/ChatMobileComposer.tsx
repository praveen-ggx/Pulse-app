/**
 * Mobile message composer — Slack-style enterprise-grade layout.
 * Features: pill input, formatting bar, reply banner, emoji/script quick panel,
 * animated send button, char counter, typing callback.
 */
import { ChatPartyAvatar } from "@/features/chat/components/ChatPartyAvatar";
import {
  ChatReplyComposerBanner,
  type ReplyPreviewData,
} from "@/features/chat/components/shared/ChatReplyPreview";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { useOptionalOrganization } from "@/contexts/OrganizationContext";
import {
  CHAT_ACCENT_BORDER,
  CHAT_SEND_BG,
  CHAT_SURFACE,
  CHAT_TEXT_MUTED,
  CHAT_TEXT_PRIMARY,
} from "@/features/chat/chatTheme";
import { CHAT_MOBILE } from "@/features/chat/chatMobileLayout";
import { ChatAnimatedEmoji } from "@/features/chat/components/shared/ChatAnimatedEmoji";
import { CHAT_QUICK_PANEL_EMOJIS } from "@/features/chat/utils/chatEmojiAnim.util";
import { ChatComposerMarkdownInput } from "@/features/chat/components/shared/ChatComposerMarkdownInput";
import { ChatMentionSuggestions } from "@/features/chat/components/shared/ChatMentionSuggestions";
import {
  useChatMentionComposer,
  type ChatComposerSendMeta,
} from "@/features/chat/hooks/useChatMentionComposer";
import type { ChatMentionCandidate } from "@/features/chat/utils/chatMentions.util";
import {
  finalizeOutgoingMarkdown,
  toggleMarkdownFormat,
} from "@/features/chat/utils/chatMessageMarkdown.util";
import { Theme } from "@/constants/Theme";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import { withWebSafeShadows } from "@/lib/platformViewStyle.util";
import {
  Mic,
  Paperclip,
  Plus,
  Smile,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type TextStyle,
} from "react-native";

const INPUT_WEB: TextStyle =
  Platform.OS === "web"
    ? ({ outlineStyle: "none" } as unknown as TextStyle)
    : {};

export type ChatMobileComposerProps = {
  value: string;
  onChangeText: (text: string) => void;
  onSend: (text?: string, meta?: ChatComposerSendMeta) => void;
  onOpenAttach?: () => void;
  quickMessages?: string[];
  hideQuickChips?: boolean;
  /** People (`@`) and tags (`#`) offered while typing. */
  mentionCandidates?: ChatMentionCandidate[];
  placeholder?: string;
  variant?: "default" | "slack";
  replyContext?: ReplyPreviewData | null;
  onCancelReply?: () => void;
  onUserTyping?: () => void;
  maxLength?: number;
};

export function ChatMobileComposer({
  value,
  onChangeText,
  onSend,
  onOpenAttach,
  quickMessages = [],
  hideQuickChips = false,
  placeholder = "Message",
  variant = "default",
  replyContext,
  onCancelReply,
  onUserTyping,
  maxLength = 4000,
  mentionCandidates,
}: ChatMobileComposerProps) {
  void hideQuickChips;
  const auth = useOptionalAuth();
  const orgCtx = useOptionalOrganization();
  const profile = auth?.profile;
  const canSend = value.trim().length > 0 && value.length <= maxLength;
  const [showQuickPanel, setShowQuickPanel] = useState(false);
  const [quickPanelMode, setQuickPanelMode] = useState<"emoji" | "scripts">("emoji");
  const [boldActive, setBoldActive] = useState(false);
  const [italicActive, setItalicActive] = useState(false);

  const inputRef = useRef<TextInput | null>(null);
  const mention = useChatMentionComposer({
    value,
    onChangeText,
    candidates: mentionCandidates,
    inputRef,
  });
  const { trackChange } = mention;

  useEffect(() => {
    // Reply picked from long-press / hover menu → jump straight into typing.
    if (replyContext) inputRef.current?.focus();
  }, [replyContext]);

  const sendScale = useRef(new Animated.Value(1)).current;
  const sendRotate = useRef(new Animated.Value(canSend ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(sendScale, {
        toValue: canSend ? 1 : 0.9,
        useNativeDriver: true,
        speed: 20,
        bounciness: 5,
      }),
      Animated.timing(sendRotate, {
        toValue: canSend ? 1 : 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [canSend, sendScale, sendRotate]);

  const charCount = value.length;
  const nearLimit = charCount >= maxLength * 0.85;
  const overLimit = charCount > maxLength;

  const submit = useCallback(() => {
    if (!canSend) return;
    setShowQuickPanel(false);
    const outgoing = finalizeOutgoingMarkdown(value.trim(), {
      bold: boldActive,
      italic: italicActive,
    });
    setBoldActive(false);
    setItalicActive(false);
    const meta = mention.buildSendMeta(outgoing);
    mention.resetCaret();
    onSend(outgoing, meta);
  }, [canSend, onSend, value, boldActive, italicActive, mention]);

  const handleChangeText = useCallback(
    (text: string) => {
      trackChange(text);
      onChangeText(text);
      onUserTyping?.();
    },
    [onChangeText, onUserTyping, trackChange],
  );

  const mentionMenu =
    mention.open && mention.active ? (
      <ChatMentionSuggestions
        items={mention.suggestions}
        activeIndex={mention.activeIndex}
        trigger={mention.active.trigger}
        query={mention.active.query}
        onSelect={mention.select}
        onHover={mention.setActiveIndex}
        variant="mobile"
      />
    ) : null;

  const applyFormat = useCallback(
    (fmt: "bold" | "italic") => {
      if (!value.trim()) {
        if (fmt === "bold") setBoldActive((v) => !v);
        else setItalicActive((v) => !v);
        return;
      }
      const { nextText, active } = toggleMarkdownFormat(value, fmt);
      onChangeText(nextText);
      if (fmt === "bold") setBoldActive(active);
      else setItalicActive(active);
    },
    [value, onChangeText],
  );

  const applyQuickScript = useCallback(
    (msg: string) => {
      onChangeText(msg);
      setShowQuickPanel(false);
    },
    [onChangeText],
  );

  const applyQuickEmoji = useCallback(
    (emoji: string) => {
      const next = value.trim().length > 0 ? `${value} ${emoji}` : emoji;
      onChangeText(next);
      setShowQuickPanel(false);
    },
    [onChangeText, value],
  );

  const toggleEmojiPanel = useCallback(() => {
    setQuickPanelMode("emoji");
    setShowQuickPanel((v) => !v);
  }, []);

  const toggleScriptPanel = useCallback(() => {
    setQuickPanelMode("scripts");
    setShowQuickPanel((v) => !v);
  }, []);

  void variant;

  return (
      <View style={sl.root}>
        {/* Reply banner */}
        {replyContext ? (
          <ChatReplyComposerBanner
            reply={replyContext}
            onCancel={() => onCancelReply?.()}
            variant="mobile"
          />
        ) : null}

        {mentionMenu}

        {/* Quick panel (emoji / scripts) */}
        {showQuickPanel ? (
          <View style={sl.quickPanel}>
            <View style={sl.quickTabs}>
              <TouchableOpacity
                style={[sl.quickTab, quickPanelMode === "emoji" && sl.quickTabActive]}
                onPress={() => setQuickPanelMode("emoji")}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: quickPanelMode === "emoji" }}
              >
                <Smile
                  size={11}
                  color={
                    quickPanelMode === "emoji" ? Theme.textOnDark : Theme.textMutedDemo
                  }
                  strokeWidth={2}
                />
                <Text style={[sl.quickTabText, quickPanelMode === "emoji" && sl.quickTabTextActive]}>
                  Emoji
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[sl.quickTab, quickPanelMode === "scripts" && sl.quickTabActive]}
                onPress={() => setQuickPanelMode("scripts")}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: quickPanelMode === "scripts" }}
              >
                <Mic
                  size={11}
                  color={
                    quickPanelMode === "scripts" ? Theme.textOnDark : Theme.textMutedDemo
                  }
                  strokeWidth={2}
                />
                <Text style={[sl.quickTabText, quickPanelMode === "scripts" && sl.quickTabTextActive]}>
                  Quick reply
                </Text>
              </TouchableOpacity>
            </View>
            <View style={sl.quickContent}>
              {quickPanelMode === "emoji" ? (
                <ScrollView
                  horizontal
                  keyboardShouldPersistTaps="handled"
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={sl.emojiGrid}
                >
                  {CHAT_QUICK_PANEL_EMOJIS.map((emoji) => (
                    <TouchableOpacity
                      key={emoji}
                      style={sl.emojiBtn}
                      onPress={() => applyQuickEmoji(emoji)}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`Insert ${emoji}`}
                    >
                      <ChatAnimatedEmoji emoji={emoji} size="xs" loop={false} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : (
                <ScrollView
                  horizontal
                  keyboardShouldPersistTaps="handled"
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={sl.scriptRow}
                >
                  {quickMessages.length > 0 ? (
                    quickMessages.slice(0, 8).map((m, i) => (
                      <TouchableOpacity
                        key={`${i}-${m.slice(0, 12)}`}
                        style={sl.scriptChip}
                        onPress={() => applyQuickScript(m)}
                        activeOpacity={0.8}
                      >
                        <Text style={sl.scriptChipText} numberOfLines={1}>
                          {m}
                        </Text>
                      </TouchableOpacity>
                    ))
                  ) : (
                    <Text style={sl.scriptEmpty}>No quick replies yet.</Text>
                  )}
                </ScrollView>
              )}
            </View>
          </View>
        ) : null}

        <View style={sl.composerCard}>
          <View style={sl.inputRow}>
            <ChatPartyAvatar
              identity={{
                displayName: profile?.full_name || profile?.displayName || "You",
                entityType: "client",
              }}
              isOwnUser
              userName={profile?.full_name || profile?.displayName || "You"}
              userAvatarUrl={profile?.avatar_url ?? null}
              userAvatarSeed={profile?.avatar_seed ?? null}
              userOrgLogoUrl={orgCtx?.currentOrganization?.logo_url ?? null}
              userOrgOwnerAvatarSeed={profile?.avatar_seed ?? null}
              size={28}
            />

            <View style={sl.inputGrow}>
            <ChatComposerMarkdownInput
              ref={inputRef}
              onSelectionChange={mention.enabled ? mention.onSelectionChange : undefined}
              interceptKey={mention.enabled ? mention.handleKey : undefined}
              style={[sl.input, INPUT_WEB]}
              value={value}
              onChangeText={handleChangeText}
              placeholder={placeholder}
              placeholderTextColor="#9CA3AF"
              pendingFormat={{ bold: boldActive, italic: italicActive }}
              multiline
              {...(Platform.OS === "web"
                ? ({ rows: Math.min(4, Math.max(1, value.split("\n").length)) } as object)
                : { numberOfLines: 1 })}
              scrollEnabled
              blurOnSubmit={false}
              returnKeyType="default"
              textAlign="left"
              textAlignVertical="top"
              autoCorrect
              autoCapitalize="sentences"
              maxLength={maxLength + 50}
              submitOnEnter
              onSubmit={submit}
            />
            </View>
          </View>

          <View style={sl.fmtBar}>
            <TouchableOpacity
              style={[sl.fmtBtn, boldActive && sl.fmtBtnActive]}
              onPress={() => applyFormat("bold")}
              hitSlop={6}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Bold"
            >
              <Text style={[sl.fmtGlyph, sl.fmtGlyphBold, boldActive && sl.fmtGlyphActive]}>B</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[sl.fmtBtn, italicActive && sl.fmtBtnActive]}
              onPress={() => applyFormat("italic")}
              hitSlop={6}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Italic"
            >
              <Text style={[sl.fmtGlyph, sl.fmtGlyphItalic, italicActive && sl.fmtGlyphActive]}>I</Text>
            </TouchableOpacity>
            <View style={sl.fmtSep} />
            {onOpenAttach ? (
              <TouchableOpacity
                style={sl.fmtBtn}
                onPress={onOpenAttach}
                hitSlop={6}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Attach file"
              >
                <Paperclip size={14} color={CHAT_TEXT_MUTED} strokeWidth={1.9} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={sl.fmtBtn}
                onPress={toggleScriptPanel}
                hitSlop={6}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Add"
              >
                <Plus size={14} color={CHAT_TEXT_MUTED} strokeWidth={2} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[sl.fmtBtn, showQuickPanel && quickPanelMode === "emoji" && sl.fmtBtnActive]}
              onPress={toggleEmojiPanel}
              hitSlop={6}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Open emoji picker"
            >
              <Smile
                size={14}
                color={
                  showQuickPanel && quickPanelMode === "emoji"
                    ? Theme.primary
                    : CHAT_TEXT_MUTED
                }
                strokeWidth={1.9}
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={[sl.fmtBtn, showQuickPanel && quickPanelMode === "scripts" && sl.fmtBtnActive]}
              onPress={toggleScriptPanel}
              hitSlop={6}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Quick replies"
            >
              <Mic size={14} color={CHAT_TEXT_MUTED} strokeWidth={1.9} />
            </TouchableOpacity>
            {nearLimit ? (
              <Text style={[sl.charCount, overLimit && sl.charCountOver]}>
                {charCount}/{maxLength}
              </Text>
            ) : (
              <View style={sl.fmtSpacer} />
            )}
            <Animated.View style={{ transform: [{ scale: sendScale }] }}>
              <TouchableOpacity
                style={[styles.sendBtn, !canSend && styles.sendBtnOff]}
                onPress={submit}
                disabled={!canSend}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Send message"
              >
                <Text style={[styles.sendBtnText, !canSend && styles.sendBtnTextOff]}>
                  Send
                </Text>
              </TouchableOpacity>
            </Animated.View>
          </View>
        </View>
      </View>
    );
}

// ── Slack variant styles ───────────────────────────────────────────────────────
const sl = withWebSafeShadows(
  StyleSheet.create({
  root: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#DDDDDD",
  },
  quickPanel: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 6,
    gap: 6,
  },
  quickTabs: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  quickTab: {
    ...partyPageChrome.ghostBtn,
    paddingHorizontal: 8,
    gap: 4,
  },
  quickTabActive: {
    backgroundColor: Theme.textPrimaryDark,
    borderColor: Theme.textPrimaryDark,
  },
  quickTabText: {
    ...partyPageChrome.ghostBtnText,
    color: Theme.textMutedDemo,
  },
  quickTabTextActive: {
    color: Theme.textOnDark,
  },
  quickContent: {
    minHeight: 28,
  },
  emojiGrid: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingRight: 8,
  },
  emojiBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.surfaceForm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  scriptRow: {
    gap: 4,
    alignItems: "center",
    paddingRight: 8,
  },
  scriptChip: {
    ...partyPageChrome.ghostBtn,
    paddingHorizontal: 8,
    maxWidth: 200,
  },
  scriptChipText: {
    ...partyPageChrome.hint,
    color: Theme.textPrimaryDark,
    fontStyle: "italic",
  },
  scriptEmpty: {
    ...partyPageChrome.hint,
    paddingVertical: 2,
  },
  composerCard: {
    marginHorizontal: 12,
    marginTop: 6,
    marginBottom: 2,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
    overflow: "hidden",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
    minHeight: 48,
  },
  inputGrow: {
    flex: 1,
    minWidth: 0,
  },
  sideBtn: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    flexShrink: 0,
  },
  input: {
    // Width only — do not use flex:1 here. The markdown wrap is a column;
    // flex:1 on the TextInput stretches its height on web while textarea
    // text stays top-aligned, so the caret/text sit above + / send.
    width: "100%",
    minWidth: 0,
    minHeight: 32,
    maxHeight: CHAT_MOBILE.composerMaxHeight,
    paddingHorizontal: 4,
    // Optical vertical center for lineHeight 18 inside 32px row.
    paddingTop: 7,
    paddingBottom: 7,
    fontSize: 14,
    lineHeight: 18,
    color: CHAT_TEXT_PRIMARY,
    ...(Platform.OS === "android" ? { includeFontPadding: false } : {}),
    ...(Platform.OS === "web"
      ? ({
          resize: "none",
          boxSizing: "border-box",
          verticalAlign: "middle",
        } as object)
      : {}),
  },
  sendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F3F4F6",
    flexShrink: 0,
  },
  sendBtnActive: {
    backgroundColor: Theme.buttonPrimary,
    borderWidth: Theme.buttonPrimaryBorderWidth,
    borderColor: Theme.buttonPrimaryBorder,
    borderRadius: Theme.buttonPrimaryRadius,
  },
  sendArrow: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
    lineHeight: 18,
    textAlign: "center",
    ...(Platform.OS === "android" ? { includeFontPadding: false } : {}),
  },
  fmtBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#EFEFEF",
    gap: 2,
    minHeight: 32,
  },
  fmtBtn: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    flexShrink: 0,
    ...(Platform.OS === "web" ? ({ display: "flex" } as object) : {}),
  },
  fmtBtnActive: {
    backgroundColor: "rgba(91, 94, 244, 0.1)",
  },
  fmtGlyph: {
    fontSize: 13,
    lineHeight: 16,
    color: "#9CA3AF",
    textAlign: "center",
    ...(Platform.OS === "android" ? { includeFontPadding: false } : {}),
  },
  fmtGlyphBold: {
    fontWeight: "700",
  },
  fmtGlyphItalic: {
    fontStyle: "italic",
    fontWeight: "600",
  },
  fmtGlyphActive: {
    color: Theme.primary,
  },
  fmtSep: {
    width: StyleSheet.hairlineWidth,
    height: 14,
    backgroundColor: "#E5E7EB",
    marginHorizontal: 4,
    alignSelf: "center",
  },
  fmtSpacer: {
    flex: 1,
    minWidth: 8,
  },
  charCount: {
    marginLeft: "auto",
    fontSize: 10,
    fontWeight: "500",
    color: "#9CA3AF",
    paddingRight: 4,
  },
  charCountOver: {
    color: "#EF4444",
    fontWeight: "700",
  },
  }),
);

// ── Default variant styles ─────────────────────────────────────────────────────
const styles = StyleSheet.create({
  wrap: {
    backgroundColor: CHAT_SURFACE,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: CHAT_ACCENT_BORDER,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 6,
  },
  chipRow: {
    paddingBottom: 6,
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: CHAT_SURFACE,
    borderWidth: 1,
    borderColor: CHAT_ACCENT_BORDER,
    maxWidth: 200,
  },
  chipText: {
    fontSize: 10,
    color: CHAT_TEXT_PRIMARY,
    fontWeight: "600",
  },
  shell: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    borderWidth: 1,
    borderColor: CHAT_ACCENT_BORDER,
    borderRadius: 10,
    backgroundColor: CHAT_SURFACE,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  fieldRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    minWidth: 0,
    gap: 4,
  },
  attachBtn: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: CHAT_MOBILE.composerMinHeight,
    maxHeight: CHAT_MOBILE.composerMaxHeight,
    paddingHorizontal: 4,
    paddingTop: Platform.OS === "ios" ? 7 : 6,
    paddingBottom: Platform.OS === "ios" ? 7 : 6,
    fontSize: CHAT_MOBILE.composerFontSize,
    lineHeight: CHAT_MOBILE.composerLineHeight,
    color: CHAT_TEXT_PRIMARY,
  },
  sendBtn: {
    minWidth: CHAT_MOBILE.sendBtnMinWidth,
    height: CHAT_MOBILE.sendBtnHeight,
    borderRadius: 8,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: CHAT_SEND_BG,
    marginBottom: 1,
  },
  sendBtnOff: {
    backgroundColor: "#E4E6EF",
  },
  sendBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
  sendBtnTextOff: {
    color: CHAT_TEXT_MUTED,
  },
});
