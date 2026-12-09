jest.mock("jspdf", () => {
  const lines: string[] = [];
  return {
    jsPDF: class {
      internal = { pageSize: { getHeight: () => 842 } };
      setProperties() {}
      setFont() {}
      setFontSize() {}
      setTextColor() {}
      setDrawColor() {}
      setLineWidth() {}
      line() {}
      addPage() {}
      getImageProperties(dataUrl: string) {
        if (!dataUrl.startsWith("data:image/")) throw new Error("bad image");
        return { width: 2, height: 1 };
      }
      addImage(_data: string, format: string, x: number, y: number, w: number, h: number) {
        lines.push(`IMAGE ${format} ${x} ${y} ${w} ${h}`);
      }
      splitTextToSize(value: string) {
        return [String(value)];
      }
      text(line: string | string[], x: number) {
        if (Array.isArray(line)) lines.push(...line);
        else lines.push(`${line}@${x}`);
      }
      output() {
        const body = `%PDF-1.3\n${lines.join("\n")}`;
        lines.length = 0;
        return Uint8Array.from(Buffer.from(body)).buffer;
      }
    },
  };
});

jest.mock("@/lib/avatarUpload", () => ({
  resolveOrgLogoPublicUrl: jest.fn((raw: string | null | undefined) => {
    const value = (raw ?? "").trim();
    if (value.includes("org-logos/")) {
      return `https://cdn.example/public/${value.replace(/^.*org-logos\//, "org-logos/")}`;
    }
    return null;
  }),
  getSignedAvatarUrl: jest.fn(async (path: string) => {
    if (path.includes("org-logo-")) {
      return `https://cdn.example/signed/${path}`;
    }
    return null;
  }),
}));

import { resolveOrgLogoPublicUrl, getSignedAvatarUrl } from "@/lib/avatarUpload";
import { elrLogoImageFromDataUrl, generateElrPdfBytes } from "@/features/trips/services/elrPdf.util";
import {
  loadElrLogoImage,
  resolveElrOrgLogoUrl,
  scrubElrLogoBlackBackground,
} from "@/features/trips/services/elrLogo.service";
import type { ElrSnapshot } from "@/features/trips/services/elrSnapshot.util";

// 1x1 PNG
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const snapshot: ElrSnapshot = {
  tripId: "trip-1",
  lrNumber: "ELR-TRP051",
  generatedAt: "2026-09-29T08:00:00.000Z",
  consignor: { name: "ABC Steels" },
  transporter: { name: "Pulse Haul" },
  vehicle: { registrationNumber: "TN 01 AB 1234" },
  route: { origin: "Chennai", destination: "Bengaluru" },
  trip: { tripId: "trip-1", tripNumber: "TRP051", tripDate: "2026-09-29" },
};

describe("E-LR logo image", () => {
  it("reads PNG data even when the server sent a generic content type", () => {
    const logo = elrLogoImageFromDataUrl(`data:application/octet-stream;base64,${PNG_BASE64}`);
    expect(logo).toMatchObject({ format: "PNG", width: 2, height: 1 });
    expect(logo?.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("skips formats the PDF cannot draw", () => {
    expect(elrLogoImageFromDataUrl("data:image/svg+xml;base64,PHN2Zy8+")).toBeNull();
    expect(elrLogoImageFromDataUrl("")).toBeNull();
    expect(elrLogoImageFromDataUrl("not a data url")).toBeNull();
  });

  it("draws the logo into the PDF and still works without one", () => {
    const logo = elrLogoImageFromDataUrl(`data:image/png;base64,${PNG_BASE64}`);
    const withLogo = Buffer.from(generateElrPdfBytes(snapshot, { logo })).toString("latin1");
    const without = Buffer.from(generateElrPdfBytes(snapshot)).toString("latin1");
    // 2:1 logo drawn 72 wide x 36 high at the left; title text moves right of it.
    expect(withLogo).toContain("IMAGE PNG 40 30 72 36");
    expect(withLogo).toContain("ELECTRONIC LORRY RECEIPT@124");
    expect(without).not.toContain("IMAGE");
    expect(without).toContain("ELECTRONIC LORRY RECEIPT@40");
    expect(without.startsWith("%PDF")).toBe(true);
  });

  it("returns no logo when the download fails, so the E-LR is still made", async () => {
    const realFetch = global.fetch;
    global.fetch = jest.fn(() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    try {
      await expect(loadElrLogoImage("https://example.com/logo.png")).resolves.toBeNull();
      await expect(loadElrLogoImage(null)).resolves.toBeNull();
      await expect(loadElrLogoImage("file:///logo.png")).resolves.toBeNull();
    } finally {
      global.fetch = realFetch;
    }
  });

  it("resolves workspace-style userprofiles org-logo paths (GOGOVAN)", async () => {
    const path =
      "69511b88-aaaa-bbbb-cccc-dddddddddddd/org-logo-5b471ecb-eeee-ffff-1111-222222222222-1.jpg";
    await expect(resolveElrOrgLogoUrl(path)).resolves.toBe(
      `https://cdn.example/signed/${path}`,
    );
    expect(getSignedAvatarUrl).toHaveBeenCalledWith(path);
    expect(resolveOrgLogoPublicUrl).toHaveBeenCalledWith(path);
  });

  it("keeps public org-assets logos without signing", async () => {
    await expect(
      resolveElrOrgLogoUrl("org-logos/acme.png"),
    ).resolves.toBe("https://cdn.example/public/org-logos/acme.png");
  });

  it("leaves the logo unchanged when canvas scrub is unavailable (Jest)", async () => {
    const dataUrl = `data:image/png;base64,${PNG_BASE64}`;
    await expect(scrubElrLogoBlackBackground(dataUrl)).resolves.toBe(dataUrl);
  });

  it("replaces border-connected black with white when canvas is available", async () => {
    // 2x2: three black + one cyan — black touching border must clear.
    const pixels = new Uint8ClampedArray([
      0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 140, 190, 255,
    ]);
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: () => undefined,
        getImageData: () => ({ data: pixels, width: 2, height: 2 }),
        putImageData: (next: { data: Uint8ClampedArray }) => {
          pixels.set(next.data);
        },
      }),
      toDataURL: () => "data:image/png;base64,scrubbed",
    };
    const prevDocument = global.document;
    const prevImage = global.Image;
    // @ts-expect-error test shim
    global.document = {
      createElement: () => canvas,
    };
    // @ts-expect-error test shim
    global.Image = class {
      width = 2;
      height = 2;
      naturalWidth = 2;
      naturalHeight = 2;
      onload: null | (() => void) = null;
      onerror: null | (() => void) = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    };
    try {
      await expect(scrubElrLogoBlackBackground(`data:image/png;base64,${PNG_BASE64}`)).resolves.toBe(
        "data:image/png;base64,scrubbed",
      );
      // black corners → white; cyan kept
      expect(Array.from(pixels.slice(0, 4))).toEqual([255, 255, 255, 255]);
      expect(Array.from(pixels.slice(12, 16))).toEqual([0, 140, 190, 255]);
    } finally {
      global.document = prevDocument;
      global.Image = prevImage;
    }
  });
});
