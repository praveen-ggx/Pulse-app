/**
 * Slack-style multi-file grouping: back-to-back document messages from the same
 * sender (same caption, within a short gap) render as ONE message whose files
 * sit side by side in a single row, instead of one stacked card per message.
 *
 * Only "plain" followers are folded in — a follower with its own reactions,
 * reply quote, or failed-send state keeps its own row so nothing is hidden.
 */
export const DOC_RUN_MAX_GAP_MS = 5 * 60 * 1000;

export type DocumentRunResult<T> = {
  /** Lead message id → every message in the run (lead first). Only runs of 2+. */
  runs: Map<string, T[]>;
  /** Folded-in follower id → lead message id. */
  leadOf: Map<string, string>;
};

export function buildDocumentRuns<T extends { id: string }>(
  messages: readonly T[],
  options: {
    isDocument: (message: T) => boolean;
    senderKey: (message: T) => string;
    caption: (message: T) => string;
    createdAt: (message: T) => string;
    /** False when the message carries state that must stay on its own row. */
    canFold: (message: T) => boolean;
    maxGapMs?: number;
  },
): DocumentRunResult<T> {
  const maxGap = options.maxGapMs ?? DOC_RUN_MAX_GAP_MS;
  const runs = new Map<string, T[]>();
  const leadOf = new Map<string, string>();
  let current: T[] = [];

  const flush = () => {
    if (current.length >= 2) {
      const leadId = current[0]!.id;
      runs.set(leadId, current);
      for (let i = 1; i < current.length; i += 1) leadOf.set(current[i]!.id, leadId);
    }
    current = [];
  };

  for (const message of messages) {
    if (!options.isDocument(message)) {
      flush();
      continue;
    }
    const prev = current[current.length - 1];
    const ts = Date.parse(options.createdAt(message));
    const prevTs = prev ? Date.parse(options.createdAt(prev)) : NaN;
    const joins =
      prev != null &&
      options.canFold(message) &&
      options.senderKey(message) === options.senderKey(prev) &&
      options.caption(message) === options.caption(prev) &&
      Number.isFinite(ts) &&
      Number.isFinite(prevTs) &&
      ts - prevTs <= maxGap;
    if (joins) {
      current.push(message);
    } else {
      flush();
      current = [message];
    }
  }
  flush();
  return { runs, leadOf };
}
