/**
 * Trip chat document hub — list + upload trip, vehicle, and driver docs for sharing in-thread.
 */
import {
  DRIVER_IDENTITY_LABELS,
  isDriverIdentityDocType,
} from "@/features/drivers/utils/driverIdentityDocuments.util";
import { getDriverById } from "@/features/drivers/services/drivers.service";
import {
  fetchComplianceDriverDocsForTrips,
  fetchComplianceVehicleVaultForTrips,
} from "@/features/tripCompliance/services/complianceListFacts.service";
import {
  getDocumentsByTripId,
  uploadTripDocument,
  type TripDocumentType,
} from "@/features/trips/services/tripDocuments.service";
import {
  DOCUMENT_LABELS,
  DOCUMENT_SHORT_LABELS,
  isVehicleComplianceDocType,
  VEHICLE_UPLOAD_CHOOSER_ORDER,
  type VehicleDocuments,
} from "@/features/vehicles/utils/vehicleDocuments.util";
import { resolveAvatarPublicUrl } from "@/lib/avatarUpload";
import { supabase } from "@/lib/supabase";

export type ChatHubEntityType = "trip" | "vehicle" | "driver";

export interface ChatHubDocument {
  id: string;
  key: string;
  label: string;
  storage_path: string;
  entity_type: ChatHubEntityType;
  entity_id: string;
  mime_type?: string | null;
  document_type?: string;
  uploaded_at?: string | null;
}

const TRIP_DOC_LABELS: Partial<Record<TripDocumentType, string>> = {
  pod: "Proof of Delivery (POD)",
  manifest: "Trip Manifest",
  invoice: "Invoice",
  memo: "Memo",
  other: "Other Documents",
  eway_bill: "E-Way Bill",
  loading_slip: "Loading Slip",
  lr: "LR",
  odometer_start_photo: "Odometer (Start)",
  odometer_end_photo: "Odometer (End)",
  fuel_bill_photo: "Fuel Bill",
  toll_receipt_photo: "Toll Receipt",
  trip_expense_receipt_photo: "Expense Receipt",
  maintenance_invoice_photo: "Maintenance Invoice",
};

export async function getTripAssetsForChatHub(tripId: string): Promise<{
  organization_id: string | null;
  vehicle_id: string | null;
  driver_id: string | null;
}> {
  const { data } = await supabase()
    .from("trips")
    .select("organization_id, vehicle_id, driver_id")
    .eq("id", tripId)
    .maybeSingle();
  return {
    organization_id: (data?.organization_id as string | null) ?? null,
    vehicle_id: (data?.vehicle_id as string | null) ?? null,
    driver_id: (data?.driver_id as string | null) ?? null,
  };
}

function pushVehicleComplianceDocs(
  out: ChatHubDocument[],
  vehicleId: string,
  docs: VehicleDocuments,
) {
  for (const key of VEHICLE_UPLOAD_CHOOSER_ORDER) {
    const entry = docs[key];
    const url = entry?.url?.trim();
    if (!url) continue;
    out.push({
      id: `vehicle-${key}`,
      key: `vehicle-${vehicleId}-${key}`,
      label: DOCUMENT_LABELS[key],
      storage_path: url,
      entity_type: "vehicle",
      entity_id: vehicleId,
      document_type: key,
      uploaded_at: entry?.uploadedAt ?? null,
    });
  }
  for (const extra of docs.extras ?? []) {
    const url = extra.url?.trim();
    if (!url) continue;
    const type = extra.docType && isVehicleComplianceDocType(extra.docType) ? extra.docType : null;
    const short = type ? DOCUMENT_SHORT_LABELS[type] : null;
    out.push({
      id: extra.id || `vehicle-extra-${url}`,
      key: `vehicle-extra-${extra.id || url}`,
      label: extra.fileName?.trim() || (short ? `${short} · extra` : "Vehicle document"),
      storage_path: url,
      entity_type: "vehicle",
      entity_id: vehicleId,
      document_type: type ?? "vehicle",
      uploaded_at: extra.uploadedAt ?? null,
    });
  }
}

function dedupeHubDocs(docs: ChatHubDocument[]): ChatHubDocument[] {
  const seen = new Set<string>();
  const out: ChatHubDocument[] = [];
  for (const doc of docs) {
    const path = doc.storage_path.trim();
    if (!path || seen.has(path)) continue;
    seen.add(path);
    out.push(doc);
  }
  return out;
}

