/**
 * @mention / #tag engine for chat composers (Slack / WhatsApp style).
 *
 * Pure functions only — the composer hook and suggestion popover build on these.
 *
 *  • `@` → people (thread participants first, then the wider team)
 *  • `#` → trips (or any caller-provided tag source)
 *
 * Mentions are inserted as space-free handles (`@Ismail`, `@Ravi.Kumar`) so
 * they survive plain-text storage and can be highlighted without metadata.
 */

export type ChatMentionTrigger = "@" | "#";

export type ChatMentionCandidate = {
  /** User id for people, trip id for trips, or a sentinel like `@channel`. */
  id: string;
  trigger: ChatMentionTrigger;
  /** Display name shown in the popover. */
  label: string;
  /** Secondary line — role, route, "Not in this chat"… */
  subtitle?: string | null;
  /** Extra strings searched besides the label (trip route, vehicle no.). */
  keywords?: string[];
  /** Person is a participant of the open thread. */
  inThread?: boolean;
  /** ms epoch of their last message in this thread — recency boost. */
  lastActiveAt?: number | null;
  /** `@channel` / `@here` style broadcast entries. */
  broadcast?: boolean;
  /** Optional avatar payload, passed straight through to the popover. */
  avatar?: unknown;
  /** Handle inserted after the trigger. Defaults to a handle derived from `label`. */
  handle?: string;
};

export type ActiveMentionQuery = {
  trigger: ChatMentionTrigger;
  /** Text typed after the trigger (may be empty). */
  query: string;
  /** Index of the trigger character in the text. */
  start: number;
  /** Caret index (end of the query). */
  end: number;
};

/** Characters allowed inside a handle. `_` is excluded — it is italic markdown. */
const HANDLE_CHAR = /[\p{L}\p{N}.\-]/u;
const MAX_QUERY_LEN = 40;

/**
 * Detect an in-progress `@query` / `#query` right before the caret.
 * The trigger must start the text or follow whitespace / an opening bracket,
 * so emails (`a@b.com`) and URLs never pop the menu.
 */
