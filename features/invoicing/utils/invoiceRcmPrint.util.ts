/** Printed marks for reverse-charge (RCM) tax invoices — match ops invoice wording. */

export const RCM_REVERSE_CHARGE_NOTE = "TAX PAYABLE ON REVERSE CHARGE-YES";
export const RCM_INVOICE_MARK = "RCM INVOICE";

export function composeRcmNotes(userNotes: string, reverseCharge: boolean): string {
  const trimmed = (userNotes ?? "").trim();
  if (!reverseCharge) return trimmed;
  if (!trimmed) return RCM_REVERSE_CHARGE_NOTE;
  if (/reverse\s*charge/i.test(trimmed)) return trimmed;
  return `${trimmed}\n${RCM_REVERSE_CHARGE_NOTE}`;
}

export function composeRcmTerms(terms: string, reverseCharge: boolean): string {
  const trimmed = (terms ?? "").trim();
  if (!reverseCharge) return trimmed;
  if (!trimmed) return RCM_INVOICE_MARK;
  if (/rcm\s*invoice/i.test(trimmed)) return trimmed;
  return `${trimmed}\n${RCM_INVOICE_MARK}`;
}

/** Remove only the auto RCM note line — leave any other notes the user typed. */
export function stripRcmNotes(userNotes: string): string {
  return (userNotes ?? "")
    .split(/\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line.toUpperCase() !== RCM_REVERSE_CHARGE_NOTE)
    .join("\n");
}

/** Remove only the auto RCM INVOICE line — leave other terms editable text. */
export function stripRcmTerms(terms: string): string {
  return (terms ?? "")
    .split(/\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line.toUpperCase() !== RCM_INVOICE_MARK)
    .join("\n");
}
