/**
 * Offline Add trip — payment-only accounting tip for the driver's own book.
 * DCO → dco_self book. Independent DRIVER → driver_indie book.
 * Not Pulse fleet planning: marked so Trips counts stay operational-only (+N self).
 */
import {
  dcoSelfIssueKey,
  issueDcoSelfReceivable,
  upsertDcoSelfParty,
} from "@/features/dco-self/services/dcoSelfReceivable.service";
import {
  driverIndieIssueKey,
  issueDriverIndieReceivable,
  upsertDriverIndieParty,
} from "@/features/driver-indie/services/driverIndieReceivable.service";
import { rememberDriverOfflineParty } from "@/features/drivers/offline/driverOfflineParty";
import * as driversService from "@/features/drivers/services/drivers.service";
import {
  SELF_ACCOUNTING_NOTE_MARKER,
  applyDcoPartyTagToNotes,
  applySelfAccountingMarkerToNotes,
  isSelfAccountingTrip,
} from "@/features/drivers/utils/dcoTripPartyTag.util";
import {
  applyMemoBillToNotes,
  normalizeTripDateYmd,
  parseMemoBillFromNotes,
  todayTripDateYmd,
  tripDateYmdToIso,
  type DriverMemoBillExtras,
} from "@/features/drivers/utils/driverMemoBill.util";
import { getMyDriverOperatingMode } from "@/features/driver/services/driverOperatingMode.service";
import {
  canManageDcoSelfBook,
  canManageIndieBook,
} from "@/features/drivers/domain/driverOperatingMode";
import {
  ensureDcoWorkspace,
  ensureIndieSelfWorkspace,
  getOrganizationsForUser,
} from "@/features/organization/services/organization.service";
import { supabase } from "@/lib/supabase";
import * as tripsService from "@/features/trips/services/trips.service";
import type { TripRow } from "@/features/trips/services/trips.service";

export type OfflinePaymentTripBook = "dco_self" | "driver_indie";

export type CreateOfflinePaymentTripInput = {
  userId: string;
  party: { id?: string | null; name: string; phone?: string | null };
  yieldAmount: number;
  pickup: string;
  drop: string;
  pickupLat?: number | null;
  pickupLon?: number | null;
  dropLat?: number | null;
  dropLon?: number | null;
  /** Trip / memo calendar day (YYYY-MM-DD). Defaults to today. */
  tripDate?: string | null;
  book: OfflinePaymentTripBook;
  /** Preferred drivers.id when the caller already knows it. */
  driverId?: string | null;
  /** Indie book: org that owns the driver row used for trip insert. */
  organizationId?: string | null;
};

function resolveTipTimestamps(tripDate?: string | null): {
  pickupDate: string;
  atIso: string;
} {
  const pickupDate = normalizeTripDateYmd(tripDate) ?? todayTripDateYmd();
  return { pickupDate, atIso: tripDateYmdToIso(pickupDate) };
}

export type CreateOfflinePaymentTripResult = {
  error: Error | null;
  tripId: string | null;
  receivableId: string | null;
  pending?: boolean;
};

function isServerPartyId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    id,
  );
}

