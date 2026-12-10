function trimOrNull(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").replace(/\s+/g, " ").trim();
  return trimmed ? trimmed : null;
}

/** Standard chips on the Tax Invoice paper. Custom days are entered separately. */
export const PAYMENT_TERM_PRESETS = [
  "Due on Receipt",
  "Net 15",
  "Net 30",
  "Net 45",
  "Net 60",
  "Net 90",
] as const;

export type PaymentTermPreset = (typeof PAYMENT_TERM_PRESETS)[number];

export const CUSTOM_PAYMENT_TERM_LABEL = "Custom";

/** Days implied by a payment-terms phrase. Shared so draft preview and invoice execution do not import each other. */
export function parsePaymentTermDays(paymentTerms: string | null | undefined): number | null {
  const raw = trimOrNull(paymentTerms);
  if (!raw) return null;
  if (/due on receipt/i.test(raw)) return 0;
  const match = /(?:net\s*)?(\d+)/i.exec(raw);
  if (!match) return null;
  const days = Number.parseInt(match[1], 10);
  return Number.isFinite(days) ? days : null;
}

export function formatNetPaymentTerm(days: number): string {
  const n = Math.max(0, Math.floor(days));
  if (n === 0) return "Due on Receipt";
  return `Net ${n}`;
}

export function isPresetPaymentTerm(paymentTerms: string | null | undefined): boolean {
  const raw = trimOrNull(paymentTerms);
  if (!raw) return false;
  return (PAYMENT_TERM_PRESETS as readonly string[]).includes(raw);
}

/** True when the term is a free/custom day count (not one of the preset chips). */
export function isCustomPaymentTerm(paymentTerms: string | null | undefined): boolean {
  const raw = trimOrNull(paymentTerms);
  if (!raw) return false;
  if (isPresetPaymentTerm(raw)) return false;
  const days = parsePaymentTermDays(raw);
  return days != null && days > 0;
}
