/**
 * Composer-side state for @mentions / #tags: caret tracking, the active query,
 * ranked suggestions, keyboard navigation and insertion.
 */
import {
  applyMentionSelection,
  collectMentionedIds,
  findActiveMentionQuery,
  rankMentionCandidates,
  resolveCandidateHandle,
  type ChatMentionCandidate,
  type ChatMentionTrigger,
} from "@/features/chat/utils/chatMentions.util";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  Platform,
  type NativeSyntheticEvent,
  type TextInput,
  type TextInputSelectionChangeEventData,
} from "react-native";

export type ChatComposerSendMeta = {
  /** User ids @mentioned in the outgoing text. */
  mentionUserIds: string[];
};

type Caret = { value: string; pos: number };

export function useChatMentionComposer({
  value,
  onChangeText,
  candidates,
  inputRef,
}: {
  value: string;
  onChangeText: (text: string) => void;
  candidates: readonly ChatMentionCandidate[] | undefined;
  inputRef: React.RefObject<TextInput | null>;
}) {
  const enabled = Boolean(candidates && candidates.length > 0);
  const triggers = useMemo<ChatMentionTrigger[]>(() => {
    const set = new Set<ChatMentionTrigger>();
    for (const c of candidates ?? []) set.add(c.trigger);
    return [...set];
  }, [candidates]);

  // Caret is tracked alongside the value it was reported for, so a stale
  // selection event (fires before/after onChangeText depending on platform)
  // never points into the wrong string.
  const caretRef = useRef<Caret>({ value, pos: value.length });
  const [, force] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);

  const caret = (() => {
    const c = caretRef.current;
    if (c.value === value) return Math.min(c.pos, value.length);
    // Value changed but no selection event yet: if the caret was at the end,
    // keep it at the end; otherwise shift it by the length delta.
    if (c.pos >= c.value.length) return value.length;
    return Math.max(0, Math.min(value.length, c.pos + (value.length - c.value.length)));
  })();

  const active = enabled ? findActiveMentionQuery(value, caret, triggers) : null;
  const open = Boolean(active) && dismissedAt !== active?.start;

  const suggestions = useMemo(
    () => (active && open ? rankMentionCandidates(candidates ?? [], active) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [candidates, active?.trigger, active?.query, open],
  );

  const safeIndex = suggestions.length === 0 ? 0 : Math.min(activeIndex, suggestions.length - 1);

  const onSelectionChange = useCallback(
    (e: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
      const pos = e.nativeEvent.selection?.end ?? 0;
      caretRef.current = { value: caretRef.current.value, pos };
      force((n) => n + 1);
    },
    [],
  );

  /** Wrap the composer's onChangeText so the caret follows typing. */
  const trackChange = useCallback(
    (next: string) => {
      const prev = caretRef.current;
      const prevPos = prev.pos;
      const atEnd = prevPos >= prev.value.length;
      caretRef.current = {
        value: next,
        pos: atEnd
          ? next.length
          : Math.max(0, Math.min(next.length, prevPos + (next.length - prev.value.length))),
      };
      setActiveIndex(0);
      if (dismissedAt != null) {
        const q = findActiveMentionQuery(next, caretRef.current.pos, triggers);
        if (!q || q.start !== dismissedAt) setDismissedAt(null);
      }
    },
    [dismissedAt, triggers],
  );

  const placeCaret = useCallback(
    (pos: number) => {
      const input = inputRef.current as unknown as {
        focus?: () => void;
        setSelection?: (a: number, b: number) => void;
        setSelectionRange?: (a: number, b: number) => void;
      } | null;
      requestAnimationFrame(() => {
        input?.focus?.();
        if (Platform.OS === "web") input?.setSelectionRange?.(pos, pos);
        else input?.setSelection?.(pos, pos);
      });
    },
    [inputRef],
  );

  const select = useCallback(
    (candidate: ChatMentionCandidate) => {
      if (!active) return;
      const handle = resolveCandidateHandle(candidate, candidates ?? []);
      const { text, caret: nextCaret } = applyMentionSelection(value, active, handle);
      caretRef.current = { value: text, pos: nextCaret };
      onChangeText(text);
      setActiveIndex(0);
      placeCaret(nextCaret);
    },
    [active, candidates, value, onChangeText, placeCaret],
  );

  /**
   * Keyboard handling while the menu is open (web / hardware keyboards).
   * Returns true when the key was consumed and must not reach the composer.
   */
  const handleKey = useCallback(
    (key: string): boolean => {
      if (!open || !active) return false;
      if (key === "Escape") {
        setDismissedAt(active.start);
        return true;
      }
      if (suggestions.length === 0) return false;
      if (key === "ArrowDown") {
        setActiveIndex((i) => (i + 1) % suggestions.length);
        return true;
      }
      if (key === "ArrowUp") {
        setActiveIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
        return true;
      }
      if (key === "Enter" || key === "Tab") {
        const c = suggestions[safeIndex];
        if (c) select(c);
        return true;
      }
      return false;
    },
    [open, active, suggestions, safeIndex, select],
  );

  const buildSendMeta = useCallback(
    (text: string): ChatComposerSendMeta => ({
      mentionUserIds: collectMentionedIds(text, candidates ?? []),
    }),
    [candidates],
  );

  const resetCaret = useCallback(() => {
    caretRef.current = { value: "", pos: 0 };
    setDismissedAt(null);
  }, []);

  return {
    enabled,
    open: open && Boolean(active),
    active,
    suggestions,
    activeIndex: safeIndex,
    setActiveIndex,
    select,
    handleKey,
    onSelectionChange,
    trackChange,
    buildSendMeta,
    resetCaret,
  };
}