/** Vehicle + driver compliance on file for this trip — no POD / fuel / ops photos. */
async function listTripComplianceDocuments(params: {
  tripId: string | null;
  vehicleId: string | null;
  driverId: string | null;
  orgId: string | null;
}): Promise<ChatHubDocument[]> {
  const out: ChatHubDocument[] = [];
  const tripId = params.tripId?.trim() || null;
  const orgId = params.orgId?.trim() || null;

  if (tripId && orgId) {
    try {
      const [vaults, driverRows] = await Promise.all([
        fetchComplianceVehicleVaultForTrips(orgId, [tripId]),
        fetchComplianceDriverDocsForTrips(orgId, [tripId]),
      ]);
      const vault =
        vaults.find((row) => row.trip_id === tripId) ?? vaults[0] ?? null;
      if (vault?.documents && typeof vault.documents === "object") {
        pushVehicleComplianceDocs(out, vault.vehicle_id, vault.documents);
      }
      for (const row of driverRows) {
        if (row.trip_id !== tripId) continue;
        const path = row.storage_path?.trim();
        if (!path) continue;
        const kind = isDriverIdentityDocType(row.doc_type) ? row.doc_type : null;
        out.push({
          id: row.doc_id,
          key: `driver-${row.doc_id}`,
          label: kind ? DRIVER_IDENTITY_LABELS[kind] : row.doc_type,
          storage_path: path,
          entity_type: "driver",
          entity_id: row.driver_id,
          document_type: kind ?? row.doc_type,
          uploaded_at: row.created_at ?? null,
        });
      }
      if (out.length > 0) return dedupeHubDocs(out);
    } catch {
      // Fall through to the assigned vehicle / driver records.
    }
  }

  if (params.vehicleId && orgId) {
    const { data: vehicle } = await supabase()
      .from("vehicles")
      .select("id, documents")
      .eq("id", params.vehicleId)
      .eq("organization_id", orgId)
      .maybeSingle();
    if (vehicle?.documents && typeof vehicle.documents === "object") {
      pushVehicleComplianceDocs(out, vehicle.id, vehicle.documents as VehicleDocuments);
    }
  }

  if (params.driverId && orgId) {
    const driverRes = await getDriverById(orgId, params.driverId);
    const driver = driverRes.driver;
    if (driver?.user_id) {
      const { data: profile } = await supabase()
        .from("profiles")
        .select("license_photo_url")
        .eq("id", driver.user_id)
        .maybeSingle();
      const licenseUrl = (profile?.license_photo_url as string | null)?.trim();
      if (licenseUrl) {
        out.push({
          id: "driver-license",
          key: "driver-license",
          label: DRIVER_IDENTITY_LABELS.license,
          storage_path: licenseUrl,
          entity_type: "driver",
          entity_id: params.driverId,
          document_type: "license",
        });
      }
    }
  }

  return dedupeHubDocs(out);
}

export type ChatHubSharePolicy =
  | "all"
  | "compliance"
  | "trip-thread"
  | "dm-supplier"
  | "dm-client";

const DM_SUPPLIER_TRIP_DOC_TYPES = new Set([
  "pod",
  "eway_bill",
  "loading_slip",
  "manifest",
]);
const DM_CLIENT_TRIP_DOC_TYPES = new Set([
  "pod",
  "eway_bill",
  "loading_slip",
  "manifest",
  "invoice",
]);
/** Trip chat: operational files for this load — not fuel / odometer / expense dumps. */
const TRIP_THREAD_DOC_TYPES = new Set([
  "lr",
  "loading_slip",
  "eway_bill",
  "invoice",
  "pod",
  "manifest",
]);

function tripDocAllowedForPolicy(
  documentType: string,
  policy: ChatHubSharePolicy,
): boolean {
  if (policy === "all") return true;
  if (policy === "compliance") return false;
  const key = documentType.trim().toLowerCase();
  if (policy === "trip-thread") return TRIP_THREAD_DOC_TYPES.has(key);
  if (policy === "dm-supplier") return DM_SUPPLIER_TRIP_DOC_TYPES.has(key);
  if (policy === "dm-client") return DM_CLIENT_TRIP_DOC_TYPES.has(key);
  return true;
}

