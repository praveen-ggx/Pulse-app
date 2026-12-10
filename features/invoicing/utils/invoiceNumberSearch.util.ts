/**
 * Escape LIKE wildcards so an invoice number is matched literally.
 * Without this, `%` matches any run of characters and `_` matches any one
 * character, so `INV_01` would also flag `INVX01`.
 */
export function escapeIlikeExactMatch(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}
