/**
 * Driver flow lines stored in `trips.notes` as `[UPDATE|step|iso|message]`.
 * Shared by Pulse Core activity log, Journey Log, and driver chat.
 */
export type TripDriverUpdateNote = {
  step: string;
  timestamp: string;
  message: string;
};

export function parseTripDriverUpdateNotes(
  notes: string | null | undefined,
): TripDriverUpdateNote[] {
  if (!notes) return [];
  return notes
    .split("\n")
    .filter((line) => line.startsWith("[UPDATE|"))
    .map((line) => {
      const inner = line.endsWith("]") ? line.slice(8, -1) : line.slice(8);
      const [step, timestamp, ...msgParts] = inner.split("|");
      return {
        step: String(step ?? "").trim(),
        timestamp: String(timestamp ?? "").trim(),
        message: msgParts.join("|"),
      };
    })
    .filter((row) => row.timestamp && row.message)
    .reverse();
}

export function isDriverStageRevokeUpdate(message: string): boolean {
  const text = String(message ?? "").trim();
  return /^stage revoked\b/i.test(text) || /\bstepped back to\b/i.test(text);
}