export async function listChatHubDocuments(params: {
  tripId: string | null;
  vehicleId: string | null;
  driverId: string | null;
  orgId: string | null;
  /** Trip chat: only RC / insurance / fitness / PUC / permit / tax + driver ID. */
  complianceOnly?: boolean;
  /** Network DM: trip ops files the counterparty may see — never KYC / fleet vault. */
  sharePolicy?: ChatHubSharePolicy;
}): Promise<ChatHubDocument[]> {
  const policy: ChatHubSharePolicy = params.complianceOnly
    ? "compliance"
    : params.sharePolicy ?? "all";
  if (policy === "compliance") {
    return listTripComplianceDocuments(params);
  }

  const counterpartyDm = policy === "dm-supplier" || policy === "dm-client";
  const out: ChatHubDocument[] = [];

  if (params.tripId) {
    const { documents } = await getDocumentsByTripId(params.tripId, {
      includeStorageFallback: true,
    });
    for (const doc of documents) {
      if (!tripDocAllowedForPolicy(doc.document_type, policy)) continue;
      const path = `${doc.storage_path} ${doc.file_name}`.toLowerCase();
      if (path.endsWith(".json") || path.includes("lr_fields") || path.includes("eway_bill_fields")) {
        continue;
      }
      const typeLabel =
        TRIP_DOC_LABELS[doc.document_type] ?? doc.document_type;
      out.push({
        id: doc.id,
        key: `trip-${doc.id}`,
        label: doc.file_name || typeLabel,
        storage_path: doc.storage_path,
        entity_type: "trip",
        entity_id: params.tripId,
        mime_type: doc.mime_type,
        document_type: typeLabel,
        uploaded_at: doc.uploaded_at,
      });
    }
  }

  if (counterpartyDm) {
    return dedupeHubDocs(out);
  }

  if (policy === "trip-thread") {
    const compliance = await listTripComplianceDocuments(params);
    return dedupeHubDocs([...out, ...compliance]);
  }

  if (params.vehicleId && params.orgId) {
    const { data: vehicle } = await supabase()
      .from("vehicles")
      .select("id, documents")
      .eq("id", params.vehicleId)
      .eq("organization_id", params.orgId)
      .maybeSingle();

    if (vehicle?.documents && typeof vehicle.documents === "object") {
      pushVehicleComplianceDocs(
        out,
        vehicle.id,
        vehicle.documents as VehicleDocuments,
      );
    }
  }

  if (params.driverId && params.orgId) {
    const driverRes = await getDriverById(params.orgId, params.driverId);
    const driver = driverRes.driver;
    if (driver?.user_id) {
      const { data: profile } = await supabase()
        .from("profiles")
        .select("license_photo_url")
        .eq("id", driver.user_id)
        .maybeSingle();
      const licenseUrl = (profile?.license_photo_url as string | null)?.trim();
      if (licenseUrl) {
        out.push({
          id: `driver-license`,
          key: "driver-license",
          label: DRIVER_IDENTITY_LABELS.license,
          storage_path: licenseUrl,
          entity_type: "driver",
          entity_id: params.driverId,
          document_type: "license",
        });
      }
    }
  }

  return dedupeHubDocs(out);
}

export async function uploadChatHubTripDocument(params: {
  tripId: string;
  uploadedBy: string;
  file: { arrayBuffer: ArrayBuffer; fileName: string; mimeType: string };
  documentType?: TripDocumentType;
}): Promise<{ doc: ChatHubDocument | null; error: Error | null }> {
  const { doc, error } = await uploadTripDocument(
    params.tripId,
    params.uploadedBy,
    params.file,
    params.documentType ?? "loading_slip",
  );
  if (error || !doc) {
    return { doc: null, error: error ?? new Error("Upload failed") };
  }
  const typeLabel =
    TRIP_DOC_LABELS[doc.document_type] ?? doc.document_type;
  return {
    doc: {
      id: doc.id,
      key: `trip-${doc.id}`,
      label: doc.file_name || typeLabel,
      storage_path: doc.storage_path,
      entity_type: "trip",
      entity_id: params.tripId,
      mime_type: doc.mime_type,
      document_type: typeLabel,
      uploaded_at: doc.uploaded_at,
    },
    error: null,
  };
}

export type ChatHubPartyKind = "client" | "supplier";

export type ChatHubParty = {
  id: string;
  name: string;
  kind: ChatHubPartyKind;
  /** Trips for this party inside the recent-activity window (not an all-time total). */
  recentTripCount: number;
  lastTripAt: string | null;
  avatarUrl?: string | null;
  avatarSeed?: string | null;
  linkedOrganizationId?: string | null;
  isIntegrated?: boolean;
};

export type ChatHubTripStage = "active" | "done" | "cancelled";

export type ChatHubTripSummary = {
  id: string;
  label: string;
  route: string;
  status: string | null;
  stage: ChatHubTripStage;
  party_name: string | null;
  vehicle_number: string | null;
  /** Pickup date when set, otherwise trip creation time. */
  date: string | null;
  vehicle_id: string | null;
  driver_id: string | null;
  organization_id: string | null;
};

