import { resolveInvoiceLineParties } from "../invoiceLineParties.util";

describe("resolveInvoiceLineParties", () => {
  it("uses stored consignor/consignee when present", () => {
    expect(
      resolveInvoiceLineParties(
        {
          line_type: "freight",
          consignor: "Shipper Co",
          consignee: "Receiver Co",
        },
        {},
      ),
    ).toEqual({ consignor: "Shipper Co", consignee: "Receiver Co" });
  });

  it("resolves freight parties from client + trip delivery", () => {
    expect(
      resolveInvoiceLineParties(
        { line_type: "freight", trip_ref: "T1" },
        {
          client: { legal_name: "Epsilon", display_name: "Epsilon" },
          trips: [
            {
              trip_id: "T1",
              pickup: "Hosur",
              delivery: "Chennai",
            },
          ],
        },
      ),
    ).toEqual({ consignor: "Epsilon", consignee: "Chennai" });
  });

  it("leaves non-freight lines blank", () => {
    expect(
      resolveInvoiceLineParties(
        { line_type: "goods" },
        { client: { display_name: "Epsilon" } },
      ),
    ).toEqual({ consignor: "", consignee: "" });
  });

  it("falls back to route split when pickup/delivery missing", () => {
    expect(
      resolveInvoiceLineParties(
        { line_type: "freight", trip_id: "T2" },
        {
          trips: [{ trip_id: "T2", route: "Pune ➔ Mumbai" }],
        },
      ),
    ).toEqual({ consignor: "Pune", consignee: "Mumbai" });
  });
});
