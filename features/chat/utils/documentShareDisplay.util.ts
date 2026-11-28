import type { DocumentShareMetadata, TripMessageRow } from "@/features/chat/types/chat.types";

const IMAGE_EXT_RE =
  /\.(jpe?g|png|gif|webp|heic|heif|bmp|tif|tiff)(\?|#|$)/i;

const DOC_MESSAGE_TYPES = new Set([
  "document",
  "document_share",
  "document_upload",
]);

const STORAGE_PATH_KEYS = [
  "storage_path",
  "storagePath",
  "file_path",
  "filePath",
  "path",
  "url",
] as const;

export type DocumentShareDisplay = {
  documentName: string;
  documentType: string;
  extension: string;
  mimeType: string | null;
  storagePath: string;
  isImage: boolean;
};

export function parseDocumentShareMetadata(
  message: Pick<TripMessageRow, "metadata" | "content">,
): DocumentShareMetadata | null {
  const raw = message.metadata;
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as DocumentShareMetadata;
    } catch {
      return null;
    }
  }
  return raw as DocumentShareMetadata;
}

function extensionFromName(name: string): string {
  const base = (name ?? "").trim();
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1).toUpperCase();
}

function nameFromSharedContent(content: string | null | undefined): string | null {
  const m = (content ?? "").match(/^Shared document:\s*(.+)$/i);
  return m?.[1]?.trim() || null;
}

function asMetaRecord(
  meta: DocumentShareMetadata | null,
): Record<string, unknown> | null {
  if (meta == null || typeof meta !== "object" || Array.isArray(meta)) return null;
  return meta as unknown as Record<string, unknown>;
}

export function pickDocumentStoragePath(
  meta: Record<string, unknown> | null | undefined,
): string {
  if (!meta) return "";
  for (const key of STORAGE_PATH_KEYS) {
    const v = meta[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

export function isChatDocumentShareMessage(message: {
  message_type?: string | null;
  content?: string | null;
  metadata?: unknown;
}): boolean {
  const type = String(message.message_type ?? "").toLowerCase();
  if (DOC_MESSAGE_TYPES.has(type)) return true;
  if (/^Shared document:/i.test(String(message.content ?? "").trim())) return true;
  const meta = parseDocumentShareMetadata(
    message as Pick<TripMessageRow, "metadata" | "content">,
  );
  return Boolean(pickDocumentStoragePath(asMetaRecord(meta)));
}

export function isImageDocumentShare(
  meta: DocumentShareMetadata | Record<string, unknown> | null | undefined,
  storagePath: string,
  documentName?: string,
): boolean {
  const rec = asMetaRecord((meta ?? null) as DocumentShareMetadata | null) ?? {};
  const mime = String(rec.mime_type ?? rec.mimeType ?? "")
    .trim()
    .toLowerCase();
  if (mime.startsWith("image/")) return true;
  const combined = `${String(rec.document_name ?? documentName ?? "")} ${storagePath}`.trim();
  return IMAGE_EXT_RE.test(combined.toLowerCase());
}

export function resolveDocumentShareDisplay(
  message: Pick<TripMessageRow, "metadata" | "content">,
): DocumentShareDisplay | null {
  const meta = parseDocumentShareMetadata(message);
  const rec = asMetaRecord(meta);
  const fromContent = nameFromSharedContent(message.content);
  const storagePath = pickDocumentStoragePath(rec);
  if (!meta && !fromContent && !storagePath) return null;

  const documentName =
    (rec && String(rec.document_name ?? rec.documentName ?? "").trim()) ||
    fromContent?.split(" · ")[0]?.trim() ||
    storagePath.split("/").pop() ||
    "Document";
  const documentType =
    String(rec?.document_type ?? rec?.documentType ?? "Document").trim() ||
    "Document";
  const mimeType =
    (rec && String(rec.mime_type ?? rec.mimeType ?? "").trim()) || null;
  const extension =
    extensionFromName(documentName) ||
    (mimeType?.includes("/")
      ? mimeType.split("/").pop()?.toUpperCase() ?? ""
      : "");

  return {
    documentName,
    documentType,
    extension,
    mimeType,
    storagePath,
    isImage: isImageDocumentShare(rec, storagePath, documentName),
  };
}

/** Image file in trip / vehicle / driver document hub rows. */
export function isHubDocumentImage(doc: {
  label: string;
  mime_type?: string | null;
  storage_path?: string | null;
}): boolean {
  const mime = doc.mime_type?.trim().toLowerCase();
  if (mime?.startsWith("image/")) return true;
  const combined = `${doc.label ?? ""} ${doc.storage_path ?? ""}`.trim().toLowerCase();
  return IMAGE_EXT_RE.test(combined);
}

/** Accent for file-type icon tile (Slack-style). */
export function documentExtensionAccent(ext: string): string {
  const e = (ext ?? "").trim().toLowerCase();
  if (e === "pdf") return "#DC2626";
  if (e === "doc" || e === "docx") return "#2563EB";
  if (e === "xls" || e === "xlsx" || e === "csv") return "#059669";
  if (e === "ppt" || e === "pptx") return "#D97706";
  if (["png", "jpg", "jpeg", "gif", "webp", "heic"].includes(e)) return "#7C3AED";
  return "#64748B";
}
