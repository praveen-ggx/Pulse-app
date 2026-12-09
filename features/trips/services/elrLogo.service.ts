import { getSignedAvatarUrl, resolveOrgLogoPublicUrl } from "@/lib/avatarUpload";
import { elrLogoImageFromDataUrl, type ElrLogoImage } from "@/features/trips/services/elrPdf.util";

const LOGO_TIMEOUT_MS = 8000;
/** Org logos are JPEG; transparent PNG uploads become solid black. Treat near-black as empty. */
const NEAR_BLACK = 48;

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

function isNearBlackPixel(pixels: Uint8ClampedArray, offset: number): boolean {
  return (
    pixels[offset]! < NEAR_BLACK &&
    pixels[offset + 1]! < NEAR_BLACK &&
    pixels[offset + 2]! < NEAR_BLACK &&
    pixels[offset + 3]! > 0
  );
}

/**
 * Clear near-black fill that touches the image border (JPEG lost transparency).
 * Flood-fill keeps dark ink inside the mark; paints white so PDF/HTML stay clean.
 */
function clearBorderConnectedBlack(pixels: Uint8ClampedArray, width: number, height: number): number {
  const total = width * height;
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const enqueue = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const idx = y * width + x;
    if (seen[idx]) return;
    seen[idx] = 1;
    queue[tail++] = idx;
  };
  for (let x = 0; x < width; x += 1) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }
  let cleared = 0;
  while (head < tail) {
    const idx = queue[head++]!;
    const offset = idx * 4;
    if (!isNearBlackPixel(pixels, offset)) continue;
    pixels[offset] = 255;
    pixels[offset + 1] = 255;
    pixels[offset + 2] = 255;
    pixels[offset + 3] = 255;
    cleared += 1;
    const x = idx % width;
    const y = (idx / width) | 0;
    enqueue(x - 1, y);
    enqueue(x + 1, y);
    enqueue(x, y - 1);
    enqueue(x, y + 1);
  }
  return cleared;
}

/**
 * JPEG org logos often have a solid black square behind a circular mark
 * (transparency was lost on upload). Replace border-connected near-black with
 * white so the E-LR paper shows clean — no layout redesign.
 */
export async function scrubElrLogoBlackBackground(dataUrl: string): Promise<string> {
  const raw = (dataUrl ?? "").trim();
  if (!raw.startsWith("data:image/")) return raw;
  try {
    const hasDom =
      typeof document !== "undefined" && typeof document.createElement === "function";
    if (!hasDom) return raw;
    const img = await loadHtmlImage(raw);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!(width > 0 && height > 0)) return raw;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return raw;
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, width, height);
    const cleared = clearBorderConnectedBlack(imageData.data, width, height);
    if (cleared === 0) {
      // Fallback: wipe every near-black pixel (GOGOVAN JPEG is a flat black plate).
      const pixels = imageData.data;
      let flat = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (!isNearBlackPixel(pixels, i)) continue;
        pixels[i] = 255;
        pixels[i + 1] = 255;
        pixels[i + 2] = 255;
        pixels[i + 3] = 255;
        flat += 1;
      }
      if (flat === 0) return raw;
    }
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
  if (!/^https?:\/\//i.test(href) && !href.startsWith("data:image/")) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), LOGO_TIMEOUT_MS);
    });
    const load = (async () => {
      let original = href;
      if (!href.startsWith("data:image/")) {
        const response = await fetch(href);
        if (!response.ok) return null;
        original = await blobToDataUrl(await response.blob());
      }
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