function normalizePlace(value: string): string {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function mapOfflineTripCreateError(
  error: Error | null | undefined,
  book: OfflinePaymentTripBook,
): Error {
  const msg = String(error?.message ?? "").trim();
  if (/dco_not_employee_driver/i.test(msg)) {
    return new Error(
      "Could not save this trip. These records are not fleet assignments — try again.",
    );
  }
  if (/trips_dco_consistency_check/i.test(msg)) {
    return new Error(
      book === "dco_self"
        ? "Could not save this Self tip. Your DCO payee profile is required — open Wallet again and retry."
        : "Could not save this Self-Managed trip. Retry without a DCO operating mode conflict.",
    );
  }
  if (/driver_indie_denied|driver_indie_party_denied/i.test(msg)) {
    return new Error(
      "Could not open this Self-Managed trip on your receivables book. Check you are signed in as an independent driver.",
    );
  }
  return error ?? new Error("Could not create the trip.");
}

/** Caller-owned dco_payees.id — required for operating_mode=DCO inserts. */
async function resolveCallerDcoPayeeId(
  userId: string,
): Promise<{ id: string | null; error: Error | null }> {
  const uid = String(userId ?? "").trim();
  if (!uid) return { id: null, error: new Error("Sign in to add a trip.") };
  const { data, error } = await supabase()
    .from("dco_payees")
    .select("id")
    .eq("user_id", uid)
    .maybeSingle();
  if (error) {
    return { id: null, error: new Error(error.message) };
  }
  const id = String((data as { id?: string | null } | null)?.id ?? "").trim();
  if (!id) {
    return {
      id: null,
      error: new Error(
        "Your DCO payee profile is not ready yet. Finish DCO setup, then try Add trip again.",
      ),
    };
  }
  return { id, error: null };
}

/**
 * Self tip (independent DRIVER book) inserts as FLEET (never DCO operating_mode).
 * Prefer a real drivers row, but org alone is enough — driver_id may be null.
 * Phone-assignment stubs (tracking_only) are never used as driver_id.
 */
async function resolveIndieWorkspaceOrgId(): Promise<{
  organizationId: string | null;
  error: Error | null;
}> {
  const listed = await getOrganizationsForUser();
  if (!listed.error) {
    const id = String(listed.organizations[0]?.id ?? "").trim();
    if (id) return { organizationId: id, error: null };
  }

  const ensured = await ensureIndieSelfWorkspace();
  if (!ensured.error && ensured.organization?.id) {
    return { organizationId: String(ensured.organization.id), error: null };
  }

  return {
    organizationId: null,
    error:
      ensured.error ??
      listed.error ??
      new Error(
        "Could not open your Self-Managed trip workspace. Open Wallet and try again.",
      ),
  };
}

async function resolveIndieTripActor(input: {
  userId: string;
  driverId: string | null;
  organizationId: string | null;
}): Promise<{
  driverId: string | null;
  organizationId: string | null;
  error: Error | null;
}> {
  const preferredDriver = String(input.driverId ?? "").trim() || null;
  const preferredOrg = String(input.organizationId ?? "").trim() || null;
  if (preferredDriver && preferredOrg) {
    return { driverId: preferredDriver, organizationId: preferredOrg, error: null };
  }

  // Best-effort: link roster rows by phone before concluding there is no profile.
  await driversService.syncLinkedDriverRowsForCurrentUser().catch(() => undefined);

  const linked = await driversService.getLinkedDriversForCurrentUser(input.userId);
  if (linked.error) {
    return { driverId: null, organizationId: null, error: linked.error };
  }
  const all = linked.drivers ?? [];
  const roster = all.filter((d) => d.tracking_only !== true);
  const preferred =
    (preferredDriver
      ? roster.find((d) => String(d.id) === preferredDriver)
      : null) ??
    roster.find((d) => !d.left_at) ??
    roster[0] ??
    null;

  let driverId = preferred ? String(preferred.id) : preferredDriver;
  let organizationId =
    preferredOrg ||
    (preferred ? String(preferred.organization_id ?? "").trim() || null : null);

  // tracking_only stubs: use only for workspace org, never as driver_id.
  if (!organizationId) {
    const stub =
      all.find((d) => !d.left_at) ?? all.find((d) => d.tracking_only === true) ?? all[0] ?? null;
    organizationId = stub
      ? String(stub.organization_id ?? "").trim() || null
      : null;
  }

  if (!organizationId) {
    const workspace = await resolveIndieWorkspaceOrgId();
    if (workspace.error || !workspace.organizationId) {
      return {
        driverId: null,
        organizationId: null,
        error:
          workspace.error ??
          new Error(
            "Could not open your Self-Managed trip workspace. Open Wallet and try again.",
          ),
      };
    }
    organizationId = workspace.organizationId;
  }

  return { driverId, organizationId, error: null };
}

/** Self-Reported book follows server operating mode — never treat a DCO Self tip as indie offline. */
async function resolveSelfTipBook(
  preferred: OfflinePaymentTripBook,
): Promise<OfflinePaymentTripBook> {
  const { mode, error } = await getMyDriverOperatingMode();
  if (error || !mode) return preferred;
  if (canManageDcoSelfBook(mode)) return "dco_self";
  if (canManageIndieBook(mode)) return "driver_indie";
  return preferred;
}

function partyTagNotes(input: {
  tagId: string;
  partyName: string;
  yieldAmount: number;
}): string {
  return applySelfAccountingMarkerToNotes(
    applyDcoPartyTagToNotes(null, {
      id: input.tagId,
      name: input.partyName,
      billed: input.yieldAmount,
      entered: true,
    }),
  );
}

export async function createDriverOfflinePaymentTrip(
  input: CreateOfflinePaymentTripInput,
): Promise<CreateOfflinePaymentTripResult> {
  const userId = String(input.userId ?? "").trim();
  const partyName = String(input.party?.name ?? "").trim();
  const pickup = normalizePlace(input.pickup);
  const drop = normalizePlace(input.drop);
  const yieldAmount = Math.round(Number(input.yieldAmount) || 0);

  if (!userId) return { error: new Error("Sign in to add a trip."), tripId: null, receivableId: null };
  if (!partyName) {
    return { error: new Error("Tag a party for this trip."), tripId: null, receivableId: null };
  }
  if (yieldAmount <= 0) {
    return { error: new Error("Enter a yield greater than zero."), tripId: null, receivableId: null };
  }
  if (!pickup) {
    return { error: new Error("Add a pickup location."), tripId: null, receivableId: null };
  }
  if (!drop) {
    return { error: new Error("Add a drop location."), tripId: null, receivableId: null };
  }

  await rememberDriverOfflineParty({
    name: partyName,
    phone: input.party.phone ?? null,
  }).catch(() => undefined);

  const coords = {
    pickupLat: input.pickupLat ?? null,
    pickupLon: input.pickupLon ?? null,
    dropLat: input.dropLat ?? null,
    dropLon: input.dropLon ?? null,
  };

  const book = await resolveSelfTipBook(input.book);

  if (book === "dco_self") {
    return createDcoSelfOfflineTrip({
      userId,
      partyName,
      partyIdHint: String(input.party.id ?? "").trim() || null,
      partyPhone: input.party.phone ?? null,
      yieldAmount,
      pickup,
      drop,
      ...coords,
      tripDate: input.tripDate ?? null,
      driverId: String(input.driverId ?? "").trim() || null,
    });
  }

  return createIndieOfflineTrip({
    userId,
    partyName,
    partyIdHint: String(input.party.id ?? "").trim() || null,
    partyPhone: input.party.phone ?? null,
    yieldAmount,
    pickup,
    drop,
    ...coords,
    tripDate: input.tripDate ?? null,
    driverId: String(input.driverId ?? "").trim() || null,
    organizationId: String(input.organizationId ?? "").trim() || null,
  });
}

async function createDcoSelfOfflineTrip(input: {
  userId: string;
  partyName: string;
  partyIdHint: string | null;
  partyPhone: string | null;
  yieldAmount: number;
  pickup: string;
  drop: string;
  pickupLat: number | null;
  pickupLon: number | null;
  dropLat: number | null;
  dropLon: number | null;
  tripDate?: string | null;
  driverId: string | null;
}): Promise<CreateOfflinePaymentTripResult> {
  const ws = await ensureDcoWorkspace();
  if (ws.error || !ws.organization?.id) {
    return {
      error: ws.error ?? new Error("Could not open your Self workspace."),
      tripId: null,
      receivableId: null,
    };
  }
  const orgId = ws.organization.id;

  const upserted = await upsertDcoSelfParty({
    name: input.partyName,
    phone: input.partyPhone,
  });
  const partyBId = String(upserted.party?.id ?? "").trim();
  const tagId =
    (isServerPartyId(partyBId) ? partyBId : null) ||
    (input.partyIdHint && input.partyIdHint.length > 0 ? input.partyIdHint : null) ||
    partyBId ||
    `offline:${input.partyName.toLowerCase().replace(/\s+/g, "-")}`;

  const payee = await resolveCallerDcoPayeeId(input.userId);
  if (payee.error || !payee.id) {
    return {
      error: payee.error ?? new Error("Could not resolve your DCO payee profile."),
      tripId: null,
      receivableId: null,
    };
  }

  const { pickupDate, atIso } = resolveTipTimestamps(input.tripDate);
  const notes = partyTagNotes({
    tagId,
    partyName: input.partyName,
    yieldAmount: input.yieldAmount,
  });

  // Self workspace tip — DCO + dco_payee_id satisfies trips_dco_consistency_check.
  const tripPayload: tripsService.CreateTripData = {
    pickup_area: input.pickup,
    drop_location: input.drop,
    pickup_lat: input.pickupLat,
    pickup_lon: input.pickupLon,
    drop_lat: input.dropLat,
    drop_lon: input.dropLon,
    client_name: input.partyName,
    client_price: input.yieldAmount,
    status: "completed",
    started_at: atIso,
    completed_at: atIso,
    pickup_date: pickupDate,
    skipAssignmentConflictCheck: true,
    driver_id: input.driverId,
    notes,
    owner_user_id: input.userId,
    created_by_user_id: input.userId,
    trip_payout_mode: "asset",
    operating_mode: "DCO",
    dco_payee_id: payee.id,
    supplier_id: null,
  };

  let created = await tripsService.createTrip(orgId, input.userId, tripPayload);
  if (
    created.error &&
    /dco_not_employee_driver/i.test(created.error.message) &&
    tripPayload.driver_id
  ) {
    created = await tripsService.createTrip(orgId, input.userId, {
      ...tripPayload,
      driver_id: null,
    });
  }
  if (created.error || !created.trip?.id) {
    return {
      error: mapOfflineTripCreateError(created.error, "dco_self"),
      tripId: null,
      receivableId: null,
    };
  }
  const tripId = created.trip.id;

  if (!isServerPartyId(partyBId) || upserted.pending) {
    return {
      error: upserted.error,
      tripId,
      receivableId: null,
      pending: true,
    };
  }

  const issued = await issueDcoSelfReceivable({
    partyBId,
    billed: input.yieldAmount,
    idempotencyKey: dcoSelfIssueKey(tripId),
    tripId,
    partyALabel: input.partyName,
  });
  return {
    error: issued.error,
    tripId,
    receivableId: issued.receivableId,
    pending: issued.pending,
  };
}

async function createIndieOfflineTrip(input: {
  userId: string;
  partyName: string;
  partyIdHint: string | null;
  partyPhone: string | null;
  yieldAmount: number;
  pickup: string;
  drop: string;
  pickupLat: number | null;
  pickupLon: number | null;
  dropLat: number | null;
  dropLon: number | null;
  tripDate?: string | null;
  driverId: string | null;
  organizationId: string | null;
}): Promise<CreateOfflinePaymentTripResult> {
  const actor = await resolveIndieTripActor({
    userId: input.userId,
    driverId: input.driverId,
    organizationId: input.organizationId,
  });
  if (actor.error || !actor.organizationId) {
    return {
      error:
        actor.error ?? new Error("Could not open your Self-Managed trip workspace."),
      tripId: null,
      receivableId: null,
    };
  }

  const upserted = await upsertDriverIndieParty({
    name: input.partyName,
    phone: input.partyPhone,
  });
  const partyId = String(upserted.party?.id ?? "").trim();
  const tagId =
    (isServerPartyId(partyId) ? partyId : null) ||
    input.partyIdHint ||
    partyId ||
    `offline:${input.partyName.toLowerCase().replace(/\s+/g, "-")}`;

  const { pickupDate, atIso } = resolveTipTimestamps(input.tripDate);
  const notes = partyTagNotes({
    tagId,
    partyName: input.partyName,
    yieldAmount: input.yieldAmount,
  });

  // Independent DRIVER book — FLEET + no dco_payee_id (trips_dco_consistency_check).
  // Same self-accounting marker so Trips stays operational and +N self shows separately.
  const tripPayload: tripsService.CreateTripData = {
    pickup_area: input.pickup,
    drop_location: input.drop,
    pickup_lat: input.pickupLat,
    pickup_lon: input.pickupLon,
    drop_lat: input.dropLat,
    drop_lon: input.dropLon,
    client_name: input.partyName,
    client_price: input.yieldAmount,
    status: "completed",
    started_at: atIso,
    completed_at: atIso,
    pickup_date: pickupDate,
    skipAssignmentConflictCheck: true,
    driver_id: actor.driverId,
    notes,
    owner_user_id: input.userId,
    created_by_user_id: input.userId,
    trip_payout_mode: "asset",
    operating_mode: "FLEET",
    supplier_id: null,
  };

  let created = await tripsService.createTrip(
    actor.organizationId,
    input.userId,
    tripPayload,
  );
  if (
    created.error &&
    tripPayload.driver_id &&
    /dco_not_employee_driver|driver_not_in_org|drivers_organization|fk_trips_driver/i.test(
      created.error.message,
    )
  ) {
    created = await tripsService.createTrip(actor.organizationId, input.userId, {
      ...tripPayload,
      driver_id: null,
    });
  }
  if (created.error || !created.trip?.id) {
    return {
      error: mapOfflineTripCreateError(created.error, "driver_indie"),
      tripId: null,
      receivableId: null,
    };
  }
  const tripId = created.trip.id;

  if (!isServerPartyId(partyId) || upserted.pending) {
    return {
      error: upserted.error,
      tripId,
      receivableId: null,
      pending: true,
    };
  }

  const issued = await issueDriverIndieReceivable({
    partyId,
    billed: input.yieldAmount,
    idempotencyKey: driverIndieIssueKey(tripId),
    tripId,
    partyLabel: input.partyName,
  });
  return {
    error: issued.error,
    tripId,
    receivableId: issued.receivableId,
    pending: issued.pending,
  };
}

const SELF_TIP_SELECT =
  "id, organization_id, driver_id, owner_user_id, created_by_user_id, trip_number, status, source, operating_mode, pickup_area, drop_location, pickup_date, pickup_lat, pickup_lon, drop_lat, drop_lon, notes, client_id, client_name, client_price, started_at, completed_at, created_at, updated_at, deleted_at";

/**
 * Self tips may live on the DCO Self workspace (not a linked fleet org) and
 * sometimes with driver_id null — merge these into Wallet so the list is not empty.
 */
export async function listSelfAccountingTripsForUser(
  userId: string,
): Promise<{ error: Error | null; trips: TripRow[] }> {
  const uid = String(userId ?? "").trim();
  if (!uid) return { error: null, trips: [] };

  // Avoid PostgREST `ilike` on HTML markers — fetch owner rows, filter client-side.
  const { data, error } = await supabase()
    .from("trips")
    .select(SELF_TIP_SELECT)
    .or(`owner_user_id.eq.${uid},created_by_user_id.eq.${uid}`)
    .is("deleted_at", null)
    .order("completed_at", { ascending: false })
    .limit(400);

  if (error) return { error: new Error(error.message), trips: [] };
  const rows = ((data ?? []) as TripRow[]).filter((t) => {
    if (!isSelfAccountingTrip(t)) return false;
    // Marker constant kept so call sites stay aligned if notes shape changes.
    return String(t.notes ?? "").includes(SELF_ACCOUNTING_NOTE_MARKER);
  });
  return { error: null, trips: rows };
}

export async function updateDriverSelfAccountingTrip(input: {
  tripId: string;
  userId: string;
  partyName: string;
  partyIdHint?: string | null;
  yieldAmount: number;
  pickup: string;
  drop: string;
  pickupLat?: number | null;
  pickupLon?: number | null;
  dropLat?: number | null;
  dropLon?: number | null;
  tripDate?: string | null;
}): Promise<{ error: Error | null; linkedMemoSynced?: boolean }> {
  const tripId = String(input.tripId ?? "").trim();
  const uid = String(input.userId ?? "").trim();
  const partyName = String(input.partyName ?? "").trim();
  const pickup = normalizePlace(input.pickup);
  const drop = normalizePlace(input.drop);
  const yieldAmount = Math.round(Number(input.yieldAmount) || 0);
  if (!tripId || !uid) return { error: new Error("Missing trip.") };
  if (!partyName) return { error: new Error("Tag a party for this tip.") };
  if (yieldAmount <= 0) return { error: new Error("Enter a yield greater than zero.") };
  if (!pickup || !drop) return { error: new Error("Add pickup and drop.") };

  const tagId =
    (input.partyIdHint && isServerPartyId(input.partyIdHint) ? input.partyIdHint : null) ||
    `offline:${partyName.toLowerCase().replace(/\s+/g, "-")}`;

  const { data: existing, error: existingError } = await supabase()
    .from("trips")
    .select("notes")
    .eq("id", tripId)
    .or(`owner_user_id.eq.${uid},created_by_user_id.eq.${uid}`)
    .is("deleted_at", null)
    .maybeSingle();
  if (existingError) return { error: new Error(existingError.message) };

  const { pickupDate, atIso } = resolveTipTimestamps(input.tripDate);
  let notes = partyTagNotes({ tagId, partyName, yieldAmount });
  const priorMemo = parseMemoBillFromNotes(
    (existing as { notes?: string | null } | null)?.notes,
  );
  let linkedMemoSynced = false;
  if (priorMemo) {
    // Omnichannel: tip date/party/yield stay the memo bill source of truth.
    notes = applyMemoBillToNotes(notes, {
      ...priorMemo,
      issuedAt: atIso,
    });
    linkedMemoSynced = true;
  }

  const { data, error } = await supabase()
    .from("trips")
    .update({
      client_name: partyName,
      client_price: yieldAmount,
      pickup_area: pickup,
      drop_location: drop,
      pickup_lat: input.pickupLat ?? null,
      pickup_lon: input.pickupLon ?? null,
      drop_lat: input.dropLat ?? null,
      drop_lon: input.dropLon ?? null,
      pickup_date: pickupDate,
      started_at: atIso,
      completed_at: atIso,
      notes,
    })
    .eq("id", tripId)
    .or(`owner_user_id.eq.${uid},created_by_user_id.eq.${uid}`)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) return { error: new Error(error.message) };
  if (!data?.id) return { error: new Error("Could not update this trip.") };
  return { error: null, linkedMemoSynced };
}

