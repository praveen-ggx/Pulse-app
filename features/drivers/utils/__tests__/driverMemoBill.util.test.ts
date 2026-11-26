import {
  applyMemoBillToNotes,
  buildMemoBillHtml,
  buildMemoBillModel,
  buildMemoBillWhatsAppMessage,
  hasMemoBill,
  normalizeTripDateYmd,
  parseMemoBillFromNotes,
  resolveMemoTripDateIso,
  stripMemoBillFromNotes,
} from "../driverMemoBill.util";
import type { TripRow } from "@/features/trips/services/trips.service";

describe("driverMemoBill.util", () => {
  it("round-trips memo extras in notes without wiping other markers", () => {
    const base =
      "<!--pulse-self-accounting:1-->\n<!--pulse-dco-party:{\"id\":\"offline:ajio\",\"name\":\"Ajio\",\"billed\":4500}-->";
    const next = applyMemoBillToNotes(base, {
      vehicleType: "Open 20 Feet",
      businessName: "Ravi Transport",
      driverName: "Ravi",
      remarks: "Cash on delivery",
      memoNo: "MEMO-TEST01",
      issuedAt: "2026-11-26T10:00:00.000Z",
    });
    expect(hasMemoBill(next)).toBe(true);
    expect(next).toContain("<!--pulse-self-accounting:1-->");
    expect(next).toContain("pulse-dco-party");
    const parsed = parseMemoBillFromNotes(next);
    expect(parsed?.vehicleType).toBe("Open 20 Feet");
    expect(parsed?.businessName).toBe("Ravi Transport");
    expect(stripMemoBillFromNotes(next)).not.toContain("pulse-memo-bill");
  });

  it("builds model with tagged party as To and tagged yield as Value", () => {
    const trip = {
      id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      client_name: "Wrong Fleet Name",
      client_price: 999,
      pickup_area: "Bengaluru · Whitefield",
      drop_location: "Chennai · Ambattur",
      notes:
        '<!--pulse-self-accounting:1-->\n<!--pulse-dco-party:{"id":"offline:nvidia","name":"NVIDIA","billed":12500}-->',
      trip_number: "T-1001",
      created_at: "2026-11-26T08:00:00.000Z",
    } as TripRow;

    const model = buildMemoBillModel({
      trip,
      driverNameFallback: "Kumar",
      businessNameFallback: "Kumar Logistics",
      vehicleTypeFallback: "Container 32 Feet",
    });

    expect(model.toParty).toBe("NVIDIA");
    expect(model.valueInr).toBe(12500);
    expect(model.routeLine).toContain("Bengaluru");
    expect(model.routeLine).toContain("Chennai");
    expect(model.vehicleType).toBe("Container 32 Feet");
    expect(model.driverName).toBe("Kumar");
    expect(model.businessName).toBe("Kumar Logistics");

    const wa = buildMemoBillWhatsAppMessage(model);
    expect(wa).toContain("NVIDIA");
    expect(wa).toContain("12,500.00 INR");
    expect(wa).toContain("Transportation Service");
    expect(wa).toContain("Gross Amount");
    expect(wa).not.toContain("Wrong Fleet Name");

    const html = buildMemoBillHtml(model);
    expect(html).toContain("Memo issued by");
    expect(html).toContain("on behalf of");
    expect(html).toContain("Memo Number:");
    expect(html).toContain("Gross Amount");
    expect(html).toContain("Goods Transport Services");
    expect(html).toContain("NVIDIA");
    expect(html).not.toContain("Wrong Fleet Name");
  });

  it("prefers trip pickup_date as canonical memo date", () => {
    const trip = {
      id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      pickup_date: "2026-11-20",
      completed_at: "2026-11-26T08:00:00.000Z",
      notes:
        '<!--pulse-self-accounting:1-->\n<!--pulse-memo-bill:{"issuedAt":"2026-11-01T12:00:00.000Z"}-->',
      client_name: "Ajio",
      client_price: 1000,
    } as TripRow;

    expect(normalizeTripDateYmd(trip.pickup_date)).toBe("2026-11-20");
    const iso = resolveMemoTripDateIso(trip);
    expect(normalizeTripDateYmd(iso)).toBe("2026-11-20");
    const model = buildMemoBillModel({ trip });
    expect(normalizeTripDateYmd(model.issuedAt)).toBe("2026-11-20");
  });
});