const TRIP_LIST_LIMIT = 60;
const PARTY_LIST_LIMIT = 200;
/** Bounded window used to rank parties by recent trip activity. */
const PARTY_ACTIVITY_WINDOW = 300;

const TRIP_SUMMARY_COLUMNS =
  "id, organization_id, trip_operational_code, trip_number, trip_code, status, vehicle_id, driver_id, pickup_area, drop_location, client_name, vehicle_display_number, pickup_date, created_at";

function tripDisplayLabel(row: {
  trip_operational_code?: string | null;
  trip_number?: string | number | null;
  trip_code?: string | null;
  id: string;
}): string {
  const code =
    String(row.trip_operational_code ?? "").trim() ||
    String(row.trip_number ?? "").trim() ||
    String(row.trip_code ?? "").trim();
  if (code) return code;
  return `Trip ${row.id.slice(0, 8)}`;
}

function tripRouteLabel(row: {
  pickup_area?: string | null;
  drop_location?: string | null;
}): string {
  const from = String(row.pickup_area ?? "").trim();
  const to = String(row.drop_location ?? "").trim();
  if (from && to) return `${from} → ${to}`;
  return from || to || "Route not set";
}

export function chatHubTripStage(status: string | null | undefined): ChatHubTripStage {
  const raw = String(status ?? "").trim().toLowerCase();
  if (raw.includes("cancel") || raw.includes("reject") || raw.includes("fail")) {
    return "cancelled";
  }
  if (
    raw.includes("complete") ||
    raw.includes("deliver") ||
    raw.includes("closed") ||
    raw.includes("settled") ||
    raw === "pod"
  ) {
    return "done";
  }
  return "active";
}

function trimOrNull(v: unknown): string | null {
  const t = String(v ?? "").trim();
  return t || null;
}

function mapTripSummary(row: Record<string, unknown>): ChatHubTripSummary {
  const status = (row.status as string | null) ?? null;
  return {
    id: String(row.id),
    label: tripDisplayLabel(row as Parameters<typeof tripDisplayLabel>[0]),
    route: tripRouteLabel(row as Parameters<typeof tripRouteLabel>[0]),
    status,
    stage: chatHubTripStage(status),
    party_name: trimOrNull(row.client_name),
    vehicle_number: trimOrNull(row.vehicle_display_number),
    date: trimOrNull(row.pickup_date) ?? trimOrNull(row.created_at),
    vehicle_id: (row.vehicle_id as string | null) ?? null,
    driver_id: (row.driver_id as string | null) ?? null,
    organization_id: (row.organization_id as string | null) ?? null,
  };
}

async function listPartyActivity(
  orgId: string,
  kind: ChatHubPartyKind,
): Promise<Map<string, { count: number; lastAt: string | null }>> {
  const column = kind === "client" ? "client_id" : "supplier_id";
  const out = new Map<string, { count: number; lastAt: string | null }>();
  const { data, error } = await supabase()
    .from("trips")
    .select(`${column}, created_at`)
    .eq("organization_id", orgId)
    .is("deleted_at", null)
    .not(column, "is", null)
    .order("created_at", { ascending: false })
    .limit(PARTY_ACTIVITY_WINDOW);
  // Activity only ranks the list — never block the picker on it.
  if (error) return out;
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const id = row[column];
    if (typeof id !== "string" || !id) continue;
    const prev = out.get(id);
    if (prev) {
      prev.count += 1;
    } else {
      out.set(id, { count: 1, lastAt: (row.created_at as string | null) ?? null });
    }
  }
  return out;
}

/**
 * Clients or suppliers for the attach flow, ranked: parties with recent trips
 * first (newest activity on top), then the rest A–Z.
 */
