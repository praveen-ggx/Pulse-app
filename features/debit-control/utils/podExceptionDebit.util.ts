import {
  POD_EXCEPTION_CHARGE_KEYS,
  POD_EXCEPTION_VENDOR_KEYS,
  type PodChargeLines,
  type PodExceptionLogDraft,
} from "@/features/debit-control/utils/debitControlPod.model";
import { POD_EXCEPTION_CNDN_KEYS } from "@/features/debit-control/utils/podExceptionCnDn.util";
import { readPodValidationPayload } from "@/features/debit-control/utils/podChargeTotals.util";

function money(value: unknown): number {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function podChargeHasDebit(lines: PodChargeLines | null | undefined): boolean {
  if (!lines) return false;
  return POD_EXCEPTION_CNDN_KEYS.some((key) => money(lines[key]) > 0);
}

export function podDebitIdentified(
  client: PodChargeLines | null | undefined,
  vendor: PodChargeLines | null | undefined,
): boolean {
  return podChargeHasDebit(client) || podChargeHasDebit(vendor);
}

/** Latest validate/draft payload: debit only when an exception amount was captured. */
export function podDebitIdentifiedFromPayload(payload: unknown): boolean {
  const parsed = readPodValidationPayload(payload);
  return parsed ? podDebitIdentified(parsed.clientCharges, parsed.vendorCharges) : false;
}

type PodExceptionChargeKey = (typeof POD_EXCEPTION_CHARGE_KEYS)[number];

function logAmountEntered(value: string): boolean {
  const raw = String(value ?? "").trim();
  return raw !== "" && Number(raw) !== 0;
}

/**
 * Remove one logged debit line (client + vendor; late delivery also drops its date).
 * "0" is an explicit clear on save — empty would keep the stored amount.
 * When no line is left, every amount becomes "0" so the POD saves as No debit.
 */
export function deletePodExceptionCharge(
  log: PodExceptionLogDraft,
  charge: PodExceptionChargeKey,
): PodExceptionLogDraft {
  const next: PodExceptionLogDraft = {
    ...log,
    [charge]: "0",
    [POD_EXCEPTION_VENDOR_KEYS[charge]]: "0",
  };
  if (charge === "delay") next.actualDeliveryDate = "";
  const anyLeft =
    POD_EXCEPTION_CHARGE_KEYS.some(
      (key) => logAmountEntered(next[key]) || logAmountEntered(next[POD_EXCEPTION_VENDOR_KEYS[key]]),
    ) || next.actualDeliveryDate.trim() !== "";
  if (anyLeft) return next;
  const cleared: PodExceptionLogDraft = { ...next, actualDeliveryDate: "" };
  for (const key of POD_EXCEPTION_CHARGE_KEYS) {
    cleared[key] = "0";
    cleared[POD_EXCEPTION_VENDOR_KEYS[key]] = "0";
  }
  return cleared;
}
