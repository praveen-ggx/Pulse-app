import type { Router } from "expo-router";

import { ROUTES } from "@/lib/routes";

import type { TripOtherExpenseCategory } from "../types";
import { TRIP_OTHER_EXPENSE_OPTIONS } from "./tripOtherExpenseCategories";

/** Unified driver expense picker — fuel, toll, and other trip costs. */
export type DriverExpenseCategoryNav =
  | "fuel"
  | "toll"
  | TripOtherExpenseCategory;

export type DriverExpenseCategoryOption = {
  value: DriverExpenseCategoryNav;
  label: string;
};

const DRIVER_CATEGORY_COMPACT_LABELS: Partial<Record<DriverExpenseCategoryNav, string>> = {
  challan: "Challan",
  maintenance: "Repair",
  advance: "Advance",
  food: "Food",
  weighbridge: "Weighbridge",
  misc: "Other",
};

export const DRIVER_EXPENSE_CATEGORY_OPTIONS: DriverExpenseCategoryOption[] = [
  { value: "fuel", label: "Fuel" },
  { value: "toll", label: "Toll" },
  ...TRIP_OTHER_EXPENSE_OPTIONS.map((opt) => ({
    value: opt.value,
    label: DRIVER_CATEGORY_COMPACT_LABELS[opt.value] ?? opt.label,
  })),
];

export type DriverExpenseFormKind = "fuel" | "toll" | "other";

export function isTripOtherExpenseCategory(
  value: string,
): value is TripOtherExpenseCategory {
  return TRIP_OTHER_EXPENSE_OPTIONS.some((opt) => opt.value === value);
}

/** Map stored / legacy / cost-category strings to a chip-selectable other category. */
export function normalizeTripOtherExpenseCategory(
  raw: string | null | undefined,
): TripOtherExpenseCategory {
  const trimmed = raw?.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (trimmed && isTripOtherExpenseCategory(trimmed)) return trimmed;

  if (trimmed === "penalty" || trimmed === "fine" || trimmed === "e_challan") {
    return "challan";
  }
  if (trimmed === "repair" || trimmed === "service") return "maintenance";
  if (trimmed === "meal" || trimmed === "stay" || trimmed === "hotel") return "food";
  if (trimmed === "other" || trimmed === "general") return "misc";

  return "parking";
}

export function parseDriverExpenseCategoryParam(
  raw: string | null | undefined,
): TripOtherExpenseCategory {
  const trimmed = raw?.trim();
  if (!trimmed) return "parking";
  return normalizeTripOtherExpenseCategory(trimmed);
}

export function parseDriverExpenseKindParam(
  raw: string | null | undefined,
): DriverExpenseFormKind {
  const trimmed = raw?.trim().toLowerCase();
  if (trimmed === "fuel") return "fuel";
  if (trimmed === "toll") return "toll";
  return "other";
}

/** Expo Router location that stays in the driver tab tree (same as Capture). */
export function driverTripExpenseLocation(opts: {
  tripId: string;
  entryId?: string;
  kind?: DriverExpenseFormKind;
  category?: TripOtherExpenseCategory;
}): { pathname: "/(driver)/trip-expense"; params: Record<string, string> } {
  const params: Record<string, string> = { tripId: opts.tripId };
  if (opts.entryId?.trim()) params.entryId = opts.entryId.trim();
  if (opts.kind && opts.kind !== "other") params.kind = opts.kind;
  if (opts.category?.trim()) params.category = opts.category.trim();
  return { pathname: "/(driver)/trip-expense", params };
}

export function pushDriverTripExpense(
  router: Router,
  tripId: string,
  opts?: {
    kind?: DriverExpenseFormKind;
    category?: TripOtherExpenseCategory;
    entryId?: string;
  },
): void {
  router.push(driverTripExpenseLocation({ tripId, ...opts }) as never);
}

/** New driver expense entries — single route with optional kind/category query. */
export function driverExpenseEntryHref(
  tripId: string,
  opts?: {
    kind?: DriverExpenseFormKind;
    category?: TripOtherExpenseCategory;
    entryId?: string;
  },
): string {
  return ROUTES.driverTripExpense({
    tripId,
    entryId: opts?.entryId,
    kind: opts?.kind && opts.kind !== "other" ? opts.kind : undefined,
    category: opts?.category,
  });
}

export function activeDriverExpenseCategoryValue(
  formKind: DriverExpenseFormKind,
  otherCategory: TripOtherExpenseCategory,
): DriverExpenseCategoryNav {
  if (formKind === "fuel") return "fuel";
  if (formKind === "toll") return "toll";
  return otherCategory;
}

export function navigateDriverExpenseCategory(
  router: Router,
  tripId: string,
  next: DriverExpenseCategoryNav,
  currentForm: DriverExpenseFormKind,
): void {
  if (next === "fuel") {
    if (currentForm !== "fuel") {
      router.replace(driverTripExpenseLocation({ tripId, kind: "fuel" }) as never);
    }
    return;
  }
  if (next === "toll") {
    if (currentForm !== "toll") {
      router.replace(driverTripExpenseLocation({ tripId, kind: "toll" }) as never);
    }
    return;
  }
  if (currentForm !== "other") {
    router.replace(driverTripExpenseLocation({ tripId, category: next }) as never);
  }
}
