import { getSignedAvatarUrl, resolveOrgLogoPublicUrl } from "@/lib/avatarUpload";
import { elrLogoImageFromDataUrl, type ElrLogoImage } from "@/features/trips/services/elrPdf.util";

const LOGO_TIMEOUT_MS = 8000;
/** Org logos are JPEG; transparent PNG uploads become solid black. Treat near-black as empty. */
const NEAR_BLACK = 40;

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

function loadHtmlImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const ImageCtor = globalThis.Image;
    if (typeof ImageCtor !== "function") {
      reject(new Error("No Image constructor"));
      return;
    }
    const img = new ImageCtor();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Logo decode failed"));
    img.src = dataUrl;
  });
}

/**
 * JPEG org logos often have a solid black square behind a circular mark
 * (transparency was lost on upload). Make near-black pixels transparent so
 * the E-LR white paper shows through — no layout redesign.
 */
export async function scrubElrLogoBlackBackground(dataUrl: string): Promise<string> {
  const raw = (dataUrl ?? "").trim();
  if (!raw.startsWith("data:image/")) return raw;
  try {
    if (typeof document === "undefined" || typeof document.createElement !== "function") {
      return raw;
    }
    const img = await loadHtmlImage(raw);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!(width > 0 && height > 0)) return raw;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return raw;
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, width, height);
    const pixels = imageData.data;
    let cleared = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i]! < NEAR_BLACK && pixels[i + 1]! < NEAR_BLACK && pixels[i + 2]! < NEAR_BLACK) {
        pixels[i + 3] = 0;
        cleared += 1;
      }
    }
    if (cleared === 0) return raw;
    ctx.putImageData(imageData, 0, 0);
    return canvas.toDataURL("image/png");
  } catch {
    return raw;
  }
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
      const original = await blobToDataUrl(await response.blob());
      const scrubbed = await scrubElrLogoBlackBackground(original);
      return elrLogoImageFromDataUrl(scrubbed);
    })().catch(() => null);
    return await Promise.race([load, timeout]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
