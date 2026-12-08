import { elrLogoImageFromDataUrl, type ElrLogoImage } from "@/features/trips/services/elrPdf.util";

const LOGO_TIMEOUT_MS = 8000;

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
  const href = (url ?? "").trim();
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
