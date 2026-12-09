import { getSignedAvatarUrl, resolveOrgLogoPublicUrl } from "@/lib/avatarUpload";
import { elrLogoImageFromDataUrl, type ElrLogoImage } from "@/features/trips/services/elrPdf.util";

const LOGO_TIMEOUT_MS = 8000;

/**
 * Same logo the workspace profile shows.
 * Public `org-assets/org-logos/…` refs resolve without signing; the common
 * `{userId}/org-logo-{orgId}-….jpg` path in private `userprofiles` needs a
 * signed URL (that is how Workspace → Tap to update logo loads it).
 */
export async function resolveElrOrgLogoUrl(
  raw: string | null | undefined,
): Promise<string | null> {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const publicUrl = resolveOrgLogoPublicUrl(trimmed);
  if (publicUrl) return publicUrl;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // userprofiles org-logo path, or any other avatar-bucket key
  return getSignedAvatarUrl(trimmed);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Logo read failed"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Downloads the organisation logo for the E-LR PDF.
 * Any failure (no logo, slow network, unsupported format) returns null so the
 * receipt is still generated, just without a logo.
 */
export async function loadElrLogoImage(url: string | null | undefined): Promise<ElrLogoImage | null> {
  // Accept a storage ref or an https URL — resolve the same way as the profile panel.
  const href = (await resolveElrOrgLogoUrl(url)) ?? "";
  if (!/^https?:\/\//i.test(href)) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), LOGO_TIMEOUT_MS);
    });
    const load = (async () => {
      const response = await fetch(href);
      if (!response.ok) return null;
      return elrLogoImageFromDataUrl(await blobToDataUrl(await response.blob()));
    })().catch(() => null);
    return await Promise.race([load, timeout]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