/** Persist memo bill extras on a Self tip (keeps party + self markers intact). */
export async function saveDriverSelfMemoBill(input: {
  tripId: string;
  userId: string;
  extras: DriverMemoBillExtras;
}): Promise<{ error: Error | null; tipDateSynced?: boolean }> {
  const tripId = String(input.tripId ?? "").trim();
  const uid = String(input.userId ?? "").trim();
  if (!tripId || !uid) return { error: new Error("Missing tip.") };

  const { data: existing, error: existingError } = await supabase()
    .from("trips")
    .select("id, notes, pickup_date")
    .eq("id", tripId)
    .or(`owner_user_id.eq.${uid},created_by_user_id.eq.${uid}`)
    .is("deleted_at", null)
    .maybeSingle();
  if (existingError) return { error: new Error(existingError.message) };
  if (!existing?.id) return { error: new Error("Could not find this trip.") };

  const { pickupDate, atIso } = resolveTipTimestamps(
    input.extras.issuedAt ??
      (existing as { pickup_date?: string | null }).pickup_date,
  );
  const notes = applySelfAccountingMarkerToNotes(
    applyMemoBillToNotes((existing as { notes?: string | null }).notes, {
      ...input.extras,
      issuedAt: atIso,
    }),
  );

  const priorYmd = normalizeTripDateYmd(
    (existing as { pickup_date?: string | null }).pickup_date,
  );
  const tipDateSynced = priorYmd !== pickupDate;

  const { data, error } = await supabase()
    .from("trips")
    .update({
      notes,
      pickup_date: pickupDate,
      started_at: atIso,
      completed_at: atIso,
    })
    .eq("id", tripId)
    .or(`owner_user_id.eq.${uid},created_by_user_id.eq.${uid}`)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) return { error: new Error(error.message) };
  if (!data?.id) return { error: new Error("Could not save memo.") };
  return { error: null, tipDateSynced };
}

