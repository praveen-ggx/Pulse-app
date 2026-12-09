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

import { elrLogoImageFromDataUrl, generateElrPdfBytes } from "@/features/trips/services/elrPdf.util";
import { loadElrLogoImage } from "@/features/trips/services/elrLogo.service";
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
});
