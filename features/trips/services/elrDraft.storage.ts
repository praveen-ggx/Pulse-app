import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  ELR_MAX_EXTRA_ENTRIES,
  ELR_SOURCE_DOCUMENT_TYPES,
  emptyElrCompletionDraft,
  type ElrCompletionDraft,
  type ElrDraftSourceDocument,
  type ElrSourceDocumentType,
} from "@/features/trips/services/elrCompletion.util";

/** Choice fields only take one of their options; anything else stays empty. */
const CHOICE_OPTIONS: Partial<Record<keyof ElrCompletionDraft, readonly string[]>> = {
  consignorGst: ["registered", "unregistered"],
  consigneeGst: ["registered", "unregistered"],
  transporterGst: ["registered", "unregistered"],
  weightUnit: ["kg", "tons"],
  sourceDocumentType: ELR_SOURCE_DOCUMENT_TYPES.map((type) => type.id),
};

const SOURCE_DOCUMENT_IDS: readonly string[] = ELR_SOURCE_DOCUMENT_TYPES.map((type) => type.id);

function parseExtraDocuments(value: unknown): ElrDraftSourceDocument[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .slice(0, ELR_MAX_EXTRA_ENTRIES)
    .map((item) => ({
      type: (typeof item.type === "string" && SOURCE_DOCUMENT_IDS.includes(item.type)
        ? item.type
        : "") as ElrSourceDocumentType,
      number: typeof item.number === "string" ? item.number : "",
      date: typeof item.date === "string" ? item.date : "",
      ewayBillNumbers: parseEwayList(item.ewayBillNumbers),
    }));
}

function parseEwayList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .slice(0, ELR_MAX_EXTRA_ENTRIES + 1);
}

const keyFor = (tripId: string) => `elr-draft:v1:${tripId.trim()}`;

/** Restores a saved E-LR draft. Incomplete JSON becomes null. */
export function parseElrDraft(raw: string | null): ElrCompletionDraft | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof ElrCompletionDraft, unknown>>;
    if (!parsed || typeof parsed !== "object") return null;
    const base = emptyElrCompletionDraft();
    const next = { ...base };
    for (const key of Object.keys(base) as Array<keyof ElrCompletionDraft>) {
      const value = parsed[key];
      if (typeof value !== "string") continue;
      const options = CHOICE_OPTIONS[key];
      if (options && !options.includes(value)) continue;
      (next as Record<keyof ElrCompletionDraft, unknown>)[key] = value;
    }
    next.extraSourceDocuments = parseExtraDocuments(parsed.extraSourceDocuments);
    next.extraEwayBillNumbers = parseEwayList(parsed.extraEwayBillNumbers).slice(0, ELR_MAX_EXTRA_ENTRIES);
    return next;
  } catch {
    return null;
  }
}

export async function readElrDraft(tripId: string): Promise<ElrCompletionDraft | null> {
  if (!tripId.trim()) return null;
  return parseElrDraft(await AsyncStorage.getItem(keyFor(tripId)));
}

/** Stores LR answers for this trip only. Does not write trips, clients, or vehicles. */
export async function writeElrDraft(tripId: string, draft: ElrCompletionDraft): Promise<void> {
  const id = tripId.trim();
  if (!id) return;
  await AsyncStorage.setItem(keyFor(id), JSON.stringify(draft));
}

export async function clearElrDraft(tripId: string): Promise<void> {
  const id = tripId.trim();
  if (!id) return;
  await AsyncStorage.removeItem(keyFor(id));
}