export async function deleteDriverSelfAccountingTrip(input: {
  tripId: string;
  userId: string;
}): Promise<{ error: Error | null }> {
  const tripId = String(input.tripId ?? "").trim();
  const uid = String(input.userId ?? "").trim();
  if (!tripId || !uid) return { error: new Error("Missing trip.") };

  const { data, error } = await supabase()
    .from("trips")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", tripId)
    .or(`owner_user_id.eq.${uid},created_by_user_id.eq.${uid}`)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) return { error: new Error(error.message) };
  if (!data?.id) {
    return {
      error: new Error(
        "Could not delete this tip. You may not have permission, or it was already removed.",
      ),
    };
  }
  return { error: null };
}

/** Merge driver-list trips with owner-scoped Self tips (dedupe by id). */
export function mergeTripsWithSelfAccountingTips(
  driverTrips: readonly TripRow[],
  selfTips: readonly TripRow[],
): TripRow[] {
  const byId = new Map<string, TripRow>();
  for (const t of driverTrips) {
    const id = String(t.id ?? "").trim();
    if (id) byId.set(id, t);
  }
  for (const t of selfTips) {
    const id = String(t.id ?? "").trim();
    if (!id) continue;
    if (!byId.has(id)) byId.set(id, t);
  }
  return [...byId.values()];
}