export async function listChatHubParties(
  orgId: string,
  kind: ChatHubPartyKind,
): Promise<ChatHubParty[]> {
  if (!orgId) return [];
  const loadParties = async (): Promise<
    Omit<ChatHubParty, "kind" | "recentTripCount" | "lastTripAt">[]
  > => {
    if (kind === "client") {
      const { getClientsByOrganization } = await import(
        "@/features/clients/services/clients.service"
      );
      const { clients } = await getClientsByOrganization(orgId, {
        limit: PARTY_LIST_LIMIT,
        offset: 0,
      });
      return (clients ?? []).map((c) => ({
        id: c.id,
        name: String(c.name ?? "").trim() || "Client",
        avatarUrl: resolveAvatarPublicUrl(c.avatar_url),
        avatarSeed: (c.avatar_seed ?? "").trim() || null,
        linkedOrganizationId: (c.linked_organization_id ?? "").trim() || null,
        isIntegrated: Boolean(c.is_integrated),
      }));
    }
    const { getSuppliersByOrganization } = await import(
      "@/features/suppliers/services/suppliers.service"
    );
    const { suppliers } = await getSuppliersByOrganization(orgId, {
      limit: PARTY_LIST_LIMIT,
      offset: 0,
    });
    return (suppliers ?? []).map((sp) => ({
      id: sp.id,
      name:
        String(sp.name ?? sp.company_name ?? sp.contact_person ?? "").trim() ||
        "Supplier",
      avatarUrl: resolveAvatarPublicUrl(sp.avatar_url),
      avatarSeed: (sp.avatar_seed ?? "").trim() || null,
      linkedOrganizationId: (sp.linked_organization_id ?? "").trim() || null,
      isIntegrated: Boolean(sp.is_integrated),
    }));
  };

  const [parties, activity] = await Promise.all([
    loadParties(),
    listPartyActivity(orgId, kind),
  ]);

  return parties
    .map((p) => {
      const a = activity.get(p.id);
      return {
        ...p,
        kind,
        recentTripCount: a?.count ?? 0,
        lastTripAt: a?.lastAt ?? null,
      };
    })
    .sort((a, b) => {
      if (a.lastTripAt && b.lastTripAt) return b.lastTripAt.localeCompare(a.lastTripAt);
      if (a.lastTripAt) return -1;
      if (b.lastTripAt) return 1;
      return a.name.localeCompare(b.name);
    });
}

/** Resolve the local client/supplier row for a network DM partner org. */
export async function findChatHubPartyByLinkedOrg(
  orgId: string,
  kind: ChatHubPartyKind,
  linkedOrganizationId: string,
): Promise<ChatHubParty | null> {
  const linked = linkedOrganizationId.trim();
  if (!orgId || !linked) return null;
  const parties = await listChatHubParties(orgId, kind);
  return parties.find((p) => p.linkedOrganizationId === linked) ?? null;
}

/** Trips for a client/supplier (newest first, bounded page). */
export async function listChatHubTripsForParty(params: {
  orgId: string;
  kind: ChatHubPartyKind;
  partyId: string;
}): Promise<ChatHubTripSummary[]> {
  if (!params.orgId || !params.partyId) return [];
  let q = supabase()
    .from("trips")
    .select(TRIP_SUMMARY_COLUMNS)
    .eq("organization_id", params.orgId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(TRIP_LIST_LIMIT);
  q =
    params.kind === "client"
      ? q.eq("client_id", params.partyId)
      : q.eq("supplier_id", params.partyId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(mapTripSummary);
}

/** Recent org trips for the Trips source (no party selected). */
export async function listChatHubRecentTrips(
  orgId: string,
): Promise<ChatHubTripSummary[]> {
  if (!orgId) return [];
  const { data, error } = await supabase()
    .from("trips")
    .select(TRIP_SUMMARY_COLUMNS)
    .eq("organization_id", orgId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(TRIP_LIST_LIMIT);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(mapTripSummary);
}

/** Upload a free-form file into chat storage (`trip_chat/{conversationId}/…`). */
export async function uploadChatConversationDocument(params: {
  conversationId: string;
  file: { arrayBuffer: ArrayBuffer; fileName: string; mimeType: string };
}): Promise<{ doc: ChatHubDocument | null; error: Error | null }> {
  const conversationId = params.conversationId?.trim();
  if (!conversationId) {
    return { doc: null, error: new Error("Missing conversation") };
  }
  const safeName =
    params.file.fileName.replace(/[^\w.\-]+/g, "_").slice(0, 80) ||
    `file-${Date.now()}.pdf`;
  const uuid =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const storagePath = `trip_chat/${conversationId}/${uuid}-${safeName}`;
  const { error } = await supabase()
    .storage.from("trip-documents")
    .upload(storagePath, params.file.arrayBuffer, {
      contentType: params.file.mimeType || "application/octet-stream",
      upsert: false,
    });
  if (error) return { doc: null, error: new Error(error.message) };
  return {
    doc: {
      id: `chat-upload-${uuid}`,
      key: `chat-upload-${uuid}`,
      label: params.file.fileName || safeName,
      storage_path: storagePath,
      entity_type: "trip",
      entity_id: conversationId,
      mime_type: params.file.mimeType || null,
      document_type: "Attachment",
      uploaded_at: new Date().toISOString(),
    },
    error: null,
  };
}