export function findActiveMentionQuery(
  text: string,
  caret: number = text.length,
  triggers: readonly ChatMentionTrigger[] = ["@", "#"],
): ActiveMentionQuery | null {
  if (!text) return null;
  const end = Math.max(0, Math.min(caret, text.length));
  let i = end - 1;
  while (i >= 0 && end - i <= MAX_QUERY_LEN + 1) {
    const ch = text[i]!;
    if ((triggers as readonly string[]).includes(ch)) {
      const before = i === 0 ? "" : text[i - 1]!;
      if (i === 0 || /[\s([{]/.test(before)) {
        return {
          trigger: ch as ChatMentionTrigger,
          query: text.slice(i + 1, end),
          start: i,
          end,
        };
      }
      return null;
    }
    if (!HANDLE_CHAR.test(ch)) return null;
    i -= 1;
  }
  return null;
}

/** `Ravi Kumar` → `Ravi.Kumar`; strips characters that would break the handle. */
export function toMentionHandle(label: string): string {
  const parts = label
    .trim()
    .split(/\s+/)
    .map((p) => [...p].filter((c) => HANDLE_CHAR.test(c)).join(""))
    .filter(Boolean);
  return parts.join(".") || "user";
}

/**
 * Pick the shortest unambiguous handle: first name when it is unique among
 * the candidates, otherwise the full dotted name.
 */
export function resolveCandidateHandle(
  candidate: ChatMentionCandidate,
  all: readonly ChatMentionCandidate[],
): string {
  if (candidate.handle) return candidate.handle;
  if (candidate.trigger !== "@" || candidate.broadcast) {
    return toMentionHandle(candidate.label);
  }
  const first = toMentionHandle(candidate.label.trim().split(/\s+/)[0] ?? "");
  const clash = all.some(
    (c) =>
      c.id !== candidate.id &&
      c.trigger === "@" &&
      toMentionHandle(c.label.trim().split(/\s+/)[0] ?? "").toLowerCase() ===
        first.toLowerCase(),
  );
  return clash ? toMentionHandle(candidate.label) : first;
}

function initialsOf(label: string): string {
  return label
    .trim()
    .split(/[\s.\-]+/)
    .filter(Boolean)
    .map((w) => w[0]!)
    .join("")
    .toLowerCase();
}

function isSubsequence(needle: string, hay: string): boolean {
  let j = 0;
  for (let i = 0; i < hay.length && j < needle.length; i += 1) {
    if (hay[i] === needle[j]) j += 1;
  }
  return j === needle.length;
}

/** 0 = no match. Higher is better. */
export function scoreMentionMatch(candidate: ChatMentionCandidate, query: string): number {
  const q = query.trim().toLowerCase().replace(/[.\-]/g, " ");
  if (!q) return 1;
  const label = candidate.label.toLowerCase();
  const words = label.split(/\s+/).filter(Boolean);
  const qNoSpace = q.replace(/\s+/g, "");

  if (label === q) return 120;
  if (words[0]?.startsWith(q)) return 100;
  if (label.startsWith(q)) return 95;
  if (words.some((w) => w.startsWith(q))) return 80;
  if (initialsOf(candidate.label).startsWith(qNoSpace) && qNoSpace.length >= 2) return 65;
  if (label.includes(q)) return 50;
  const kw = (candidate.keywords ?? []).map((k) => k.toLowerCase());
  if (kw.some((k) => k.startsWith(q))) return 45;
  if (kw.some((k) => k.includes(q))) return 35;
  if (qNoSpace.length >= 2 && isSubsequence(qNoSpace, label.replace(/\s+/g, ""))) return 20;
  return 0;
}

/**
 * Rank candidates for the active query.
 * Ordering: match quality → in this thread → most recently active → A–Z.
 * With an empty query, broadcasts and recent speakers float to the top.
 */
export function rankMentionCandidates(
  candidates: readonly ChatMentionCandidate[],
  active: Pick<ActiveMentionQuery, "trigger" | "query">,
  limit = 6,
): ChatMentionCandidate[] {
  const now = Date.now();
  const scored: { c: ChatMentionCandidate; score: number }[] = [];
  for (const c of candidates) {
    if (c.trigger !== active.trigger) continue;
    const match = scoreMentionMatch(c, active.query);
    if (match <= 0) continue;
    let score = match * 10;
    if (c.inThread) score += 60;
    if (c.lastActiveAt) {
      const days = Math.max(0, (now - c.lastActiveAt) / 86_400_000);
      score += Math.max(0, 40 - days * 4);
    }
    if (c.broadcast) score += active.query ? 0 : 30;
    scored.push({ c, score });
  }
  scored.sort(
    (a, b) => b.score - a.score || a.c.label.localeCompare(b.c.label),
  );
  return scored.slice(0, limit).map((s) => s.c);
}

/** Replace the active `@query` with `@handle ` and return the new text + caret. */
export function applyMentionSelection(
  text: string,
  active: ActiveMentionQuery,
  handle: string,
): { text: string; caret: number } {
  const after = text.slice(active.end);
  const insert = `${active.trigger}${handle}`;
  const needsSpace = !after.startsWith(" ");
  const next = `${text.slice(0, active.start)}${insert}${needsSpace ? " " : ""}${after}`;
  return { text: next, caret: active.start + insert.length + 1 };
}

/** Matches `@handle` / `#handle` tokens at a word boundary. */
export const CHAT_MENTION_TOKEN_RE = /(^|[\s([{])([@#][\p{L}\p{N}][\p{L}\p{N}.\-]*)/gu;

/**
 * Split text into plain / mention segments for rendering.
 * Trailing dots are not part of a handle (`@Ravi.` → `@Ravi` + `.`).
 */
export function splitMentionSegments(
  text: string,
): { text: string; mention?: ChatMentionTrigger }[] {
  if (!text || !/[@#]/.test(text)) return [{ text }];
  const out: { text: string; mention?: ChatMentionTrigger }[] = [];
  let last = 0;
  CHAT_MENTION_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CHAT_MENTION_TOKEN_RE.exec(text)) !== null) {
    let token = m[2]!;
    const trimmed = token.replace(/[.\-]+$/, "");
    if (trimmed.length < 2) continue;
    token = trimmed;
    const start = m.index + m[1]!.length;
    if (start > last) out.push({ text: text.slice(last, start) });
    out.push({ text: token, mention: token[0] as ChatMentionTrigger });
    last = start + token.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out.length > 0 ? out : [{ text }];
}

/**
 * Resolve which `@` candidates are still mentioned in the final text.
 * `picked` is what the user selected from the popover; typed-out handles that
 * match a known candidate are honoured too.
 */
export function collectMentionedIds(
  text: string,
  candidates: readonly ChatMentionCandidate[],
): string[] {
  const handles = new Set(
    splitMentionSegments(text)
      .filter((s) => s.mention === "@")
      .map((s) => s.text.slice(1).toLowerCase()),
  );
  if (handles.size === 0) return [];
  const ids: string[] = [];
  for (const c of candidates) {
    if (c.trigger !== "@" || c.broadcast) continue;
    const h = resolveCandidateHandle(c, candidates).toLowerCase();
    if (handles.has(h) || handles.has(toMentionHandle(c.label).toLowerCase())) {
      ids.push(c.id);
    }
  }
  return [...new Set(ids)];
}

/** True when the text contains `@channel` / `@here` / `@everyone`. */
export function hasBroadcastMention(text: string): boolean {
  return splitMentionSegments(text).some(
    (s) => s.mention === "@" && /^@(channel|here|everyone)$/i.test(s.text),
  );
}
